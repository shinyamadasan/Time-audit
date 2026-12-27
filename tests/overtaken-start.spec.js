// TASK-128 (DECISIONS #85): a phone that could not send has ended its session and begun the next one, while another device ended (or changed)
// that same first session, or a Focus. The next session is never dropped: it goes on with its true start when nobody else has any of that
// time, else exactly what no other session covers is offered. The phone always takes new time. Real clicks for what the phone does, two
// devices, made-up data, the real database SDK and rules in the emulator.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { checkNow, serverSince, settle, waiting, WAY_BACK } from './full-storage-support.js';
import { act, back, button, closedUntil, cut, device, keepOn, lab, log, none, offered, openLab, peer, phone, reload, review, running, sent, start, stop, stopHere, takesNew, timer, to } from './overtaken-support.js';

const BEFORE = '27ab5f1e'; // TASK-127's approved head: what put devices into the states below
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(openLab);
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });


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
  await to(page, 60); await stop(page); await sent(page); const first = away ? [['Work', 0, 5], ['Lunch', 5, 15]] : [['Work', 0, 5], ['Break', 5, 15], ['Work', 15, 17], ['Work', 20, 22]]; // 20 to 22: worked here after the break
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
  // Round 2: what the end of a break, and a Focus round that began by itself, leave. Going forward also offers what that build cannot name.
  'the end of a break that is kept for review': { press: async d => { const { page } = d; await start(page, 'Work'); await sent(page); await to(page, 5); await act(page, () => { startBreak(90); }); await sent(page); await to(page, 10); await cut(d, 'offline'); await to(page, 20); await act(page, () => { endBreak(); }); },
    peer: [[15, () => { switchToTask('PC work'); }], [30, stopHere]], server: [['Work', 0, 5], ['Break', 5, 15], ['PC work', 15, 30]], left: [['Work', 30, 55]] },
  'the end of a break with work that goes on': { press: async d => LEFT['the end of a break that is kept for review'].press(d), peer: [[15, () => { endBreak(); }], [17, stopHere]], server: [['Work', 0, 5], ['Break', 5, 15], ['Work', 15, 17]], left: [], runs: ['Work', 20], once: true },
  // Round 3: what began by itself.
  'work after a break that ran out by itself, kept for review': { press: async d => { const { page } = d; await start(page, 'Work'); await sent(page); await to(page, 5); await act(page, () => { startBreak(10); }); await sent(page); await to(page, 8); await cut(d, 'offline');
      await to(page, 16); await expect.poll(async () => (await waiting(page)).stored, { timeout: 15_000 }).toEqual(['break-end']); await settle(page); },
    peer: [[12, () => { endBreak(); }], [13, stopHere]], server: [['Work', 0, 5], ['Break', 5, 12], ['Work', 12, 13]], left: [['Work', 16, 55]] },
  'a session that the app began by itself, kept for review': { press: async d => { const { page } = d; await start(page, 'Work'); await sent(page); await to(page, 15); await cut(d, 'offline'); await to(page, 20); await stop(page); await to(page, 25); expect(await act(page, () => _startTimer('Next', null, true))).toBe(true); },
    peer: [[17, stopHere]], server: [['Work', 0, 17]], left: [['Work', 17, 20], ['Next', 25, 55]] },
  'Focus rounds that are kept for review': { press: async d => { const { page } = d; await page.evaluate(() => localStorage.setItem('ta3-pomo-auto', '1')); await reload(d); await act(page, () => { enterFocusMode({ task: 'Deep reading', workMinutes: 25, autoStart: true }); }); await sent(page);
      await to(page, 10); await cut(d, 'offline'); for (const [minute, left] of [[25, 1], [30, 2]]) { await to(page, minute); await expect.poll(async () => (await waiting(page)).stored.length, { timeout: 15_000 }).toBe(left); await settle(page); } },
    peer: [[14, over], [16, leave]], at: 45, server: [['Deep reading', 0, 16]], left: [['Deep reading', 16, 25], ['Deep reading', 30, 45]] },
};
// A plain Stop pressed offline is kept right by that build, but My Day goes on showing the session until it is sent, as on every version before
// this one (review 128-6); with a check-in waiting in front of the Stop it does not. Both orders are forced here: `alone` stops before the check-in is due.
for (const [name, kind] of Object.entries(LEFT)) for (const [how, alone] of [['online'], ['offline'], ...(kind.runs && !kind.once ? [['offline', true]] : [])]) test(`the way back, opened ${how}, with ${name}${alone ? ', and no check-in in front of its Stop' : ''}`, async ({ context, browser }) => {
  test.setTimeout(150_000);
  const uid = `way_${Object.keys(LEFT).indexOf(name)}_${how}${alone ? '_alone' : ''}`; let d;
  if (kind.press) { d = await device(context, uid); await kind.press(d); } else if (kind.focus) { d = await device(context, uid); await focusHere(d, 'offline'); await to(d.page, 20); await exit(d.page); await to(d.page, 25); await start(d.page, 'Next'); } else d = await phone(context, uid, 'offline');
  const { page } = d; await peer(browser, d, kind.peer); await to(page, kind.at || (alone ? 50 : 55)); await back(d); await sent(page); expect((await offered(page)).sort()).toEqual([...kind.left].sort());
  lab.build = WAY_BACK; if (how === 'offline') await cut(d, 'offline'); await reload(d); await keepOn(page);
  expect(await page.evaluate(() => { let thrown = null; try { ordinaryProvisionalState(); } catch (error) { thrown = error.message; } return window._accountingLegacyLoadError || thrown; })).toBeNull();
  expect(await running(page)).toBe(!!kind.runs); const more = [];
  if (kind.runs) {
    const until = alone ? 54 : 60; await to(page, until); if (how === 'offline' && !alone) await act(page, () => { doPing(); });
    if (how === 'offline') expect((await waiting(page)).stored.filter(name => name === 'ping').length > 0).toBe(!alone);
    await stop(page); more.push([...kind.runs, until]);
  }
  await to(page, 65);
  if (alone) { // My Day has no "Start timer" there until the phone is online (as on live); the Start of a planned task calls this
    await expect(button(page, /^Start timer$/)).toHaveCount(0); expect(await act(page, () => _startTimer('Later'))).toBe(true); expect(await running(page)).toBe(true);
  }
  else await start(page, 'Later');
  await to(page, 70); await stop(page); more.push(['Later', 65, 70]);
  if (how === 'online') { await sent(page); expect(await serverSince(d.world, d.uid)).toEqual([...kind.server, ...more]); }
  lab.build = null; await back(d); await sent(page); expect((await offered(page)).sort()).toEqual([...kind.left].sort());
  for (let i = 0; i < 4 && (await offered(page)).length; i++) await log(page);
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
