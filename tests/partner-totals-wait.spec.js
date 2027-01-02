// TASK-141: a device that has not loaded her entries from the server in this session never sends the partner a total or a timeline, so a right
// total is never lowered, and OFF always removes the day, whatever this device believes it sent last. Her entries come over http and everything else over the socket, so the order is forced by holding http.
// Real app, SDK, emulator and rules (tests/household-env.mjs without Meal Prep). Made-up data only.
import {test, expect} from '@playwright/test';
import {startHouseholdEnv, PEOPLE} from './household-env.mjs';
import {token} from '../rtdb-emulator-support.js';

const HER = PEOPLE.alyssa.uid, ME = PEOPLE.me.uid, ZONE = 'Asia/Manila', HOUR = 3_600_000, DAY = 24 * HOUR, TODAY = '2026-12-24', NOW = Date.parse(`${TODAY}T15:00:00+08:00`);
const at = hhmm => Date.parse(`${TODAY}T${hhmm}:00+08:00`), sleep = ms => new Promise(done => setTimeout(done, ms));
const entry = (id, activity, from, to, extra = {}) => ({id, activity, energy: 'deep', date: TODAY, tsStart: at(from), ts: at(to), blockIntervalMin: (at(to) - at(from)) / 60000, updatedAt: at(to), retro: true, ...extra});
const WORK = entry('e1', 'Pack the orders', '09:00', '10:15'), MORE = entry('e9', 'Write the invoice', '11:00', '11:40');
let env, devices = [];
test.use({serviceWorkers: 'block'});
test.describe.configure({timeout: 120000});
test.beforeAll(async () => { env = await startHouseholdEnv({meals: false, seed: false}); });
test.afterAll(async () => { await env?.stop(); });
test.afterEach(async () => { for (const context of devices.splice(0)) await context.close().catch(() => {}); });

const seed = (path, value) => env.rtdb.seed(path, value), read = path => env.rtdb.read(path), addEntry = e => seed(`rooms/uid_${HER}/entries/${e.id}`, e);
async function room(sharing, entries = [WORK]) {
  for (const uid of [ME, HER]) await seed(`uid_${uid}`, null);
  await seed(`rooms/uid_${HER}`, {settings: {timezone: ZONE, partnerShareDailyTasks: sharing, _savedAt: NOW - DAY}, entries: Object.fromEntries(entries.map(e => [e.id, e])),
    calendarPlanAuthority: {'ca1-her': {schemaVersion: 1, id: 'ca1-her', activatedAtMs: NOW - 90 * DAY, timezone: ZONE, activationDate: '2026-09-25', deviceId: 'phone'}},
    calendarPlans: {[`cal1:${TODAY}`]: {createdAt: at('00:30'), updatedAt: at('00:30'), timezone: ZONE, items: [{id: 'p1', task: 'Pack the orders', when: '', done: false, kind: 'priority', updatedAt: at('00:30'), updatedBy: 'phone'}]}}});
  await seed(`rooms/uid_${ME}`, {settings: {timezone: ZONE, _savedAt: NOW - DAY}});
  await seed(`uid_${HER}/partnerUid`, ME); await seed(`uid_${ME}/partnerUid`, HER);
}
/** One of her devices. `http`: 'on', 'held' (no answer until it is 'on'; then what waits goes on) or 'cut' (fails). `known: false`: it does not know her choice yet. */
async function device(browser, {sharing, http = 'on', context, known = true} = {}) {
  if (!context) { context = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: ZONE, serviceWorkers: 'block'}); devices.push(context); }
  const page = await context.newPage(), d = {context, page, http};
  await page.clock.install({time: NOW}); await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.route(url => url.port === String(env.emulatorPort), async route => { while (d.http === 'held') await sleep(20); await (d.http === 'cut' ? route.abort() : route.continue()).catch(() => {}); });
  if (known) await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [`ta3-settings:uid_${HER}`, JSON.stringify({timezone: ZONE, intervalMin: 30, sleepSetupDone: true, presets: [], templates: [], partnerShareDailyTasks: sharing, _savedAt: NOW - DAY})]);
  await page.goto(env.url('alyssa'));
  d.linked = () => page.waitForFunction(() => localStorage.getItem('ta3-partner-uid') && _planningSync?.heard.has('live') && _planningSync.heard.has('settings'), null, {timeout: 30000});
  d.loaded = n => page.waitForFunction(n => entries.filter(e => !e.deleted).length === n, n, {timeout: 30000});
  d.offline = async () => { d.http = 'cut'; await page.evaluate(() => fbDb.goOffline()); };
  d.online = http => { d.http = http; return page.evaluate(() => fbDb.goOnline()); };
  return d;
}
/** What the partner's own account gets, through the real rules. */
async function received() { const get = async node => (await fetch(`http://127.0.0.1:${env.emulatorPort}/uid_${HER}/${node}.json?ns=${env.rtdb.name}&auth=${token(ME)}`)).json(); return {pub: await get('public'), shared: await get('shared')}; }
const totals = shared => shared?.partnerView?.today?.soFar ?? shared?.partnerView?.soFar;
const holdsDay = shared => !!(shared?.partnerView?.today || shared?.partnerView?.tomorrow || shared?.today?.priorities || shared?.planUpdate);
const becomes = minutes => expect.poll(async () => totals((await received()).shared)?.deepMin, {timeout: 30000}).toBe(minutes);
/** Reads all the time; keeps every different answer. */
function watch() { const seen = [], from = Date.now(); let on = true, reads = 0;
  const done = (async () => { while (on) { const {pub, shared} = await received(), line = JSON.stringify([totals(shared)?.deepMin ?? null, shared?.partnerView?.today?.timeline?.filter(row => row.kind !== 'gap').length ?? null, pub?.deepHrsToday ?? null, holdsDay(shared)]); reads++;
    if (seen.at(-1)?.line !== line) seen.push({ms: Date.now() - from, line}); } })();
  return async () => { on = false; await done; expect(reads).toBeGreaterThan(20); if (process.env.TOTALS_MEASURE) console.log('SEEN', test.info().title, reads, seen.map(({ms, line}) => `${ms}ms ${line}`).join(' | ')); return seen.map(({line}) => { const [deep, rows, hours, day] = JSON.parse(line); return {deep, rows, hours, day}; }); }; }
/** Nobody saw less than `deep` minutes, `rows` rows (only with ON) and the hours that belong to them. */
function never(seen, less, sharing, rows) { for (const now of seen) { expect(now.deep, JSON.stringify(seen)).toBeGreaterThanOrEqual(less); expect(now.hours, JSON.stringify(seen)).toBeGreaterThanOrEqual(+(less / 60).toFixed(1)); if (sharing) expect(now.rows, JSON.stringify(seen)).toBeGreaterThanOrEqual(rows); else expect(now.day).toBe(false); } }
/** Her first device sends the day; the record is right and quiet. */
async function first(browser, sharing) { await room(sharing); const a = await device(browser, {sharing}); await a.linked(); await a.loaded(1); await becomes(75); await expect.poll(async () => (await received()).pub?.deepHrsToday).toBe(1.3); await sleep(1200); return a; }
/** The day as a version before TASK-124 stored it: also with OFF everything is in it. */
const fullRecord = () => ({schemaVersion: 1, publisher: {displayName: 'Alyssa (demo)', timezone: ZONE, dateKey: TODAY, updatedAt: NOW - HOUR}, today: {dateKey: TODAY, priorities: [{title: 'Pack the orders', status: 'worked-on'}]}, tomorrow: {dateKey: '2026-12-25', prepStatus: 'not-prepared'},
  partnerView: {today: {dateKey: TODAY, dailyTasksShared: true, dailyTasks: [{id: 'p1', title: 'Pack the orders', done: false}], priorities: [{title: 'Pack the orders', done: false, statusLabel: 'Not started'}], soFar: {deepMin: 75, wasteMin: 0}, timeline: [{kind: 'actual', activity: 'Pack the orders', energy: 'deep', tsStart: WORK.tsStart, tsEnd: WORK.ts}]},
    tomorrow: {dateKey: '2026-12-25', priorities: [{title: 'Visit the supplier'}]}, previousDay: {dateKey: '2026-12-23', tasks: [{id: 'p0', title: 'Older', done: false}]}, planning: {through: '2026-12-23', updatedAt: NOW - HOUR, streak: {current: 1, best: 1}}},
  planUpdate: {schemaVersion: 1, timezone: ZONE, dateKey: TODAY, updatedAt: NOW - HOUR, basedOn: 0, dailyTasksShared: true, tasks: [{id: 'p1', title: 'Pack the orders', done: false}]}});

for (const sharing of [true, false]) {
  const name = `sharing ${sharing ? 'ON' : 'OFF'}`;
  test(`${name}: a new device sends nothing lower before her entries are there, and sends the day afterwards`, async ({browser}) => {
    const a = await first(browser, sharing); await a.context.close(); const stop = watch();
    const b = await device(browser, {sharing, http: 'held'}); await b.linked(); await sleep(3000); expect(await b.page.evaluate(() => entries.length)).toBe(0);
    b.http = 'on'; await b.loaded(1); await sleep(1500); never(await stop(), 75, sharing, 1);
    await addEntry(MORE); await becomes(115); // this device does send
  });
  test(`${name}: a new device that does not know the choice yet, closed before her entries came: the right total stays`, async ({browser}) => {
    const a = await first(browser, sharing); await a.context.close(); const before = await received(), stop = watch();
    const b = await device(browser, {http: 'held', known: false}); await b.linked(); await sleep(2000); await b.context.close(); await sleep(1500); never(await stop(), 75, sharing, 1);
    expect((await received()).shared).toEqual(before.shared);
  });
  test(`${name}: a device with an older copy of her entries does not send its lower total`, async ({browser}) => {
    const a = await first(browser, sharing); await a.page.close();
    await addEntry(MORE); const c = await device(browser, {sharing}); await c.linked(); await becomes(115); await expect.poll(async () => (await received()).pub.deepHrsToday).toBe(1.9); await sleep(1200); await c.context.close();
    const stop = watch(), again = await device(browser, {sharing, http: 'held', context: a.context}); await again.linked(); await again.loaded(1); // the older copy
    await again.page.evaluate(() => selectAvatar('🦊')); await sleep(2500); // this also sends the hours of the day
    again.http = 'on'; await again.loaded(2); await sleep(1500); never(await stop(), 115, sharing, 2); expect((await received()).pub.avatar).toBe('🦊');
  });
  test(`${name}: a full device that cannot keep her newer entries does not send its lower total`, async ({browser}) => {
    const a = await first(browser, sharing);
    await a.page.evaluate(() => { let size = 1 << 20, i = 0; while (size >= 1) { try { localStorage.setItem(`zz${i}`, 'x'.repeat(size)); i++; } catch { size >>= 1; } } }); await a.page.close();
    await addEntry(MORE); const c = await device(browser, {sharing}); await c.linked(); await becomes(115); await expect.poll(async () => (await received()).pub.deepHrsToday).toBe(1.9); await sleep(1200); await c.context.close();
    const stop = watch(), again = await device(browser, {sharing, context: a.context}); await again.linked(); await again.page.evaluate(() => publishPublicStats()); await sleep(4000);
    expect(await again.page.evaluate(() => entries.filter(e => !e.deleted).length)).toBe(1); never(await stop(), 115, sharing, 2); // it still shows the older copy
  });
  test(`${name}: time logged without a connection is sent after the reconnect, and never on top of an older copy`, async ({browser}) => {
    const a = await first(browser, sharing); await a.offline();
    await addEntry(MORE); const c = await device(browser, {sharing}); await c.linked(); await becomes(115); await expect.poll(async () => (await received()).pub.deepHrsToday).toBe(1.9); await sleep(1200); await c.context.close();
    await a.page.evaluate(() => { showView('today'); openRetroLog(); document.getElementById('retro-activity').value = 'Call the bank'; document.getElementById('retro-start').value = '13:30'; document.getElementById('retro-end').value = '13:50'; setRetroEnergy('deep'); saveRetroEntry(); });
    await a.page.waitForFunction(() => accountingHasPending(), null, {timeout: 30000}); // it waits on this device
    const stop = watch(); await a.online('held'); await a.linked(); await sleep(2500);
    a.http = 'on'; await becomes(135); await sleep(1000); never(await stop(), 115, sharing, 2);
    expect(Object.values(await read(`rooms/uid_${HER}/entries`)).filter(e => e.activity === 'Call the bank')).toHaveLength(1);
  });
  test(`${name}: a day without entries sends 0, and a deleted entry lowers the total, here and on a new device`, async ({browser}) => {
    await room(sharing, []); const a = await device(browser, {sharing}); await a.linked(); await becomes(0); expect(holdsDay((await received()).shared)).toBe(sharing);
    await addEntry(WORK); await becomes(75); await addEntry(MORE); await becomes(115); await a.loaded(2);
    await a.page.evaluate(() => deleteEntry('e9')); await becomes(75); await a.context.close();
    await seed(`rooms/uid_${HER}/entries/e1`, {...WORK, deleted: true, deletedAt: NOW, updatedAt: NOW}); const b = await device(browser, {sharing}); await b.linked(); await becomes(0);
  });
}
test('her entries never come: OFF removes the whole day at once, keeps what is right, and nothing hangs', async ({browser}) => {
  await room(false); await seed(`uid_${HER}/shared`, fullRecord());
  const b = await device(browser, {sharing: false, http: 'held'}); await b.linked();
  await expect.poll(async () => holdsDay((await received()).shared), {timeout: 5000}).toBe(false);
  const {shared} = await received(); expect(shared.partnerView?.soFar?.deepMin ?? null).not.toBe(0); expect(JSON.stringify(shared)).not.toMatch(/Pack|supplier|Older/);
  expect(shared).toEqual({schemaVersion: 1, publisher: fullRecord().publisher, today: {dateKey: TODAY}, tomorrow: {dateKey: '2026-12-25', prepStatus: 'not-prepared'}});
  b.http = 'on'; await becomes(75); expect((await received()).shared.partnerView).toEqual({soFar: {deepMin: 75, wasteMin: 0}});
});
test('her entries never come, ON: the record stays as it is, the app works, and turning OFF removes the day at once', async ({browser}) => {
  const a = await first(browser, true); await a.context.close(); const before = await received();
  const b = await device(browser, {sharing: true, http: 'held'}); await b.linked(); await sleep(4000); expect((await received()).shared).toEqual(before.shared);
  await b.page.evaluate(() => showView('settings')); const tick = b.page.locator('#partner-share-daily-tasks'); await expect(tick).toBeChecked();
  const from = Date.now(); await tick.uncheck(); await expect.poll(async () => holdsDay((await received()).shared), {timeout: 5000, intervals: [10]}).toBe(false);
  if (process.env.TOTALS_MEASURE) console.log('SEEN OFF pressed, day gone after', Date.now() - from, 'ms');
  await expect(b.page.locator('#partner-sees-note')).toHaveText('Saved. This list is up to date.'); expect((await received()).shared.partnerView?.soFar?.deepMin ?? null).not.toBe(0);
  await tick.check(); await sleep(1500); expect(holdsDay((await received()).shared)).toBe(false); // ON waits for her entries
  b.http = 'on'; await becomes(75); expect(holdsDay((await received()).shared)).toBe(true); await expect(b.page.locator('#partner-sees-note')).toHaveText('Saved. This list is up to date.', {timeout: 20000});
});
test('OFF pressed without a connection goes first when it is back, before her entries are read again', async ({browser}) => {
  const a = await first(browser, true); await a.offline(); await a.page.evaluate(() => showView('settings')); await a.page.locator('#partner-share-daily-tasks').uncheck(); await sleep(500); expect(holdsDay((await received()).shared)).toBe(true);
  await a.online('held'); await expect.poll(async () => holdsDay((await received()).shared), {timeout: 5000}).toBe(false); expect((await received()).shared.partnerView?.soFar?.deepMin ?? null).not.toBe(0);
  a.http = 'on'; await becomes(75); expect(holdsDay((await received()).shared)).toBe(false);
});

// Review M1. Device a has sharing OFF, sent that, and has not read her entries since it reconnected. Another device turns ON, sends the day and
// closes. MORE matters: without an entry that a does not have, it counts as loaded and the case proves nothing.
const day = async () => holdsDay((await received()).shared), gone = (timeout = 5000) => expect.poll(day, {timeout, intervals: [20]}).toBe(false);
/** `__lag`: ms that each message to the server waits, in order. `__deaf`: nothing the server says is heard, and the line looks alive. */
const line = context => context.addInitScript(() => { window.__lag = 0; window.__deaf = false; const Real = window.WebSocket, later = window.setTimeout.bind(window);
  window.WebSocket = class extends Real { constructor(...args) { super(...args); let queue = Promise.resolve(); const send = Real.prototype.send.bind(this); this.addEventListener('message', event => { if (window.__deaf) event.stopImmediatePropagation(); });
    this.send = data => { if (!window.__lag) return send(data); const wait = new Promise(done => later(done, window.__lag)); queue = queue.then(() => wait).then(() => { try { send(data); } catch {} }); }; } }; });
async function offAndUnread(browser) {
  await room(false); const context = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: ZONE, serviceWorkers: 'block'}); devices.push(context); await line(context);
  const a = await device(browser, {sharing: false, context}); await a.linked(); await a.loaded(1); await becomes(75); await sleep(1200);
  await a.offline(); await addEntry(MORE); await a.online('held'); await a.linked(); expect(await a.page.evaluate(() => [partnerEntriesKnown(), _lastSharedPayloadSignature.startsWith('off|')])).toEqual([false, true]); return a;
}
async function onElsewhere(browser, n = 2) { const c = await device(browser, {sharing: false}); await c.linked(); await c.loaded(n); await c.page.evaluate(() => setPartnerDailyTaskSharing(true)); await expect.poll(day, {timeout: 20000}).toBe(true); await sleep(800); await c.context.close(); }
const heardOn = a => a.page.waitForFunction(() => settings.partnerShareDailyTasks === true, null, {timeout: 20000});
const offChoice = async () => (await read(`rooms/uid_${HER}/settings/partnerShareDailyTasks`));
test('OFF after another device turned ON, her entries not read: the day goes at once, also with another screen opened', async ({browser}) => {
  const a = await offAndUnread(browser); await onElsewhere(browser); await heardOn(a);
  await a.page.evaluate(() => { setPartnerDailyTaskSharing(false); showView('today'); }); await gone(); await expect.poll(offChoice).toBe(false); a.http = 'on'; await becomes(115); expect(await day()).toBe(false);
});
test('the same on a slow line, the app closed 0.7 s after OFF', async ({browser}) => {
  const a = await offAndUnread(browser); await onElsewhere(browser); await heardOn(a); await sleep(500);
  await a.page.evaluate(() => { window.__lag = 500; setPartnerDailyTaskSharing(false); }); await sleep(700); await a.page.close(); await gone(); expect(await offChoice()).toBe(false);
});
test('the same without a connection: the day goes when it is back, before her entries are read', async ({browser}) => {
  const a = await offAndUnread(browser); await onElsewhere(browser); await heardOn(a); await a.offline();
  await a.page.evaluate(() => { setPartnerDailyTaskSharing(false); showView('today'); }); await sleep(500); expect(await day()).toBe(true); await a.online('held'); await a.linked(); await gone(); await expect.poll(offChoice).toBe(false);
});
test('OFF heard, not pressed: the device that pressed it closed before the day was gone, this one removes it', async ({browser}) => {
  const a = await offAndUnread(browser); await onElsewhere(browser); await heardOn(a); const at = Date.now();
  await env.rtdb.seed(`rooms/uid_${HER}/settings`, {...await read(`rooms/uid_${HER}/settings`), partnerShareDailyTasks: false, _partnerShareChoice: {on: false, at, over: []}, _savedAt: at});
  await a.page.waitForFunction(() => settings.partnerShareDailyTasks === false, null, {timeout: 20000}); await gone();
});
// This device never heard ON: the tick still says OFF, so OFF is pressed by ticking and unticking.
const offAgain = a => a.page.evaluate(() => { setPartnerDailyTaskSharing(true); setPartnerDailyTaskSharing(false); showView('today'); });
for (const unread of [true, false]) test(`ON was never heard, no connection, her entries ${unread ? 'not read' : 'the same as here'}: OFF removes the day when it is back`, async ({browser}) => {
  let a; if (unread) a = await offAndUnread(browser); else { await room(false); a = await device(browser, {sharing: false}); await a.linked(); await a.loaded(1); await becomes(75); await sleep(1200); }
  await a.offline(); await onElsewhere(browser, unread ? 2 : 1); expect(await a.page.evaluate(() => settings.partnerShareDailyTasks)).toBe(false);
  await offAgain(a); await a.online('held'); await a.linked(); await gone(); await expect.poll(offChoice).toBe(false); await sleep(1000); expect(await day()).toBe(false);
});
test('ON was never heard, a line that only looks alive, her entries not read: OFF removes the day at once', async ({browser}) => {
  const a = await offAndUnread(browser); await a.page.evaluate(() => { window.__deaf = true; }); await onElsewhere(browser); expect(await a.page.evaluate(() => settings.partnerShareDailyTasks)).toBe(false);
  await offAgain(a); await gone();
});
// Review S1. A device that is open and loaded hears of a new entry before it has read it; then a plan changes.
const newTask = async () => { await seed(`rooms/uid_${HER}/calendarPlans/cal1:${TODAY}/items/1`, {id: 'p2', task: 'New task', when: '', done: false, kind: 'task', updatedAt: NOW, updatedBy: 'x'}); await seed(`rooms/uid_${HER}/calendarPlans/cal1:${TODAY}/updatedAt`, NOW); };
for (const sharing of [true, false]) for (const wait of [300, null]) test(`sharing ${sharing ? 'ON' : 'OFF'}: time logged elsewhere and then a changed plan, this open device reads ${wait ? `after ${wait} ms` : 'later'}: the total is not lowered`, async ({browser}) => {
  const a = await first(browser, sharing); if (wait) await a.page.route(url => url.port === String(env.emulatorPort), async route => { await sleep(wait); await route.continue().catch(() => {}); }); else a.http = 'held';
  const c = await device(browser, {sharing}); await c.linked(); await c.loaded(1); await sleep(800); await addEntry(MORE); await becomes(115); await expect.poll(async () => (await received()).pub.deepHrsToday).toBe(1.9); const stop = watch();
  if (wait) await sleep(100); await newTask(); await sleep(1500); await a.page.evaluate(() => { publishPublicStats(); }); await sleep(1500); never(await stop(), 115, sharing, 2);
  a.http = 'on'; await a.loaded(2); await c.context.close(); await addEntry(entry('e10', 'Pay the bill', '12:00', '12:10')); await becomes(125); // this device still sends
});
test('entries one after another and a deletion on an open device all reach the partner', async ({browser}) => {
  const a = await first(browser, true); for (let i = 0; i < 6; i++) await addEntry(entry(`k${i}`, `K${i}`, `12:${i}0`, `12:${i}5`)); await becomes(105); await a.loaded(7); await a.page.evaluate(() => deleteEntry('k1')); await becomes(100);
});
