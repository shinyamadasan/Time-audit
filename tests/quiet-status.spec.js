// TASK-154 and TASK-155 - Nothing about sending or saving shows while all is well, and Sleep is not what to do first.
// The app is the real page; the account is synthetic and its accounting room is tests/ack-room.js.
// Set QUIET_SHOTS=<folder> to keep the screenshots.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ackRoom, ackReady } from './ack-room.js';
import { holdEvaluates } from './accounting-retained-action.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'quiet', ROOM = `uid_${UID}`, NOON = Date.parse('2026-12-10T12:00:00Z');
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
    const ran = performance.now.bind(performance); window.__ran = 0; performance.now = () => ran() + window.__ran; // time that really passes
  }, at - Date.now());
  await page.addInitScript(room => {
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    // Everything the notice at the bottom ever showed, in any frame, also right after a reload.
    window.__shown = [];
    const look = () => { const dock = document.getElementById('status-dock'); const text = dock?.offsetHeight ? dock.innerText.trim() : ''; if (text && window.__shown.at(-1) !== text) window.__shown.push(text); if (/Accounting retained|unconfirmed/.test(document.getElementById('toast')?.textContent || '') && window.__shown.at(-1) !== 'toast') window.__shown.push('toast'); if (/not sent yet/.test(document.getElementById('household-dashboard')?.innerText || '') && window.__shown.at(-1) !== 'row') window.__shown.push('row'); requestAnimationFrame(look); };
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
    window.__testAccountingTransport = { ...real, async inspect(...args) { gone(); if (localStorage.getItem('__slowRead') && localStorage.getItem('__answered')) await new Promise(resolve => setTimeout(resolve, Number(localStorage.getItem('__slowRead')))); return real.inspect(...args); }, async patch(...args) { gone(); await wait(); const refuse = localStorage.getItem('__refuse'); if (refuse) { localStorage.setItem('__answered', '1'); window.__answers = [...(window.__answers || []), { status: Number(refuse) || 403, at: performance.now() }]; return { status: window.__answers.at(-1).status, body: { error: 'Permission denied' } }; } return real.patch(...args); } };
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
const advance = (page, seconds) => page.evaluate(seconds => { window.__ran += seconds * 1000; window.__skew += seconds * 1000; localStorage.setItem('__skew', window.__skew); }, seconds);
/** Someone sets the clock of the device; no time passes. */
const setClock = (page, seconds) => page.evaluate(seconds => { window.__skew += seconds * 1000; localStorage.setItem('__skew', window.__skew); }, seconds);
const slow = (page, ms) => page.evaluate(ms => localStorage.setItem('__slow', ms), ms);
const cut = page => page.evaluate(() => { localStorage.setItem('__cut', '1'); _timeAckOnline.online = false; });
const back = async page => { await page.evaluate(() => { localStorage.removeItem('__cut'); _timeAckOnline.online = true; return accountingCoordinator().drain(); }); await settled(page); };
const settled = page => page.waitForFunction(() => !accountingHasPending(), null, { timeout: 20_000 });
const shown = page => page.evaluate(() => window.__shown);
const jargon = /provisional|awaiting|authoritative|unconfirmed|Started offline|Saving…|Pinging every NaN/i;
const shot = async (page, name) => { if (process.env.QUIET_SHOTS) await page.screenshot({ path: path.join(process.env.QUIET_SHOTS, `${name}.png`), animations: 'disabled' }); };

for (const [name, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${name}: start, switch, stop, Focus and its end show no notice, with a server that takes 2 seconds and over reloads`, async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page, size); await addItem(page, 'Write the report'); await addItem(page, 'Call the bank'); await slow(page, 2000);
    await button(hero(page), 'Start: Write the report').click(); await expect(card(page)).toContainText('Write the report');
    expect(await page.evaluate(() => accountingHasPending())).toBe(true); // it really is on its way
    await expect(card(page)).toContainText('Tracking now'); await shot(page, `${name}-start`);
    await expect(page.locator('#hero-elapsed')).toHaveText('0m'); await expect(page.locator('#timer-status')).toHaveText('Pinging every 30 min');
    expect(await shown(page)).toEqual([]); // a reload starts a new list
    await page.reload(); await expect(card(page)).toContainText('Write the report'); await settled(page); await ready(page);
    expect(await shown(page)).toEqual([]);
    await advance(page, 600); await page.evaluate(() => startOrSwitchTask('Call the bank')); await settled(page); await expect(card(page)).toContainText('Call the bank');
    await advance(page, 600); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); await settled(page);
    await hero(page).getByRole('button', { name: /^Focus: / }).click();
    await page.waitForFunction(() => pomodoroPhase === 'work'); await settled(page); await shot(page, `${name}-focus`);
    expect(await shown(page)).toEqual([]);
    await page.reload(); await ready(page); await page.waitForFunction(() => pomodoroPhase === 'work'); await settled(page); await page.waitForTimeout(1500);
    expect(await shown(page)).toEqual([]);
    await advance(page, 600); await page.evaluate(() => { focusModeOn = true; return confirmExitFocus(); }); await settled(page);
    expect(await shown(page)).toEqual([]); await expect(page.locator('body')).not.toContainText(jargon, { useInnerText: true });
    expect((await page.evaluate(() => entries.map(entry => entry.blockIntervalMin))).sort()).toEqual([10, 10, 10]);
  });

  test(`${name}: without a connection the running card says "not synced yet" after 10 seconds, stopped time is one line, and all of it is sent once`, async ({ page }) => {
    test.setTimeout(60_000);
    await openApp(page, size); await addItem(page, 'Write the report'); await cut(page);
    await button(hero(page), 'Start: Write the report').click(); await expect(card(page)).toContainText('Tracking now'); await page.evaluate(() => renderTimeAckStatus());
    await expect(card(page)).not.toContainText('not synced'); await expect(dock(page)).not.toContainText(/./, { useInnerText: true });
    await advance(page, 11); await expect(card(page)).toContainText('Tracking now · not synced yet'); await expect(page.locator('#timer-status')).toHaveText('Not synced yet');
    await page.evaluate(() => renderTimeAckStatus()); expect(await shown(page)).toEqual([]); await shot(page, `${name}-unsent`);
    await advance(page, 1200); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden();
    await advance(page, 11); await expect(hero(page)).toContainText('Saved, not sent yet');
    await expect(dock(page)).toHaveText('Not synced yet: Write the report 20m. Saved on this device.');
    await page.evaluate(() => startOrSwitchTask('Walk the dog')); await advance(page, 900); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden();
    await expect(dock(page)).toHaveText('Not synced yet: Write the report 20m, Walk the dog 15m. Saved on this device.'); await shot(page, `${name}-unsent-stopped`);
    await expect(page.locator('body')).not.toContainText(jargon, { useInnerText: true });
    await back(page); await expect(dock(page)).not.toContainText(/./, { useInnerText: true });
    expect(await page.evaluate(() => entries.map(entry => [entry.activity, entry.blockIntervalMin]))).toEqual([['Walk the dog', 15], ['Write the report', 20]]);
    await expect(page.locator('#timer-status')).toHaveText('Ready');
  });

  test(`${name}: what needs the person still shows: no answer although online, and another device that was first`, async ({ page }) => {
    await openApp(page, size); await addItem(page, 'Write the report'); await page.evaluate(() => { window.__timeAckDropPatch = true; });
    await button(hero(page), 'Start: Write the report').click(); await expect(card(page)).toBeVisible(); await advance(page, 11); await page.evaluate(() => renderTimeAckStatus());
    await expect(button(dock(page), 'Check now')).toBeVisible(); await shot(page, `${name}-online-no-answer`);
    await page.evaluate(() => { _ordinaryProvisionalPaused = true; renderOrdinaryProvisional(); });
    await expect(page.locator('#ordinary-provisional')).toContainText('Tracking paused — original offline time retained.'); await shot(page, `${name}-paused`);
  });

  test(`${name}: Sleep is not first while anything else is left, runs when it is started, and is first when it is the last one`, async ({ page }) => {
    await openApp(page, size); // noon: Sleep was due at 04:00
    await addItem(page, 'Sleep', { when: '04:00' }); await addItem(page, 'Wake routine', { when: '13:30' }); await addItem(page, 'Voice test', { when: '14:00' });
    const next = () => page.evaluate(() => [todayGuidedAction().task, getNextPlanItem(currentPlanTarget()).task]);
    await expect(hero(page)).toContainText('Wake routine'); expect(await next()).toEqual(['Wake routine', 'Wake routine']); await shot(page, `${name}-sleep-undone`);
    const row = page.locator('#household-mine li').filter({ hasText: 'Sleep' }); await expect(row).toBeVisible(); await expect(button(row, 'Mark done: Sleep')).toBeVisible();
    await button(row, 'Start: Sleep').click(); await settled(page); await expect(card(page)).toContainText('Sleep'); expect(await page.evaluate(() => getNextPlanItem(currentPlanTarget()).task)).toBe('Sleep');
    await advance(page, 60); await button(card(page), 'Stop').click(); await settled(page); await expect(hero(page)).toContainText('Wake routine');
    for (const title of ['Wake routine', 'Voice test']) { await button(hero(page), `Mark done: ${title}`).click(); await expect(hero(page)).not.toContainText(title); }
    await expect(hero(page)).toContainText('Sleep'); expect(await next()).toEqual(['Sleep', 'Sleep']); await shot(page, `${name}-only-sleep`);
    expect(await page.evaluate(() => planItemsFor(currentPlanTarget()).find(item => item.task === 'Sleep').done)).toBe(false);
  });
  test(`${name}: many tasks`, async ({ page }) => {
    await openApp(page, size); for (const [i, title] of ['Sleep', 'Wake routine', 'Voice test', 'Write the report', 'Call the bank', 'Read the sleep article', 'Buy food', 'Water the plants'].entries()) await addItem(page, title, { kind: i < 3 ? 'priority' : 'task', when: `${String(4 + i).padStart(2, '0')}:00` });
    await expect(hero(page)).toContainText('Wake routine'); await shot(page, `${name}-many`);
  });
}

test('only the whole name counts as sleep', async ({ page }) => {
  await openApp(page);
  expect(await page.evaluate(() => ['Sleep', ' sleep ', 'SLEEP 😴', 'Sleeping', 'Sleep time', 'Night sleep', 'Go to sleep', 'Go to bed', 'Bedtime'].map(isSleepTask))).toEqual(Array(9).fill(true));
  expect(await page.evaluate(() => ['Read the sleep article', 'Sleep study homework', 'Plan sleep', 'Nap', 'Asleep at work: talk to HR', '', null].map(isSleepTask))).toEqual(Array(7).fill(false));
});

test('a Focus start that stays unsent says so, because its screen still looks idle; it runs from the press once sent', async ({ page }) => {
  await openApp(page); await page.evaluate(() => localStorage.setItem('__cut', '1'));
  await page.evaluate(() => { enterFocusMode({ task: 'Deep work', workMinutes: 25, autoStart: true }); }); await page.waitForFunction(() => accountingHasPending());
  expect(await shown(page)).toEqual([]); await cut(page); await advance(page, 11); await page.evaluate(() => renderTimeAckStatus());
  await expect(dock(page)).toHaveText('Not synced yet. Your Focus session is saved on this device and shows here once it is synced.'); await shot(page, 'PC-focus-unsent');
  await back(page); await page.waitForFunction(() => pomodoroPhase === 'work'); await expect(dock(page)).not.toContainText(/./, { useInnerText: true });
});

// Review round 1.
test('unsent time of a task that is done already stays on the screen', async ({ page }) => {
  await openApp(page); const id = await addItem(page, 'Write the report'); await cut(page);
  await button(hero(page), 'Start: Write the report').click(); await advance(page, 900); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden();
  await page.evaluate(id => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === id ? { ...item, done: true, doneAt: Date.now(), updatedAt: item.updatedAt + 1 } : item)); refreshAuthoritativePlanSurfaces(); }, id);
  await advance(page, 11); await expect(dock(page)).toHaveText('Not synced yet: Write the report 15m. Saved on this device.');
  await back(page); await expect(dock(page)).not.toContainText(/./, { useInnerText: true }); expect(await page.evaluate(() => entries.map(entry => entry.blockIntervalMin))).toEqual([15]);
});

test('time logged by hand without a connection says that it is saved here, in one line, until it is sent', async ({ page }) => {
  await openApp(page); await cut(page);
  await page.evaluate(() => { void stageAccountingChange('retro-log', draft => { const ts = Date.now(), entry = { id: ts, ts, tsStart: ts - 1_200_000, blockIntervalMin: 20, date: toDateKey(new Date(ts)), activity: 'Lunch', energy: 'neutral', onPlan: true, retro: true }; entry.category = getBucket(entry); draft.entries.unshift(entry); }); });
  await page.waitForFunction(() => accountingHasPending()); await page.evaluate(() => renderTimeAckStatus()); expect(await shown(page)).toEqual([]);
  await advance(page, 11); await expect(dock(page)).toHaveText('Not synced yet. Your changes are saved on this device and sync when the connection is back.'); // by itself: nothing redraws it here
  await shot(page, 'PC-unsent-log'); await back(page); await expect(dock(page)).not.toContainText(/./, { useInnerText: true }); expect(await page.evaluate(() => entries.map(entry => entry.activity))).toEqual(['Lunch']);
});

test('a phone-usage question that waits keeps its "Check now" when a timer starts, also without a connection', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { window.__phone = true; const real = phoneUsageHasRequest; phoneUsageHasRequest = () => window.__phone || real(); renderTimeAckStatus(); });
  await expect(dock(page)).toContainText('Phone usage has a retained query.'); await cut(page); await page.evaluate(() => { void startOrSwitchTask('Walk the dog'); });
  await expect(card(page)).toContainText('Walk the dog'); await expect(button(dock(page), 'Check now')).toBeVisible();
  await advance(page, 11); await page.evaluate(() => renderTimeAckStatus()); await expect(button(dock(page), 'Check now')).toBeVisible();
  await page.evaluate(() => { window.__phone = false; renderTimeAckStatus(); }); await expect(button(dock(page), 'Check now')).toHaveCount(0);
});

test('the 10 seconds are real seconds: setting the clock of the device neither hides nor hurries the message', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { window.__timeAckDropPatch = true; void startOrSwitchTask('Walk the dog'); }); await expect(card(page)).toBeVisible();
  await setClock(page, 3600); await page.evaluate(() => renderTimeAckStatus()); expect(await shown(page)).toEqual([]);
  await setClock(page, -3608); await advance(page, 11); await expect(button(dock(page), 'Check now')).toBeVisible();
});

test('a notice that has nothing to say does not redraw itself for ever', async ({ page }) => {
  await openApp(page); await cut(page); await page.evaluate(() => { void startOrSwitchTask('Walk the dog'); }); await expect(card(page)).toBeVisible(); await advance(page, 11);
  await page.evaluate(() => renderTimeAckStatus()); await page.waitForTimeout(2500); // one look may still be due
  expect(await page.evaluate(() => _quietLook)).toBe(null);
  await page.evaluate(() => renderTimeAckStatus()); expect(await page.evaluate(() => _quietLook)).toBe(null);
});

test('a routine for sleep is not first either; "Start next" starts a planned task and never ticks a routine', async ({ page }) => {
  await openApp(page); await addItem(page, 'Sleep');
  await page.evaluate(() => { window.__routines = { Anytime: 'Stretch' }; window.__ticked = 0; globalThis.getTodayRoutineAction = group => window.__routines[group] ? { task: window.__routines[group], title: window.__routines[group], button: 'Done', sub: '' } : null; globalThis.startTodayRoutineAction = () => { window.__ticked++; }; });
  expect(await page.evaluate(() => todayGuidedAction().task)).toBe('Stretch'); await page.evaluate(() => startNextPlanItem()); await settled(page); expect(await page.evaluate(() => [window.__ticked, shownTimer().running])).toEqual([0, false]); await expect(page.locator('#toast')).toHaveText('Stretch. It is in your routines.');
  await page.evaluate(() => { window.__routines = { Now: 'Sleep' }; }); await addItem(page, 'Write the report', { when: '13:30' });
  expect(await page.evaluate(() => todayGuidedAction().task)).toBe('Write the report'); await page.evaluate(() => startNextPlanItem()); await settled(page); await expect(card(page)).toContainText('Write the report');
});

// Review round 2.
test('unsent time of a task whose row is folded away is named, also after a reload', async ({ page }) => {
  await openApp(page); await addItem(page, 'Write the report'); const id = await addItem(page, 'Water the plants', { kind: 'task' }); await cut(page);
  await page.evaluate(id => DailyCommandCenter.startTask(PlanAuthority.current().id, id, accountLocalKey('command-center'), false), id); await advance(page, 900); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden();
  await advance(page, 11); await expect(dock(page)).toHaveText('Not synced yet: Water the plants 15m. Saved on this device.');
  await page.reload(); await page.waitForFunction(() => !!globalThis.PlanAuthority?.current() && !!roomCode); await cut(page); await advance(page, 11); await expect(dock(page)).toContainText('Water the plants 15m', { timeout: 20_000 });
  await back(page); expect(await page.evaluate(() => entries.map(entry => entry.blockIntervalMin))).toEqual([15]);
});

test('phone use that is stored and not sent, and a routine step that failed, are not silent without a connection; a manual log is named beside a phone question', async ({ page }) => {
  await openApp(page);
  const live = (name, extra = {}) => page.evaluate(([name, extra]) => { const me = accountingIdentity(); return accountingUnsentIsShown([{ id: 'x', uid: me.uid, device: me.device, phase: 'captured', at: Date.now(), input: { name, ...extra } }], false); }, [name, extra]);
  expect([await live('native-usage'), await live('retro-log', { records: [{ store: 'entries', after: { id: 'a' } }] }), await live('hydrate-accounting')]).toEqual([false, false, true]);
  await cut(page); await page.evaluate(() => { void stageAccountingChange('retro-log', draft => { const ts = Date.now(), entry = { id: ts, ts, tsStart: ts - 1_200_000, blockIntervalMin: 20, date: toDateKey(new Date(ts)), activity: 'Lunch', energy: 'neutral', onPlan: true, retro: true }; entry.category = getBucket(entry); draft.entries.unshift(entry); }); });
  await page.waitForFunction(() => accountingHasPending()); await page.evaluate(() => { const real = phoneUsageHasRequest; phoneUsageHasRequest = () => window.__phone || real(); window.__phone = true; renderTimeAckStatus(); });
  await advance(page, 11); await expect(dock(page)).toContainText('Phone usage has a retained query.'); await page.evaluate(() => renderTimeAckStatus()); await expect(dock(page)).toContainText('Not synced yet. Your changes are saved on this device'); await expect(button(dock(page), 'Check now')).toBeVisible();
  await page.evaluate(() => { window.__phone = false; accountingEffectsWait = () => true; renderTimeAckStatus(); }); await expect(button(dock(page), 'Check now')).toBeVisible();
});

for (const end of ['Away', 'Break']) test(`the end of ${end} without a connection is one line that names the time, not two`, async ({ page }) => {
  await openApp(page); await page.evaluate(() => _startTimer('Walk the dog')); await settled(page); await advance(page, 600);
  await page.evaluate(end => end === 'Away' ? startAway('Lunch') : startBreak(10), end); await settled(page); await cut(page); await advance(page, 300);
  await page.evaluate(end => { void (end === 'Away' ? toggleAway() : endBreak()); }, end); await page.waitForFunction(() => accountingHasPending()); await advance(page, 11); await page.evaluate(() => renderTimeAckStatus());
  await expect(dock(page)).toContainText('Not synced yet: '); await expect(dock(page)).not.toContainText('Your changes are saved');
});

// Review round 3.
for (const [name, size] of [['PC', PC], ['phone', PHONE]]) test(`${name}: a change that the server refuses is said within moments, also when the connection goes after that, and is sent later`, async ({ page }) => {
  await openApp(page, size); await page.evaluate(() => localStorage.setItem('__refuse', '403')); await page.evaluate(() => { void startOrSwitchTask('Walk the dog'); });
  await expect(button(dock(page), 'Check now')).toBeVisible({ timeout: 8000 }); await shot(page, `${name}-refused`); // no clock is moved: well before the 10 seconds
  await cut(page); await page.evaluate(() => renderTimeAckStatus()); await expect(button(dock(page), 'Check now')).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('__refuse')); await back(page); await expect(dock(page)).not.toContainText(/./, { useInnerText: true }); expect(await page.evaluate(() => shownTimer().task)).toBe('Walk the dog');
});

test('beside a phone question the line for a manual log comes by itself after 10 seconds', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { const real = phoneUsageHasRequest; phoneUsageHasRequest = () => window.__phone || real(); window.__phone = true; renderTimeAckStatus(); }); await cut(page);
  await page.evaluate(() => { void stageAccountingChange('retro-log', draft => { const ts = Date.now(), entry = { id: ts, ts, tsStart: ts - 1_200_000, blockIntervalMin: 20, date: toDateKey(new Date(ts)), activity: 'Lunch', energy: 'neutral', onPlan: true, retro: true }; entry.category = getBucket(entry); draft.entries.unshift(entry); }); });
  await page.waitForFunction(() => accountingHasPending()); await expect(page.locator('#toast')).toHaveText('Saved on this device. It syncs when the connection is back.');
  await advance(page, 11); await expect(dock(page)).toContainText('Not synced yet. Your changes are saved on this device', { timeout: 10_000 }); await expect(button(dock(page), 'Check now')).toBeVisible();
});

test('a failed step of a routine stays on the screen when something new is pressed', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { const pending = accountingHasPending; accountingHasPending = () => true; accountingEffectsWait = () => true; renderTimeAckStatus(); accountingHasPending = pending; });
  await expect(button(dock(page), 'Check now')).toBeVisible(); await cut(page); await page.evaluate(() => { void startOrSwitchTask('Walk the dog'); }); await expect(card(page)).toContainText('Walk the dog');
  await page.evaluate(() => renderTimeAckStatus()); await expect(button(dock(page), 'Check now')).toBeVisible();
});

test('more than three stopped tasks: the rest is counted with its time', async ({ page }) => {
  await openApp(page); await cut(page); for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) { await page.evaluate(title => { void startOrSwitchTask(title); }, title); await expect(card(page)).toContainText(title); await advance(page, 180); await button(card(page), 'Stop').click(); await expect(card(page)).toBeHidden(); }
  await advance(page, 11); await expect(dock(page)).toContainText("Not synced yet: One 3m, Two 3m, Three 3m and 2 more (6m). Saved on this device.");
});

// Review round 4.
test('a refusal has its own clock: 2 seconds after the answer, and it stays through a lost connection and another kind of answer', async ({ page }) => {
  await openApp(page); await page.evaluate(() => localStorage.setItem('__refuse', '403')); await page.evaluate(() => { window.__t = performance.now(); const look = () => { if (document.querySelector('#time-ack-status:not([hidden]) button')) window.__at = performance.now() - window.__t; else setTimeout(look, 20); }; look(); void startOrSwitchTask('Walk the dog'); });
  await page.waitForFunction(() => window.__at); expect(await page.evaluate(() => window.__at)).toBeLessThan(3800); // 2 s after the answer, which took part of a second
  await page.evaluate(() => localStorage.setItem('__refuse', '503')); await button(dock(page), 'Check now').click(); await page.waitForFunction(() => window.__answers.at(-1).status === 503); await page.waitForTimeout(800); await expect(button(dock(page), 'Check now')).toBeVisible();
  await cut(page); await page.evaluate(() => renderTimeAckStatus()); await expect(button(dock(page), 'Check now')).toBeVisible();
});

test('a refusal after more than 10 seconds of waiting does not take the notice away, also when the connection goes', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { localStorage.setItem('__refuse', '403'); localStorage.setItem('__slow', '3000'); void startOrSwitchTask('Walk the dog'); }); await page.waitForTimeout(500); await advance(page, 11);
  await expect(button(dock(page), 'Check now')).toBeVisible(); await page.waitForFunction(() => accountingCoordinator().snapshot().queue.some(operation => operation.responseStatus === 403), null, { timeout: 15_000 });
  await cut(page); await page.evaluate(() => renderTimeAckStatus()); await expect(button(dock(page), 'Check now')).toBeVisible();
});

test('online and no answer: no technical words in a short message either', async ({ page }) => {
  await openApp(page); await page.evaluate(() => { window.__timeAckDropPatch = true; enterFocusMode({ task: 'Deep work', workMinutes: 25, autoStart: true }); }); await page.waitForFunction(() => accountingHasPending()); await page.waitForTimeout(1500); expect(await shown(page)).toEqual([]);
});

test('a routine for later today comes before Sleep, also while something else runs', async ({ page }) => {
  await openApp(page); await addItem(page, 'Sleep'); const next = () => page.evaluate(() => todayGuidedAction().task);
  await page.evaluate(() => { window.__routines = { Next: 'Stretch', Anytime: 'Bedtime' }; globalThis.getTodayRoutineAction = group => window.__routines[group] ? { task: window.__routines[group], title: window.__routines[group], button: 'Done', sub: '' } : null; });
  expect(await next()).toBe('Stretch'); await page.evaluate(() => startNextPlanItem()); await expect(page.locator('#toast')).toHaveText('Stretch. It is in your routines.'); expect(await page.evaluate(() => shownTimer().running)).toBe(false);
  await page.evaluate(() => startOrSwitchTask('Walk the dog')); await settled(page); await page.evaluate(() => startNextPlanItem()); expect(await page.evaluate(() => shownTimer().task)).toBe('Walk the dog'); await page.evaluate(() => stopAndLog()); await settled(page);
  await page.evaluate(() => { window.__routines = { Later: 'Skin care' }; }); expect(await next()).toBe('Skin care'); await page.evaluate(() => { window.__routines = {}; }); expect(await next()).toBe('Sleep');
});
test('a redraw of the list to review does not take back "Confirm log" between two presses; another line under the same name asks again', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { window.__logged = 0; window.__why = 'the other device was first';
    window.accountingReviewItems = () => [{ id: 'k1', kind: 'held', held: true, loggable: true, label: 'Stop', activity: 'Laundry', why: window.__why, span: [Date.now() - 600_000, Date.now() - 300_000], gaps: [] }];
    window.logAccountingKept = async () => { window.__logged++; }; renderAccountingReview(); });
  const list = page.locator('#accounting-review'), redraw = () => page.evaluate(() => renderTimeAckStatus());
  await button(list, 'Log this time').click(); await redraw(); await redraw();
  await expect(button(list, 'Archive')).toHaveCount(1); // only what was pressed
  await button(list, 'Confirm log').click(); await expect.poll(() => page.evaluate(() => window.__logged)).toBe(1);
  await expect(button(list, 'Log this time')).toHaveCount(1); // used: it asks again
  await button(list, 'Log this time').click(); await page.evaluate(() => { window.__why = 'the server refused it'; }); await redraw();
  await expect(button(list, 'Log this time')).toHaveCount(1); expect(await page.evaluate(() => window.__logged)).toBe(1);
});

// Review round 5.
const LOG = () => { void stageAccountingChange('retro-log', draft => { const ts = Date.now(), entry = { id: ts, ts, tsStart: ts - 1_200_000, blockIntervalMin: 20, date: toDateKey(new Date(ts)), activity: 'Lunch', energy: 'neutral', onPlan: true, retro: true }; entry.category = getBucket(entry); draft.entries.unshift(entry); }); };
const PRESSES = { timer: () => { void startOrSwitchTask('Walk the dog'); }, 'manual log': LOG, Focus: () => { enterFocusMode({ task: 'Deep work', workMinutes: 25, autoStart: true }); } };
for (const [name, press] of Object.entries(PRESSES)) test(`${name}: a refusal is said 2 seconds after the answer, also when the reading that follows is slow`, async ({ page }) => {
  await openApp(page); await page.evaluate(() => { localStorage.setItem('__refuse', '403'); localStorage.setItem('__slowRead', '4000');
    const look = () => { if (window.__answers && document.querySelector('#time-ack-status:not([hidden]) button')) window.__after = performance.now() - window.__answers[0].at; else setTimeout(look, 20); }; look(); });
  await page.evaluate(press); await page.waitForFunction(() => window.__after, null, { timeout: 15_000 });
  const after = await page.evaluate(() => window.__after); expect(after).toBeGreaterThan(1900); expect(after).toBeLessThan(2900);
});

const addRoutine = async (page, title, source, time) => { const dialog = page.locator('#routine-day-dialog'), form = page.locator('#daily-routine-form'); await page.evaluate(() => openRoutineDayDialog()); await button(dialog, 'Manage routines').click(); await button(page, 'Add routine').click();
    await form.locator('[name=title]').fill(title); await form.locator('[name=source]').selectOption(source); await form.locator('[name=mode]').selectOption(time ? 'exact' : 'anytime'); if (time) await form.locator('[name=time]').fill(time); await button(form, 'Save routine').click(); await expect(form).toBeHidden();
    await page.evaluate(() => { for (const open of document.querySelectorAll('dialog[open]')) open.close(); }); };
for (const [name, size] of [['PC', PC], ['phone', PHONE]]) test(`${name}: a workout routine that is left comes before Sleep, planned or as a routine, and its button opens the routines; it is not ticked or started`, async ({ page }) => {
  await openApp(page, size);
  const add = (...args) => addRoutine(page, ...args);
  const next = () => page.evaluate(() => { const action = todayGuidedAction(); return [action.task, action.button]; });
  await add('Gym', 'workout', '18:00'); await addItem(page, 'Sleep'); expect(await next()).toEqual(['Gym', 'Open routines']);
  await page.evaluate(() => startNextPlanItem()); await expect(page.locator('#toast')).toHaveText('Gym. It is in your routines.'); expect(await page.evaluate(() => shownTimer().running)).toBe(false);
  await page.reload(); await ready(page); expect(await next()).toEqual(['Gym', 'Open routines']); await shot(page, `${name}-workout-first`);
  await button(hero(page), 'Open routines').click(); await expect(page.locator('#routine-day-dialog')).toBeVisible(); await expect(page.locator('#routine-day-dialog')).toContainText('Gym'); await page.evaluate(() => document.getElementById('routine-day-dialog').close());
  expect(await page.evaluate(() => [focusModeOn, shownTimer().running])).toEqual([false, false]);
  await add('Bedtime', 'manual'); expect(await next()).toEqual(['Gym', 'Open routines']); await add('Stretch', 'manual', '20:00'); expect(await next()).toEqual(['Stretch', 'Done']); // what can be done here comes first
  await addItem(page, 'Write the report'); expect(await next()).toEqual(['Write the report', 'Start next']); // a workout never comes before a planned task
});

// Review round 6.
for (const [name, size] of [['PC', PC], ['phone', PHONE]]) test(`${name}: a routine button that stayed on the screen over midnight never ticks or starts what is first now`, async ({ page }) => {
  await openApp(page, size); await addRoutine(page, 'Gym', 'workout', '18:00'); await addRoutine(page, 'Bedtime', 'manual');
  const press = (root, label) => page.evaluate(([root, label]) => { const old = [...document.querySelectorAll(`${root} button`)].find(el => el.textContent.trim() === label); window.__old = old.cloneNode ? old : null; }, [root, label]);
  const ticked = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ta3-daily-routines')).some(key => Object.keys(JSON.parse(localStorage.getItem(key)).manual || {}).length > 0));
  const over = () => page.evaluate(() => { window.__skew += 86_400_000; window.__routineOnly = getTodayRoutineAction; const real = getTodayRoutineAction; globalThis.getTodayRoutineAction = (group, workouts) => workouts ? null : real(group); }); // the workout is for that one day only
  const dialog = page.locator('#routine-day-dialog');
  // "Open routines" in the card and in the tracking tools: the same words, and only ever the dialog.
  for (const root of ['#household-next', '#today-action-strip']) { expect(await page.evaluate(() => todayGuidedAction().button)).toBe('Open routines'); await press(root, 'Open routines'); await page.evaluate(() => { const real = todayGuidedAction; void real; window.__old.click(); }); await expect(dialog).toBeVisible(); await page.evaluate(() => document.getElementById('routine-day-dialog').close()); }
  await press('#household-next', 'Open routines'); await over(); await page.evaluate(() => window.__old.click()); await expect(dialog).toBeVisible(); await page.evaluate(() => document.getElementById('routine-day-dialog').close());
  expect(await ticked()).toBe(false); expect(await page.evaluate(() => [focusModeOn, shownTimer().running])).toEqual([false, false]);
  // "Done" of yesterday's routine does not tick today's.
  await page.evaluate(() => { HouseholdMyDay.refresh(); renderToday(); }); await expect(button(hero(page), 'Done')).toBeVisible(); await press('#household-next', 'Done'); await page.evaluate(() => { window.__skew += 86_400_000; window.__old.click(); });
  await expect(page.locator('#toast')).toHaveText('The routine changed. Please use the refreshed Up Next action.'); expect(await ticked()).toBe(false);
  await page.evaluate(() => { HouseholdMyDay.refresh(); renderToday(); }); await button(hero(page), 'Done').click(); await expect.poll(ticked).toBe(true); // the fresh button works
});

// Review round 7.
for (const [name, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${name}: the routine button in the tracking tools works at once: Done ticks it, and Start starts it`, async ({ page }) => {
    await openApp(page, size); await addRoutine(page, 'Stretch', 'manual');
    const strip = page.locator('#today-action-primary'), id = await page.evaluate(() => todayGuidedAction().instanceId);
    expect(await strip.getAttribute('data-routine')).toBe(id); await expect(strip).toHaveText('Done'); await strip.evaluate(el => el.click());
    await expect.poll(() => page.evaluate(() => todayGuidedAction().instanceId)).not.toBe(id); await expect(page.locator('#toast')).not.toHaveText(/The routine changed/);
    await addRoutine(page, 'Reading', 'focus'); await expect(strip).toHaveText(/Start/); await strip.evaluate(el => el.click());
    await expect.poll(() => page.evaluate(() => focusModeOn || shownTimer().running)).toBe(true); await expect(page.locator('#toast')).not.toHaveText(/The routine changed/);
  });
  test(`${name}: with a workout before Sleep, both Focus buttons open Focus, and start neither`, async ({ page }) => {
    await openApp(page, size); await addRoutine(page, 'Gym', 'workout', '18:00'); await addRoutine(page, 'Bedtime', 'manual');
    for (const press of [() => page.locator('#household-planning').getByRole('button', { name: 'Focus', exact: true }).evaluate(el => el.click()), () => page.locator('button[onclick="focusTodayAction()"]').first().evaluate(el => el.click())]) {
      await press(); await expect(page.locator('#focus-overlay')).toHaveClass(/open/); await expect(page.locator('#routine-day-dialog')).toBeHidden();
      expect(await page.evaluate(() => [pomodoroPhase, document.getElementById('focus-task-input').value, shownTimer().running])).toEqual(['idle', '', false]); await page.evaluate(() => confirmExitFocus());
      await expect(page.locator('#focus-overlay')).not.toHaveClass(/open/);
    }
  });
}
