// TASK-120: a device whose storage is full never loses a press, and says plainly what waits on it.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { advance, checkNow, fillTo, presses, serverSessions, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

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
