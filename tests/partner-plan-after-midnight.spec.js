// TASK-104 — after midnight the partner card keeps the partner's previous-day plan, labelled with its day, until a plan
// for the new day arrives or until noon, both on the PARTNER's clock.
//
// The viewer runs the real page and the real Firebase database SDK against the RTDB emulator with the real
// firebase.rules.json (tests/household-env.mjs, without Meal Prep). The partner's `/shared` node is built with the app's
// own publish models. Every page clock is fixed, so the real time of day never matters. Synthetic data only.
// Set PARTNER_PLAN_SHOTS=<folder> to keep the screenshots.
import {test, expect} from '@playwright/test';
import path from 'node:path';
import '../shared-accountability-model.js';
import '../partner-view-model.js';
import '../partner-plan-update-model.js';
import {startHouseholdEnv, PEOPLE} from './household-env.mjs';

const {SharedAccountabilityModel: Shared, PartnerViewModel: View, PartnerPlanUpdateModel: Update} = globalThis;
const HER = PEOPLE.alyssa.uid, SHARED = `uid_${HER}/shared`;
const MANILA = 'Asia/Manila', PHOENIX = 'America/Phoenix', NEW_YORK = 'America/New_York';
const PC = {width: 1280, height: 900}, PHONE = {width: 360, height: 740};
const at = value => Date.parse(value);
const HOUR = 3600_000;
// Wednesday 2026-12-23 in Manila; its midnight is 16:00Z, the next noon is 04:00Z.
const WEDNESDAY = '2026-12-23', THURSDAY = '2026-12-24';
const MIDNIGHT = at('2026-12-23T16:00:00Z'), NOON = at('2026-12-24T04:00:00Z');
const TASKS = [{id: 'w1', title: 'Buy groceries for the week', when: '17:00', done: false, statusLabel: 'In progress'},
  {id: 'w2', title: 'Finish the presentation', done: false, statusLabel: 'Logged'},
  {id: 'w3', title: 'Book the vet', done: true, statusLabel: 'Done'}];
const TITLES = TASKS.map(task => task.title);
let env;

test.use({serviceWorkers: 'block'});
test.describe.configure({timeout: 90000});
test.beforeAll(async () => { env = await startHouseholdEnv({meals: false}); });
test.afterAll(async () => { await env?.stop(); });
test.beforeEach(async () => {
  await env.rtdb.seed(`uid_${HER}/partnerUid`, PEOPLE.me.uid);
  await env.rtdb.seed(`rooms/uid_${PEOPLE.me.uid}`, null); // every case starts its own fixed day in an empty room
  await env.rtdb.seed(`uid_${PEOPLE.me.uid}/shared`, null);
});

/** The partner's node exactly as her app publishes it; `tasks: null` = only her top priorities are shared. */
const published = ({dateKey = WEDNESDAY, timezone = MANILA, updatedAt = MIDNIGHT - HOUR, tasks = TASKS} = {}) => ({
  ...Shared.buildSharedPayload({displayName: 'Alyssa', timezone, dateKey, updatedAt, todayItems: [{title: TITLES[0], status: 'worked-on'}],
    tomorrowDateKey: dateKey, tomorrowPrepStatus: 'not-prepared'}),
  partnerView: View.buildPartnerViewProjection({dateKey, priorities: [{title: TITLES[0], done: false, statusLabel: 'In progress'}], dailyTasks: tasks ?? undefined}),
});
/** The same plan as an AI plan update, beside an app publish from days before. */
const planUpdate = ({dateKey = WEDNESDAY, timezone = MANILA, updatedAt = MIDNIGHT - HOUR, tasks = TASKS} = {}) => {
  const old = published({dateKey: '2026-12-15', timezone, updatedAt: updatedAt - 8 * 24 * HOUR, tasks: [{id: 'old', title: 'Very old task', done: false}]});
  return {...old, planUpdate: Update.buildPartnerPlanUpdate({timezone, dateKey, updatedAt, basedOn: old.publisher.updatedAt, dailyTasksShared: true, items: tasks})};
};

async function open(browser, {now, zone = MANILA, size = PC}) {
  const context = await browser.newContext({viewport: size, timezoneId: zone, serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.install({time: now});
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.goto(env.url('me'));
  await expect(page.locator('#household-partner')).toBeVisible({timeout: 30000});
  return {context, page, card: page.locator('#household-partner'), heading: page.locator('#household-partner-title')};
}
/** Moves the page's clock to `to`, as if it had stayed open; nothing else touches the page. */
const waitUntil = async (page, to) => page.clock.fastForward(to - await page.evaluate(() => Date.now()));
const shot = async (page, name) => {
  if (!process.env.PARTNER_PLAN_SHOTS) return;
  await page.locator('#household-partner').scrollIntoViewIfNeeded();
  await page.screenshot({path: path.join(process.env.PARTNER_PLAN_SHOTS, `${name}.png`)});
};
async function expectPrevious({card, heading}, {day = 'Wednesday', today = 'Thursday'} = {}) {
  await expect(heading).toHaveText(`Alyssa’s plan for ${day}`, {timeout: 15000});
  await expect(card).toContainText(`This is not today’s plan. Alyssa hasn’t shared a plan for ${today} yet.`);
  await expect(card.locator('#household-partner-body > ul > li')).toHaveText([/Buy groceries for the week\s*17:00 · Planned/, /Finish the presentation\s*Anytime · Planned/]);
  await expect(card.locator('.household-completed li')).toHaveText([/Book the vet\s*Anytime · Done/]);
  await expect(card).not.toContainText(/In progress|Logged|Not started|shared tasks completed|Progress appears|today’s daily|Very old/);
  await expect(card.locator('button,input,select,textarea,a[href],[tabindex]')).toHaveCount(0); // read only
}
/** No task text anywhere on the page, hidden parts included. */
const expectNoTaskText = async page => {
  const html = await page.evaluate(() => document.body.innerHTML);
  for (const title of TITLES) expect(html, title).not.toContain(title);
};

for (const [source, build] of [['app publish', published], ['plan update', planUpdate]]) {
  for (const [name, size, zone] of [['PC', PC, PHOENIX], ['phone', PHONE, MANILA]]) {
    test(`${source}, ${name}, viewer in ${zone}: an open page changes by itself at the partner's midnight and noon`, async ({browser}) => {
      await env.rtdb.seed(SHARED, build());
      const view = await open(browser, {now: MIDNIGHT - 60_000, zone, size});
      const {context, page, card, heading} = view;
      try {
        await expect(heading).toHaveText('Alyssa’s daily tasks', {timeout: 15000});
        await expect(card).toContainText('1 of 3 shared tasks completed.');
        await shot(page, `${source}-${name}-1-before-midnight`);
        await waitUntil(page, MIDNIGHT + 1000);
        await expectPrevious(view);
        await shot(page, `${source}-${name}-2-after-midnight`);
        await waitUntil(page, NOON - 60_000);
        await expectPrevious(view);
        await waitUntil(page, NOON + 1000);
        await expect(card).toContainText('Alyssa has no current-day shared update.', {timeout: 15000});
        await expect(card.locator('.household-stamp')).toContainText('Last update 13 h ago');
        await expect(heading).toHaveText('Alyssa’s daily tasks');
        await expect(card.locator('li')).toHaveCount(0);
        await shot(page, `${source}-${name}-3-after-noon`);
      } finally { await context.close(); }
    });
  }

  test(`${source}: opened after midnight it is there; a new-day plan replaces it at once, an empty one too`, async ({browser}) => {
    await env.rtdb.seed(SHARED, build());
    const view = await open(browser, {now: MIDNIGHT + 2 * HOUR});
    const {context, page, card, heading} = view;
    const today = {dateKey: THURSDAY, updatedAt: MIDNIGHT + 2 * HOUR};
    try {
      await expectPrevious(view);
      await env.rtdb.seed(SHARED, build({...today, tasks: []}));
      await expect(card).toContainText('Nothing planned for their current day.');
      await expect(heading).toHaveText('Alyssa’s daily tasks');
      await expect(card.locator('li')).toHaveCount(0);
      await env.rtdb.seed(SHARED, build());
      await expectPrevious(view);
      await env.rtdb.seed(SHARED, build({...today, tasks: [{id: 't1', title: 'Thursday task', done: false}]}));
      await expect(card.locator('li')).toHaveText([/Thursday task/]);
      await expect(heading).toHaveText('Alyssa’s daily tasks');
      await expect(card).not.toContainText('not today’s plan');
    } finally { await context.close(); }
  });

  test(`${source}: sharing off, priorities only, or unlinked on an open page removes every task text; nothing was stored`, async ({browser}) => {
    const kept = build();
    await env.rtdb.seed(SHARED, kept);
    const view = await open(browser, {now: MIDNIGHT + HOUR});
    const {context, page, card} = view;
    try {
      await expectPrevious(view);
      // The device holds no copy: not in any browser storage, and not in the viewer's own account.
      const stored = await page.evaluate(async () => {
        const databases = [];
        for (const {name} of await indexedDB.databases()) {
          const db = await new Promise((resolve, reject) => { const r = indexedDB.open(name); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
          for (const store of db.objectStoreNames) databases.push(await new Promise((resolve, reject) => {
            const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }));
          db.close();
        }
        return JSON.stringify([{...localStorage}, {...sessionStorage}, databases, await caches.keys()]);
      });
      const mine = JSON.stringify([await env.rtdb.read(`rooms/uid_${PEOPLE.me.uid}`), await env.rtdb.read(`uid_${PEOPLE.me.uid}`)]);
      for (const title of TITLES) { expect(stored).not.toContain(title); expect(mine).not.toContain(title); }

      // She turns the full list off: her app publishes the new day with priorities only.
      const quiet = published({dateKey: THURSDAY, updatedAt: MIDNIGHT + HOUR, tasks: null});
      quiet.today.priorities = []; quiet.partnerView.today.priorities = [];
      await env.rtdb.seed(SHARED, quiet);
      await expect(card).toContainText('Alyssa isn’t sharing their tasks and activities');
      await expectNoTaskText(page);
      // The previous day itself was priorities only.
      await env.rtdb.seed(SHARED, kept); await expectPrevious(view);
      await env.rtdb.seed(SHARED, published({tasks: null}));
      await expect(card).toContainText('no current-day shared update');
      await expect(card.locator('li')).toHaveCount(0);
      for (const title of TITLES) await expect(card).not.toContainText(title);
      // She disconnects: the rules refuse the read.
      await env.rtdb.seed(SHARED, kept); await expectPrevious(view);
      await env.rtdb.seed(`uid_${HER}/partnerUid`, null);
      await expect(card).toContainText(/unavailable|Connect a partner/, {timeout: 15000});
      await expectNoTaskText(page);
    } finally { await context.close(); }
  });
}

test('no other surface treats the kept plan as current: own list, counts, planning, partner line and partner day', async ({browser}) => {
  await env.rtdb.seed(SHARED, null);
  const view = await open(browser, {now: MIDNIGHT + HOUR});
  const {context, page} = view;
  // Everything the page says outside the partner's own card and numbers column, live clocks left out.
  const others = () => page.evaluate(() => {
    const copy = document.getElementById('view-today').cloneNode(true);
    copy.querySelectorAll('#household-partner,#household-numbers-partner,#partner-card,script,style').forEach(el => el.remove());
    return copy.textContent.replace(/\d{1,2}:\d{2}(:\d{2})?( ?[AP]M)?/g, '').replace(/\s+/g, ' ');
  });
  try {
    await page.waitForFunction(uid => localStorage.getItem('household-preview-seeded:' + uid) === '1', PEOPLE.me.uid, {timeout: 30000});
    await expect(page.locator('#household-mine li').first()).toBeAttached();
    await expect(page.locator('#household-partner')).toContainText('hasn’t shared a day yet');
    await expect.poll(async () => { const first = await others(); await page.waitForTimeout(700); return first === await others(); }, {timeout: 15000}).toBe(true);
    const before = await others();
    await env.rtdb.seed(SHARED, published());
    await expectPrevious(view);
    expect(await others()).toBe(before);
    for (const title of TITLES) expect(before).not.toContain(title);
    await expect(page.locator('#household-numbers-partner')).toHaveCount(1);
    // Her numbers column (TASK-107) does change when her update arrives; it holds numbers only, never a task.
    for (const title of TITLES) await expect(page.locator('#household-numbers-partner')).not.toContainText(title);
    await expect(page.locator('#partner-card .partner-stats')).toHaveText('Alyssa · No current update');
    await page.evaluate(() => openPartnerView());
    await expect(page.locator('#partner-view-screen')).toContainText('No current update');
    for (const title of TITLES) await expect(page.locator('#partner-view-screen')).not.toContainText(title);
  } finally { await context.close(); }
});

test('daylight saving: a New York partner’s 23-hour day ends the kept plan at their noon, for a viewer in Manila', async ({browser}) => {
  // 2027-03-14 in New York: midnight is 05:00Z, noon is 16:00Z, 11 hours later.
  const midnight = at('2027-03-14T05:00:00Z'), noon = at('2027-03-14T16:00:00Z');
  await env.rtdb.seed(SHARED, published({dateKey: '2027-03-13', timezone: NEW_YORK, updatedAt: midnight - HOUR}));
  const view = await open(browser, {now: midnight - 60_000, zone: MANILA});
  try {
    await expect(view.heading).toHaveText('Alyssa’s daily tasks', {timeout: 15000});
    await waitUntil(view.page, midnight + 1000);
    await expectPrevious(view, {day: 'Saturday', today: 'Sunday'});
    await waitUntil(view.page, noon - 60_000);
    await expectPrevious(view, {day: 'Saturday', today: 'Sunday'});
    await waitUntil(view.page, noon + 1000);
    await expect(view.card).toContainText('no current-day shared update', {timeout: 15000});
  } finally { await view.context.close(); }
});

for (const [name, size] of [['PC', PC], ['phone', PHONE]]) {
  test(`${name}: at 200% text the kept plan is readable, nothing is cut off and nothing scrolls sideways`, async ({browser}) => {
    const long = {id: 'w4', title: 'Prepare the quarterly household budget comparison and send it to everybody before Friday', when: '08:30', done: false};
    await env.rtdb.seed(SHARED, published({tasks: [...TASKS, long]}));
    const {context, page, card, heading} = await open(browser, {now: MIDNIGHT + HOUR, size});
    try {
      await expect(heading).toHaveText('Alyssa’s plan for Wednesday', {timeout: 15000});
      await card.locator('.household-completed > summary').click();
      // The app's sizes are in px, so text-only 200% is applied to each element of the My Day home.
      const result = await page.evaluate(() => {
        const all = [...document.querySelectorAll('#household-dashboard, #household-dashboard *')];
        const sizes = all.map(el => parseFloat(getComputedStyle(el).fontSize));
        all.forEach((el, i) => { el.style.fontSize = `${sizes[i] * 2}px`; });
        const box = document.getElementById('household-partner');
        const edge = box.getBoundingClientRect();
        return {doubled: all.every((el, i) => Math.abs(parseFloat(getComputedStyle(el).fontSize) - sizes[i] * 2) < 0.1),
          sideways: document.documentElement.scrollWidth - innerWidth,
          cut: [...box.querySelectorAll('h2,p,div,summary')].filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > edge.right + 1).map(el => el.textContent)};
      });
      expect(result.doubled).toBe(true);
      expect(result.sideways).toBeLessThanOrEqual(0);
      expect(result.cut).toEqual([]);
      await shot(page, `${name}-200-text`);
    } finally { await context.close(); }
  });
}
