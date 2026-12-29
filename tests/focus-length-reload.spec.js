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

// ── A learning run only borrows the Work length, so that length must never become the one of later rounds. ──
const closed = async (d, minutes) => { await d.page.goto('about:blank'); await d.page.goto(lab.url + 'style.css'); await advance(d.page, minutes); await reload(d); };
/** A task on today's plan, a learning one with a session of `run` minutes when that is given, started with the own lengths 45 and 9 in the form. */
async function startTask(d, run = null, { linked = true } = {}) {
  const { page } = d;
  await page.evaluate(([run, linked]) => { localStorage.setItem('ta3-pomo-auto', '1');
    const session = { id: 's-a', learningPlanId: 'plan', stepId: 'step-1', objectives: ['x'], prerequisites: [], tools: [], exercises: ['y'], verification: ['z'], recall: [], expectedOutcome: 'o',
      timebox: { learn: 10, do: run - 15, verify: 3, teach: 2 }, materials: [], ...(linked ? { planItemRef: { store: 'legacy', targetId: '2026-10-28', itemId: 'p-task' } } : {}) };
    if (run) localStorage.setItem(`ta3-learning-sessions-v1:${roomCode}`, JSON.stringify({ schemaVersion: 1, sessions: [session] })); }, [run, linked]);
  await reload(d); await page.waitForFunction(() => PlanAuthority.current() && globalThis.LearningUI);
  await page.evaluate(run => { const item = { ...createPlanItem(run ? 'Study' : 'Write report', '', 'task'), id: 'p-task', ...(run ? { activity: 'learn', learningSessionId: 's-a' } : {}) };
    PlanAuthority.addItem({ destination: PlanAuthority.current(), item }); refreshAuthoritativePlanSurfaces();
    document.getElementById('pomo-work-min').value = 45; document.getElementById('pomo-break-min').value = 9;
    if (run) LearningUI.startFocus(item.id); else enterFocusMode({ task: item.task, planItemId: item.id, autoStart: true }); }, run);
  await becomes(d, ['work', 0, run || 45]); await settle(page); await page.waitForTimeout(800); await settle(page);
}
/** The next two rounds: [length, length]. The run itself was logged once, with its own length. */
async function nextRounds(d, run) {
  const out = [];
  for (let i = 0; i < 2; i++) {
    await expect.poll(async () => (await timer(d))?.[0], { timeout: 20_000 }).toBe('work'); await settle(d.page); out.push((await timer(d))[2]);
    if (!i) { await advance(d.page, out[0]); await expect.poll(async () => (await timer(d))?.[0], { timeout: 20_000 }).toBe('break'); await settle(d.page); await advance(d.page, (await timer(d))[2]); }
  }
  expect((await logged(d))[0].slice(1)).toEqual([0, run]); return out;
}
/** From the running work part to the next round, with the reload (or the closed app) at `where`. `change` happens during the work part. */
async function through(d, run, where, change = null) {
  await advance(d.page, 3); if (change) { await d.page.evaluate(change); await settle(d.page); }
  if (where === 'work and break, closed') { await closed(d, run + 9 - 2); return; }
  if (where === 'work') await reload(d);
  await advance(d.page, run - 3); await becomes(d, ['break', run, 9]); await settle(d.page); await d.page.waitForTimeout(800);
  if (where === 'break, closed') { await closed(d, 10); return; }
  if (where === 'break') await reload(d);
  await advance(d.page, 9);
}
for (const where of ['work', 'break', 'break, closed', 'work and break, closed']) for (const kind of ['learning', 'ordinary'])
  test(`${kind === 'learning' ? 'a learning run of 30 minutes does not lend its length to later rounds' : 'the run of an ordinary planned task keeps its length for later rounds'}: reload in ${where}`, async ({ context }) => {
    const d = await device(context), run = kind === 'learning' ? 30 : 45; await startTask(d, kind === 'learning' ? 30 : null); await through(d, run, where);
    expect(await nextRounds(d, run)).toEqual(kind === 'learning' ? [25, 25] : [45, 45]);
  });

// The task was changed since the run began, so what it was then is not known any more: the form stays as the reload left it.
const CHANGES = {
  deleted: () => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => item.id === 'p-task' ? stampPlanItemMutation({ ...item, deleted: true }) : item)); },
  moved: () => { let day = PlanAuthority.current(); for (let i = 0; i < 3; i++) day = PlanAuthority.next(day); PlanAuthority.updateItem({ sourceTarget: PlanAuthority.current(), itemId: 'p-task', destination: day, changes: {}, stamp: stampPlanItemMutation }); },
  unlinked: () => { const day = PlanAuthority.current(); PlanAuthority.saveItems(day, PlanAuthority.rawItems(day).map(item => { if (item.id !== 'p-task') return item; const next = { ...item }; delete next.activity; delete next.learningSessionId; return stampPlanItemMutation(next); })); },
};
for (const [how, kind] of [['deleted', 'learning'], ['moved', 'learning'], ['unlinked', 'learning'], ['deleted', 'ordinary'], ['moved', 'ordinary']]) for (const linked of kind === 'learning' ? [true, false] : [true])
  test(`the ${kind} task is ${how} during its run${linked ? '' : ', and its session does not name it'}: after a reload the length of that run is not taken over`, async ({ context }) => {
    const d = await device(context), run = kind === 'learning' ? 30 : 45; await startTask(d, kind === 'learning' ? 30 : null, { linked }); await through(d, run, 'work', CHANGES[how]);
    expect(await nextRounds(d, run)).toEqual([25, 25]);
  });

for (const kind of ['learning', 'ordinary']) for (const phase of ['work', 'break']) test(`another device takes over the ${phase} of the ${kind} run and is reloaded: its next round has the length of its own form`, async ({ browser, context }) => {
  const d = await device(context), run = kind === 'learning' ? 90 : 45; await startTask(d, kind === 'learning' ? 90 : null);
  if (phase === 'break') { await advance(d.page, run); await becomes(d, ['break', run, 9]); await settle(d.page); }
  const other = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
  try {
    await other.addInitScript(now => { if (location.protocol === 'http:' && !localStorage.getItem('__first')) { localStorage.setItem('__first', '1'); localStorage.setItem('__now', String(now)); localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-pomo-auto', '1'); } }, T0 + (phase === 'break' ? run : 0) * MIN);
    const o = await device(other, { world: d.world, uid: d.uid, name: 'other-device' }); await expect.poll(() => o.page.evaluate(() => pomodoroPhase)).toBe(phase);
    await o.page.waitForFunction(() => !accountingHasPending()); await o.page.evaluate(() => { takeOverSyncedFocusTimer(); });
    await expect.poll(async () => (await d.world.read(`rooms/uid_${d.uid}/timer`)).ownerDeviceId, { timeout: 20_000 }).toBe('other-device'); await settle(o.page);
    await reload(o); expect(await fields(o.page)).toEqual([25, 5]);
    if (phase === 'work') { await advance(o.page, run); await becomes(o, ['break', run, 5]); await settle(o.page); await reload(o); await advance(o.page, 5); } else await advance(o.page, 9);
    expect(await nextRounds(o, run)).toEqual([25, 25]);
  } finally { await other.close(); }
});

test('the account is changed during a restored run: the other account does not get these lengths, and they are back with the first one', async ({ context }) => {
  const d = await device(context), { page } = d; await startTask(d); await advance(page, 3); await reload(d); expect(await fields(page)).toEqual([45, 9]);
  const account = uid => page.evaluate(uid => __authChanged(uid === __authUser.uid ? __authUser : uid && { uid, displayName: 'Local proof', email: 'proof@example.invalid', getIdToken: () => Promise.resolve('none') }), uid);
  await account(null); await page.waitForFunction(() => !accountingIdentity()); expect(await fields(page)).toEqual([25, 5]);
  await account('someone_else'); await page.waitForFunction(() => getChronaSenseRoomCode() === 'uid_someone_else'); expect(await fields(page)).toEqual([25, 5]);
  await account(d.uid); await page.waitForFunction(uid => getChronaSenseRoomCode() === `uid_${uid}` && pomodoroPhase === 'work', d.uid); await settle(page); expect(await fields(page)).toEqual([45, 9]);
  await advance(page, 42); await becomes(d, ['break', 45, 9]); await settle(page); await advance(page, 9); expect(await nextRounds(d, 45)).toEqual([45, 45]);
});
