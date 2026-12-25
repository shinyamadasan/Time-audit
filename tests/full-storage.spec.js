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

test('Focus on an almost full device: the start, the end of the work and the end of the break are kept through reloads and arrive once', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_focus');
  await fillTo(d.page, 30_000);
  await act(d.page, () => { enterFocusMode({ task: 'Focus session', workMinutes: 25, autoStart: true }); }); await reload(d);
  expect(await waiting(d.page)).toEqual({ stored: ['focus-start'], page: [] });
  await advance(d.page, 26); await reload(d);
  await expect.poll(async () => (await waiting(d.page)).stored).toEqual(['focus-start', 'focus-end-work']);
  await advance(d.page, 6); await reload(d);
  await expect.poll(async () => (await waiting(d.page)).stored).toEqual(['focus-start', 'focus-end-work', 'focus-end-break']);
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Focus session', 0, 25]]);
});

for (const [name, press, stored, activity] of [
  ['a break', () => { startBreak(30); }, 'start-break', 'breakState'],
  ['Away', () => { startAway('Lunch'); }, 'start-away', 'awayState']
]) test(`${name} pressed on an almost full device is kept through a reload, and the work before it arrives once and exact`, async ({ context }) => {
  test.setTimeout(90_000);
  const d = await fullWhileTracking(context, `edge_${stored.replace('-', '_')}`);
  await act(d.page, press); await reload(d);
  expect(await waiting(d.page)).toEqual({ stored: [stored], page: [] });
  // A second change waits for the first, as it does offline: it says so and takes nothing.
  await act(d.page, () => { stopAndLog(); }); await expect(d.page.locator('#toast')).toContainText('waits for your retained accounting operation', { timeout: 8_000 });
  expect(await waiting(d.page)).toEqual({ stored: [stored], page: [] });
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20]]);
  expect(await d.world.read(`rooms/uid_${d.uid}/${activity}`)).toMatchObject({ active: true, startedAt: await d.page.evaluate(() => breakStartTs || awayStartTime) });
});

test('Undo pressed on an almost full device is kept through a reload and arrives once', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'edge_undo');
  await act(d.page, () => { _startTimer('Session 1'); }); await advance(d.page, 20);
  await act(d.page, () => { stopAndLog(); });
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20]]);
  await fillTo(d.page, 30_000);
  await act(d.page, () => { undoLastAction(); }); await reload(d);
  expect(await waiting(d.page)).toEqual({ stored: ['undo'], page: [] });
  await roomAgain(d);
  expect(await serverSince(d.world, d.uid)).toEqual([]);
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
