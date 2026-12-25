// TASK-120: a new device loads a large history (the first download is not stored twice), and a device that got stuck on it is cured.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, PREVIOUS, advance, fillTo, serverSince, settle, shortEntries, startHarness, waiting } from './full-storage-support.js';

let lab;
test.use({ serviceWorkers: 'block' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());

async function device(context, uid, count, { build = null, before = null } = {}) {
  const who = { uid }, world = await lab.world(uid, shortEntries(count)), page = await context.newPage();
  page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.prepare(context, world, who);
  if (before) await context.addInitScript(before, `uid_${uid}`);
  lab.build = build;
  await lab.open(page, who); await settle(page);
  return { who, world, page, uid };
}
const update = async d => { lab.build = null; await lab.open(d.page, d.who); await settle(d.page); };
const firstRead = page => page.evaluate(() => { const op = accountingCoordinator().snapshot().history.find(item => item.input.name === 'hydrate-accounting');
  return { compacted: op?.input.compacted ?? null, chars: JSON.stringify(op?.input ?? null).length }; });

test('a new device loads 5,800 entries and shows all of them, also after a reload', async ({ context }) => {
  test.setTimeout(120_000);
  const d = await device(context, 'large_new', 5_800);
  await expect.poll(() => d.page.evaluate(() => entries.length), { timeout: 30_000 }).toBe(5_800);
  expect((await firstRead(d.page)).chars).toBeLessThan(2_000);
  await update(d);
  expect(await d.page.evaluate(() => entries.length)).toBe(5_800);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
});

// One session takes about eight seconds at 4,190 entries (TASK-115). The routine run therefore gives a small history exactly the
// room a new 4,190-entry device has left (measured: 1,794,000 characters); FULL_STORAGE=1 runs the real size, about 12 minutes.
const REAL = process.env.FULL_STORAGE === '1', COUNT = REAL ? 4_190 : 200;
test('80 sessions can be logged on a new device with 4,190 entries', async ({ context }) => {
  test.setTimeout(REAL ? 1_500_000 : 480_000);
  const d = await device(context, 'large_use', COUNT);
  await expect.poll(() => d.page.evaluate(() => entries.length), { timeout: 30_000 }).toBe(COUNT);
  if (!REAL) await fillTo(d.page, 1_794_000);
  for (let done = 0; done < 80; done += 10) {
    await d.page.evaluate(async ([done, MIN]) => {
      const later = minutes => localStorage.setItem('__now', String(Date.now() + minutes * MIN));
      for (let i = done + 1; i <= done + 10; i++) { await _startTimer(`Session ${i}`); later(20); await stopAndLog(); later(5); }
    }, [done, MIN]);
    await settle(d.page, 300);
    expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  }
  expect(await serverSince(d.world, d.uid)).toEqual(Array.from({ length: 80 }, (_, i) => [`Session ${i + 1}`, i * 25, i * 25 + 20]));
  expect(await d.page.evaluate(() => entries.length)).toBe(COUNT + 80);
});

test('a device the previous version left stuck (5,200 entries, one waiting session) shows everything and sends the session once', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'large_stuck', 5_200, { build: PREVIOUS });
  expect(await d.page.evaluate(() => entries.length)).toBe(0);
  await d.page.evaluate(() => { _startTimer('Session 1'); }); await settle(d.page); await advance(d.page, 25);
  await d.page.evaluate(() => { stopAndLog(); }); await settle(d.page);
  expect(await serverSince(d.world, d.uid)).toEqual([]);
  await update(d);
  await expect.poll(() => d.page.evaluate(() => entries.length), { timeout: 30_000 }).toBe(5_201);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 25]]);
  await advance(d.page, 5);
  await d.page.evaluate(() => { _startTimer('Session 2'); }); await settle(d.page); await advance(d.page, 25);
  await d.page.evaluate(() => { stopAndLog(); }); await settle(d.page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 25], ['Session 2', 30, 55]]);
});

test('a device the previous version filled with its first download (4,190 entries) gives that copy back and goes on sending', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'large_edge', 4_190, { build: PREVIOUS });
  expect((await firstRead(d.page)).chars).toBeGreaterThan(1_500_000);
  const original = await d.page.evaluate(() => JSON.stringify(accountingCoordinator().snapshot().history[0]));
  await update(d);
  for (let i = 1; i <= 3; i++) {
    await d.page.evaluate(name => { _startTimer(name); }, `Session ${i}`); await settle(d.page); await advance(d.page, 20);
    await d.page.evaluate(() => { stopAndLog(); }); await settle(d.page); await advance(d.page, 5);
  }
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 25, 45], ['Session 3', 50, 70]]);
  expect((await firstRead(d.page)).compacted).toBe(1);
  // The complete first download is still on this device, byte for byte, in the archive.
  expect(await d.page.evaluate(async original => { const op = JSON.parse(original);
    return JSON.stringify(await AccountingHistoryArchive.readOriginal(roomCode, op.id)) === original; }, original)).toBe(true);
});

test('a device with older local time of its own keeps its complete first record, byte for byte', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'large_older', 300, { before: owner => {
    if (localStorage.getItem('__older')) return;
    const ts = 1_793_200_000_000 - 40 * 86_400_000;
    localStorage.setItem('__older', JSON.stringify([{ id: ts, ts, tsStart: ts - 1_800_000, blockIntervalMin: 30, date: '2026-09-18', activity: 'Only on this device', energy: 'deep', onPlan: true, retro: false }]));
    localStorage.setItem(`ta3-entries:${owner}`, localStorage.getItem('__older'));
  } });
  const held = await d.page.evaluate(() => {
    const coordinator = accountingCoordinator(), state = coordinator.snapshot(), raw = localStorage.getItem('__older');
    const all = [...state.history, ...state.queue, ...coordinator.captures(roomCode).map(item => item.captured)];
    const first = all.find(op => op.input.name === 'hydrate-accounting'), legacy = all.filter(op => op.input.name === 'legacy-accounting-caches');
    return { compacted: first.input.compacted ?? null, physical: Object.keys(first.input.frame?.physicalEntries || {}).length, same: first.input.sourceCaches?.['ta3-entries'] === raw && raw.includes('Only on this device'),
      legacy: legacy.some(op => op.input.source?.['ta3-entries'] === raw) };
  });
  expect(held).toEqual({ compacted: null, physical: 300, same: true, legacy: true });
});

test('a session that is still running when a stuck device is updated is sent once, with its own start', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'large_running', 5_200, { build: PREVIOUS });
  await d.page.evaluate(() => { _startTimer('Session 1'); }); await settle(d.page); await advance(d.page, 25);
  await update(d);
  await expect.poll(() => d.page.evaluate(() => [entries.length, running, currentTask]), { timeout: 30_000 }).toEqual([5_200, true, 'Session 1']);
  await advance(d.page, 5);
  await d.page.evaluate(() => { stopAndLog(); }); await settle(d.page);
  expect(await waiting(d.page)).toEqual({ stored: [], page: [] });
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 30]]);
});

test('the previous version opens what this version wrote, goes on, and hands it back', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'large_back', 1_200);
  const session = async name => { await d.page.evaluate(name => { _startTimer(name); }, name); await settle(d.page); await advance(d.page, 20);
    await d.page.evaluate(() => { stopAndLog(); }); await settle(d.page); await advance(d.page, 5); };
  await session('Session 1');
  lab.build = PREVIOUS; await lab.open(d.page, d.who); await settle(d.page);
  expect(await d.page.evaluate(() => [entries.length, typeof releaseSpareEntryCache])).toEqual([1_201, 'undefined']);
  await session('Session 2');
  await update(d); await session('Session 3');
  expect(await d.page.evaluate(() => entries.length)).toBe(1_203);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 25, 45], ['Session 3', 50, 70]]);
});

test('an open tab of the previous version works beside this version on one device', async ({ context }) => {
  test.setTimeout(150_000);
  const d = await device(context, 'large_beside', 1_200, { build: PREVIOUS });
  lab.build = null; const page = await context.newPage(); page.on('dialog', dialog => dialog.accept().catch(() => {}));
  await lab.open(page, d.who); await settle(page);
  await page.evaluate(() => { _startTimer('Session 1'); }); await settle(page); await advance(page, 20);
  await expect.poll(() => d.page.evaluate(() => currentTask), { timeout: 20_000 }).toBe('Session 1');
  await d.page.evaluate(() => { stopAndLog(); }); await settle(d.page); await settle(page); await advance(page, 5);
  await d.page.evaluate(() => { _startTimer('Session 2'); }); await settle(d.page); await advance(page, 20);
  await expect.poll(() => page.evaluate(() => currentTask), { timeout: 20_000 }).toBe('Session 2');
  await page.evaluate(() => { stopAndLog(); }); await settle(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Session 1', 0, 20], ['Session 2', 25, 45]]);
});
