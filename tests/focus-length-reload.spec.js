// TASK-142: after a reload the next Focus round and its break keep the lengths that were chosen. The form that holds them is back at 25 and 5
// then, and every next round is read from it. The real app files, database SDK and rules in the emulator; a simulated clock; made-up data only.
import { test, expect } from '@playwright/test';
import { MIN, T0, advance, settle, startHarness } from './full-storage-support.js';

const BUILD = process.env.FOCUS_LENGTH_BUILD || null; // another commit, to show what an older version does
const WORK = 50, BREAK = 10;
let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
test.describe.configure({ timeout: 120_000 });
test.beforeAll(async () => { lab = await startHarness(); lab.build = BUILD; });
test.afterAll(() => lab?.stop());

let seq = 0;
async function device(context, { world, uid, name = 'proof-device' } = {}) {
  const who = { uid: uid || `length_${++seq}` }; world ||= await lab.world(who.uid);
  await lab.prepare(context, world, who);
  if (name !== 'proof-device') await context.addInitScript(name => { if (location.protocol === 'http:') localStorage.setItem('ta3-device-id', name); }, name);
  const page = await context.newPage(); await lab.open(page, who); await settle(page);
  return { world, page, who, uid: who.uid };
}
const reload = async d => { await lab.open(d.page, d.who, { ready: !d.who.offline }); await settle(d.page); };
const fields = page => page.evaluate(() => [document.getElementById('pomo-work-min').value, document.getElementById('pomo-break-min').value].map(Number));
/** The timer on the server: phase, start in minutes from T0, length. */
const timer = async d => { const now = await d.world.read(`rooms/uid_${d.uid}/timer`); return now.running ? [now.focusPhase, (now.startedAt - T0) / MIN, now.intervalSecs / 60] : null; };
const becomes = (d, expected) => expect.poll(() => timer(d), { timeout: 20_000 }).toEqual(expected);
const logged = async d => Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`) || {}).filter(entry => !entry.deleted).map(entry => [entry.activity, (entry.tsStart - T0) / MIN, (entry.ts - T0) / MIN]).sort((a, b) => a[1] - b[1]);
/** Chooses the lengths on the Focus screen and presses Start there. */
async function start(d, { work = WORK, rest = BREAK, auto = true } = {}) {
  const { page } = d; await page.evaluate(() => enterFocusMode()); await expect(page.locator('#focus-task-input')).toBeFocused(); // the screen takes the cursor there after 0.3 s, also away from a field that is being filled
  if (work) await page.locator('#pomo-work-min').fill(String(work)); if (rest) await page.locator('#pomo-break-min').fill(String(rest));
  if (auto !== await page.evaluate(() => _pomodoroAutoStart)) await page.evaluate(() => togglePomodoroAutoStart()); // its button can be under the open list of the task field
  await page.locator('#focus-task-input').fill('Deep reading'); await page.locator('#focus-start-btn').click();
  await becomes(d, ['work', 0, work || 25]); await settle(page);
}

for (const where of ['Focus', 'the break', 'both']) test(`the automatic next round and its break keep the chosen lengths after a reload in ${where}`, async ({ context }) => {
  const d = await device(context); await start(d); await advance(d.page, 20);
  if (where !== 'the break') await reload(d);
  await advance(d.page, 30); await becomes(d, ['break', 50, BREAK]); await advance(d.page, 4);
  if (where !== 'Focus') await reload(d);
  await advance(d.page, 6); await becomes(d, ['work', 60, WORK]);
  await advance(d.page, WORK); await becomes(d, ['break', 110, BREAK]); await settle(d.page);
  expect(await logged(d)).toEqual([['Deep reading', 0, 50], ['Deep reading', 60, 110]]);
  // Again from the round that began by itself.
  await reload(d); await advance(d.page, BREAK); await becomes(d, ['work', 120, WORK]);
});

test('the break ended while the app was closed: the next round that starts by itself has the chosen lengths', async ({ context }) => {
  const d = await device(context); await start(d); await advance(d.page, 50); await becomes(d, ['break', 50, BREAK]); await settle(d.page);
  await d.page.goto('about:blank'); await d.page.goto(lab.url + 'style.css'); await advance(d.page, BREAK); await reload(d);
  await becomes(d, ['work', 60, WORK]); await advance(d.page, WORK); await becomes(d, ['break', 110, BREAK]);
});

test('the reload comes while the start still waits on this device: the lengths are those of that start', async ({ context }) => {
  const d = await device(context), { page } = d; await page.evaluate(() => { if (!_pomodoroAutoStart) togglePomodoroAutoStart(); });
  d.who.offline = true; await page.evaluate(() => { firebase.database().goOffline(); enterFocusMode(); }); await expect(page.locator('#focus-task-input')).toBeFocused();
  await page.locator('#pomo-work-min').fill(String(WORK)); await page.locator('#pomo-break-min').fill(String(BREAK));
  await page.locator('#focus-task-input').fill('Deep reading'); await page.locator('#focus-start-btn').click();
  await expect.poll(() => page.evaluate(() => accountingCoordinator().snapshot().queue.some(op => op.input.name === 'focus-start') || accountingCoordinator().captures(roomCode).some(item => item.captured.input.name === 'focus-start'))).toBe(true);
  await settle(page); await reload(d); expect(await fields(page)).toEqual([WORK, BREAK]);
  await advance(page, 50); await expect.poll(() => page.evaluate(() => _focusProducer?.frame.focus.pomodoroPhase)).toBe('break');
  await advance(page, BREAK); await expect.poll(() => page.evaluate(() => _focusProducer && [_focusProducer.frame.focus.pomodoroPhase, _focusProducer.frame.focus.pomodoroWorkMin, _focusProducer.frame.focus.pomodoroBreakMin])).toEqual(['work', WORK, BREAK]);
  d.who.offline = false; await reload(d); await page.evaluate(() => timeAckUserAction('check')); await becomes(d, ['work', 60, WORK]);
  expect(await logged(d)).toEqual([['Deep reading', 0, 50]]);
});

test('Skip break after a reload starts a round with the chosen lengths', async ({ context }) => {
  const d = await device(context); await start(d, { auto: false }); await advance(d.page, 50); await becomes(d, ['break', 50, BREAK]); await settle(d.page);
  await reload(d); await advance(d.page, 2); await d.page.getByRole('button', { name: 'Skip break' }).click();
  await becomes(d, ['work', 52, WORK]); await advance(d.page, WORK); await becomes(d, ['break', 102, BREAK]);
});

test('without an automatic round: "Start next session" after a reload has the chosen lengths, and a length changed there wins, also after another reload', async ({ context }) => {
  const d = await device(context), { page } = d; await start(d, { auto: false }); await advance(page, 50); await becomes(d, ['break', 50, BREAK]); await settle(page);
  await reload(d); await advance(page, BREAK); await becomes(d, null); await settle(page);
  const next = page.getByRole('button', { name: 'Start next session', exact: true }); await expect(next).toBeVisible(); expect(await fields(page)).toEqual([WORK, BREAK]);
  await page.locator('#pomo-work-min').fill('40'); await page.locator('#pomo-break-min').fill('8'); await next.click(); await becomes(d, ['work', 60, 40]); await settle(page);
  await page.locator('#pomo-autostart-btn').evaluate(button => button.click()); await reload(d);
  await advance(page, 40); await becomes(d, ['break', 100, 8]); await advance(page, 8); await becomes(d, ['work', 108, 40]);
});

test('nothing chosen, or no Focus running: the form keeps 25 and 5', async ({ context }) => {
  const d = await device(context); expect(await fields(d.page)).toEqual([25, 5]); await reload(d); expect(await fields(d.page)).toEqual([25, 5]);
  await start(d, { work: null, rest: null }); await reload(d); expect(await fields(d.page)).toEqual([25, 5]);
  await advance(d.page, 25); await becomes(d, ['break', 25, 5]); await advance(d.page, 5); await becomes(d, ['work', 30, 25]);
});

test('another device that only shows this Focus keeps its own form, and this device keeps the chosen lengths', async ({ browser, context }) => {
  const d = await device(context); await start(d); const other = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
  try {
    const o = await device(other, { world: d.world, uid: d.uid, name: 'other-device' });
    await expect.poll(() => o.page.evaluate(() => [pomodoroPhase, pomodoroWorkMin, timerOwnerDeviceId])).toEqual(['work', WORK, 'proof-device']);
    await reload(o); await expect.poll(() => o.page.evaluate(() => [pomodoroPhase, pomodoroWorkMin])).toEqual(['work', WORK]); expect(await fields(o.page)).toEqual([25, 5]);
    await reload(d); await advance(d.page, 50); await becomes(d, ['break', 50, BREAK]); await advance(o.page, 50); await reload(o); expect(await fields(o.page)).toEqual([25, 5]);
    await advance(d.page, BREAK); await becomes(d, ['work', 60, WORK]);
  } finally { await other.close(); }
});
