// TASK-128 (DECISIONS #85): a phone that could not send has ended its session and begun the next one, while another device ended (or changed)
// that same first session, or a Focus. The next session is never dropped: it goes on with its true start when nobody else has any of that
// time, else exactly what no other session covers is offered. The phone always takes new time. Real clicks for what the phone does, two
// devices, made-up data, the real database SDK and rules in the emulator.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, T0, advance, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, waiting, WAY_BACK, whenFree } from './full-storage-support.js';

const BEFORE = '27ab5f1e'; // TASK-127's approved head: what put devices into the states below
let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
async function device(context, uid, build = null) {
  const who = { uid }, world = await lab.world(uid, shortEntries(12)), page = await context.newPage(), errors = [], held = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await lab.prepare(context, world, who);
  const base = new URL(lab.emulator.base).port;
  // `silent`: the connection stands, so the app thinks it is online, but no request is ever answered.
  await context.route(url => url.port === base, async route => { if (who.silent) held.push(route); else await route.fallback(); });
  who.free = async () => { who.silent = false; for (const route of held.splice(0)) await route.abort().catch(() => {}); };
  lab.build = build; await lab.open(page, who); await settle(page);
  return { who, world, page, uid, how: 'online', errors };
}
const reload = async d => { await lab.open(d.page, d.who, { ready: d.how !== 'offline' }); await settle(d.page); };
async function cut(d, how) {
  d.how = how;
  if (how === 'full') return fillTo(d.page, 30_000);
  // The app gives up on a request after 60 s, and leaving Focus is shown only after two or three of those. Here that is 3 s each.
  if (how === 'silent') { d.who.silent = true; return d.page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (run, ms, ...rest) => real(run, ms === 60_000 ? 3_000 : ms, ...rest); }); }
  d.who.offline = true; await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
async function back(d, { reloads = true } = {}) {
  d.how = 'online'; d.who.offline = false; await d.who.free(); await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  if (reloads) await reload(d); else await d.page.evaluate(() => firebase.database().goOnline()); await checkNow(d.page);
}
const sent = page => expect.poll(() => page.evaluate(() => accountingHasPending()), { timeout: 20_000 }).toBe(false);
/** Another device of the same account does `actions` ([minute, press]), then closes. */
async function peer(browser, d, actions) {
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' }), at = T0 + actions[0][0] * MIN;
  await lab.prepare(other, d.world, { uid: d.uid });
  await other.addInitScript(at => { if (location.protocol === 'http:' && localStorage.getItem('ta3-device-id') === 'proof-device') { localStorage.setItem('ta3-device-id', 'second-device'); localStorage.setItem('__now', String(at)); } }, at);
  const page = await other.newPage(); page.on('dialog', dialog => dialog.accept().catch(() => {}));
  const build = lab.build; lab.build = null; await lab.open(page, { uid: d.uid }); await settle(page); lab.build = build;
  for (const [minute, press] of actions) { await page.evaluate(at => localStorage.setItem('__now', String(at)), T0 + minute * MIN); await whenFree(page, press); await sent(page); }
  await other.close();
  if (d.how === 'online') await settle(d.page);
}
const to = (page, minute) => page.evaluate(at => localStorage.setItem('__now', String(at)), T0 + minute * MIN);
/** The app is closed while the time passes; an open page would note the running session at the new time. */
const closedUntil = async (page, minute) => { await page.goto(lab.url + 'style.css'); await to(page, minute); };
const running = page => page.evaluate(() => { // the way-back build has no shownTimer()
  if (typeof shownTimer === 'function') return shownTimer().running;
  const view = ordinaryProvisionalState() || accountingWaitingBefore(); return view ? !!view.frame.running && !view.conflict : running;
});
const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const start = async (page, task) => {
  await button(page, /^Start timer$/).click();
  await page.locator('#hero-task-input').fill(task); await page.locator('#hero-task-input').press('Enter');
  await expect.poll(() => running(page), { timeout: 7_000 }).toBe(true); await settle(page);
};
/** The app asks about a session that ran while it was closed: "No, it was accidental" keeps it running. */
const keepOn = async page => { const no = page.getByRole('button', { name: /No, it was accidental/ }); if (await no.isVisible()) { await no.click(); await settle(page); } };
const stop = async page => { await keepOn(page); await button(page, /^Stop$/).click(); await expect.poll(() => running(page), { timeout: 7_000 }).toBe(false); await settle(page); };
const review = page => page.locator('#accounting-review');
/** What the list "to review" offers to log: [activity, start minute, end minute]. */
const offered = page => page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable)
  .flatMap(item => item.gaps.map((gap, i) => [item.names?.[i] || item.activity, ...gap.map(at => Math.round((at - T0) / 60_000))])), T0);
const timer = async d => { const now = await d.world.read(`rooms/uid_${d.uid}/timer`); return now.running ? [now.lastTask, (now.taskStartTime - T0) / MIN, now.ownerDeviceId] : null; };
const log = async page => { await keepOn(page); await review(page).getByRole('button', { name: 'Log this time' }).first().click(); await review(page).getByRole('button', { name: 'Confirm log' }).click(); await settle(page); };
const none = d => { expect(d.errors).toEqual([]); };
/** The device takes new time: a session from `minute` for 10 minutes, once on the server, also after a reload. */
async function takesNew(d, minute, name = 'Later') {
  await to(d.page, minute); await start(d.page, name); await to(d.page, minute + 10); await stop(d.page); await reload(d); await checkNow(d.page); await sent(d.page);
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[0] === name)).toEqual([[name, minute, minute + 10]]);
  expect(await d.page.evaluate(() => window._accountingLegacyLoadError || null)).toBeNull();
}
/** The phone: Work from 0, cut at 15, Stop at 20, Next from 25. */
async function phone(context, uid, how, { reloads = true, build = null } = {}) {
  const d = await device(context, uid, build), { page } = d;
  await start(page, 'Work'); await sent(page); await to(page, 15); await cut(d, how); if (reloads) await reload(d);
  await to(page, 20); await stop(page); if (reloads) await reload(d);
  await to(page, 25); await start(page, 'Next'); if (reloads) await reload(d);
  return d;
}
const stopHere = () => { stopAndLog(); };

// 1. Nobody else has any of Next's time: it goes on.
for (const how of ['offline', 'full', 'silent']) for (const reloads of [false, true]) test(`${how}: the PC ended the first session before the phone did: the next one goes on with its true start${reloads ? ', with reloads in between' : ''}`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await phone(context, `on_${how}_${reloads}`, how, { reloads }), { page } = d;
  await peer(browser, d, [[17, stopHere]]);
  await to(page, 55); await back(d, { reloads }); await sent(page);
  expect(await timer(d)).toEqual(['Next', 25, 'proof-device']); expect(await running(page)).toBe(true);
  expect(await offered(page)).toEqual([['Work', 17, 20]]); // what the phone's own Stop has beyond the PC's
  await reload(d); expect(await running(page)).toBe(true);
  await to(page, 60); await stop(page); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 17], ['Next', 25, 60]]);
  await log(page); expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 17], ['Work', 17, 20], ['Next', 25, 60]]); expect(await offered(page)).toEqual([]);
  await takesNew(d, 70); none(d);
});
test('offline: "I closed it" on the question after the reload logs the next session up to when it was last seen, once', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await phone(context, 'on_closed', 'offline', { reloads: false }), { page } = d;
  await to(page, 40); await page.evaluate(() => observeOrdinaryProvisional()); await settle(page);
  await closedUntil(page, 55); await peer(browser, d, [[17, stopHere]]); await back(d); await sent(page);
  await page.getByRole('button', { name: /Yes, I closed it intentionally/ }).click(); await settle(page); await sent(page);
  expect(await timer(d)).toBeNull(); expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 17], ['Next', 25, 40]]);
  await takesNew(d, 70); none(d);
});

// The first thing was an Away or a break, and the other device ended it: this device still has it as on when the Start goes on.
for (const how of ['offline', 'full']) for (const kind of ['Away', 'break']) test(`${how}: the PC ended the same ${kind} before the phone did: the next session goes on with its true start, and its Stop arrives`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, `on_${kind}_${how}`), { page } = d, away = kind === 'Away';
  await start(page, 'Work'); await sent(page); await to(page, 5); await act(page, away ? () => { startAway('Lunch'); } : () => { startBreak(90); }); await sent(page); await to(page, 10); await cut(d, how);
  await to(page, 20); await act(page, away ? () => { toggleAway(); } : () => { endBreak(); }); if (!away) { await to(page, 22); await stop(page); }
  await to(page, 25); await start(page, 'Next');
  await peer(browser, d, away ? [[15, () => { toggleAway(); }]] : [[15, () => { endBreak(); }], [17, stopHere]]);
  await to(page, 55); await back(d); await sent(page); await keepOn(page);
  expect(await timer(d)).toEqual(['Next', 25, 'proof-device']); expect(await running(page)).toBe(true);
  expect(await page.evaluate(() => [awayActive, breakActive])).toEqual([false, false]);
  await to(page, 60); await stop(page); await sent(page); const first = away ? [['Work', 0, 5], ['Lunch', 5, 15]] : [['Work', 0, 5], ['Break', 5, 15], ['Work', 15, 17]];
  expect(await serverSince(d.world, d.uid)).toEqual([...first, ['Next', 25, 60]]); await takesNew(d, 70); none(d);
});

// 2. Somebody else has part of it: not running any more, and exactly the rest is offered.
const take = () => takeOverActiveTimer(); // what the other device must press before it may change a session that is not its own
const PC = {
  'stopped it later': { does: [[35, stopHere]], server: [['Work', 0, 35]], left: [['Next', 35, 55]] },
  'switched to another task and stopped': { does: [[35, take], [35, () => { startOrSwitchTask('PC work'); }], [45, stopHere]], server: [['Work', 0, 35], ['PC work', 35, 45]], left: [['Next', 45, 55]] },
  'switched to another task that still runs': { does: [[35, take], [35, () => { startOrSwitchTask('PC work'); }]], server: [['Work', 0, 35]], left: [], runs: 'PC work' },
  'started an Away that is still on': { does: [[35, take], [35, () => { startAway('Lunch'); }]], server: [['Work', 0, 35]], left: [], ends: [() => { toggleAway(); }, 'Lunch'] },
  'started a break that is still on': { does: [[35, take], [35, () => { startBreak(60); }]], server: [['Work', 0, 35]], left: [], ends: [() => { endBreak(); }, 'Break'] },
  'started a Focus that still runs': { does: [[35, take], [35, () => { enterFocusMode({ task: 'PC focus', workMinutes: 60, autoStart: true }); }]], server: [['Work', 0, 35]], left: [], ends: [() => { confirmExitFocus(); }, 'PC focus'] },
};
for (const how of ['offline', 'full', 'silent']) for (const [name, pc] of Object.entries(PC).slice(0, how === 'silent' ? 1 : undefined)) test(`${how}: the PC ${name}: only what nobody else has of the next session is offered, once`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await phone(context, `part_${how}_${Object.keys(PC).indexOf(name)}`, how), { page } = d;
  await peer(browser, d, pc.does); await to(page, 55); await back(d, { reloads: how !== 'silent' }); await sent(page); // silent: answered again without a reload
  await expect.poll(() => offered(page), { timeout: 10_000 }).toEqual(pc.left);
  expect(await serverSince(d.world, d.uid)).toEqual(pc.server);
  await expect(review(page)).toContainText('Next'); await expect(review(page)).not.toContainText('time not known');
  if (pc.ends) { // over on the PC at 50: the rest is offered now, and no minute of the PC's twice
    await peer(browser, d, [[50, pc.ends[0]], ...(pc.ends[1] === 'Break' ? [[50, stopHere]] : [])]);
    await reload(d); await expect.poll(() => offered(page), { timeout: 10_000 }).toEqual([['Next', 50, 55]]);
    await log(page); expect((await serverSince(d.world, d.uid)).filter(entry => entry[1] < entry[2])).toEqual([...pc.server, [pc.ends[1], 35, 50], ['Next', 50, 55]]);
  } else if (pc.left.length) { await log(page); expect(await serverSince(d.world, d.uid)).toEqual([...pc.server, ...pc.left]); }
  if (pc.runs) { await to(page, 60); await button(page, /^Stop$/).click(); await settle(page); await sent(page); }
  expect(await offered(page)).toEqual([]);
  await takesNew(d, 70); none(d);
});

// 3. Already stopped on the phone, and several sessions waiting.
test('offline: the next session is already stopped too: it arrives by itself, or its rest is offered on its Stop alone', async ({ context, browser }) => {
  test.setTimeout(150_000);
  for (const [n, minute, server, left] of [[0, 17, [['Work', 0, 17], ['Next', 25, 40]], [['Work', 17, 20]]], [1, 30, [['Work', 0, 30]], [['Next', 30, 40]]]]) {
    const fresh = n ? await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' }) : context;
    const d = await phone(fresh, `stopped_${n}`, 'offline'), { page } = d; await to(page, 40); await stop(page);
    await peer(browser, d, [[minute, stopHere]]); await to(page, 55); await back(d); await sent(page);
    expect(await serverSince(d.world, d.uid)).toEqual(server); expect(await offered(page)).toEqual(left);
    await takesNew(d, 70); none(d); if (n) await fresh.close();
  }
});
for (const how of ['offline', 'full']) test(`${how}: three sessions wait and the last still runs: each is there once, the last goes on`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await phone(context, `several_${how}`, how), { page } = d;
  await to(page, 35); await stop(page); await to(page, 40); await start(page, 'Third'); await to(page, 45); await stop(page); await to(page, 50); await start(page, 'Fourth');
  await peer(browser, d, [[30, stopHere]]); await to(page, 60); await back(d); await sent(page);
  expect(await timer(d)).toEqual(['Fourth', 50, 'proof-device']);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 30], ['Third', 40, 45]]); expect(await offered(page)).toEqual([['Next', 30, 35]]);
  await log(page); await to(page, 65); await stop(page); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 30], ['Next', 30, 35], ['Third', 40, 45], ['Fourth', 50, 65]]);
  await takesNew(d, 70); none(d);
});
test('offline: the next session was begun by a switch, and still runs: both what is left of the first and the next one are offered, together', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'switch'), { page } = d; await start(page, 'Work'); await sent(page); await to(page, 15); await cut(d, 'offline');
  await to(page, 20); await act(page, () => { switchToTask('Next'); });
  await peer(browser, d, [[17, stopHere]]); await to(page, 55); await back(d); await sent(page);
  expect(await offered(page)).toEqual([['Work', 17, 20], ['Next', 20, 55]]);
  await log(page); expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 17], ['Work', 17, 20], ['Next', 20, 55]]); expect(await offered(page)).toEqual([]);
  await takesNew(d, 70); none(d);
});
test('offline: the app was closed for more than four hours: the time is offered up to when it was last seen running, and the line says so', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await phone(context, 'long', 'offline', { reloads: false }), { page } = d;
  await to(page, 45); await page.evaluate(() => observeOrdinaryProvisional()); await settle(page);
  await closedUntil(page, 25 + 5 * 60); await peer(browser, d, [[30, stopHere]]); await back(d); await sent(page);
  expect(await offered(page)).toEqual([['Next', 30, 45]]); await expect(review(page)).toContainText('last seen');
  await takesNew(d, 340); none(d);
});

// 4. Focus.
const focusHere = async (d, how) => {
  const { page } = d; await act(page, () => { enterFocusMode({ task: 'Deep reading', workMinutes: 90, autoStart: true }); }); await sent(page); await to(page, 10); await cut(d, how); if (how === 'offline') await reload(d);
};
const exit = page => act(page, () => { confirmExitFocus(); });
const over = () => { takeOverSyncedFocusTimer(); }, leave = () => { confirmExitFocus(); };
for (const how of ['offline', 'full', 'silent']) for (const running of how === 'silent' ? [true] : [true, false]) test(`${how}: another device took the Focus over and ended it; the next session here ${running ? 'still runs' : 'is stopped'}: it is offered, and the phone takes new time`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, `focus_${how}_${running}`), { page } = d; await focusHere(d, how);
  await to(page, 20); await exit(page); await to(page, 25); await start(page, 'Next'); if (!running) { await to(page, 50); await stop(page); }
  await peer(browser, d, [[30, over], [35, leave]]); await to(page, 55); await back(d, { reloads: how !== 'silent' }); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Deep reading', 0, 35]]);
  await expect.poll(() => offered(page)).toEqual([['Next', 35, running ? 55 : 50]]);
  await log(page); await takesNew(d, 70); none(d);
  expect((await serverSince(d.world, d.uid)).slice(0, 2)).toEqual([['Deep reading', 0, 35], ['Next', 35, running ? 55 : 50]]);
});
test('offline: the other device ended the Focus before this one did: the next session goes on, and the rest of the Focus is offered', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'focus_on'), { page } = d; await focusHere(d, 'offline');
  await to(page, 20); await exit(page); await to(page, 25); await start(page, 'Next');
  await peer(browser, d, [[14, over], [16, leave]]); await to(page, 55); await back(d); await sent(page);
  expect(await timer(d)).toEqual(['Next', 25, 'proof-device']); expect(await offered(page)).toEqual([['Deep reading', 16, 20]]);
  await to(page, 60); await stop(page); await log(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Deep reading', 0, 16], ['Deep reading', 16, 20], ['Next', 25, 60]]); await takesNew(d, 70); none(d);
});
test('offline: the other device took the Focus over and it still runs there: nothing is doubled, nothing blocks, and what it does not cover is offered later', async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'focus_runs'), { page } = d; await focusHere(d, 'offline');
  await to(page, 20); await exit(page); await to(page, 25); await start(page, 'Next');
  await peer(browser, d, [[30, over]]); await to(page, 55); await back(d); await sent(page);
  expect(await offered(page)).toEqual([]); await expect(review(page)).toContainText('Next');
  await peer(browser, d, [[45, leave]]); await reload(d); await expect.poll(() => offered(page)).toEqual([['Next', 45, 55]]);
  expect(await serverSince(d.world, d.uid)).toEqual([['Deep reading', 0, 45]]); await takesNew(d, 70); none(d);
});
test('offline: a Focus round that ran out here by itself, taken over and ended elsewhere, blocks nothing', async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'focus_round'), { page } = d; await act(page, () => { enterFocusMode({ task: 'Deep reading', workMinutes: 25, autoStart: true }); }); await sent(page);
  await to(page, 10); await cut(d, 'offline'); await to(page, 26); await page.waitForTimeout(2_500); await settle(page); expect((await waiting(page)).stored).toEqual(['focus-end-work']);
  await peer(browser, d, [[14, over], [16, leave]]); await to(page, 27); await exit(page);
  await to(page, 30); await start(page, 'Next'); await to(page, 55); await back(d); await sent(page);
  expect(await timer(d)).toEqual(['Next', 30, 'proof-device']); expect(await offered(page)).toEqual([['Deep reading', 16, 25]]);
  await to(page, 60); await stop(page); await takesNew(d, 70); none(d);
});

// 5. Devices the version before this one left stuck.
test('a phone where the running session was dropped offers it after the update', async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await phone(context, 'stuck_start', 'offline', { build: BEFORE }), { page } = d;
  await peer(browser, d, [[35, stopHere]]); await to(page, 55); await back(d); expect(await offered(page)).toEqual([]);
  lab.build = null; await to(page, 65); await reload(d); await checkNow(page); expect(await offered(page)).toEqual([['Next', 35, 55]]);
  await log(page); expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 35], ['Next', 35, 55]]); await takesNew(d, 70); none(d);
});
for (const pressed of [false, true]) test(`a phone blocked by a Focus that ended elsewhere gets free with the update${pressed ? ', also after "Keep server version" was pressed' : ''}`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await device(context, `stuck_focus_${pressed}`, BEFORE), { page } = d; await focusHere(d, 'offline');
  await to(page, 20); await exit(page); await to(page, 25); await start(page, 'Next');
  await peer(browser, d, [[30, over], [35, leave]]); await to(page, 55); await back(d);
  if (pressed) { await page.evaluate(() => timeAckUserAction('keep-server')); await settle(page); }
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue[0].phase)).toBe(pressed ? 'cancelling' : 'conflict');
  lab.build = null; await to(page, 60); await back(d); await sent(page);
  expect(await offered(page)).toEqual([['Next', 35, 60]]); expect(await serverSince(d.world, d.uid)).toEqual([['Deep reading', 0, 35]]);
  await log(page); await takesNew(d, 70); none(d);
});

// 6. The way back (the build of way-back-task-128, else -127): it reads what this version left, takes new time, doubles nothing, and going
// forward again loses nothing. `left`: what is offered there and after going forward; `runs`: what runs there.
const LEFT = {
  'the next session that goes on': { peer: [[17, stopHere]], server: [['Work', 0, 17]], left: [['Work', 17, 20]], runs: ['Next', 25] },
  'the next session that is kept for review': { peer: [[35, stopHere]], server: [['Work', 0, 35]], left: [['Next', 35, 55]] },
  'a Focus and the next session that are kept for review': { focus: true, peer: [[14, over], [16, leave], [35, () => { startOrSwitchTask('PC work'); }], [40, stopHere]], server: [['Deep reading', 0, 16], ['PC work', 35, 40]],
    left: [['Deep reading', 16, 20], ['Next', 25, 35], ['Next', 40, 55]] },
};
for (const [name, kind] of Object.entries(LEFT)) for (const how of ['online', 'offline']) test(`the way back, opened ${how}, with ${name}`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const uid = `way_${Object.keys(LEFT).indexOf(name)}_${how}`; let d;
  if (kind.focus) { d = await device(context, uid); await focusHere(d, 'offline'); await to(d.page, 20); await exit(d.page); await to(d.page, 25); await start(d.page, 'Next'); } else d = await phone(context, uid, 'offline');
  const { page } = d; await peer(browser, d, kind.peer); await to(page, 55); await back(d); await sent(page); expect((await offered(page)).sort()).toEqual([...kind.left].sort());
  lab.build = WAY_BACK; if (how === 'offline') await cut(d, 'offline'); await reload(d); await keepOn(page);
  expect(await page.evaluate(() => { let thrown = null; try { ordinaryProvisionalState(); } catch (error) { thrown = error.message; } return window._accountingLegacyLoadError || thrown; })).toBeNull();
  expect(await running(page)).toBe(!!kind.runs); const more = [];
  if (kind.runs) { await to(page, 60); await stop(page); more.push([...kind.runs, 60]); }
  await to(page, 65); await start(page, 'Later'); await to(page, 70); await stop(page); more.push(['Later', 65, 70]);
  if (how === 'online') { await sent(page); expect(await serverSince(d.world, d.uid)).toEqual([...kind.server, ...more]); }
  lab.build = null; await back(d); await sent(page); expect((await offered(page)).sort()).toEqual([...kind.left].sort());
  for (let rows = new Set(kind.left.map(([task]) => task)).size; rows; rows--) await log(page);
  expect(await offered(page)).toEqual([]); const all = [...kind.server, ...kind.left, ...more].sort((a, b) => a[1] - b[1]);
  expect((await serverSince(d.world, d.uid)).sort((a, b) => a[1] - b[1])).toEqual(all); await takesNew(d, 80, 'Newer'); none(d);
});
test('the way back with a session that this version had not sent yet: it drops it as before, and going forward again offers it', async ({ context, browser }) => {
  test.setTimeout(150_000);
  const d = await phone(context, 'way_waits', 'offline'), { page } = d; await peer(browser, d, [[35, stopHere]]); await to(page, 55);
  lab.build = WAY_BACK; await back(d); await to(page, 60); await start(page, 'Later'); await to(page, 65); await stop(page); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 35], ['Later', 60, 65]]);
  lab.build = null; await back(d); await sent(page); expect(await offered(page)).toEqual([['Next', 35, 55]]);
  await log(page); expect(await serverSince(d.world, d.uid)).toEqual([['Work', 0, 35], ['Next', 35, 55], ['Later', 60, 65]]); none(d);
});
