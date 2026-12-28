// TASK-107 (DECISIONS #76) — the planning streak and "planned and done", for both people.
//
// Two real pages: the partner (Alyssa) runs her own app against her own plan records and publishes her numbers; the viewer sees
// their own numbers and hers. Real Firebase database SDK, RTDB emulator, real firebase.rules.json (tests/household-env.mjs,
// without Meal Prep). Every clock is fixed. Synthetic data only. Set PLANNING_NUMBERS_SHOTS=<folder> to keep the screenshots.
import {test, expect} from '@playwright/test';
import path from 'node:path';

import {startHouseholdEnv, PEOPLE} from './household-env.mjs';

const HER = PEOPLE.alyssa.uid, ME = PEOPLE.me.uid, SHARED = `uid_${HER}/shared`;
const MANILA = 'Asia/Manila', MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const PC = {width: 1280, height: 900}, PHONE = {width: 360, height: 740}, PHONE_390 = {width: 390, height: 844};
const NOW = Date.parse('2026-12-24T15:00:00+08:00'); // Thursday afternoon: Wednesday is over
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);
const back = days => new Date(Date.parse('2026-12-24') - days * DAY).toISOString().slice(0, 10);
let env, seq = 0;

test.use({serviceWorkers: 'block'});
test.describe.configure({timeout: 120000});
test.beforeAll(async () => { env = await startHouseholdEnv({meals: false, seed: false}); });
test.afterAll(async () => { await env?.stop(); });

const base = (id, date, extra) => ({id, task: `PRIVATE task ${++seq}`, when: '', done: false, kind: 'task', updatedAt: NOW - HOUR, updatedBy: 'test', ...extra});
const byHand = (date, hhmm, extra = {}) => base(`p${at(date, hhmm).toString(36)}${(++seq).toString(36).padStart(4, '0')}`, date, extra);
const byAi = (date, extra = {}) => { const id = `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`; return base(`api1_${id}`, date, {creationActionId: `act1_${id}`, ...extra}); };
const done = (date, hhmm) => ({done: true, doneAt: at(date, hhmm)});
const calendarDay = (date, items, created = '08:30') => ({createdAt: at(date, created), updatedAt: NOW - HOUR, timezone: MANILA, items});
const fact = who => ({schemaVersion: 1, id: `ca1-${who}`, activatedAtMs: at('2026-08-01', '09:00'), timezone: MANILA, activationDate: '2026-08-01', deviceId: 'phone'});

/** Seven finished days: 20 planned (three a day, two on the oldest), 14 done, 2 late, 3 added after noon (1 done). */
function workedWeek(make) {
  const plans = {};
  for (let i = 1; i <= 7; i++) {
    const date = back(i), next = back(i - 1);
    const items = [make(date, done(date, '20:00')), make(date, i <= 2 ? done(next, '13:00') : done(next, '02:00'))];
    if (i <= 6) items.push(make(date, i <= 4 || i === 5 ? (i <= 3 ? {} : done(date, '17:00')) : {}));
    if (i <= 3) items.push(byHand(date, '15:00', i === 1 ? done(date, '19:00') : {}));
    plans[`cal1:${date}`] = calendarDay(date, items);
  }
  return plans;
}
async function setup({mine = {}, hers = {}, sharing = true, room = {}} = {}) {
  for (const [uid, who, records] of [[ME, 'me', mine], [HER, 'her', hers]]) {
    await env.rtdb.seed(`uid_${uid}/shared`, null);
    await env.rtdb.seed(`rooms/uid_${uid}`, {settings: {timezone: MANILA, partnerShareDailyTasks: who === 'her' ? sharing : false, _savedAt: NOW - DAY},
      ...(records.legacy ? {plans: records.legacy} : {calendarPlanAuthority: {[fact(who).id]: fact(who)}, calendarPlans: records}), ...(who === 'me' ? room : {})});
  }
  await env.rtdb.seed(`uid_${HER}/partnerUid`, ME);
  await env.rtdb.seed(`uid_${ME}/partnerUid`, HER);
}
/** The TASK-018 completion server: nothing was completed late. With `state.down` it does not answer. The page may only connect to
 *  this PC (the harness's CSP), so the app's call to it is sent to a path of the test server and answered here. */
async function completionServer(page, who, state) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => real(/\/chronasenseCompletionApi$/.test(String(input)) ? '/test-completion-server' : input, init);
  });
  await page.route('**/test-completion-server', async route => {
    state.asked = (state.asked || 0) + 1;
    if (state.down) return route.abort();
    const {identities = []} = route.request().postDataJSON();
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({outcome: 'CONFIRMED', uid: PEOPLE[who].uid, timezone: MANILA,
      views: identities.map(identity => ({identity, state: 'unfinished', record: null, itemHash: null, sourceRevision: 'r'}))})});
  });
}
/** Before the app starts: keeps a list of everything it writes to a `/shared` node (`__writes`), and can hold back the server's
 *  answers about the stored plans until `__answer()` (a slow first load), or start without a connection. */
const watchDatabase = ({hold = false, offline = false} = {}) => page => page.addInitScript(({hold, offline}) => {
  window.__writes = []; let waiting = hold ? [] : null;
  window.__answer = () => { const calls = waiting; waiting = null; calls.forEach(call => call()); };
  const ready = setInterval(() => {
    if (typeof fbDb === 'undefined' || !fbDb) return;
    clearInterval(ready);
    if (offline) fbDb.goOffline();
    const proto = Object.getPrototypeOf(fbDb.ref('x')), held = new Map();
    const query = Object.getPrototypeOf(proto), plans = ref => /\/calendarPlans(\/|$)/.test(String(ref));
    for (const method of ['set', 'update']) {
      const real = proto[method];
      proto[method] = function (value, ...rest) {
        if (/\/shared$/.test(String(this))) window.__writes.push({to: String(this).split('/').at(-2), method, planning: value['partnerView/planning'] || value.partnerView?.planning || null});
        return real.call(this, value, ...rest);
      };
    }
    const {transaction} = proto; // the day goes with this one. Numbers that it only keeps from the stored record were not sent.
    proto.transaction = function (make, ...rest) {
      if (!/\/shared$/.test(String(this))) return transaction.call(this, make, ...rest);
      const write = {to: String(this).split('/').at(-2), method: 'transaction', planning: null}; window.__writes.push(write);
      return transaction.call(this, stored => { const value = make(stored), numbers = value?.partnerView?.planning || null;
        write.planning = numbers && numbers.updatedAt !== stored?.partnerView?.planning?.updatedAt ? numbers : null; return value; }, ...rest);
    };
    const {on, off, once} = query;
    const later = (ref, callback) => (...answer) => waiting && plans(ref) ? waiting.push(() => { if (!callback.stopped) callback(...answer); }) : callback(...answer);
    query.on = function (event, callback, ...rest) {
      if (!plans(this)) return on.call(this, event, callback, ...rest);
      const wrapped = later(this, callback); held.set(callback, wrapped); callback.stopped = false;
      on.call(this, event, wrapped, ...rest); return callback;
    };
    query.off = function (event, callback, ...rest) { if (callback) callback.stopped = true; return off.call(this, event, held.get(callback) || callback, ...rest); };
    query.once = async function (...args) {
      const answer = await once.apply(this, args);
      if (waiting && plans(this)) await new Promise(resolve => waiting.push(resolve));
      return answer;
    };
  }, 2);
}, {hold, offline});
async function open(browser, who, {now = NOW, size = PC, sharing = true, newDevice = false, server = {}, before, context} = {}) {
  context ||= await browser.newContext({viewport: size, timezoneId: MANILA, serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.install({time: now});
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await completionServer(page, who, server); // added last, so it wins over the line above
  await before?.(page);
  if (!newDevice) await page.addInitScript(([key, value]) => { try { if (!localStorage.getItem(key)) localStorage.setItem(key, value); } catch {} },
    [`ta3-settings:uid_${PEOPLE[who].uid}`, JSON.stringify({timezone: MANILA, intervalMin: 30, sleepSetupDone: true, presets: [], templates: [],
      partnerShareDailyTasks: who === 'alyssa' && sharing, _savedAt: NOW - DAY})]);
  await page.goto(env.url(who));
  await expect(page.locator('#household-numbers')).toBeVisible({timeout: 30000});
  return {context, page, card: page.locator('#household-numbers'), mine: page.locator('#household-numbers-mine'), theirs: page.locator('#household-numbers-partner')};
}
const shared = () => env.rtdb.read(SHARED);
/** Settings saves a deadline in server time, and the emulator has the real time: here the server's clock agrees with the test's clock. */
const sameClock = page => page.evaluate(() => { PlanByDeadlineSync.serverTimeNow = () => Date.now(); });
/** Her app opens, publishes numbers that satisfy `ready`, and closes. */
async function publishHers(browser, ready, options) {
  const her = await open(browser, 'alyssa', options);
  await expect.poll(async () => { const view = (await shared())?.partnerView; return view ? ready(view) : false; }, {timeout: 30000}).toBe(true);
  await her.context.close();
}
async function shot(page, name) {
  if (!process.env.PLANNING_NUMBERS_SHOTS) return;
  await page.locator('#household-numbers').scrollIntoViewIfNeeded();
  await page.locator('#household-numbers').screenshot({path: path.join(process.env.PLANNING_NUMBERS_SHOTS, `${name}.png`),
    style: 'nav,.bottom-nav,#bottom-nav{visibility:hidden!important}'}); // the fixed phone menu would cover part of a tall card
}
/** Text-only zoom: the app's sizes are in px, so every element of the My Day home gets twice its own size. */
const bigText = page => page.evaluate(() => {
  const sizes = [...document.querySelectorAll('#household-dashboard *')].map(el => [el, parseFloat(getComputedStyle(el).fontSize)]);
  for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
});
const fits = page => page.evaluate(() => {
  const card = document.getElementById('household-numbers'), box = card.getBoundingClientRect();
  return document.documentElement.scrollWidth <= innerWidth
    && [...card.querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return !r.width || (r.left >= box.left - 1 && r.right <= box.right + 1 && el.scrollWidth <= el.clientWidth + 1 || getComputedStyle(el).display === 'inline'); });
});
const SIZES = [['360', PHONE, false], ['390', PHONE_390, false], ['1280', PC, false], ['360-text200', PHONE, true], ['1280-text200', PC, true]];
async function everySize(page, name) {
  for (const [label, size, big] of SIZES) {
    await page.setViewportSize(size);
    if (big) await bigText(page);
    expect(await fits(page), `${name} ${label}`).toBe(true);
    await shot(page, `${name}-${label}`);
    if (big) await page.evaluate(() => document.querySelectorAll('#household-dashboard *').forEach(el => { el.style.fontSize = ''; }));
  }
}

test('both people with numbers: planned by AI and by hand count the same, on both sides, and no task text is shared', async ({browser}) => {
  await setup({mine: workedWeek(byAi), hers: workedWeek((date, extra) => byHand(date, '08:30', extra))});
  const recordsBefore = await env.rtdb.read(`rooms/uid_${ME}/calendarPlans`);
  await publishHers(browser, view => view.planning?.days7.planned === 20);
  const {planning} = (await shared()).partnerView;
  expect(planning.days7).toEqual({planned: 20, done: 14, late: 2, added: 3, addedDone: 1, days: 7, unknownDays: 0});
  expect(planning.through).toBe(back(1));
  expect(JSON.stringify(planning)).not.toContain('PRIVATE');
  const viewer = await open(browser, 'me');
  try {
    for (const column of [viewer.mine, viewer.theirs]) {
      await expect(column).toContainText('14 of 20 planned tasks done 70%', {timeout: 30000});
      await expect(column).toContainText('2 done late · 3 added during the day, 1 done');
      await expect(column).toContainText('0-day planning streak Best 7'); // today's noon passed without a plan
    }
    await expect(viewer.theirs).toContainText(/Updated (just now|\d+ min ago)/);
    await expect(viewer.theirs).not.toContainText('PRIVATE');
    await expect(viewer.theirs.locator('button,input,a[href]')).toHaveCount(0);
    const summary = viewer.card.locator('summary');
    expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await summary.focus(); await viewer.page.keyboard.press('Enter');
    await expect(viewer.card).toContainText('also when added in the afternoon');
    await viewer.page.evaluate(() => HouseholdMyDay.refresh());
    await expect(viewer.card.locator('details')).toHaveAttribute('open', '');
    await everySize(viewer.page, 'both-numbers-help-open');
    await summary.click();
    await everySize(viewer.page, 'both-numbers');
    expect(await env.rtdb.read(`rooms/uid_${ME}/calendarPlans`)).toEqual(recordsBefore);
  } finally { await viewer.context.close(); }
});

test('one streak on every screen, and it changes everywhere when a plan is made or a deadline is saved', async ({browser}) => {
  const mine = {};
  for (const i of [1, 2, 3]) mine[`cal1:${back(i)}`] = calendarDay(back(i), [byAi(back(i))], '10:00');
  await setup({mine});
  const {page, context, mine: column} = await open(browser, 'me', {now: at(back(0), '10:30')});
  const everywhere = async text => {
    await expect(page.locator('#household-planning-status')).toContainText(text, {timeout: 30000});
    await expect(column).toContainText(text);
    for (const place of ['#plan-strip .plan-streak', '#partner-card']) await expect.poll(() => page.locator(place).first().textContent()).toContain(text);
    await page.evaluate(() => showView('settings'));
    await expect(page.locator('#plan-by-deadline-settings')).toContainText(text);
    await page.evaluate(() => showView('today'));
  };
  try {
    await everywhere('3-day planning streak');
    await page.evaluate(() => showView('settings'));
    await expect(page.locator('#plan-by-deadline-time')).toHaveValue('12:00');
    await expect(page.locator('#plan-by-deadline-settings')).toContainText('Noon (12:00) applies until you save a time.');
    await expect(page.locator('#plan-by-deadline-settings')).toContainText('Today: not planned yet');
    await page.evaluate(() => showView('today'));
    await page.evaluate(() => { PlanAuthority.addItem({destination: PlanAuthority.current(), item: createPlanItem('A task', '', 'task')}); });
    await everywhere('4-day planning streak');
    // Deleted before the deadline: no plan for today any more (owner, 2026-12-24). A new task makes one again.
    await page.evaluate(() => removePlanItem(PlanAuthority.items(PlanAuthority.current())[0].id));
    await everywhere('3-day planning streak');
    await page.evaluate(() => { PlanAuthority.addItem({destination: PlanAuthority.current(), item: createPlanItem('Another task', '', 'task')}); });
    await everywhere('4-day planning streak');
    // 11:00 is saved at 10:30, so it governs today; the earlier days keep noon and are not judged again.
    await sameClock(page);
    await page.evaluate(() => showView('settings'));
    await page.locator('#plan-by-deadline-time').fill('11:00');
    await page.locator('#plan-by-deadline-settings button', {hasText: 'Save'}).click();
    await expect(page.locator('#plan-by-deadline-settings')).toContainText('Today: planned in time');
    await everywhere('4-day planning streak');
  } finally { await context.close(); }
});

test('no data yet, unknown days, and a partner whose app sends no numbers', async ({browser}) => {
  await setup();
  await env.rtdb.seed(SHARED, {schemaVersion: 1, publisher: {timezone: MANILA, dateKey: back(0), updatedAt: NOW - MIN, displayName: 'Alyssa'},
    today: {dateKey: back(0)}, tomorrow: {dateKey: back(-1), prepStatus: 'not-prepared'}, partnerView: {today: {dateKey: back(0), dailyTasksShared: true}, tomorrow: {dateKey: back(-1)}}});
  let viewer = await open(browser, 'me');
  await expect(viewer.mine).toContainText('No planned tasks yet', {timeout: 30000});
  await expect(viewer.mine).not.toContainText('%');
  await expect(viewer.theirs).toContainText('No numbers from Alyssa yet.');
  await everySize(viewer.page, 'no-data');
  // Impossible numbers from a broken or changed client are refused, not shown.
  const window = {planned: 5, done: 9, late: 0, added: 0, addedDone: 0, days: 5, unknownDays: 0};
  await env.rtdb.seed(`${SHARED}/partnerView/planning`, {streak: {current: 9, best: 2}, days7: window, days30: window, through: back(1)});
  await viewer.page.waitForTimeout(1000);
  await expect(viewer.theirs).toContainText('No numbers from Alyssa yet.');
  await viewer.context.close();

  // Old records in the first store: a Brain Dump task with nothing that says when the day was planned.
  const dump = date => ({id: `bdp1|old${date}`, task: 'PRIVATE old', done: true, doneAt: at(date, '18:00'), updatedAt: NOW - HOUR, updatedBy: 'test'});
  const legacy = {[back(1)]: {items: [byHand(back(1), '09:00', done(back(1), '18:00'))]}, [back(2)]: {items: [dump(back(2))]}, [back(3)]: {items: [dump(back(3))]}};
  await setup({mine: {legacy}, hers: {legacy: {[back(2)]: {items: [dump(back(2))]}}}});
  await publishHers(browser, view => view.planning?.days7.unknownDays === 1, {now: at(back(0), '10:00')});
  viewer = await open(browser, 'me', {now: at(back(0), '10:05')});
  try {
    await expect(viewer.mine).toContainText('At least 1-day planning streak', {timeout: 30000});
    await expect(viewer.mine).toContainText('2 days unknown, not counted');
    await expect(viewer.mine).toContainText(/not known if the plan was made in time\. The streak counts from the day after\./);
    await expect(viewer.theirs).toContainText('Unknown');
    await expect(viewer.theirs).not.toContainText('%');
    await everySize(viewer.page, 'unknown-days');
  } finally { await viewer.context.close(); }
});

test('partner sharing: numbers go when it is turned off, come back with it, and are marked when they are old', async ({browser}) => {
  await setup({mine: workedWeek(byAi), hers: workedWeek(byAi)});
  const viewer = await open(browser, 'me'), her = await open(browser, 'alyssa');
  try {
    await expect(viewer.theirs).toContainText('14 of 20 planned tasks done', {timeout: 30000});
    await her.page.evaluate(() => setPartnerDailyTaskSharing(false));
    await expect(viewer.theirs).toContainText('isn’t sharing planning numbers', {timeout: 15000});
    await expect(viewer.theirs).not.toContainText(/planned tasks done|streak/);
    expect((await shared()).partnerView.planning).toBeUndefined();
    await everySize(viewer.page, 'sharing-off');
    await her.page.evaluate(() => setPartnerDailyTaskSharing(true));
    await expect(viewer.theirs).toContainText('14 of 20 planned tasks done', {timeout: 15000});
    // The next evening. Her app stayed closed.
    await her.context.close();
    await viewer.page.clock.fastForward(26 * HOUR);
    await expect(viewer.theirs).toContainText('These are not today’s numbers.', {timeout: 15000});
    await expect(viewer.theirs).toContainText('Updated 1 d ago');
    await everySize(viewer.page, 'partner-old');
  } finally { await her.context.close(); await viewer.context.close(); }
});

for (const [name, next] of [['a direct change of account', 'cs-other'], ['signing out', null]]) {
  test(`${name} leaves no number of either person behind`, async ({browser}) => {
    await setup({mine: workedWeek(byAi), hers: workedWeek(byAi)});
    await publishHers(browser, view => view.planning?.days7?.planned === 20);
    const {context, page, mine, theirs} = await open(browser, 'me');
    try {
      for (const column of [mine, theirs]) await expect(column).toContainText('14 of 20 planned tasks done', {timeout: 30000});
      // Read in the same moment as the change, so that a later refresh cannot hide a flash of the old numbers.
      expect(await page.evaluate(uid => {
        if (uid) __householdTest.auth.switchTo(uid); else __householdTest.auth.signOut();
        HouseholdMyDay.refresh();
        return [partnerViewShared, document.getElementById('household-numbers').textContent.includes('14 of 20')];
      }, next)).toEqual([null, false]);
      await page.waitForTimeout(1500);
      for (const column of [mine, theirs]) await expect(column).not.toContainText('14 of 20');
    } finally { await context.close(); }
  });
}

test('no extra writes: time passing and logged time leave the numbers and the plan records alone', async ({browser}) => {
  await setup({hers: workedWeek(byAi)});
  const her = await open(browser, 'alyssa');
  try {
    await expect.poll(async () => (await shared())?.partnerView?.planning?.days7.planned, {timeout: 30000}).toBe(20);
    const before = await shared(), plans = await env.rtdb.read(`rooms/uid_${HER}/calendarPlans`);
    await her.page.evaluate(() => { for (let i = 0; i < 20; i++) publishSharedAccountability(); });
    for (let minute = 0; minute < 20; minute++) await her.page.clock.fastForward(MIN);
    await her.page.evaluate(() => { for (let i = 0; i < 20; i++) publishSharedAccountability(); });
    expect(await shared()).toEqual(before);
    await her.page.evaluate(async minute => { const now = Date.now(); openRetroLogPrefilled(now - 40 * minute, now - 20 * minute, 'Reading', 'learning'); await saveRetroEntry(); }, MIN);
    await her.page.waitForTimeout(1000);
    // Logged time is news, so everything is sent once more: the same numbers, confirmed at that moment.
    const {updatedAt, ...after} = (await shared()).partnerView.planning, {updatedAt: earlier, ...same} = before.partnerView.planning;
    expect(after).toEqual(same); expect(updatedAt).toBeGreaterThanOrEqual(earlier);
    expect(await env.rtdb.read(`rooms/uid_${HER}/calendarPlans`)).toEqual(plans);
  } finally { await her.context.close(); }
});

// ── TASK-107 review, round 2: nothing false while plans load ──
/** `days` finished days, one planned task each, all done: the streak and the counts are `days`. */
const manyDays = days => Object.fromEntries(Array.from({length: days}, (_, i) => [`cal1:${back(i + 1)}`, calendarDay(back(i + 1), [byAi(back(i + 1), done(back(i + 1), '20:00'))])]));
const OLD = {streak: {current: 41, best: 55}, days7: {planned: 9, done: 8, late: 0, added: 0, addedDone: 0, days: 7, unknownDays: 0},
  days30: {planned: 33, done: 30, late: 0, added: 0, addedDone: 0, days: 30, unknownDays: 0}, through: back(2), updatedAt: NOW - 20 * HOUR};
/** What her other phone sent yesterday evening. */
const sentYesterday = () => env.rtdb.seed(SHARED, {schemaVersion: 1, publisher: {timezone: MANILA, dateKey: back(1), updatedAt: OLD.updatedAt, displayName: 'Alyssa'},
  today: {dateKey: back(1)}, tomorrow: {dateKey: back(0), prepStatus: 'not-prepared'},
  partnerView: {today: {dateKey: back(1), dailyTasksShared: true}, tomorrow: {dateKey: back(0)}, planning: OLD}});
const writes = page => page.evaluate(() => window.__writes);
const numbersSent = async page => (await writes(page)).filter(write => write.planning).map(({planning}) => [planning.streak.current, planning.streak.best, planning.days7.planned, planning.days30.planned]);
const freshPublisher = () => expect.poll(async () => (await shared())?.publisher?.updatedAt, {timeout: 30000}).toBeGreaterThanOrEqual(NOW);

test('a new device with 120 days of plans sends the numbers once, and only the right ones', async ({browser}) => {
  await setup({hers: manyDays(120)}); await sentYesterday();
  const her = await open(browser, 'alyssa', {newDevice: true, before: watchDatabase()});
  try {
    await expect.poll(async () => (await shared()).partnerView.planning.streak.best, {timeout: 40000}).toBe(120);
    await her.page.waitForTimeout(1500);
    const all = await writes(her.page);
    expect(await numbersSent(her.page)).toEqual([[0, 120, 7, 30]]); // today's noon passed without a plan
    expect(all.length, JSON.stringify(all.map(write => write.method))).toBeLessThanOrEqual(3);
    await expect(her.mine).toContainText('7 of 7 planned tasks done');
  } finally { await her.context.close(); }
});

test('the app is closed while plans still load: the last good numbers stay, with their own time', async ({browser}) => {
  await setup({hers: manyDays(10)}); await sentYesterday();
  const her = await open(browser, 'alyssa', {newDevice: true, before: watchDatabase({hold: true})});
  await freshPublisher(); // the rest of her day is sent without waiting
  await expect(her.mine).toContainText('Loading your plans.');
  await expect(her.mine).not.toContainText(/streak|%/);
  await everySize(her.page, 'loading');
  const settingsText = her.page.locator('#plan-by-deadline-settings');
  await her.page.evaluate(() => showView('settings'));
  await expect(settingsText).toContainText('Loading your plans…');
  await expect(settingsText).not.toContainText('until you save a time'); // a saved time may still be on its way
  await her.page.evaluate(() => showView('today'));
  await her.page.evaluate(() => publishSharedAccountability());
  await her.page.waitForTimeout(500);
  expect(await numbersSent(her.page)).toEqual([]);
  await her.context.close();
  const now = await shared();
  expect(now.partnerView.planning).toEqual(OLD);
  expect(now.partnerView.today.dateKey).toBe(back(0));
  const viewer = await open(browser, 'me');
  try {
    await expect(viewer.theirs).toContainText('8 of 9 planned tasks done', {timeout: 30000});
    await expect(viewer.theirs).toContainText('These are not today’s numbers.');
    await expect(viewer.theirs).toContainText('Updated 20 h ago');
  } finally { await viewer.context.close(); }
});

test('started without a connection: old numbers are not sent as new, and the change made meanwhile elsewhere is counted', async ({browser}) => {
  const nine = manyDays(9), five = Object.fromEntries(Object.entries(nine).slice(0, 5));
  await setup({hers: five});
  const first = await open(browser, 'alyssa');
  await expect.poll(async () => (await shared())?.partnerView?.planning?.streak.best, {timeout: 30000}).toBe(5);
  await first.page.close();
  // Another device adds four older days. This one starts offline and does not know that.
  await env.rtdb.seed(`rooms/uid_${HER}/calendarPlans`, nine);
  await sentYesterday();
  const her = await open(browser, 'alyssa', {context: first.context, before: watchDatabase({offline: true})});
  try {
    await expect(her.mine).toContainText('5 of 5 planned tasks done', {timeout: 30000}); // the own screen shows what this device holds
    await her.page.evaluate(() => { publishSharedAccountability(); });
    await her.page.waitForTimeout(1000);
    expect(await numbersSent(her.page)).toEqual([]);
    await her.page.evaluate(() => fbDb.goOnline());
    await expect.poll(async () => (await shared()).partnerView.planning.streak.best, {timeout: 40000}).toBe(9);
    expect(await numbersSent(her.page)).toEqual([[0, 9, 7, 9]]);
  } finally { await her.context.close(); }
});

test('the account changes while plans load: no number of one account reaches the other', async ({browser}) => {
  await setup({hers: manyDays(10)}); await sentYesterday();
  const her = await open(browser, 'alyssa', {newDevice: true, before: watchDatabase({hold: true})});
  try {
    await freshPublisher();
    await her.page.evaluate(() => __householdTest.auth.switchTo('cs-other'));
    await her.page.waitForTimeout(500);
    await her.page.evaluate(() => { __answer(); publishSharedAccountability(); });
    await her.page.waitForTimeout(1500);
    expect((await writes(her.page)).filter(write => write.planning || write.to !== `uid_${HER}`)).toEqual([]);
    expect((await shared()).partnerView.planning).toEqual(OLD);
    await her.page.evaluate(uid => __householdTest.auth.switchTo(uid), HER);
    await expect.poll(async () => (await shared()).partnerView.planning.streak.best, {timeout: 40000}).toBe(10);
    expect(await numbersSent(her.page)).toEqual([[0, 10, 7, 10]]);
  } finally { await her.context.close(); }
});

test('an account that has no plans at all sends that, and does not wait for ever', async ({browser}) => {
  await setup();
  await publishHers(browser, view => view.planning?.days30.planned === 0 && view.planning.streak.best === 0, {newDevice: true});
  const viewer = await open(browser, 'me');
  try { await expect(viewer.theirs).toContainText('No planned tasks yet', {timeout: 30000}); } finally { await viewer.context.close(); }
});

test('tasks finished after their day: numbers wait for the server check, today’s list does not', async ({browser}) => {
  await setup({hers: {...workedWeek(byAi), [`cal1:${back(0)}`]: calendarDay(back(0), [byAi(back(0))])}}); await sentYesterday();
  const server = {down: true}, her = await open(browser, 'alyssa', {server, newDevice: true, before: watchDatabase()});
  try {
    const list = async () => ((await shared()).partnerView.today.dailyTasks || []).map(task => !!task.done);
    await expect.poll(list, {timeout: 30000}).toEqual([false]);
    await expect.poll(() => server.asked, {timeout: 15000}).toBeGreaterThan(0);
    await her.page.evaluate(() => { const target = PlanAuthority.current(), item = PlanAuthority.items(target)[0];
      PlanAuthority.updateItem({sourceTarget: target, itemId: item.id, changes: {done: true, doneAt: Date.now()}, stamp: value => ({...value, updatedAt: Date.now(), updatedBy: 'test'})});
      publishSharedAccountability(); });
    await expect.poll(list, {timeout: 15000}).toEqual([true]);
    expect((await shared()).partnerView.planning).toEqual(OLD);
    expect(await numbersSent(her.page)).toEqual([]);
    server.down = false; // it answers again: the app asks by itself
    for (let i = 0; i < 4; i++) await her.page.clock.fastForward(MIN);
    await expect.poll(async () => (await shared()).partnerView.planning.days7.done, {timeout: 20000}).toBe(14);
  } finally { await her.context.close(); }
});

test('the first deadline, saved in the afternoon, does not turn a late plan into one made in time', async ({browser}) => {
  await setup({mine: {...manyDays(3), [`cal1:${back(0)}`]: calendarDay(back(0), [byHand(back(0), '13:30')], '13:30')}});
  const {page, context, mine} = await open(browser, 'me');
  try {
    await expect(mine).toContainText('0-day planning streak Best 3', {timeout: 30000});
    await sameClock(page);
    await page.evaluate(() => showView('settings'));
    await page.locator('#plan-by-deadline-time').fill('20:00');
    await page.locator('#plan-by-deadline-settings button', {hasText: 'Save'}).click();
    await expect(page.locator('#plan-by-deadline-settings')).toContainText('Today still counts until 12:00. 20:00 applies from the next day.');
    await expect(page.locator('#plan-by-deadline-settings')).toContainText('0-day planning streak');
    await page.evaluate(() => showView('today'));
    await expect(mine).toContainText('0-day planning streak Best 3');
    await expect(mine).toContainText('3 of 3 planned tasks done');
  } finally { await context.close(); }
});

test('TASK-114: of two deadlines saved in one morning the last one counts, on both devices, today and tomorrow', async ({browser}) => {
  await setup({mine: manyDays(3)});
  const one = await open(browser, 'me', {now: at(back(0), '05:00')}), two = await open(browser, 'me', {now: at(back(0), '06:00')});
  const settings = page => page.locator('#plan-by-deadline-settings');
  const save = async (page, value) => {
    await sameClock(page);
    await page.evaluate(() => showView('settings'));
    await page.locator('#plan-by-deadline-time').fill(value);
    await settings(page).getByRole('button', {name: 'Save', exact: true}).click();
    await expect(settings(page)).toContainText('Saved.');
  };
  const cutoff = page => page.evaluate(() => new Date(PlanAuthority.planningNumbers().today.deadlineInstantMs + 8 * 3600e3).toISOString().slice(0, 16));
  try {
    await save(one.page, '20:00');
    await expect.poll(() => two.page.evaluate(() => PlanByDeadlineSync.repository.readDeadlines().length), {timeout: 30000}).toBe(1);
    await save(two.page, '07:00');
    await expect.poll(() => one.page.evaluate(() => PlanByDeadlineSync.repository.readDeadlines().at(-1).deadlineTime), {timeout: 30000}).toBe('07:00');
    for (const {page} of [one, two]) {
      await page.evaluate(() => { showView('today'); showView('settings'); });
      await expect(page.locator('#plan-by-deadline-time')).toHaveValue('07:00');
      await expect(settings(page)).not.toContainText('applies from the next day');
      expect(await cutoff(page)).toBe(`${back(0)}T07:00`);
      await page.clock.setSystemTime(at(back(-1), '05:30'));
      expect(await cutoff(page)).toBe(`${back(-1)}T07:00`);
    }
    // Saving the time that is already there is no error, and changes nothing.
    await save(two.page, '07:00');
    expect(await cutoff(two.page)).toBe(`${back(-1)}T07:00`);
  } finally { await one.context.close(); await two.context.close(); }
});

test('TASK-114: a deadline corrected, or changed and changed back, in one evening: Settings says from when it counts, and the next day has it', async ({browser}) => {
  await setup({mine: manyDays(3)});
  const {page, context} = await open(browser, 'me', {now: at(back(0), '05:00')});
  const settings = page.locator('#plan-by-deadline-settings');
  const save = async (value, time) => {
    await page.clock.setSystemTime(at(back(0), time));
    await sameClock(page);
    await page.evaluate(() => showView('settings'));
    await page.locator('#plan-by-deadline-time').fill(value);
    await settings.getByRole('button', {name: 'Save', exact: true}).click();
    await expect(settings).toContainText('Saved.');
  };
  const cutoffAt = async (day, time) => { await page.clock.setSystemTime(at(day, time)); return page.evaluate(() => { PlanAuthority.invalidate(); return new Date(PlanAuthority.planningNumbers().today.deadlineInstantMs + 8 * 3600e3).toISOString().slice(0, 16); }); };
  try {
    await save('08:00', '05:00');
    await save('05:00', '21:00'); await save('08:00', '21:01'); // a mistake, corrected
    await expect(settings).not.toContainText('applies from the next day');
    expect(await cutoffAt(back(-1), '04:30')).toBe(`${back(-1)}T08:00`);
    await save('05:00', '21:02'); await save('20:30', '21:03'); await save('05:00', '21:04'); // changed and changed back
    await expect(settings).toContainText('Today still counts until 08:00. 05:00 applies from the next day.');
    expect(await cutoffAt(back(-1), '04:30')).toBe(`${back(-1)}T05:00`);
    await page.evaluate(() => { showView('today'); showView('settings'); });
    await expect(settings).not.toContainText('applies from the next day');
    await expect(page.locator('#plan-by-deadline-time')).toHaveValue('05:00');
  } finally { await context.close(); }
});

test('TASK-114: one deadline saved while the clock was ten days ahead does not hold back a later one on another device', async ({browser}) => {
  const real = Date.now(), date = days => new Date(real + days * DAY + 8 * HOUR).toISOString().slice(0, 10); // the emulator has the real time
  await setup();
  const one = await open(browser, 'me', {now: real}), settings = page => page.locator('#plan-by-deadline-settings');
  const timeKnown = page => expect.poll(() => page.evaluate(() => Math.abs((PlanByDeadlineSync.serverTimeNow() ?? 0) - Date.now()) < 60000), {timeout: 30000}).toBe(true);
  const save = async (page, value) => {
    await page.evaluate(() => showView('settings'));
    await page.locator('#plan-by-deadline-time').fill(value);
    await settings(page).getByRole('button', {name: 'Save', exact: true}).click();
    await expect(settings(page)).toContainText('Saved.');
  };
  let two;
  try {
    await timeKnown(one.page);
    await one.page.clock.setSystemTime(real + 10 * DAY); await save(one.page, '10:00'); await one.page.clock.setSystemTime(real);
    two = await open(browser, 'me', {now: real});
    await expect.poll(() => two.page.evaluate(() => PlanByDeadlineSync.repository.readDeadlines().length), {timeout: 30000}).toBe(1);
    await timeKnown(two.page);
    await save(two.page, '07:00');
    const cutoffs = page => page.evaluate(async dates => { const {deadlineInstantForCalendarDate: cutoff} = await import('/plan-by-deadline-model.js');
      return dates.map(day => cutoff(day, PlanByDeadlineSync.repository.readDeadlines()) - Date.parse(`${day}T07:00:00+08:00`)); }, [1, 2, 5, 9, 10, 11, 12].map(date));
    for (const {page} of [two, one]) await expect.poll(() => cutoffs(page), {timeout: 30000}).toEqual(Array(7).fill(0));
  } finally { await one.context.close(); await two?.context.close(); }
});

test('a very long name without spaces wraps inside the card', async ({browser}) => {
  await setup();
  const name = 'Mariaalexandraconstantinopolitanawolfeschlegelstein Berg';
  await env.rtdb.seed(SHARED, {schemaVersion: 1, publisher: {timezone: MANILA, dateKey: back(0), updatedAt: NOW - MIN, displayName: name},
    today: {dateKey: back(0)}, tomorrow: {dateKey: back(-1), prepStatus: 'not-prepared'}, partnerView: {today: {dateKey: back(0), dailyTasksShared: true}, tomorrow: {dateKey: back(-1)}, planning: OLD}});
  const viewer = await open(browser, 'me', {size: {width: 320, height: 700}});
  try {
    await expect(viewer.theirs).toContainText('8 of 9 planned tasks done', {timeout: 30000});
    const wide = () => viewer.page.evaluate(() => { const card = document.getElementById('household-numbers').getBoundingClientRect();
      const text = document.createRange(); // the text itself: it can run out of a box that still fits
      return card.right > innerWidth || [...document.querySelectorAll('#household-numbers *')].some(el => { text.selectNodeContents(el); return text.getBoundingClientRect().right > card.right + 1; }); });
    await expect(viewer.theirs).toContainText(name.split(' ')[0]);
    expect(await wide()).toBe(false); await shot(viewer.page, 'long-name-320');
    await bigText(viewer.page);
    expect(await wide()).toBe(false); await shot(viewer.page, 'long-name-320-text200');
  } finally { await viewer.context.close(); }
});

// ── TASK-107 review, round 3: this device's storage is full ──
/** From `__fill()` on, also after the app is opened again, nothing more can be saved on this device. */
const fullStorage = page => page.addInitScript(() => {
  const save = Storage.prototype.setItem; window.__notSaved = [];
  Storage.prototype.setItem = function (key, value) { try { return save.call(this, key, value); } catch (error) { window.__notSaved.push(key.split(':')[0]); throw error; } };
  window.__fill = () => { let size = 1 << 20, i = Object.keys(localStorage).filter(key => key.startsWith('zz')).length;
    while (size >= 1) { try { save.call(localStorage, `zz${i}`, 'x'.repeat(size)); i++; } catch { size >>= 1; } } };
  if (localStorage.getItem('zz0')) __fill();
});
const notSaved = page => page.evaluate(() => [...new Set(window.__notSaved)]);
/** Her app has run, its storage is full, and it is closed. Then `elsewhere` happens on her other phone, and she opens the app again. */
async function openAgainWithFullStorage(browser, {sharing, ready, elsewhere}) {
  const first = await open(browser, 'alyssa', {newDevice: true, before: fullStorage});
  await expect.poll(async () => { const now = await shared(); return now ? ready(now) : false; }, {timeout: 40000}).toBe(true);
  await first.page.waitForTimeout(500);
  await first.page.evaluate(() => __fill());
  await first.page.close();
  await env.rtdb.seed(`rooms/uid_${HER}/settings`, {timezone: MANILA, ...(sharing === undefined ? {} : {partnerShareDailyTasks: sharing}), _savedAt: NOW - HOUR,
    presets: Array.from({length: 80}, (_, i) => ({label: `Preset number ${i}`, energy: 'deep'}))}); // too long to be saved here
  await elsewhere();
  return open(browser, 'alyssa', {newDevice: true, context: first.context, before: async page => { await fullStorage(page); await watchDatabase()(page); }});
}
const longPlan = (date, count) => calendarDay(date, Array.from({length: count}, () => byAi(date, {task: `PRIVATE ${'long text '.repeat(20)}`})));

test('storage is full and sharing was never chosen: the update is still sent, with the totals and nothing else of the day (TASK-124)', async ({browser}) => {
  await setup({hers: {[`cal1:${back(0)}`]: calendarDay(back(0), [byAi(back(0))])}, sharing: null});
  const her = await openAgainWithFullStorage(browser, {ready: now => !!now.today, elsewhere: () => env.rtdb.seed(SHARED, null)});
  try {
    await expect.poll(async () => (await shared())?.publisher?.dateKey, {timeout: 20000}).toBe(back(0));
    const {partnerView, today, tomorrow} = await shared();
    expect(partnerView).toEqual({soFar: {deepMin: 0, wasteMin: 0}});
    expect([Object.keys(today), Object.keys(tomorrow).sort()]).toEqual([['dateKey'], ['dateKey', 'prepStatus']]);
    expect(await notSaved(her.page)).toContain('ta3-settings'); // it did fail
    expect(await her.page.evaluate(() => settings.presets.length)).toBe(80);
  } finally { await her.context.close(); }
});

test('storage is full and the daily list is shared: the right numbers are sent', async ({browser}) => {
  await setup({hers: manyDays(10)});
  const her = await openAgainWithFullStorage(browser, {sharing: true, ready: now => now.partnerView?.planning?.streak.best === 10, elsewhere: sentYesterday});
  try {
    await expect.poll(async () => (await shared()).partnerView.planning.streak.best, {timeout: 20000}).toBe(10);
    expect(await numbersSent(her.page)).toEqual([[0, 10, 7, 10]]);
    expect(await notSaved(her.page)).toContain('ta3-settings');
  } finally { await her.context.close(); }
});

test('storage is full and a changed plan cannot be kept: today is sent, numbers without that plan are not', async ({browser}) => {
  await setup({hers: manyDays(10)});
  const her = await openAgainWithFullStorage(browser, {sharing: true, ready: now => now.partnerView?.planning?.streak.best === 10,
    elsewhere: async () => { await env.rtdb.seed(`rooms/uid_${HER}/calendarPlans/cal1:${back(4)}`, longPlan(back(4), 30)); await sentYesterday(); }});
  try {
    await freshPublisher();
    await her.page.waitForTimeout(3000);
    await her.page.evaluate(() => publishSharedAccountability());
    await her.page.waitForTimeout(500);
    expect(await notSaved(her.page)).toContain('ta3-calendar-plans-v1');
    expect(await numbersSent(her.page)).toEqual([]);
    expect((await shared()).partnerView.planning).toEqual(OLD);
  } finally { await her.context.close(); }
});

test('storage is full in an account with the older plans: they are counted although they cannot be saved', async ({browser}) => {
  const ten = Object.fromEntries(Array.from({length: 10}, (_, i) => [back(i + 1), {items: [byHand(back(i + 1), '08:30', done(back(i + 1), '20:00'))], updatedAt: NOW - HOUR}]));
  await setup({hers: {legacy: Object.fromEntries(Object.entries(ten).slice(0, 6))}});
  const her = await openAgainWithFullStorage(browser, {sharing: true, ready: now => now.partnerView?.planning?.days30.planned === 6,
    elsewhere: async () => { await env.rtdb.seed(`rooms/uid_${HER}/plans`, ten); await sentYesterday(); }});
  try {
    await expect.poll(async () => (await shared()).partnerView.planning.days30.planned, {timeout: 20000}).toBe(10);
    expect((await numbersSent(her.page)).map(numbers => numbers[3])).toEqual([10]);
    expect(await notSaved(her.page)).toEqual(expect.arrayContaining(['ta3-settings', 'ta3-plans']));
  } finally { await her.context.close(); }
});

test('an error on the screen when the settings arrive does not stop the sharing', async ({browser}) => {
  await setup({hers: {[`cal1:${back(0)}`]: calendarDay(back(0), [byAi(back(0))])}, sharing: null});
  const her = await open(browser, 'alyssa', {newDevice: true, before: page => page.addInitScript(() => {
    const ready = setInterval(() => {
      if (typeof fbDb === 'undefined' || !fbDb || typeof renderSettings !== 'function') return;
      clearInterval(ready);
      window.__failed = 0; window.renderSettings = () => { window.__failed++; throw Error('screen'); };
    }, 2);
  })});
  try {
    await expect.poll(async () => (await shared())?.publisher?.dateKey, {timeout: 20000}).toBe(back(0));
    expect(await her.page.evaluate(() => window.__failed)).toBeGreaterThan(0);
  } finally { await her.context.close(); }
});

test('the first read of the stored plans fails: it is asked again within a minute, without a restart', async ({browser}) => {
  await setup({hers: manyDays(10)}); await sentYesterday();
  const her = await open(browser, 'alyssa', {newDevice: true, before: page => page.addInitScript(() => {
    window.__refuse = true;
    const ready = setInterval(() => {
      if (typeof fbDb === 'undefined' || !fbDb) return;
      clearInterval(ready);
      const query = Object.getPrototypeOf(Object.getPrototypeOf(fbDb.ref('x'))), {once} = query;
      query.once = function (...args) { return window.__refuse && /\/(calendarPlans|operationalPlans)$/.test(String(this)) ? Promise.reject(Error('refused')) : once.apply(this, args); };
    }, 2);
  })});
  try {
    await freshPublisher();
    await expect(her.mine).toContainText('Loading your plans.');
    expect((await shared()).partnerView.planning).toEqual(OLD);
    await her.page.evaluate(() => { window.__refuse = false; });
    for (let i = 0; i < 2; i++) await her.page.clock.fastForward(MIN);
    await expect.poll(async () => (await shared()).partnerView.planning.streak.best, {timeout: 20000}).toBe(10);
    await expect(her.mine).toContainText('7 of 7 planned tasks done');
  } finally { await her.context.close(); }
});
