// TASK-105 — an EMPTY new day does not erase the partner's plan from the night before.
//
// Two real pages: the partner (Alyssa) runs her own app against her own plan records, the viewer watches the card. Real
// Firebase database SDK, RTDB emulator, real firebase.rules.json (tests/household-env.mjs, without Meal Prep). "By AI" is
// the real functions/src/partner-plan-update.js through its real transport. Every clock is fixed. Synthetic data only.
// Set PARTNER_PLAN_SHOTS=<folder> to keep the screenshots.
import {test, expect} from '@playwright/test';
import path from 'node:path';

import {startHouseholdEnv, PEOPLE} from './household-env.mjs';
import {token} from '../rtdb-emulator-support.js';
import {createUserScopedRtdb} from '../functions/src/user-scoped-rtdb.js';
import {refreshPartnerPlanUpdate} from '../functions/src/partner-plan-update.js';
import {LEGACY_CALENDAR_DAY_REVISION_ID, legacyBoundaryRevision, operationalDayContaining, operationalDayId} from '../personal-day-boundary-model.js';
import {encodeRevisionForWire} from '../personal-day-boundary-wire.js';
import {physicalTargetKey} from '../plan-item-origin.js';

const HER = PEOPLE.alyssa.uid, ME = PEOPLE.me.uid, SHARED = `uid_${HER}/shared`, ROOM = `rooms/uid_${HER}`;
const MANILA = 'Asia/Manila', PHOENIX = 'America/Phoenix';
const PC = {width: 1280, height: 900}, PHONE = {width: 360, height: 740};
const MIN = 60_000, HOUR = 60 * MIN;
// Wednesday 2026-12-23 in Manila; its midnight is 16:00Z, the next noon is 04:00Z.
const WEDNESDAY = '2026-12-23', THURSDAY = '2026-12-24';
const MIDNIGHT = Date.parse('2026-12-23T16:00:00Z'), NOON = Date.parse('2026-12-24T04:00:00Z');
const item = (id, task, extra = {}) => ({id, task, when: '', done: false, kind: 'task', updatedAt: MIDNIGHT - 5 * HOUR, updatedBy: 'test', ...extra});
const lastNight = () => [item('w1', 'Buy groceries for the week', {when: '17:00', kind: 'priority'}),
  item('w2', 'Finish the presentation', {kind: 'priority'}), item('w3', 'Book the vet', {done: true})];
const TITLES = ['Buy groceries for the week', 'Finish the presentation', 'Book the vet'];
const FACT = {schemaVersion: 1, id: 'ca1-her', activatedAtMs: MIDNIGHT - 9 * 24 * HOUR, timezone: MANILA, activationDate: '2026-12-15', deviceId: 'phone'};
const day = (store, date) => store === 'calendar' ? `calendarPlans/cal1:${date}` : `plans/${date}`;
/** A stored day record. As the app writes them, a calendar plan's timed item owns its timezone. */
const record = (items, store = 'legacy') => ({createdAt: MIDNIGHT - 9 * HOUR, updatedAt: MIDNIGHT - 5 * HOUR, timezone: MANILA,
  items: items.map(it => store === 'calendar' && it.when ? {...it, whenTz: MANILA} : it)});
let env;

test.use({serviceWorkers: 'block'});
test.describe.configure({timeout: 120000});
test.beforeAll(async () => { env = await startHouseholdEnv({meals: false, seed: false}); });
test.afterAll(async () => { await env?.stop(); });

/** Her account: last night's plan in the store her account uses, full-list sharing on, nothing published yet. */
async function setup({store = 'legacy', items = lastNight(), today, sharing = true, room = {}} = {}) {
  await env.rtdb.seed(ROOM, {settings: {timezone: MANILA, partnerShareDailyTasks: sharing, _savedAt: MIDNIGHT - 9 * HOUR},
    ...(store === 'calendar' ? {calendarPlanAuthority: {[FACT.id]: FACT}} : {}), ...room});
  if (items) await env.rtdb.seed(`${ROOM}/${day(store, WEDNESDAY)}`, record(items, store));
  if (today) await env.rtdb.seed(`${ROOM}/${day(store, THURSDAY)}`, record(today, store));
  await env.rtdb.seed(`rooms/uid_${ME}`, null);
  await env.rtdb.seed(SHARED, null);
  await env.rtdb.seed(`uid_${HER}/partnerUid`, ME);
  await env.rtdb.seed(`uid_${ME}/partnerUid`, HER);
}
async function open(browser, who, {now, zone = MANILA, size = PC, sharing = true}) {
  const context = await browser.newContext({viewport: size, timezoneId: zone, serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.install({time: now});
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  if (who === 'alyssa') await page.addInitScript(([key, value]) => { try { if (!localStorage.getItem(key)) localStorage.setItem(key, value); } catch {} },
    [`ta3-settings:uid_${HER}`, JSON.stringify({timezone: MANILA, intervalMin: 30, sleepSetupDone: true, presets: [], templates: [],
      partnerShareDailyTasks: sharing, _savedAt: MIDNIGHT - 9 * HOUR})]);
  await page.goto(env.url(who));
  await expect(page.locator('#household-partner')).toBeVisible({timeout: 30000});
  return {context, page, card: page.locator('#household-partner'), heading: page.locator('#household-partner-title')};
}
const openViewer = (browser, options) => open(browser, 'me', options);
/** Her app is open and has published this account's real plan (not a first paint before her data arrived). */
async function openHer(browser, options) {
  const her = await open(browser, 'alyssa', options);
  await expect.poll(async () => (await env.rtdb.read(SHARED))?.partnerView?.today?.dateKey, {timeout: 30000}).toBeTruthy();
  return her;
}
const shared = () => env.rtdb.read(SHARED);
/** Runs `act` and waits until her app has published after it: the card is then judged on that publish. */
async function published(page, act) {
  const before = (await shared())?.publisher?.updatedAt ?? 0;
  await page.clock.fastForward(1000);
  await act();
  await expect.poll(async () => (await shared())?.publisher?.updatedAt ?? 0, {timeout: 30000}).toBeGreaterThan(before);
}
const aiRefresh = now => refreshPartnerPlanUpdate({firebaseUid: HER, roomId: `uid_${HER}`}, {now: () => now,
  domain: createUserScopedRtdb({databaseUrl: `http://127.0.0.1:${env.emulatorPort}`, namespace: env.rtdb.name, idTokens: {getIdToken: async who => token(who)}})});
const waitUntil = async (page, to) => page.clock.fastForward(to - await page.evaluate(() => Date.now()));
/** The viewer's clock follows hers: the card refuses a stamp more than five minutes ahead of its own clock. */
const catchUp = async (viewer, her) => waitUntil(viewer.page, await her.page.evaluate(() => Date.now()));
const shot = async (page, name) => {
  if (!process.env.PARTNER_PLAN_SHOTS) return;
  await page.locator('#household-partner').scrollIntoViewIfNeeded();
  await page.screenshot({path: path.join(process.env.PARTNER_PLAN_SHOTS, `${name}.png`)});
};
async function expectKept({card, heading}, {vet = 'Done', groceries = 'Planned'} = {}) {
  await expect(heading).toHaveText(/^Alyssa( \(demo\))?’s plan for Wednesday$/, {timeout: 15000});
  await expect(card).toContainText(/This is not today’s plan\. Alyssa( \(demo\))? hasn’t shared a plan for Thursday yet\./);
  for (const [title, when, status] of [[TITLES[0], '17:00', groceries], [TITLES[1], 'Anytime', 'Planned'], [TITLES[2], 'Anytime', vet]]) {
    await expect(card.locator('li', {hasText: title})).toContainText(`${when} · ${status}`);
  }
  await expect(card.locator('li')).toHaveCount(3);
  await expect(card).not.toContainText(/In progress|Logged|Not started|shared tasks completed|Progress appears|today’s daily|Nothing planned/);
  await expect(card.locator('button,input,select,textarea,a[href],[tabindex]')).toHaveCount(0); // read only
}
async function expectToday({card, heading}, titles) {
  await expect(heading).toHaveText(/^Alyssa( \(demo\))?’s daily tasks$/, {timeout: 15000});
  await expect(card).not.toContainText('not today’s plan');
  if (titles.length) for (const title of titles) await expect(card.locator('li', {hasText: title})).toHaveCount(1);
  else await expect(card).toContainText('Nothing planned for their current day.');
  await expect(card.locator('li')).toHaveCount(titles.length);
  for (const title of TITLES) await expect(card).not.toContainText(title);
}
const expectNoTaskText = async page => {
  const html = await page.evaluate(() => document.body.innerHTML);
  for (const title of TITLES) expect(html, title).not.toContain(title);
};

for (const store of ['legacy', 'calendar']) {
  test(`${store} plans: her app opened, reloaded, reconnected or logging time after midnight keeps last night's plan; one task replaces it`, async ({browser}) => {
    await setup({store});
    const viewer = await openViewer(browser, {now: MIDNIGHT + HOUR, zone: PHOENIX});
    const her = await openHer(browser, {now: MIDNIGHT + HOUR});
    const {page} = her;
    try {
      // App open: the first thing she does after midnight.
      await expect.poll(async () => (await shared())?.partnerView?.today?.dateKey).toBe(THURSDAY);
      await expectKept(viewer);
      const sent = (await shared()).partnerView;
      expect(sent.today.dailyTasksShared).toBe(true);
      expect(sent.today.dailyTasks).toBeUndefined();
      expect(sent.previousDay).toEqual({dateKey: WEDNESDAY, tasks: [
        {id: 'w1', title: TITLES[0], done: false, when: '17:00'}, {id: 'w2', title: TITLES[1], done: false}, {id: 'w3', title: TITLES[2], done: true}]});
      await shot(viewer.page, `${store}-1-her-app-open`);
      // Logged time: a changed entry list publishes again.
      await page.clock.fastForward(5 * MIN);
      await published(page, () => page.evaluate(async minute => {
        const now = Date.now(); openRetroLogPrefilled(now - 40 * minute, now - 20 * minute, 'Reading', 'learning'); await saveRetroEntry();
      }, MIN));
      await catchUp(viewer, her); await expectKept(viewer);
      // Reload.
      await published(page, () => page.reload());
      await expect(page.locator('#household-partner')).toBeVisible({timeout: 30000});
      await catchUp(viewer, her); await expectKept(viewer);
      // Reconnect, as when a phone resumes.
      await page.evaluate(() => fbDb.goOffline());
      await page.clock.fastForward(10 * MIN);
      await page.evaluate(() => fbDb.goOnline());
      await expect.poll(() => page.evaluate(() => fbDb.ref('.info/connected').once('value').then(snap => snap.val())), {timeout: 15000}).toBe(true);
      await catchUp(viewer, her); await expectKept(viewer);
      // The first task for the new day, in her app, replaces it at once.
      await published(page, () => page.evaluate(() => { PlanAuthority.addItem({destination: PlanAuthority.current(), item: createPlanItem('Call the plumber', '', 'task')}); }));
      await catchUp(viewer, her);
      await expectToday(viewer, ['Call the plumber']);
      expect((await shared()).partnerView.previousDay).toBeUndefined();
      // Removed again before noon: last night's plan is back.
      await published(page, () => page.evaluate(() => { const target = PlanAuthority.current();
        PlanAuthority.saveItems(target, PlanAuthority.rawItems(target).map(it => ({...it, deleted: true, updatedAt: Date.now()}))); }));
      await catchUp(viewer, her); await expectKept(viewer);
    } finally { await her.context.close(); await viewer.context.close(); }
  });

  test(`${store} plans: AI on an empty new day keeps it, a task ticked off by AI reads Done, an AI task replaces it`, async ({browser}) => {
    await setup({store});
    // Her app published last night and is closed.
    const evening = await openHer(browser, {now: MIDNIGHT - 2 * HOUR});
    await expect.poll(async () => Object.keys((await shared())?.partnerView?.today?.dailyTasks || {}).length).toBe(3);
    expect((await shared()).partnerView.previousDay).toBeUndefined();
    await evening.context.close();
    const viewer = await openViewer(browser, {now: MIDNIGHT + HOUR, zone: PHOENIX});
    try {
      await expectKept(viewer);
      expect(await aiRefresh(MIDNIGHT + HOUR)).toBe('written'); // e.g. an AI edit of a later day
      await expect(viewer.card.locator('.household-stamp')).toContainText('Plan updated:');
      await expectKept(viewer);
      await env.rtdb.seed(`${ROOM}/${day(store, WEDNESDAY)}/items/0/done`, true);
      expect(await aiRefresh(MIDNIGHT + HOUR + MIN)).toBe('written');
      await expectKept(viewer, {groceries: 'Done'});
      await shot(viewer.page, `${store}-2-ai-ticked`);
      await env.rtdb.seed(`${ROOM}/${day(store, THURSDAY)}`, record([item('t1', 'Task made by AI')], store));
      expect(await aiRefresh(MIDNIGHT + HOUR + 2 * MIN)).toBe('written');
      await expectToday(viewer, ['Task made by AI']);
      await env.rtdb.seed(`${ROOM}/${day(store, THURSDAY)}/items/0/deleted`, true);
      expect(await aiRefresh(MIDNIGHT + HOUR + 3 * MIN)).toBe('written');
      await expectKept(viewer, {groceries: 'Done'});
      // She opens her app on top of it: the same card, now from her own publish.
      const her = await openHer(browser, {now: MIDNIGHT + 2 * HOUR});
      await expect.poll(async () => (await shared())?.planUpdate).toBeUndefined();
      await catchUp(viewer, her);
      await expect(viewer.card.locator('.household-stamp')).toContainText('Last shared update:');
      await expectKept(viewer, {groceries: 'Done'});
      await her.context.close();
    } finally { await viewer.context.close(); }
  });
}

test('a personal day that starts at 05:00: at 06:00 last night’s plan is kept; at 02:00 that day is still running, so it is today', async ({browser}) => {
  const start = MIDNIGHT - 9 * 24 * HOUR + 5 * HOUR;
  const revisions = {[LEGACY_CALENDAR_DAY_REVISION_ID]: encodeRevisionForWire(legacyBoundaryRevision(MANILA)),
    'rev-1': {id: 'rev-1', boundaryTime: '05:00', timezone: MANILA, effectiveFromInstant: start}};
  const id = operationalDayId(operationalDayContaining(MIDNIGHT - 12 * HOUR, [legacyBoundaryRevision(MANILA), revisions['rev-1']]));
  await setup({items: null, room: {dayBoundaryRevisions: revisions, operationalPlans: {[physicalTargetKey('operational', id)]: {operationalDayId: id, updatedAt: MIDNIGHT - 5 * HOUR, items: lastNight()}}}});
  const viewer = await openViewer(browser, {now: MIDNIGHT + 2 * HOUR});
  let her = await openHer(browser, {now: MIDNIGHT + 2 * HOUR});
  try {
    await expect.poll(async () => Object.keys((await shared())?.partnerView?.today?.dailyTasks || {}).length, {timeout: 15000}).toBe(3);
    await expect(viewer.heading).toHaveText(/daily tasks$/);
    await expect(viewer.card.locator('li')).toHaveCount(3);
    await her.context.close();
    her = await openHer(browser, {now: MIDNIGHT + 6 * HOUR});
    await catchUp(viewer, her);
    await expectKept(viewer);
    expect(await aiRefresh(MIDNIGHT + 6 * HOUR)).toBe('unchanged'); // the server reads the same two days as her app
  } finally { await her.context.close(); await viewer.context.close(); }
});

test('an open pair of pages: no timer publishes, and at noon the card changes by itself while the old field is still there', async ({browser}) => {
  await setup();
  const viewer = await openViewer(browser, {now: NOON - 20 * MIN});
  const her = await openHer(browser, {now: NOON - 20 * MIN});
  try {
    await expectKept(viewer);
    const before = await shared();
    await her.page.evaluate(() => {
      window.__sharedWrites = 0;
      const ref = Object.getPrototypeOf(fbDb.ref('x'));
      const owner = Object.getOwnPropertyDescriptor(ref, 'set') ? ref : Object.getPrototypeOf(ref);
      // Both ways her app writes the node: whole, or without planning numbers that are not known yet (TASK-107).
      for (const method of ['set', 'update', 'transaction']) {
        const real = owner[method];
        owner[method] = function (...args) { if (String(this).endsWith('/shared')) window.__sharedWrites++; return real.apply(this, args); };
      }
      for (let i = 0; i < 20; i++) publishSharedAccountability(); // the same content is written once
    });
    for (let minute = 0; minute < 30; minute++) await her.page.clock.fastForward(MIN);
    expect(await her.page.evaluate(() => window.__sharedWrites)).toBe(0);
    expect(await shared()).toEqual(before);
    expect(before.partnerView.previousDay.tasks).toHaveLength(3);
    await waitUntil(viewer.page, NOON - 5000);
    await expectKept(viewer);
    await waitUntil(viewer.page, NOON + 1000);
    await expectToday(viewer, []);
    await shot(viewer.page, 'after-noon');
    // Her next publish, for any reason, removes the field. One write, not a loop.
    await published(her.page, () => her.page.evaluate(() => { for (let i = 0; i < 20; i++) publishSharedAccountability(); }));
    expect((await shared()).partnerView.previousDay).toBeUndefined();
    expect(await her.page.evaluate(() => window.__sharedWrites)).toBe(1);
    await waitUntil(viewer.page, NOON + 12 * MIN);
    await expectToday(viewer, []);
  } finally { await her.context.close(); await viewer.context.close(); }
});

test('sharing turned off or unlinked removes it at once; with sharing off it is never sent', async ({browser}) => {
  await setup();
  const viewer = await openViewer(browser, {now: MIDNIGHT + HOUR});
  const her = await openHer(browser, {now: MIDNIGHT + HOUR});
  try {
    await expectKept(viewer);
    await published(her.page, () => her.page.evaluate(() => setPartnerDailyTaskSharing(false)));
    const off = JSON.stringify(await shared());
    for (const title of TITLES) expect(off).not.toContain(title);
    await expect(viewer.card).toContainText('isn’t sharing their tasks and activities');
    await expectNoTaskText(viewer.page);
    await published(her.page, () => her.page.evaluate(() => setPartnerDailyTaskSharing(true)));
    await expectKept(viewer);
    // She disconnects: the rules refuse the read at once, and nothing more is published.
    await her.page.evaluate(() => clearPartnerLink());
    await expect(viewer.card).toContainText(/unavailable|Connect a partner/, {timeout: 15000});
    await expectNoTaskText(viewer.page);
    const last = await shared();
    await her.page.evaluate(() => { PlanAuthority.addItem({destination: PlanAuthority.current(), item: createPlanItem('Private now', '', 'task')}); publishSharedAccountability(); });
    await her.page.waitForTimeout(500);
    expect(await shared()).toEqual(last);
  } finally { await her.context.close(); await viewer.context.close(); }
});

test('the viewer reads a past day: after sharing is turned off, or sign-out, the hidden card holds no task text (TASK-104 nit 1)', async ({browser}) => {
  await setup();
  const viewer = await openViewer(browser, {now: MIDNIGHT + HOUR});
  const her = await openHer(browser, {now: MIDNIGHT + HOUR});
  const {page} = viewer;
  const pastDay = async () => { await page.evaluate(date => setViewDate(date), '2026-12-20'); await expect(page.locator('#household-dashboard')).toBeHidden(); };
  try {
    await expectKept(viewer);
    await pastDay();
    expect(await page.locator('#household-partner').textContent()).toContain(TITLES[0]);
    await her.page.evaluate(() => setPartnerDailyTaskSharing(false));
    await expect.poll(() => page.locator('#household-partner').textContent(), {timeout: 15000}).toContain('isn’t sharing');
    await expectNoTaskText(page);
    await her.page.evaluate(() => setPartnerDailyTaskSharing(true));
    await expect.poll(() => page.locator('#household-partner').textContent(), {timeout: 15000}).toContain(TITLES[0]);
    await page.evaluate(() => __householdTest.auth.signOut());
    await expect.poll(() => page.locator('#household-partner').textContent(), {timeout: 15000}).not.toContain(TITLES[0]);
    await expectNoTaskText(page);
  } finally { await her.context.close(); await viewer.context.close(); }
});

test('no other surface reads the previous list: own list, counts, partner line and partner day', async ({browser}) => {
  await setup({items: null});
  const viewer = await openViewer(browser, {now: MIDNIGHT + HOUR});
  const her = await openHer(browser, {now: MIDNIGHT + HOUR});
  const {page} = viewer;
  const others = () => page.evaluate(() => {
    const copy = document.getElementById('view-today').cloneNode(true);
    copy.querySelectorAll('#household-partner,#household-numbers-partner,script,style').forEach(el => el.remove());
    return copy.textContent.replace(/\d{1,2}:\d{2}(:\d{2})?( ?[AP]M)?/g, '').replace(/\s+/g, ' ');
  });
  try {
    await expectToday(viewer, []);
    await expect.poll(async () => { const first = await others(); await page.waitForTimeout(700); return first === await others(); }, {timeout: 15000}).toBe(true);
    const before = await others();
    await published(her.page, () => env.rtdb.seed(`${ROOM}/${day('legacy', WEDNESDAY)}`, record(lastNight())));
    await expectKept(viewer);
    expect(await others()).toBe(before);
    await expect(page.locator('#household-numbers-partner')).toHaveCount(1);
    // Her numbers column (TASK-107) does change when her update arrives; it holds numbers only, never a task.
    for (const title of TITLES) await expect(page.locator('#household-numbers-partner')).not.toContainText(title);
    await page.evaluate(() => openPartnerView());
    await expect(page.locator('#partner-view-screen')).toContainText('Alyssa');
    for (const title of TITLES) await expect(page.locator('#partner-view-screen')).not.toContainText(title);
  } finally { await her.context.close(); await viewer.context.close(); }
});

for (const [name, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${name}: the kept plan from her own empty day fits, also at 200% text`, async ({browser}) => {
    await setup({items: [...lastNight(), item('w4', 'Prepare the quarterly household budget comparison and send it to everybody before Friday', {when: '08:30'})]});
    const her = await openHer(browser, {now: MIDNIGHT + HOUR});
    const {context, page, card, heading} = await openViewer(browser, {now: MIDNIGHT + HOUR, size, zone: PHOENIX});
    try {
      await expect(heading).toHaveText(/plan for Wednesday/, {timeout: 15000});
      await expect(card.locator('li')).toHaveCount(4);
      await shot(page, `${name}-100-text`);
      await card.locator('.household-completed > summary').click();
      const result = await page.evaluate(() => {
        const all = [...document.querySelectorAll('#household-dashboard, #household-dashboard *')];
        const sizes = all.map(el => parseFloat(getComputedStyle(el).fontSize));
        all.forEach((el, i) => { el.style.fontSize = `${sizes[i] * 2}px`; });
        const box = document.getElementById('household-partner'), edge = box.getBoundingClientRect();
        return {sideways: document.documentElement.scrollWidth - innerWidth,
          cut: [...box.querySelectorAll('h2,p,div,summary')].filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > edge.right + 1).map(el => el.textContent)};
      });
      expect(result.sideways).toBeLessThanOrEqual(0);
      expect(result.cut).toEqual([]);
      await shot(page, `${name}-200-text`);
    } finally { await context.close(); await her.context.close(); }
  });
}
