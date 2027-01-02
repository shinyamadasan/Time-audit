// The small release after the integrated one (TASK-140, 141 and 142 together): where the three parts meet, and the way back to the release before.
// Real files of both builds, the real sw.js with its stored copy, real rules, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';

const BEFORE = '55006e1b5921ef1f0bd6f4c1f9ba995fd28dbd10'; // the integrated release: what the way back gives
const BUILD = process.env.SMALL_FIXES_BUILD || null; // another commit, to show what an older version does
const MIN = 60000, ROOM = L.room('anna'), SECRET = 'Secret walk';
let lab, d, world, totals, watching;
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.afterEach(async () => { watching = false; await d?.close(); d = null; });

const now = page => page.evaluate(() => Date.now());
const token = page => page.evaluate(() => document.querySelector('meta[name="pdb-release"]').content);
const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
const runs = page => page.evaluate(() => shownTimer().running);
const start = async (page, task) => { await button(page, /^Start timer$/).click({ timeout: 8000 }); await page.locator('#hero-task-input').fill(task); const at = await L.pressTime(page, 'keydown', () => page.locator('#hero-task-input').press('Enter')); await expect.poll(() => runs(page)).toBe(true); return at; };
const stop = async page => { const at = await L.pressTime(page, 'click', () => button(page, /^Stop$/).click({ timeout: 8000 })); await expect.poll(() => runs(page)).toBe(false); return at; };
const keepOn = async page => { const no = page.getByRole('button', { name: /No, it was accidental/ }); if (await no.waitFor({ timeout: 2500 }).then(() => true, () => false)) await no.click(); };
const later = async (minutes, device = d) => { const page = await device.context.newPage(); await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: 'x' })); // moves the clock of every page of this device
  await page.goto(new URL('/blank', lab.url).href); await page.evaluate(ms => localStorage.setItem('__off', String((Number(localStorage.getItem('__off')) || 0) + ms)), minutes * MIN); const off = await page.evaluate(() => localStorage.getItem('__off')); await page.close(); await L.clockHeard(device, off); };
const open = async (from = null) => { const { page, error } = await d.open(); expect(error).toBeNull(); await L.usable(page); if (from) expect(await page.evaluate(() => document.documentElement.dataset.appFiles || null)).toBe(from === 'stored' ? 'stored' : null); return page; };
const sessions = async () => Object.values(await world.read(`rooms/${ROOM}/entries`)).filter(entry => /^(Session|Deep)/.test(entry.activity)).sort((a, b) => a.tsStart - b.tsStart);
const near = (entry, name, from, to) => { expect(entry.activity).toBe(name); expect(Math.abs(entry.tsStart - from), `${name} start`).toBeLessThan(2000); expect(Math.abs(entry.ts - to), `${name} end`).toBeLessThan(2000); };
/** What Ben can read. */
const shared = () => world.read('uid_anna/shared');
const total = async () => { const view = (await shared())?.partnerView; return (view?.today?.soFar ?? view?.soFar)?.deepMin ?? null; }; // inside the day with sharing ON; a version from TASK-160 on sends none
/** The deep minutes of today on her own device. */
const own = page => page.evaluate(() => { const day = getDateInTZ(Date.now(), settings.timezone); return computeTodayHealth(squashTinyPCTimeFragments(getEntriesForDateWindow(day), day), day).deepMin; });
const sendsTotals = page => page.evaluate(() => typeof PartnerViewModel.sharedRecordKeepingPlanning !== 'function');
const holdsDay = record => !!(record?.partnerView?.today || record?.today?.priorities || record?.planUpdate || /Session|Secret|Anna work/.test(JSON.stringify(record || {})));

/** Anna with one minute of today on the server; the device has opened `build` once and stored it. */
async function begin(build, sharing) {
  Object.assign(lab.state, { build, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on');
  const a = L.account('anna', 'Anna work'), ts = Date.now() - MIN; a.settings = { ...a.settings, partnerShareDailyTasks: sharing, _savedAt: Date.now() - 3600000 };
  a.entries[`e_${ts}`] = { ...Object.values(a.entries)[0], id: ts, activity: SECRET, date: new Date(ts - 7 * 3600000).toISOString().slice(0, 10), tsStart: ts - MIN, ts, updatedAt: ts, blockIntervalMin: 1 };
  world = await lab.world({ anna: a, ben: L.account('ben', 'Ben work', 5) }); await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
  d = await L.device(lab, 'anna'); const page = await open(); expect(await L.stored(page)).toBe(true);
  await expect.poll(async () => !!(await shared())?.publisher, { timeout: 30000 }).toBe(true); await expect.poll(total, { timeout: 30000 }).toBe(await sendsTotals(page) ? 1 : null); await expect.poll(() => own(page)).toBe(1); await expect.poll(async () => holdsDay(await shared()), { timeout: 20000 }).toBe(sharing);
  totals = []; watching = true; void (async () => { while (watching) { try { totals.push(await total()); } catch { /* the lab stops */ } await L.sleep(60); } })();
  return page;
}
const pressShare = async (page, on) => { await page.evaluate(() => showView('settings')); const tick = page.locator('#partner-share-daily-tasks'); await (on ? tick.check() : tick.uncheck()); await L.sleep(1500); await page.evaluate(() => showView('today')); };
/** Everything that waited is on the server, her own day has the right total, and Ben reads a total only while her app is an older one, never a lower one on the way. */
async function arrived(page, count, sharing) {
  await expect.poll(async () => (await sessions()).length, { timeout: 30000 }).toBe(count); await L.settle(page);
  expect(await page.evaluate(() => [accountingHasPending(), window._accountingLegacyLoadError || null])).toEqual([false, null]);
  // The app adds the exact times and rounds once: 10:20 + 10:20 + 1:00 is 22 minutes, although the two entries say 10 min each. No tolerance.
  const minutes = Math.round((MIN + (await sessions()).filter(entry => entry.energy === 'deep').reduce((sum, entry) => sum + entry.ts - entry.tsStart, 0)) / MIN);
  await expect.poll(() => own(page), { timeout: 30000 }).toBe(minutes); await expect.poll(total, { timeout: 30000 }).toBe(await sendsTotals(page) ? minutes : null); await expect.poll(async () => holdsDay(await shared()), { timeout: 20000 }).toBe(sharing);
  const seen = totals.filter(value => value !== null); expect(totals.length).toBeGreaterThan(3); expect(seen.every((value, i) => !i || value >= seen[i - 1]), `Ben's total went down: ${[...new Set(seen)]}`).toBe(true);
}

// THE WAY BACK: the merge is reverted, so the site serves the files of the release before, under their old addresses.
for (const [name, before, press] of [['OFF', false, null], ['ON', true, null], ['OFF, pressed just before without a connection', true, false], ['ON, pressed just before without a connection', false, true]])
  test(`back to the release before with a Stop and a Start waiting, sharing ${name}: nothing is lost, and the partner gets what was chosen`, async () => {
    let page = await begin(null, before); const mine = await token(page), choice = press ?? before;
    const from = await start(page, 'Session A'); await L.settle(page); await page.close();
    await d.net('offline'); await later(1); page = await open('stored'); await later(9); await keepOn(page); const end = await stop(page); await later(2); const next = await start(page, 'Session B'); if (press !== null) await pressShare(page, press); await L.settle(page, true); await page.close();
    lab.state.build = BEFORE; page = await open('stored'); expect(await token(page), 'without a connection the device still has this release').toBe(mine); await page.close();

    await d.net('on'); await later(1); page = await open('server'); expect(await token(page)).toBe('20261228-integrated-rest'); expect(await page.evaluate(() => typeof partnerEntriesKnown)).toBe('undefined');
    await keepOn(page); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await arrived(page, 1, choice); near((await sessions())[0], 'Session A', from, end);
    await later(5); const last = await stop(page); await arrived(page, 2, choice); near((await sessions())[1], 'Session B', next, last); expect(await L.stored(page, '20261228-integrated-rest')).toBe(true); await page.close();
    await d.net('offline'); page = await open('stored'); expect(await token(page), 'the stored copy is that of the release before').toBe('20261228-integrated-rest'); await page.close(); await d.net('on');

    lab.state.build = null; page = await open('server'); expect(await token(page), 'and forward again').toBe(mine); await arrived(page, 2, choice); expect(d.errors).toEqual([]);
  });

test('the total of the day is the exact time, rounded once: neither the rounded entries added up, nor a minute of the running task', async () => {
  const page = await begin(BUILD, true), lengths = [10 * MIN + 20000, 10 * MIN + 20000, 10 * MIN + 40000]; let exact = MIN, rounded = 1;
  for (const [i, length] of lengths.entries()) {
    const from = await start(page, `Session ${i}`); await L.settle(page); await later((length - 4000 - (await now(page) - from)) / MIN); await L.sleep(1500); await page.evaluate(() => publishPublicStats()); await L.sleep(1000);
    expect(await own(page), 'the running task is not in it').toBe(Math.round(exact / MIN)); await expect.poll(async () => await now(page) - from, { intervals: [20] }).toBeGreaterThanOrEqual(length);
    await stop(page); await expect.poll(async () => (await sessions()).length, { timeout: 30000 }).toBe(i + 1); const entry = (await sessions())[i]; exact += entry.ts - entry.tsStart; rounded += entry.blockIntervalMin;
    if (i === 1) expect([Math.round(exact / MIN), rounded], 'the two ways of adding differ here, so this case can tell them apart').toEqual([22, 21]);
    await arrived(page, i + 1, true); expect(await own(page)).toBe(Math.round(exact / MIN)); test.info().annotations.push({ type: 'measured', description: JSON.stringify({ exact, rounded, own: await own(page) }) });
  }
  expect(d.errors).toEqual([]);
});

test('opened from the stored copy in two tabs, Stop in both in the same instant: logged once, and the total of the day is right', async () => {
  let page = await begin(null, true); const from = await start(page, 'Session A'); await L.settle(page); await page.close();
  await d.net('offline'); await later(1); page = await open('stored'); const two = await open('stored'); await later(9); await keepOn(page); await keepOn(two); await expect.poll(() => runs(two)).toBe(true);
  const at = await page.evaluate(() => performance.timeOrigin + performance.now()) + 1200;
  await Promise.all([page, two].map(tab => tab.evaluate(at => { const go = () => { if (performance.timeOrigin + performance.now() < at) return setTimeout(go, 0); globalThis.__end = Date.now(); stopAndLog(); }; go(); }, at)));
  const ends = await Promise.all([page, two].map(tab => tab.waitForFunction(() => globalThis.__end).then(end => end.jsonValue())));
  for (const tab of [page, two]) { await expect.poll(() => runs(tab)).toBe(false); expect(await tab.evaluate(() => window._accountingLegacyLoadError || null)).toBeNull(); }
  await L.settle(page, true); await two.close(); await page.close(); await d.net('on'); page = await open('server'); await arrived(page, 1, true);
  near((await sessions())[0], 'Session A', from, Math.min(...ends)); expect(await page.evaluate(() => accountingReviewItems().filter(item => item.loggable).length)).toBe(0); expect(d.errors).toEqual([]);
});

test('Stop kept because the other device had gone on: the total of the day has only what is logged, and rises once that task ends', async () => {
  const page = await begin(null, true); const pc = await L.device(lab, 'anna'); try {
    const other = (await pc.open()).page; await L.usable(other); const from = await start(other, 'Session A'); await L.settle(other); await expect.poll(() => runs(page), { timeout: 20000 }).toBe(true); await L.settle(page);
    // The two devices share one line in this lab, so only the phone's own browser goes offline. The app is open: opened without a connection it refuses to stop another device's session.
    await d.context.setOffline(true); await page.evaluate(() => firebase.database().goOffline());
    for (const device of [d, pc]) await later(10, device); await keepOn(page); await keepOn(other); const switched = await now(other); await other.evaluate(() => { switchToTask('Session B'); }); await L.settle(other); for (const device of [d, pc]) await later(5, device); await keepOn(page); await stop(page); await L.settle(page, true);
    await d.context.setOffline(false); await page.evaluate(() => firebase.database().goOnline()); await expect.poll(async () => (await sessions()).length, { timeout: 30000 }).toBe(1); near((await sessions())[0], 'Session A', from, switched);
    await expect(page.locator('#accounting-review')).toContainText(/Not stopped: .+ went on with “Session B”, and it is still running/, { timeout: 30000 });
    expect(await world.read(`rooms/${ROOM}/timer/lastTask`)).toBe('Session B'); expect((await world.read(`rooms/${ROOM}/timer/running`))).toBe(true); await arrived(page, 1, true);
    for (const device of [d, pc]) await later(5, device); await stop(page); await arrived(page, 2, true); await expect(page.locator('#accounting-review')).not.toContainText('still running'); expect([...d.errors, ...pc.errors]).toEqual([]);
  } finally { await pc.close(); }
});

test('opened from the stored copy during Focus: the chosen lengths are there, the next round has them once the connection is back, and both rounds reach the server and the total of the day', async () => {
  let page = await begin(null, true); await page.evaluate(() => { if (!_pomodoroAutoStart) togglePomodoroAutoStart(); enterFocusMode(); }); await expect(page.locator('#focus-task-input')).toBeFocused();
  await page.locator('#pomo-work-min').fill('12'); await page.locator('#pomo-break-min').fill('3'); await page.locator('#focus-task-input').fill('Deep reading'); await page.locator('#focus-start-btn').click(); await L.settle(page); const from = await world.read(`rooms/${ROOM}/timer/startedAt`); await page.close();
  await d.net('offline'); await later(1); page = await open('stored'); const lengths = () => page.evaluate(() => [document.getElementById('pomo-work-min').value, document.getElementById('pomo-break-min').value]); await expect.poll(lengths, { timeout: 20000 }).toEqual(['12', '3']);
  const phase = () => page.evaluate(() => { const f = _focusProducer?.frame.focus; return f ? [f.pomodoroPhase, f.pomodoroWorkMin, f.pomodoroBreakMin] : null; });
  // Without a connection a confirmed Focus round stands at 0:00 (as in the release before); its end is logged with its own time once the connection is back.
  await later(11.2); await d.net('on'); await expect.poll(phase, { timeout: 30000 }).toEqual(['break', 12, 3]); await later(3.1); await expect.poll(phase, { timeout: 20000 }).toEqual(['work', 12, 3]); await L.settle(page); await page.close();
  await later(1); page = await open('server'); await expect.poll(lengths, { timeout: 20000 }).toEqual(['12', '3']); await later(11.1); await expect.poll(phase, { timeout: 20000 }).toEqual(['break', 12, 3]); await arrived(page, 2, true);
  const [a, b] = await sessions(); expect(Math.abs(a.tsStart - from)).toBeLessThan(2000); for (const entry of [a, b]) expect(entry.ts - entry.tsStart).toBe(12 * MIN); expect(d.errors).toEqual([]);
});
