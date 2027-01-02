// TASK-156 - Any task can be started from My Day: all of today's undone tasks stand open, and ▶ on yesterday's moves and starts one.
// The app is the real page; the account is synthetic and its accounting room is tests/ack-room.js.
// Set START_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'startany', ROOM = `uid_${UID}`, NOON = Date.parse('2026-12-10T12:00:00Z');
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
const shot = async (page, name) => { if (process.env.START_SHOTS) await page.screenshot({ path: path.join(process.env.START_SHOTS, `${name}.png`), animations: 'disabled' }); };

/** Yesterday's plan, as this device holds it. */
const addYesterday = (page, titles, kind = 'task') => page.evaluate(([titles, kind]) => {
  const prior = PlanAuthority.previous(PlanAuthority.current());
  PlanAuthority.saveItems(prior, [...PlanAuthority.rawItems(prior), ...titles.map(title => { const item = createPlanItem(title, '', kind); item.updatedAt -= 86400000; return item; })]);
  refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh();
}, [titles, kind]);
const yesterday = page => page.locator('#household-yesterday'), toast = page => page.locator('#toast');
const today = page => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).map(item => item.task));
const rows = page => page.evaluate(() => PlanAuthority.rawItems(PlanAuthority.current()).map(item => [item.task, !!item.deleted]));
const now = page => page.evaluate(() => ({ task: shownTimer().running ? shownTimer().task : null, item: shownTimer().planItemId }));
const mineRows = page => page.locator('#household-mine-body > ul > li');
const fits = async (page, scope) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const box of await scope.locator('button:visible').evaluateAll(all => all.map(el => { const r = el.getBoundingClientRect(); return { name: el.getAttribute('aria-label') || el.textContent, left: r.left, right: innerWidth - r.right, height: r.height }; }))) {
    expect(box.left, box.name).toBeGreaterThanOrEqual(0); expect(box.right, box.name).toBeGreaterThanOrEqual(0); expect(box.height, box.name).toBeGreaterThanOrEqual(43.5);
  }
};

for (const [name, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${name}: all of today's undone tasks stand open with ▶, only completed ones are folded`, async ({ page }) => {
    await openApp(page, size);
    for (const [i, title] of ['Sleep', 'Wake routine', 'Voice test', 'Write the report', 'Call the bank', 'Buy food', 'Water the plants'].entries()) await addItem(page, title, { kind: i < 3 ? 'priority' : 'task', when: `${String(9 + i).padStart(2, '0')}:00` });
    await expect(mineRows(page)).toHaveCount(6); await expect(page.locator('#household-rest')).toHaveCount(0); await shot(page, `${name}-many`);
    for (const title of ['Sleep', 'Voice test', 'Write the report', 'Call the bank', 'Buy food', 'Water the plants']) await expect(button(page.locator('#household-mine'), `Start: ${title}`)).toBeVisible();
    await button(page.locator('#household-mine'), 'Mark done: Buy food').click();
    await expect(page.locator('#household-rest > summary')).toHaveText('Completed (1)'); await expect(mineRows(page)).toHaveCount(5); await expect(button(page.locator('#household-rest'), 'Reopen: Buy food')).toBeHidden();
    await page.locator('#household-rest > summary').click(); await expect(button(page.locator('#household-rest'), 'Reopen: Buy food')).toBeVisible();
    await button(page.locator('#household-mine'), 'Start: Water the plants').click(); await settled(page); expect((await now(page)).task).toBe('Water the plants'); await fits(page, page.locator('#household-mine'));
  });

  test(`${name}: ▶ on yesterday's task moves it to today and starts it once; Undo takes the move back and the time is kept`, async ({ page }) => {
    await openApp(page, size); await addYesterday(page, ['Clean the kitchen', 'Edit the video for the client with a rather long name']); await addYesterday(page, ['Pay the rent'], 'priority'); await addItem(page, 'Write the report');
    await expect(yesterday(page)).toBeVisible(); await yesterday(page).scrollIntoViewIfNeeded(); await fits(page, yesterday(page)); await shot(page, `${name}-yesterday`);
    await yesterday(page).getByText('Clean the kitchen').click(); expect(await now(page)).toMatchObject({ task: null }); expect(await today(page)).toEqual(['Write the report']); // the name starts nothing
    await button(yesterday(page), 'Start today: Clean the kitchen').evaluate(el => { el.click(); el.click(); });
    await expect(toast(page)).toContainText('Moved to today and started: Clean the kitchen'); await shot(page, `${name}-moved`); await settled(page);
    expect((await today(page)).sort()).toEqual(['Clean the kitchen', 'Write the report']); const running = await now(page); expect(running.task).toBe('Clean the kitchen');
    expect(await page.evaluate(id => PlanAuthority.items(PlanAuthority.current()).some(item => item.id === id), running.item)).toBe(true);
    await expect(yesterday(page)).not.toContainText('Clean the kitchen');
    await button(toast(page), 'Undo').click(); await expect(toast(page)).toHaveText('Move undone. The timer keeps running: press Stop to end it.'); await shot(page, `${name}-undone`);
    expect(await today(page)).toEqual(['Write the report']); await expect(yesterday(page)).toContainText('Clean the kitchen'); expect(await now(page)).toEqual(running);
    await advance(page, 600); await button(card(page), 'Stop').click(); await settled(page);
    expect(await page.evaluate(() => entries.map(entry => [entry.activity, entry.blockIntervalMin]))).toEqual([['Clean the kitchen', 10]]);
    // And once more after the Undo: one copy, not two.
    await button(yesterday(page), 'Start today: Clean the kitchen').click(); await settled(page); await expect(card(page)).toContainText('Clean the kitchen');
    expect((await rows(page)).filter(([task]) => task === 'Clean the kitchen')).toEqual([['Clean the kitchen', false]]);
    await page.reload(); await ready(page); await expect(card(page)).toContainText('Clean the kitchen'); expect((await today(page)).sort()).toEqual(['Clean the kitchen', 'Write the report']);
  });

  test(`${name}: what cannot be moved or started changes nothing and says so`, async ({ page }) => {
    await openApp(page, size); await addYesterday(page, ['Clean the kitchen', 'Walk']); await addItem(page, 'Write the report');
    // The move fails: no timer.
    await page.evaluate(() => { const real = Storage.prototype.setItem; window.__heal = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = function (key, value) { if (/plan/i.test(key)) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, key, value); }; });
    await button(yesterday(page), 'Start today: Clean the kitchen').click(); await expect(toast(page)).toHaveText('Not moved and not started. This device could not save it. Please try again.'); await shot(page, `${name}-move-failed`);
    expect(await now(page)).toMatchObject({ task: null }); expect(await today(page)).toEqual(['Write the report']); await page.evaluate(() => window.__heal());
    // Something runs: the same answer as ▶ on a row of today, and no move.
    await page.evaluate(() => _startTimer('Write the report')); await settled(page);
    await button(yesterday(page), 'Start today: Walk').click(); await expect(toast(page)).toContainText('A session is already active.'); expect(await today(page)).toEqual(['Write the report']); await expect(yesterday(page)).toContainText('Walk');
  });
}

test('a task that today has already: today\'s one starts, no second one, and yesterday\'s row stays', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Sleep', 'Dinner', 'Dinner with Ana']); const id = await addItem(page, ' sleep ', { kind: 'task' }); await addItem(page, 'Dinner', { kind: 'task' });
  await button(yesterday(page), 'Start today: Sleep').click(); await expect(toast(page)).toContainText('Started today’s'); await settled(page);
  expect(await now(page)).toMatchObject({ item: id }); expect(await today(page)).toHaveLength(2); await expect(button(yesterday(page), 'Start today: Sleep')).toBeVisible();
  await button(card(page), 'Stop').click(); await settled(page);
  await button(page.locator('#household-mine'), 'Mark done: Dinner').click(); await button(yesterday(page), 'Start today: Dinner').click(); await expect(toast(page)).toContainText('is already done today. Nothing was moved or started.'); expect(await now(page)).toMatchObject({ task: null });
  await button(yesterday(page), 'Start today: Dinner with Ana').click(); await settled(page); expect(await today(page)).toHaveLength(3); // another name is another task
});

test('moved but not started: says so, with Undo', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Walk']); await page.evaluate(() => { window._startTimer = async () => false; });
  await button(yesterday(page), 'Start today: Walk').click(); await expect(toast(page)).toContainText('Moved to today, but not started: Walk'); expect(await today(page)).toEqual(['Walk']);
  await button(toast(page), 'Undo').click(); await expect(toast(page)).toHaveText('Move undone.'); expect(await today(page)).toEqual([]); await expect(yesterday(page)).toContainText('Walk');
});

// Review round 1.
const play = (page, title) => button(yesterday(page), `Start today: ${title}`);
test('two taps at the same place start one task, although the next row comes under the finger, and the Undo stays', async ({ page }) => {
  await openApp(page, PHONE); await addYesterday(page, ['One', 'Two', 'Three', 'Four']);
  await play(page, 'One').click(); await page.waitForTimeout(150); await page.mouse.down(); await page.mouse.up(); // the same place
  await expect(toast(page)).toContainText('Moved to today and started: One'); await page.waitForTimeout(600);
  expect(await today(page)).toEqual(['One']); await expect(button(toast(page), 'Undo')).toBeVisible(); await settled(page); expect((await now(page)).task).toBe('One');
});

test('the account changes: neither the message nor its Undo goes to the other one', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Walk', 'Read']);
  await play(page, 'Walk').click(); await expect(button(toast(page), 'Undo')).toBeVisible(); await settled(page); await button(card(page), 'Stop').click(); await settled(page); await page.evaluate(() => showToast('x')); // another message in between
  await page.evaluate(() => { const real = window._startTimer; window._startTimer = async (...args) => { const answer = await real(...args); await new Promise(resolve => { window.__go = resolve; }); return answer; }; });
  await play(page, 'Read').click(); await page.waitForFunction(() => window.__go); await page.evaluate(() => { const real = window.accountLocalKey; window.accountLocalKey = kind => `${real(kind)}:other`; window.__go(); });
  await page.waitForTimeout(300); await expect(toast(page)).not.toContainText('Read'); await expect(button(toast(page), 'Undo')).toHaveCount(0);
  await page.evaluate(() => { showToast('Moved', () => {}); dropUndoToast(); }); await expect(button(toast(page), 'Undo')).toHaveCount(0); await expect(toast(page)).not.toHaveClass(/show/);
});

test('another device was first: it is not said that the task was started', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Walk']); await page.evaluate(() => { const real = window._startTimer; window._startTimer = async () => { await real('Peer work'); return true; }; });
  await play(page, 'Walk').click(); await expect(toast(page)).toContainText('Moved to today, but not started: Walk'); expect((await now(page)).task).toBe('Peer work');
});

test('ticked with the keyboard, the task is among the completed ones, in focus, and Enter takes the tick back; with the mouse the fold stays closed', async ({ page }) => {
  await openApp(page); for (const title of ['One', 'Two', 'Three']) await addItem(page, title, { kind: 'task' }); const mine = page.locator('#household-mine');
  await button(mine, 'Mark done: One').click(); await expect(page.locator('#household-rest')).not.toHaveAttribute('open', /.*/);
  await button(mine, 'Mark done: Three').focus(); await page.keyboard.press('Enter'); await expect(button(mine, 'Reopen: Three')).toBeFocused(); await page.keyboard.press('Enter'); await expect(button(mine, 'Mark done: Three')).toBeFocused();
});

test('a name without spaces at 320 px with 200% text: Undo is on the screen; after its time it is gone, also for the keyboard', async ({ page }) => {
  await openApp(page, { width: 320, height: 740 }); await page.addStyleTag({ content: 'html{font-size:200%!important}' }); await addYesterday(page, ['x'.repeat(45)]); await play(page, 'x'.repeat(45)).click();
  const box = await button(toast(page), 'Undo').boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320);
  await page.waitForTimeout(10_500); await expect(button(toast(page), 'Undo')).toHaveCount(0);
});

test('Undo: not when the task was changed in any way, not for a page left open over a day, and once more after a full device', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Walk', 'Read']); const change = task => page.evaluate(task => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.task === task ? { ...item, task: `${task} far`, updatedBy: 'zz-other-device' } : item)); }, task);
  await play(page, 'Walk').click(); await expect(toast(page)).toContainText('started: Walk'); await change('Walk'); await button(toast(page), 'Undo').click(); await expect(toast(page)).toHaveText('The task has changed since. Nothing was undone.'); expect(await today(page)).toEqual(['Walk far']);
  await settled(page); await button(card(page), 'Stop').click(); await settled(page); await play(page, 'Read').click(); await expect(toast(page)).toContainText('started: Read');
  await page.evaluate(() => { const real = Storage.prototype.setItem; window.__heal = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = function (key, value) { if (/plan/i.test(key)) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, key, value); }; });
  await button(toast(page), 'Undo').click(); await expect(toast(page)).toContainText('Not undone. This device could not save it. Please try again.'); await page.evaluate(() => window.__heal()); await button(toast(page), 'Undo').click(); await expect(toast(page)).toContainText('Move undone.'); expect(await today(page)).toEqual(['Walk far']);
  await settled(page); await button(card(page), 'Stop').click(); await settled(page); await page.evaluate(() => { window.__old = document.querySelector('[aria-label="Start today: Read"]'); }); await advance(page, 86400);
  await page.evaluate(() => { if (!window.__old.isConnected) document.getElementById('household-yesterday').append(window.__old); window.__old.click(); }); await expect(toast(page)).toContainText('This task has changed or is no longer unfinished.'); expect(await now(page)).toMatchObject({ task: null });
});

test('an SOP keeps its checklist; a lesson that runs is stopped before the move is undone', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { window.__linked = []; const real = SopUI.link; SopUI.link = (id, sop) => { const done = real(id, sop); window.__linked.push([id, sop]); return done; }; });
  await addYesterday(page, ['Close the month']); await page.evaluate(() => { const prior = PlanAuthority.previous(PlanAuthority.current()); PlanAuthority.saveItems(prior, PlanAuthority.rawItems(prior).map(item => ({ ...item, activity: 'sop', sopId: 'sop-1', updatedAt: item.updatedAt + 1 }))); refreshAuthoritativePlanSurfaces(); });
  await play(page, 'Close the month').click(); await expect(toast(page)).toContainText('Moved to today'); const id = await page.evaluate(() => PlanAuthority.items(PlanAuthority.current())[0].id); expect(await page.evaluate(() => window.__linked)).toEqual([[id, 'sop-1']]);
  await page.evaluate(() => { window.__real = [LearningUI.focusRuns, LearningUI.startLabel]; LearningUI.focusRuns = () => true; LearningUI.startLabel = () => 'Start session'; }); await button(toast(page), 'Undo').click();
  await expect(toast(page)).toContainText('This lesson is running. Stop it first, then undo the move.'); expect(await today(page)).toEqual(['Close the month']); await page.evaluate(() => { [LearningUI.focusRuns, LearningUI.startLabel] = window.__real; });
  await button(toast(page), 'Undo').click(); await expect(toast(page)).toContainText('Move undone.'); expect(await today(page)).toEqual([]);
});

// Review round 2.
test('what is edited while the start is still on its way is not taken out by Undo', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Draft']); await page.evaluate(() => { const real = window._startTimer; window._startTimer = async (...args) => { await new Promise(resolve => { window.__go = resolve; }); return real(...args); }; });
  await play(page, 'Draft').click(); await page.waitForFunction(() => window.__go);
  await page.evaluate(() => { const target = PlanAuthority.current(), item = PlanAuthority.items(target)[0]; PlanAuthority.updateItem({ sourceTarget: target, itemId: item.id, changes: { task: 'Edited draft' }, stamp: stampPlanItemMutation }); refreshAuthoritativePlanSurfaces(); window.__go(); });
  await expect(button(toast(page), 'Undo')).toBeVisible(); await button(toast(page), 'Undo').click(); await expect(toast(page)).toContainText('The task has changed since. Nothing was undone.'); expect(await today(page)).toEqual(['Edited draft']);
});

test('the real checklist of an SOP goes along, linked in the task or in the SOP panel, and its steps can be ticked; its key is one that older versions read', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Close the month', 'Pay the team']);
  const sop = await page.evaluate(() => { document.querySelector('.sop-create-form').closest('details').open = true; const form = document.querySelector('.sop-create-form'); form.elements['sop-title'].value = 'Month end'; form.elements.steps.value = 'Check the bank\nSend the report'; form.requestSubmit(); return SopUI.list()[0].id; });
  await page.evaluate(sop => { const prior = PlanAuthority.previous(PlanAuthority.current()), [a, b] = PlanAuthority.rawItems(prior); SopUI.link(a.id, sop); SopUI.link(b.id, sop);
    PlanAuthority.saveItems(prior, PlanAuthority.rawItems(prior).map(item => item.id === a.id ? { ...item, activity: 'sop', sopId: sop, updatedAt: item.updatedAt + 1 } : item)); refreshAuthoritativePlanSurfaces(); }, sop);
  for (const title of ['Close the month', 'Pay the team']) {
    await play(page, title).click(); await expect(toast(page)).toContainText(`Moved to today and started: ${title}`); await expect(toast(page)).not.toContainText('checklist');
    const id = await page.evaluate(title => PlanAuthority.items(PlanAuthority.current()).find(item => item.task === title).id, title); expect(id).toContain(':'); expect(await page.evaluate(id => SopUI.linkedTitle(id), id)).toBe('Month end');
    await page.evaluate(id => SopUI.open(id), id); await page.evaluate(() => document.querySelector('#sop-execution input[data-sop-step]').click()); expect(await page.evaluate(id => SopUI.badgeHtml(id), id)).toContain('SOP 1/2'); await settled(page); await button(card(page), 'Stop').click(); await settled(page);
  }
  const keys = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-sops-v1')).flatMap(key => Object.keys(JSON.parse(localStorage.getItem(key)).links || {}))); expect(keys.length).toBeGreaterThan(3); expect(keys.filter(key => !/^[A-Za-z0-9_|-]{1,80}$/.test(key))).toEqual([]);
});

const press = async (page, label) => { await page.locator(`#household-mine [aria-label="${label}"]`).first().focus(); await page.keyboard.press('Enter'); };
const states = page => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).map(item => [item.task, item.when, item.done]));
const at = page => page.evaluate(() => { const el = document.activeElement, box = el.getBoundingClientRect(); return [el.getAttribute('aria-label') || el.textContent, el.closest('[data-item-id]')?.dataset.itemId || null, el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))]; }); // the last: on the screen and under no bar
test('keyboard: the focus goes along with the task, also between two of the same name, and from "Do first"; a second Enter never acts on another task', async ({ page }) => {
  await openApp(page, PHONE); for (const title of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) await addItem(page, title, { kind: 'task' });
  await addItem(page, 'Walk', { when: '16:00', kind: 'task' }); const late = await addItem(page, 'Walk', { when: '18:00', kind: 'task' });
  const walks = async () => (await states(page)).filter(([task]) => task === 'Walk').map(([, when, done]) => [when, done]).sort();
  const second = page.locator(`#household-mine li[data-item-id="${late}"] .household-check`);
  await second.focus(); await page.keyboard.press('Enter'); expect(await walks()).toEqual([['16:00', false], ['18:00', true]]); expect(await at(page)).toEqual(['Reopen: Walk', late, true]);
  await page.keyboard.press('Enter'); expect(await walks()).toEqual([['16:00', false], ['18:00', false]]); expect((await at(page))[1]).toBe(late);
  // "Do first": Done takes the focus to the same task among the completed ones, not to the next one's Start.
  const first = await page.evaluate(() => document.getElementById('household-next').dataset.itemId), name = await page.evaluate(id => PlanAuthority.items(PlanAuthority.current()).find(item => item.id === id).task, first);
  await press(page, `Mark done: ${name}`); expect(await at(page)).toEqual([`Reopen: ${name}`, first, true]); await page.keyboard.press('Enter'); expect((await states(page)).some(([, , done]) => done)).toBe(false); expect(await page.evaluate(() => shownTimer().running)).toBe(false); expect((await at(page))[1]).toBe(first);
  // A task that is taken out on another device while the focus is on it: the focus is on no ✓ or ▶ of another.
  await second.focus(); await page.evaluate(id => { const target = PlanAuthority.current(); PlanAuthority.saveItems(target, PlanAuthority.rawItems(target).map(item => item.id === id ? stampPlanItemMutation({ ...item, deleted: true }) : item)); refreshAuthoritativePlanSurfaces(); HouseholdMyDay.refresh(); }, late);
  expect((await at(page))[0]).not.toMatch(/^(Mark done|Reopen|Start|Stop|Focus)/);
});

test('keyboard: Done while another task runs keeps the focus on that task, not on Stop', async ({ page }) => {
  await openApp(page); await addItem(page, 'One', { kind: 'task' }); await addItem(page, 'Two', { kind: 'task' }); await page.evaluate(() => { void startOrSwitchTask('Walk the dog'); }); await settled(page);
  await press(page, 'Mark done: Two'); expect((await at(page))[0]).toBe('Reopen: Two'); expect((await now(page)).task).toBe('Walk the dog');
});

test('a task that the app cannot move again says what to do in plain words, and nothing is moved or started', async ({ page }) => {
  await openApp(page); await addYesterday(page, ['Walk']); await page.evaluate(() => { const real = PlanAuthority.moveStaleItem; window.PlanAuthority = { ...PlanAuthority, moveStaleItem: options => { void real; void options; throw new Error('A valid source item id is required.'); } }; });
  await play(page, 'Walk').click(); await expect(toast(page)).toHaveText('Not moved and not started. The app cannot move this task yet. Add it as a new task for today, then start that one.'); expect(await today(page)).toEqual([]); expect((await now(page)).task).toBe(null);
  await addItem(page, 'Walk', { kind: 'task' }); await play(page, 'Walk').click(); await expect(toast(page)).toContainText('Started today’s “Walk”.'); await settled(page); expect((await now(page)).task).toBe('Walk');
});
