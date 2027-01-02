// TASK-160: her new version beside a partner with an older one, and the other way round. The older version is the one that was live before this work
// (it still has the page "View day"). PARTNER_BUILD=<commit> also checks another one. Real files of both, real rules, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';
import { OLD_PAGE_NOTE_TEXT } from '../partner-view-model.js';

const OLDER = ['0bfc7b0896a4199f75040d7896908c62ec3bcd17', ...(process.env.PARTNER_BUILD ? [process.env.PARTNER_BUILD] : [])];
const TZ = 'America/Phoenix', DAY = 86400000, DONE = 'Send the invoice', OPEN_TASK = 'Pack the orders', SECRET = 'Secret walk', SITE = 'News site', LATER = 'Visit the supplier';
const date = (days, now = Date.now()) => new Date(now - 7 * 3600000 + days * DAY).toISOString().slice(0, 10), ms = (key, hhmm) => Date.parse(`${key}T${hhmm}:00-07:00`);
/** Nothing of these may be in the shared copy of this version: her activities, tomorrow, and the old field names. */
const GONE = [SECRET, SITE, LATER, 'timeline', 'soFar', 'deepMin', 'wasteMin', 'deepHrsToday', 'tomorrow', 'prepStatus'];
let lab, world, people = [];
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.afterEach(async () => { for (const person of people.splice(0)) await person.close(); });

const task = (id, name, extra = {}) => ({ id, task: name, kind: 'priority', when: '', done: false, doneAt: null, updatedAt: Date.now() - DAY, updatedBy: 'other', ...extra });
function anna(sharing) {
  const a = L.account('anna', 'Anna work'), since = date(-20), now = Date.now(), day = (key, items) => [`cal1:${key}`, { createdAt: ms(key, '00:00'), updatedAt: ms(key, '00:00'), timezone: TZ, items }];
  const entry = (n, activity, extra = {}) => { const ts = now - n * 120000; a.entries[`e_${ts}`] = { ...Object.values(a.entries)[0], id: ts, activity, date: date(0, ts), tsStart: ts - 60000, ts, updatedAt: ts, blockIntervalMin: 1, ...extra }; };
  entry(1, SECRET); entry(2, SITE, { energy: 'waste', source: 'browser-extension', browserUsage: true, quickLogged: true });
  return { ...a, settings: { ...a.settings, partnerShareDailyTasks: sharing, _savedAt: now - DAY },
    calendarPlanAuthority: { 'ca1-anna': { schemaVersion: 1, id: 'ca1-anna', activationDate: since, activatedAtMs: ms(since, '01:00'), timezone: TZ, deviceId: 'other' } },
    calendarPlans: Object.fromEntries([day(date(0), [task('t1', OPEN_TASK), task('t2', DONE, { done: true, doneAt: now - 60000 })]), day(date(1), [task('t3', LATER)])]) };
}
async function begin(sharing) {
  Object.assign(lab.state, { build: null, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on');
  world = await lab.world({ anna: anna(sharing), ben: L.account('ben', 'Ben work', 5) });
  await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
}
/** Opens the app of `who` with the files of `build` (null: this version) and says which one it is. */
async function open(who, build) {
  lab.state.build = build; const d = await L.device(lab, who); people.push(d); const { page, error } = await d.open(); expect(error).toBeNull(); await L.usable(page); await L.settle(page); await page.waitForFunction(() => !!globalThis.PartnerViewModel);
  expect(await page.evaluate(() => 'sharedRecordKeepingPlanning' in PartnerViewModel), 'the files of the chosen version').toBe(build === null); return Object.assign(page, { d });
}
const shared = () => world.read('uid_anna/shared'), sent = async () => JSON.stringify([await shared(), await world.read('uid_anna/public')]);
const clean = () => expect.poll(async () => { const text = await sent(); return text.includes('publisher') ? GONE.filter(words => text.includes(words)) : 'nothing yet'; }, { timeout: 30000 }).toEqual([]);
const card = page => page.locator('#household-partner-body');
const showsList = async page => { await expect(card(page)).toContainText(OPEN_TASK, { timeout: 30000 }); await expect(card(page)).toContainText(DONE); await expect(card(page)).not.toContainText(OLD_PAGE_NOTE_TEXT); };
const errors = () => people.flatMap(person => person.errors);

for (const build of OLDER) for (const sharing of [true, false]) {
  const name = `${build.slice(0, 8)}, sharing ${sharing ? 'ON' : 'OFF'}`;
  test(`her app is the older version (${name}), the partner has this one: the card is right; then her update takes the old data out and changes nothing of her own`, async () => {
    await begin(sharing); let her = await open('anna', build);
    await her.evaluate(() => publishPublicStats());
    await expect.poll(sent, { timeout: 30000 }).toContain('"soFar"'); await expect.poll(sent).toContain('deepHrsToday'); if (sharing) for (const words of [SECRET, SITE, LATER]) await expect.poll(sent).toContain(words); // it is the older version
    const ben = await open('ben', null), off = async () => { await expect(card(ben)).toContainText('Not shared.', { timeout: 30000 }); await expect(card(ben)).not.toContainText(OPEN_TASK); };
    if (sharing) await showsList(ben); else await off();
    for (const words of [SECRET, SITE, LATER]) expect(await ben.evaluate(() => document.getElementById('view-today').textContent)).not.toContain(words);

    await her.d.close(); people.splice(0, 1);
    const own = async () => { const { entries, calendarPlans, calendarPlanAuthority, settings } = await world.read('rooms/uid_anna'); return { entries, calendarPlans, calendarPlanAuthority, settings }; }, before = await own();
    her = await open('anna', null); await clean(); await L.sleep(1500); await clean();
    expect(await own()).toEqual(before); // her entries, plans and settings
    if (sharing) { await showsList(ben); expect((await shared()).partnerView.today.dailyTasks.map(item => [item.title, item.statusLabel])).toEqual([[OPEN_TASK, 'Not started'], [DONE, 'Done']]); }
    else { await off(); expect(Object.keys(await shared()).sort()).toEqual(['publisher', 'schemaVersion', 'today']); }
    expect(errors()).toEqual([]);
  });

  test(`her app is this version, the partner has the older one (${name}): no error, the card is the same, and its page says that it gets no data`, async () => {
    await begin(sharing); const her = await open('anna', null); await clean(); const ben = await open('ben', build);
    // An older version reads the record only once: when that is before its own code is loaded (a busy computer), it says "hasn't shared a day yet" until the next change. Opened again it is right.
    for (let again = 0; again < 4 && await expect(card(ben)).toContainText(/hasn.t shared a day yet/, { timeout: 2000 }).then(() => true, () => false); again++) { await ben.reload(); await L.usable(ben); await L.settle(ben); }
    if (sharing) await showsList(ben); else await expect(card(ben)).toContainText('Not shared.', { timeout: 30000 });
    const day = await ben.evaluate(() => { if (typeof openPartnerView !== 'function') return null; openPartnerView(); return document.getElementById('partner-view-screen').innerText; });
    test.info().annotations.push({ type: 'the older page', description: String(day) });
    if (process.env.PARTNER_SHOTS) { await ben.setViewportSize({ width: 390, height: 844 }); await ben.screenshot({ path: `${process.env.PARTNER_SHOTS}/older-${build.slice(0, 8)}-${sharing ? 'on' : 'off'}.png` }); }
    if (day !== null) { expect(day).not.toMatch(/No priorities planned today|undefined|NaN/); expect(day).toMatch(sharing ? new RegExp(`PRIORITIES\\s+${OLD_PAGE_NOTE_TEXT}`, 'i') : /Not shared/i); }
    // The partner still gets her changes.
    if (sharing) { await ben.evaluate(() => globalThis.closePartnerView?.()); await her.evaluate(name => { const on = PlanAuthority.current(), item = PlanAuthority.items(on).find(entry => entry.task === name); PlanAuthority.updateItem({ sourceTarget: on, itemId: item.id, destination: on, changes: { task: `${name} today` }, stamp: stampPlanItemMutation }); persist(); refreshAuthoritativePlanSurfaces(); publishSharedAccountability(); }, OPEN_TASK);
      await expect(card(ben)).toContainText(`${OPEN_TASK} today`, { timeout: 30000 }); }
    expect(errors()).toEqual([]);
  });
}

test('the partner has a slow start, and her record is there before the code that reads it: the card says "loading" and then shows the list, never that nothing is shared', async () => {
  await begin(true); await open('anna', null); await clean(); const ben = await open('ben', null); await showsList(ben); const page = await ben.d.page();
  await page.addInitScript(() => { window.__said = new Set(); setInterval(() => { const text = document.getElementById('household-partner-body')?.innerText.trim(); if (text) window.__said.add(text.slice(0, 60)); }, 20); });
  await page.route(/(shared-accountability|partner-view)-model\.js/, async route => { await L.sleep(2500); await route.continue(); });
  await page.goto(lab.url); await showsList(page); expect([...await page.evaluate(() => [...window.__said])].filter(text => /hasn.t shared|Not shared/.test(text))).toEqual([]);
});
