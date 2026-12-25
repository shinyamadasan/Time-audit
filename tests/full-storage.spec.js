// TASK-120: a device whose storage is full never loses a press, and says plainly what waits on it.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { advance, checkNow, fillTo, presses, serverSessions, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

let lab;
test.use({ serviceWorkers: 'block' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());

async function device(context, uid, entries = shortEntries(20)) {
  const who = { uid }, world = await lab.world(uid, entries), page = await context.newPage();
  page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.prepare(context, world, who);
  await lab.open(page, who); await settle(page);
  return { who, world, page, uid };
}
const reload = async d => { await lab.open(d.page, d.who); await settle(d.page); };

test('an almost full device keeps every press through a reload, and sends each session once when there is room', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'edge');
  await fillTo(d.page, 30_000);
  const sessions = [], pressed = [];
  const press = async (kind, name) => {
    pressed.push([kind, await d.page.evaluate(() => Date.now())]);
    await d.page.evaluate(([kind, name]) => { kind === 'start' ? _startTimer(name) : stopAndLog(); }, [kind, name]);
    await settle(d.page); await reload(d);
    expect(await presses(d.page), `after press ${pressed.length}`).toEqual(pressed);
    return pressed.at(-1)[1];
  };
  for (let i = 1; i <= 3; i++) {
    const start = await press('start', `Session ${i}`); await advance(d.page, 25);
    sessions.push([`Session ${i}`, start, await press('stop')]); await advance(d.page, 5);
  }
  expect((await waiting(d.page)).stored.length).toBeGreaterThan(0);
  await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  await checkNow(d.page);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await serverSessions(d.world, d.uid)).toEqual(sessions);
  expect(await d.world.read(`rooms/uid_${d.uid}/timer/running`)).toBe(false);
});

const act = async (page, action, arg) => { await page.evaluate(action, arg); await settle(page); };
const roomAgain = async d => { await d.page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(d.page); expect(await waiting(d.page)).toEqual({ stored: [], page: [] }); };
/** A confirmed session that started 20 minutes ago, on a device that then became almost full. */
async function fullWhileTracking(context, uid) {
  const d = await device(context, uid);
  await act(d.page, () => { _startTimer('Session 1'); }); await advance(d.page, 20); await fillTo(d.page, 30_000);
  return d;
}

test('Focus that runs when the device becomes full: the end of the work and of the break are kept through reloads and arrive once', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_focus');
  await act(d.page, () => { enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }); });
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  await fillTo(d.page, 30_000);
  await advance(d.page, 26); await reload(d);
  await expect.poll(async () => (await waiting(d.page)).stored).toEqual(['focus-end-work']);
  await advance(d.page, 6); await reload(d);
  await expect.poll(async () => (await waiting(d.page)).stored).toEqual(['focus-end-work', 'focus-end-break']);
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Focus session', 0, 25]]);
});

/** Everything of the running time, the entries and the screen that an action could change. */
const shown = page => page.evaluate(() => { const { serverTimer, physicalEntries, remaining, ...frame } = captureAccountingFrame();
  const visible = id => !!document.getElementById(id)?.checkVisibility();
  return { frame, overlay: document.getElementById('focus-overlay').classList.contains('open'), breakRow: visible('break-active-row'), hero: document.getElementById('hero-task-name').textContent,
    interval: [settings.intervalMin, document.getElementById('interval-input').value], undo: lastUndoAction }; });
const toast = page => page.locator('#toast');
const REFUSED = [
  ['Break', () => startBreak(30), "Storage is full, so a break can't be saved. Your session is still running. Start and Stop still work."],
  ['Away', () => startAway('Lunch'), "so Away can't be saved. Your session is still running. Start and Stop still work."],
  ['Switch', () => switchToTask('Other work'), "so the switch can't be saved. Your session is still running."],
  ['Start on another task', () => _startTimer('Other work'), "so the switch can't be saved. Your session is still running."],
  ['Switch in the check-in', () => switchTaskMidBlock(), "so the switch can't be saved."],
  ['Focus', () => enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }), "so a Focus session can't be saved. Your session is still running."],
  ['Sprint', () => startSprint(), "so the sprint can't be saved."],
  ['Undo', () => undoLastAction(), "so Undo can't be saved. Your session is still running."],
  ['delete', () => deleteEntry(entries[3].id), 'so nothing can be deleted.'],
  ['clear', () => clearAll(), 'so nothing can be deleted.']
];
/** One confirmed session (0 to 20), a second that runs since 30, then an almost full device at 40. */
async function secondSessionOnFull(context, uid) {
  const d = await device(context, uid);
  await act(d.page, () => { _startTimer('Session 1'); }); await advance(d.page, 20); await act(d.page, () => { stopAndLog(); }); await advance(d.page, 10);
  await act(d.page, () => { _startTimer('Session 2'); }); await advance(d.page, 10); await fillTo(d.page, 30_000);
  return d;
}

test('on a full device a new action that would block later presses is refused in words before it is kept; Start and Stop go on', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await secondSessionOnFull(context, 'edge_refuse');
  const before = await shown(d.page), server = JSON.stringify(await d.world.read(`rooms/uid_${d.uid}`));
  for (const [name, press, words] of REFUSED) {
    expect(await d.page.evaluate(press), name).toBeFalsy();
    await expect(toast(d.page), name).toContainText(words); await expect(toast(d.page), name).toHaveClass(/show/);
    expect(await shown(d.page), name).toEqual(before);
    expect(await waiting(d.page), name).toEqual({ stored: [], page: [] });
  }
  expect(JSON.stringify(await d.world.read(`rooms/uid_${d.uid}`))).toBe(server);
  await act(d.page, () => { stopAndLog(); }); await advance(d.page, 5);
  // With a Stop waiting the answer is the same, and it is still not kept.
  expect(await d.page.evaluate(() => enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }))).toBeFalsy();
  await expect(toast(d.page)).toContainText("so a Focus session can't be saved. Nothing was changed. Start and Stop on My Day still work.");
  expect(await d.page.evaluate(() => document.getElementById('focus-overlay').classList.contains('open'))).toBe(false);
  await act(d.page, () => { _startTimer('Session 3'); }); await advance(d.page, 10);
  expect(await d.page.evaluate(() => startBreak(30))).toBe(false);
  await expect(toast(d.page)).toContainText("a break can't be saved. Your session is still running. Start and Stop still work.");
  await reload(d); await act(d.page, () => { stopAndLog(); }); await advance(d.page, 5);
  await act(d.page, () => { _startTimer('Session 4'); }); await advance(d.page, 10); await act(d.page, () => { stopAndLog(); }); await reload(d);
  expect(await waiting(d.page)).toEqual({ stored: ['stop-and-log', 'start-timer', 'stop-and-log', 'start-timer', 'stop-and-log'], page: [] });
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 30, 40], ['Session 3', 45, 55], ['Session 4', 60, 70]]);
  // Nothing runs and nothing waits: the Focus screen does not open either, as if a session had begun.
  await fillTo(d.page, 30_000);
  expect(await d.page.evaluate(() => enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }))).toBeFalsy();
  await expect(toast(d.page)).toContainText("so a Focus session can't be saved. Nothing was changed.");
  expect(await d.page.evaluate(() => [document.getElementById('focus-overlay').classList.contains('open'), pomodoroPhase])).toEqual([false, 'idle']);
  await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  // Room again: the same action is taken.
  await advance(d.page, 5); await act(d.page, () => { startAway('Lunch'); });
  await expect.poll(async () => (await d.world.read(`rooms/uid_${d.uid}/awayState`))?.active).toBe(true);
});

test('an edit refused on a full device stays open with what was typed, and is saved when there is room', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await secondSessionOnFull(context, 'edge_edit');
  await d.page.evaluate(() => openEditEntry(entries.find(entry => entry.activity === 'Session 1').id));
  await d.page.locator('#retro-activity').fill('Session 1 with a longer name'); await d.page.locator('#retro-project').fill('Report');
  await act(d.page, () => { saveRetroEntry(); });
  await expect(toast(d.page)).toContainText("Storage is full, so this edit can't be saved. What you typed is still here. Start and Stop still work.");
  await expect(d.page.locator('#retro-activity')).toBeVisible();
  await expect(d.page.locator('#retro-activity')).toHaveValue('Session 1 with a longer name'); await expect(d.page.locator('#retro-project')).toHaveValue('Report');
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20]]);
  await d.page.evaluate(() => localStorage.removeItem('zz-filler')); await act(d.page, () => { saveRetroEntry(); });
  await expect.poll(async () => await serverSince(d.world, d.uid)).toEqual([['Session 1 with a longer name', 0, 20]]);
  await act(d.page, () => { stopAndLog(); });
  await expect.poll(async () => await serverSince(d.world, d.uid)).toEqual([['Session 1 with a longer name', 0, 20], ['Session 2', 30, 40]]);
});

test('what ends or records time already spent is never refused: Away and Break end, a log by hand, Start during Away', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'edge_ends');
  const kinds = [
    ['end of Away', () => startAway('Lunch'), () => toggleAway(), 'end-away', ['Lunch', 0, 10]],
    ['end of a break', async () => { await _startTimer('Session 1'); await startBreak(30); }, () => endBreak(), 'break-end', ['Break', 20, 30]],
    ['Start during Away', async () => { await stopAndLog(); await startAway('Walk'); }, () => _startTimer('Session 2'), 'switch-task', ['Walk', 40, 50]],
    ['a log by hand', () => stopAndLog(), () => logCommonActivity('Reading', 'shallow', 5), 'common-log', ['Reading', 65, 70]]
  ];
  for (const [name, before, press, kept, entry] of kinds) {
    await act(d.page, before); await advance(d.page, 10); await fillTo(d.page, 30_000); await act(d.page, press);
    expect(await waiting(d.page), name).toEqual({ stored: [kept], page: [] });
    // Review round 3 (120-11): it no longer stops the next Start or Stop. The words say so, and it is true (full-storage-ends.spec.js
    // starts, stops and sends the next task after each of them).
    await d.page.evaluate(() => { startBreak(5); });
    await expect(toast(d.page), name).toContainText("so a break can't be saved."); await expect(toast(d.page), name).toContainText('Start and Stop still work.');
    await expect(toast(d.page), name).not.toContainText(/New changes are not possible|Away is still on|break is still running/);
    expect(await d.page.evaluate(() => ordinaryCaptureAllowed()), name).toBe(true);
    await reload(d); expect(await waiting(d.page), name).toEqual({ stored: [kept], page: [] });
    await roomAgain(d); await advance(d.page, 10);
    expect(await serverSince(d.world, d.uid), name).toContainEqual(entry);
  }
});

test('a break that waited offline before the device became full still stops new changes, and the message says so', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_waited');
  await act(d.page, () => { _startTimer('Session 1'); }); await advance(d.page, 20);
  d.who.offline = true; await d.page.evaluate(() => firebase.database().goOffline());
  await act(d.page, () => { startBreak(30); }); await fillTo(d.page, 30_000);
  expect((await waiting(d.page)).stored).toEqual(['start-break']);
  await d.page.evaluate(() => { stopAndLog(); });
  await expect(toast(d.page)).toContainText('until there is room', { timeout: 8_000 });
  await d.page.evaluate(() => { switchToTask('Other'); });
  await expect(toast(d.page)).toContainText("Storage is full, so the switch can't be saved.");
  await expect(toast(d.page)).toContainText('New changes are not possible until there is room.');
  d.who.offline = false; await reload(d); await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20]]);
});

test('offline and in a second tab the answer is the same, and the other account is not affected', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await secondSessionOnFull(context, 'edge_sides'), other = await context.newPage();
  other.on('dialog', dialog => dialog.accept().catch(() => {})); await lab.open(other, d.who); await settle(other); await fillTo(d.page, 30_000);
  const refused = async page => { expect(await page.evaluate(() => startBreak(5))).toBe(false);
    await expect(toast(page)).toContainText("a break can't be saved. Your session is still running. Start and Stop still work."); };
  await refused(d.page); await refused(other);
  d.who.offline = true; for (const page of [d.page, other]) await page.evaluate(() => firebase.database().goOffline());
  await refused(d.page); await act(other, () => { stopAndLog(); });
  expect(await waiting(d.page)).toEqual({ stored: ['stop-and-log'], page: [] });
  d.who.offline = false; await Promise.all([reload(d), lab.open(other, d.who)]); await settle(other); await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 30, 40]]);
});

test('a break on a device that has not decided its line yet first frees what can be freed, and is taken', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_makes_room', shortEntries(300));
  await act(d.page, () => { _startTimer('Session 1'); }); await advance(d.page, 20); await fillTo(d.page, 150_000);
  expect(await d.page.evaluate(() => accountingHasRoom())).toBe(false);
  await act(d.page, () => { startBreak(30); });
  await expect.poll(async () => (await d.world.read(`rooms/uid_${d.uid}/breakState`))?.active).toBe(true);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20]]);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
});

test('the session changes while room is being made: the break is not kept for the wrong session', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await secondSessionOnFull(context, 'edge_changed');
  await d.page.evaluate(() => { const coordinator = accountingCoordinator(), real = coordinator.makeRoom;
    coordinator.makeRoom = async () => { coordinator.makeRoom = real; localStorage.removeItem('zz-filler'); trackingStartedAt += 60_000; return true; }; });
  expect(await d.page.evaluate(() => startBreak(5))).toBe(false);
  await expect(toast(d.page)).toContainText('Your session has just changed, so nothing was changed. Try again.');
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await d.page.evaluate(() => breakActive)).toBe(false);
});

test('a delete of very many entries that cannot fit is refused; a small one beside it is taken', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_many', shortEntries(300));
  await fillTo(d.page, 500_000);
  await act(d.page, () => { clearAll(); });
  await expect(toast(d.page)).toContainText('There is too little storage left, so nothing can be deleted. Nothing was changed. Start and Stop still work.');
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  await act(d.page, () => { deleteEntry(entries[3].id); });
  await expect.poll(async () => Object.values(await d.world.read(`rooms/uid_${d.uid}/entries`)).filter(entry => entry.deleted).length).toBe(1);
});

test('a check-in that comes due on a full device never keeps the Stop from being taken', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await fullWhileTracking(context, 'edge_ping');
  await advance(d.page, 15); await d.page.waitForTimeout(1_500); await settle(d.page); // 35 minutes: the 30-minute check-in is due
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  await act(d.page, () => { stopAndLog(); }); await reload(d);
  expect(await waiting(d.page)).toEqual({ stored: ['stop-and-log'], page: [] });
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 35]]);
});

test('two tabs on an almost full device: a session started in one and stopped in the other is kept and arrives once', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_tabs'), other = await context.newPage();
  other.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.open(other, d.who); await settle(other); await fillTo(d.page, 30_000);
  await act(d.page, () => { _startTimer('Session 1'); }); await act(d.page, () => {}); await advance(d.page, 25);
  await act(other, () => { stopAndLog(); }); await advance(other, 5);
  await act(other, () => { _startTimer('Session 2'); }); await advance(d.page, 10);
  await act(d.page, () => { stopAndLog(); });
  await Promise.all([reload(d), lab.open(other, d.who)]); await settle(other);
  expect((await presses(d.page)).map(press => press[0])).toEqual(['start', 'stop', 'start', 'stop']);
  await Promise.all([roomAgain(d), checkNow(other)]);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 25], ['Session 2', 30, 40]]);
});

test('offline on an almost full device: sessions are kept, and after the connection and the room return each arrives once', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_offline');
  await fillTo(d.page, 30_000); d.who.offline = true;
  for (const name of ['Session 1', 'Session 2']) {
    await act(d.page, name => { _startTimer(name); }, name); await advance(d.page, 20);
    await act(d.page, () => { stopAndLog(); }); await advance(d.page, 5);
  }
  await lab.open(d.page, d.who, { ready: false }); await settle(d.page);
  expect((await waiting(d.page)).stored).toHaveLength(4);
  d.who.offline = false; await checkNow(d.page);
  expect((await presses(d.page)).length).toBe(4);
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 25, 45]]);
});

test('another account on the same full device sees and sends only its own presses', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_first');
  await d.world.seed('rooms/uid_edge_second', { settings: { timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, updatedAt: 1 },
    timer: { ownerRoom: 'uid_edge_second', running: false, stopped: true, intervalSecs: 1800, updatedAt: 1 } });
  await fillTo(d.page, 30_000);
  await act(d.page, () => { _startTimer('Session first'); }); await advance(d.page, 20); await act(d.page, () => { stopAndLog(); });
  d.who.uid = 'edge_second'; await reload(d);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  await act(d.page, () => { _startTimer('Session second'); }); await advance(d.page, 10); await act(d.page, () => { stopAndLog(); });
  await roomAgain(d);
  expect(await serverSince(d.world, 'edge_second')).toEqual([['Session second', 20, 30]]);
  expect(await serverSince(d.world, 'edge_first')).toEqual([]);
  d.who.uid = 'edge_first'; await reload(d); await checkNow(d.page);
  expect(await serverSince(d.world, 'edge_first')).toEqual([['Session first', 0, 20]]);
  expect(await serverSince(d.world, 'edge_second')).toEqual([['Session second', 20, 30]]);
});

test('a device already past the line when it gets this version goes on sending, and frees its spare copy first', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_past', shortEntries(300));
  expect(await d.page.evaluate(() => !!localStorage.getItem('ta3-entries:' + roomCode))).toBe(true);
  await fillTo(d.page, 150_000);
  await act(d.page, () => { _startTimer('Session 1'); }); await advance(d.page, 20); await act(d.page, () => { stopAndLog(); });
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20]]);
  expect(await d.page.evaluate(() => localStorage.getItem('ta3-entries:' + roomCode))).toBeNull();
  await fillTo(d.page, 150_000); await d.page.evaluate(() => localStorage.removeItem('ta3-accounting-room-v1')); await reload(d);
  await act(d.page, () => { _startTimer('Session 2'); }); await advance(d.page, 20); await act(d.page, () => { stopAndLog(); });
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 20, 40]]);
  expect(Number(await d.page.evaluate(() => localStorage.getItem('ta3-accounting-room-v1')))).toBeLessThan(76_000);
});
