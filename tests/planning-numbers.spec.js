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
const fact = who => ({schemaVersion: 1, id: `ca1-${who}`, activatedAtMs: at('2026-10-01', '09:00'), timezone: MANILA, activationDate: '2026-10-01', deviceId: 'phone'});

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
async function open(browser, who, {now = NOW, size = PC, sharing = true} = {}) {
  const context = await browser.newContext({viewport: size, timezoneId: MANILA, serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.install({time: now});
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.addInitScript(([key, value]) => { try { if (!localStorage.getItem(key)) localStorage.setItem(key, value); } catch {} },
    [`ta3-settings:uid_${PEOPLE[who].uid}`, JSON.stringify({timezone: MANILA, intervalMin: 30, sleepSetupDone: true, presets: [], templates: [],
      partnerShareDailyTasks: who === 'alyssa' && sharing, _savedAt: NOW - DAY})]);
  await page.goto(env.url(who));
  await expect(page.locator('#household-numbers')).toBeVisible({timeout: 30000});
  return {context, page, card: page.locator('#household-numbers'), mine: page.locator('#household-numbers-mine'), theirs: page.locator('#household-numbers-partner')};
}
const shared = () => env.rtdb.read(SHARED);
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
    // 11:00 is saved at 10:30, so it governs today; the earlier days keep noon and are not judged again.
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
    expect((await shared()).partnerView.planning).toEqual(before.partnerView.planning);
    expect(await env.rtdb.read(`rooms/uid_${HER}/calendarPlans`)).toEqual(plans);
  } finally { await her.context.close(); }
});
