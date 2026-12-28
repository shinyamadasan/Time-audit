// Household My Day V1 — integration against the real ChronaSense RTDB rules and the real Meal Prep
// Auth/Firestore rules (emulators). Synthetic identities only; every non-loopback request fails the test.
import {test, expect} from '@playwright/test';
import {startHouseholdEnv, mealPut, mealReadAs, FOOD, PEOPLE, MEAL} from './household-env.mjs';
import {token} from '../rtdb-emulator-support.js';
import {createUserScopedRtdb} from '../functions/src/user-scoped-rtdb.js';
import {refreshPartnerPlanUpdate} from '../functions/src/partner-plan-update.js';

test.describe.configure({mode: 'serial'});
test.setTimeout(90000);
let env;
test.beforeAll(async ({browser}) => {
  env = await startHouseholdEnv();
  // Each person's own client publishes their day once (Alyssa first, so mine sees hers).
  for (const who of ['alyssa', 'me']) {
    const {context, page} = await open(browser, who);
    await expect.poll(async () => {
      const shared = await env.rtdb.read(`uid_${PEOPLE[who].uid}/shared`);
      return shared?.partnerView?.today?.dailyTasks?.length;
    }, {timeout: 15000}).toBe(5);
    await context.close();
  }
});
test.afterAll(async () => { await env?.stop(); });

// Test isolation for the shared emulator room (TASK-066 owner decision: an idle Start is refused while the device clock
// is behind the newest timer-written entry). Tests that fast-forward their page clock log entries that end in the real
// future. A real device with a correct clock can never be behind time that clock already recorded, so every page here
// starts its clock just after the newest entry end it can see in this person's room (never earlier than real time).
// The clock guard itself is untouched: a page is never placed behind an entry.
async function latestEntryEnd(who) {
  let latest = 0;
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (Number.isFinite(value.ts) && Number.isFinite(value.tsStart)) { if (!value.deleted) latest = Math.max(latest, value.ts); return; }
    for (const child of Object.values(value)) walk(child);
  };
  walk(await env.rtdb.read(`rooms/uid_${PEOPLE[who].uid}/entries`));
  return latest;
}
async function open(browser, who = 'me', {viewport, clock, taskCount = 5} = {}) {
  const context = await browser.newContext(viewport ? {viewport} : {});
  const page = await context.newPage();
  const recordedUntil = await latestEntryEnd(who);
  const clockStart = recordedUntil >= Date.now() ? recordedUntil + 1000 : null;
  if (clock || clockStart) await page.clock.install(clockStart ? {time: clockStart} : undefined);
  const outside = [];
  page.on('request', request => {
    const url = new URL(request.url());
    // Static fonts are the only expected outside asset (blocked anyway); any data/auth host is a failure.
    if (/firebase|firestore|identitytoolkit|securetoken|cloudfunctions|run\.app|workers\.dev/.test(url.hostname)
      || (url.hostname.endsWith('googleapis.com') && url.hostname !== 'fonts.googleapis.com')) outside.push(request.url());
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.goto(env.url(who));
  await page.waitForFunction(uid => localStorage.getItem('household-preview-seeded:' + uid) === '1', PEOPLE[who].uid, {timeout: 30000});
  await expect.poll(() => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).length), {timeout: 15000}).toBe(taskCount);
  await expect(page.locator('#household-mine')).toBeVisible();
  return {context, page, outside, clockInstalled: !!(clock || clockStart)};
}
// Async app calls a test awaits. Chromium's DevTools protocol intermittently answers a page.evaluate that awaits one of
// these with "Promise was collected" (Playwright reports it as "Execution context was destroyed"; seen on startBreak and
// startAway, also at 3ebb2be), although the call itself settles normally. So the call runs in the page, its outcome is
// kept there and the test polls for it. A throw, a rejection or a wrong returned value still fails the test as before.
async function callApp(page, name, ...args) {
  await page.evaluate(([name, args]) => {
    const slot = globalThis.__householdCall = {state: 'pending'};
    let result;
    try { result = Promise.resolve(globalThis[name](...args)); } catch (error) { result = Promise.reject(error); }
    result.then(value => Object.assign(slot, {state: 'resolved', value}),
      error => Object.assign(slot, {state: 'rejected', error: String(error?.stack || error)}));
  }, [name, args]);
  await expect.poll(() => page.evaluate(() => globalThis.__householdCall.state), {timeout: 15000}).not.toBe('pending');
  const outcome = await page.evaluate(() => globalThis.__householdCall);
  if (outcome.state === 'rejected') throw new Error(`${name} rejected: ${outcome.error}`);
  return outcome.value;
}
async function connectMeal(page, email, password = MEAL.password) {
  const form = page.getByRole('form', {name: 'Connect Meal Prep'});
  await form.getByLabel('Meal Prep email').fill(email);
  await form.getByLabel('Meal Prep password').fill(password);
  await form.getByRole('button', {name: 'Connect Meal Prep'}).click();
}
const ownTask = (page, title) => page.locator('#household-mine .household-task:visible,#household-next:visible').filter({has: page.getByText(title, {exact: true})});
const partnerCard = page => page.locator('#household-partner');
const foodCard = page => page.locator('#household-food');

test('normal home URL: own tasks, Alyssa’s shared tasks and food after sign-in', async ({browser}) => {
  const {context, page, outside} = await open(browser);
  expect(new URL(page.url()).searchParams.has('household')).toBe(false);
  await expect.poll(() => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).length)).toBe(5);
  await expect(partnerCard(page).getByRole('heading')).toHaveText('Alyssa (demo)’s daily tasks');
  await expect(partnerCard(page).locator('li')).toHaveCount(5);
  await expect(partnerCard(page).locator('li', {hasText: 'Book the vet'})).toContainText('Done');
  await expect(partnerCard(page).locator('li', {hasText: 'Pick up groceries'})).toContainText('17:00');
  await expect(partnerCard(page).locator('button,input,select,textarea,a[href],[tabindex]')).toHaveCount(0); // strictly read only
  await expect(foodCard(page)).toContainText('Sign in with your Meal Prep account');
  await connectMeal(page, PEOPLE.me.email);
  const meals = foodCard(page).locator('ul').nth(0).locator('li');
  await expect(meals).toHaveText([/Lentil curry1 day left1 portion · fridge/, /Chicken and rice4 days left4 portions · fridge/, /Vegetable soup58 days left2 portions · freezer/]);
  await expect(foodCard(page).locator('.household-pantry')).toHaveCount(0);
  await expect(foodCard(page)).not.toContainText('Quantity unknown');
  await expect(foodCard(page).getByRole('link', {name: 'Open Meal Prep'})).toHaveAttribute('href','https://shinyamadasan.github.io/Meal-Prep/');
  await expect(foodCard(page)).not.toContainText('Old pasta bake');
  await expect(foodCard(page)).not.toContainText('Finished stew');
  await expect(foodCard(page)).not.toContainText('Used-up flour');
  expect(outside).toEqual([]);
  await context.close();
});

test('own Start, Stop and Mark done use the existing handlers; one entry is logged and state survives reload', async ({browser}) => {
  const {context, page} = await open(browser, 'me', {clock: true});
  const row = ownTask(page, 'Review the budget');
  await row.getByRole('button', {name: 'Start: Review the budget'}).click();
  await expect(row).toContainText('Tracking now');
  await expect.poll(() => page.evaluate(() => running && typeof currentTaskPlanItemId === 'string')).toBe(true);
  await page.clock.fastForward('02:05'); // sessions under a minute are intentionally not logged
  await row.getByRole('button', {name: 'Stop: Review the budget'}).click();
  await expect.poll(() => page.evaluate(() => running)).toBe(false);
  await expect(row.getByRole('button', {name: 'Start: Review the budget'})).toBeVisible();
  await expect.poll(() => page.evaluate(() => entries.filter(e => !e.deleted && e.activity === 'Review the budget')
    .map(e => [e.blockIntervalMin, typeof e.planItemId]))).toEqual([[2, 'string']]);
  await row.getByRole('button', {name: 'Mark done: Review the budget'}).click();
  await expect(row).toContainText('Done');
  await page.reload();
  await expect(ownTask(page, 'Review the budget')).toContainText('Done', {timeout: 15000});
  await ownTask(page, 'Review the budget').getByRole('button', {name: 'Reopen: Review the budget'}).click();
  await context.close();
});

test('Alyssa’s changes reach my dashboard live; her Settings › Partner consent removes and restores the full list', async ({browser}) => {
  const me = await open(browser, 'me');
  const her = await open(browser, 'alyssa');
  await ownTask(her.page, 'Pick up groceries').getByRole('button', {name: 'Mark done: Pick up groceries'}).click();
  await expect(partnerCard(me.page).locator('li', {hasText: 'Pick up groceries'})).toContainText('Done', {timeout: 15000});
  await her.page.evaluate(() => { const t = PlanAuthority.current(); PlanAuthority.addItem({destination: t, item: createPlanItem('Call mum', '19:00', 'task')}); refreshAuthoritativePlanSurfaces(); });
  await expect(partnerCard(me.page).locator('li')).toHaveCount(6, {timeout: 15000});
  await expect(partnerCard(me.page).locator('li', {hasText: 'Call mum'})).toContainText('19:00');
  // Revoke: her own consent control, which lives only in her Settings › Partner.
  await expect(her.page.locator('#household-dashboard input[type=checkbox]')).toHaveCount(0);
  await her.page.evaluate(() => showView('settings'));
  const share = her.page.locator('#partner-share-daily-tasks');
  await expect(share).toBeChecked();
  await share.uncheck();
  await expect(partnerCard(me.page)).toContainText('isn’t sharing their tasks and activities', {timeout: 15000});
  await expect(partnerCard(me.page).locator('li')).toHaveCount(0);
  await expect(partnerCard(me.page).locator('button,input,select,textarea,a[href],[tabindex]')).toHaveCount(0);
  await share.check();
  await expect(partnerCard(me.page).locator('li')).toHaveCount(6, {timeout: 15000});
  await her.page.evaluate(() => showView('today'));
  // Tidy for later tests.
  await ownTask(her.page, 'Pick up groceries').getByRole('button', {name: 'Reopen: Pick up groceries'}).click();
  await her.context.close(); await me.context.close();
});

test('rules: only the reciprocal partner can read the shared day; unlinking removes Alyssa’s tasks', async ({browser}) => {
  const shared = uid => `http://127.0.0.1:${env.emulatorPort}/uid_${PEOPLE.alyssa.uid}/shared.json?ns=${env.rtdb.name}&auth=${token(uid)}`;
  expect((await fetch(shared(PEOPLE.me.uid))).status).toBe(200);
  expect((await fetch(shared('mallory'))).status).toBe(401);
  const privatePlans = `http://127.0.0.1:${env.emulatorPort}/rooms/uid_${PEOPLE.alyssa.uid}/plans.json?ns=${env.rtdb.name}&auth=${token(PEOPLE.me.uid)}`;
  expect((await fetch(privatePlans)).status).toBe(401); // the partner never reads her private plan store

  const {context, page} = await open(browser);
  await expect(partnerCard(page).locator('li')).toHaveCount(6).catch(async error => {
    error.message += '\nSynthetic partner state: ' + JSON.stringify({
      server: await env.rtdb.read(`uid_${PEOPLE.alyssa.uid}/shared`),
      client: await page.evaluate(() => ({read: partnerSharedReadState?.state,
        summary: partnerShared, view: partnerViewShared, text: document.getElementById('household-partner').innerText})),
    });
    throw error;
  });
  await env.rtdb.seed(`uid_${PEOPLE.alyssa.uid}/partnerUid`, null); // Alyssa disconnects on her side
  await expect(partnerCard(page).locator('li')).toHaveCount(0, {timeout: 15000});
  await expect(partnerCard(page)).toContainText(/unavailable|Connect a partner/);
  expect((await fetch(shared(PEOPLE.me.uid))).status).toBe(401);
  await env.rtdb.seed(`uid_${PEOPLE.alyssa.uid}/partnerUid`, PEOPLE.me.uid);
  await context.close();
});

test('Meal Prep: live inventory updates, own-account-only rules, mismatched account and sign-out never show food', async ({browser}) => {
  // Meal Prep's own rules: one member cannot read the other's food document.
  expect(await mealReadAs(env.meal.me.idToken, env.meal.alyssa.uid)).toBe(403);
  expect(await mealReadAs(env.meal.me.idToken, env.meal.me.uid)).toBe(200);

  const {context, page, clockInstalled} = await open(browser);
  await connectMeal(page, PEOPLE.me.email);
  await expect(foodCard(page)).toContainText('Chicken and rice');
  const food = FOOD.me();
  food.cookedMeals.push({id: 'm9', name: 'Fish tacos', cookedDate: food.cookedMeals[0].cookedDate, storage: 'fridge', fridgeLife: 2, freezerLife: 30, initialPortions: 3, portionsRemaining: 3});
  food.cookedMeals[0].portionsRemaining = 0; // chicken and rice eaten
  await mealPut(env.meal.me.uid, food);
  await expect(foodCard(page)).toContainText('Fish tacos2 days left3 portions · fridge', {timeout: 15000});
  await expect(foodCard(page)).not.toContainText('Chicken and rice');
  await mealPut(env.meal.me.uid, FOOD.me());

  await foodCard(page).getByRole('button', {name: 'Disconnect Meal Prep'}).click();
  await expect(foodCard(page).locator('li')).toHaveCount(0);
  // A different person's Meal Prep account is refused (identity is bound by email across projects).
  await connectMeal(page, PEOPLE.alyssa.email);
  await expect(foodCard(page)).toContainText('does not match this ChronaSense account');
  await expect(foodCard(page).locator('li')).toHaveCount(0);
  await connectMeal(page, PEOPLE.me.email, 'wrong-password');
  await expect(foodCard(page).locator('li')).toHaveCount(0);
  await connectMeal(page, PEOPLE.me.email);
  await expect(foodCard(page)).toContainText('Lentil curry');
  // ChronaSense sign-out ends the Meal Prep session and hides any other account's page-only draft.
  await page.locator('#command-capture-text').fill('Private unsent thought');
  // A broken unrelated panel must not postpone account cleanup until the refresh interval.
  if (!clockInstalled) await page.clock.install(); // a second install would move the clock back to real time
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  const afterSignOut = await page.evaluate(async () => {
    const renderRoutines = renderDailyRoutines;
    renderDailyRoutines = () => { throw new Error('Synthetic unrelated panel failure'); };
    try { await __householdTest.auth.signOut(); }
    catch (error) { if (error.message !== 'Synthetic unrelated panel failure') throw error; }
    finally { renderDailyRoutines = renderRoutines; }
    return {
      food: document.querySelectorAll('#household-food li').length,
      partner: document.querySelectorAll('#household-partner li').length,
    };
  });
  expect(afterSignOut).toEqual({food: 0, partner: 0});
  await expect(page.locator('#command-capture-text')).toHaveValue('');
  await expect(page.locator('#command-capture-text')).toBeDisabled();
  await expect(foodCard(page).locator('li')).toHaveCount(0, {timeout: 10000});
  await expect(partnerCard(page).locator('li')).toHaveCount(0);
  await context.close();
});

test('loading and failure states: Meal Prep unreachable shows a message, never an empty kitchen', async ({browser}) => {
  const {context, page} = await open(browser);
  await page.route(`http://127.0.0.1:${MEAL.firestorePort}/**`, route => route.abort());
  await connectMeal(page, PEOPLE.me.email);
  await expect(foodCard(page)).toContainText(/Loading food from Meal Prep|Offline|could not be read/);
  await page.waitForTimeout(3000);
  await expect(foodCard(page).locator('li')).toHaveCount(0);
  await expect(foodCard(page)).not.toContainText('No prepared meals');
  await context.close();
});

test('secondary tools stay reachable and the layout holds at 360px', async ({browser}) => {
  const {context, page} = await open(browser, 'me', {viewport: {width: 360, height: 800}});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const id of ['household-mine', 'household-partner', 'household-food']) await expect(page.locator(`#${id}`)).toBeVisible();
  await expect(page.locator('#timeline-section')).toBeHidden();
  const tools = page.getByRole('navigation', {name: 'My Day tools'});
  await tools.getByRole('button', {name: 'Timeline & tracking'}).click();
  await expect(page.locator('#household-secondary')).toHaveAttribute('open', '');
  await expect(page.locator('#timeline-section')).toBeVisible();
  await tools.getByRole('button',{name:'Log past time',exact:true}).click();
  await expect(page.locator('#retro-overlay')).toHaveClass(/open/);
  await page.evaluate(()=>closeModal('retro-overlay'));
  await page.locator('#household-planning').getByRole('button', {name: 'Plan Tomorrow'}).click();
  await expect(page.locator('#plan-tomorrow-overlay')).toHaveClass(/open/);
  await context.close();
});

test('QA regression: Start works for every own task, including ones the timeline does not render', async ({browser}) => {
  const {context, page} = await open(browser);
  await page.evaluate(() => {
    const t = PlanAuthority.current();
    for (let i = 1; i <= 12; i++) PlanAuthority.addItem({destination: t, item: createPlanItem(`Bulk ${i}`, '', 'task')});
    refreshAuthoritativePlanSurfaces();
  });
  await expect.poll(() => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).length)).toBe(17);
  await page.locator('#household-rest > summary').click();
  const rendered = await page.evaluate(() => [...document.querySelectorAll('#timeline-section [data-plan-item-id]')]
    .some(row => PlanAuthority.items(PlanAuthority.current()).find(i => i.id === row.dataset.planItemId)?.task === 'Bulk 12'));
  const row = page.locator('#household-mine li', {hasText: 'Bulk 12'});
  await row.getByRole('button', {name: 'Start: Bulk 12'}).click();
  await expect(row).toContainText('Tracking now');
  await expect.poll(() => page.evaluate(() => running && PlanAuthority.items(PlanAuthority.current()).find(i => i.id === currentTaskPlanItemId)?.task)).toBe('Bulk 12');
  test.info().annotations.push({type: 'timeline-rendered-bulk-12', description: String(rendered)});
  await row.getByRole('button', {name: 'Stop: Bulk 12'}).click();
  await expect.poll(() => page.evaluate(() => running)).toBe(false);
  await page.evaluate(() => {
    const t = PlanAuthority.current();
    PlanAuthority.saveItems(t, PlanAuthority.rawItems(t).map(i => /^Bulk /.test(i.task) ? stampPlanItemMutation({...i, deleted: true}) : i));
    refreshAuthoritativePlanSurfaces();
  });
  await expect.poll(() => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).length)).toBe(5);
  await context.close();
});

test('QA regression: a Meal Prep sign-in resumes after reload, and keyboard focus survives re-renders', async ({browser}) => {
  const {context, page} = await open(browser);
  await connectMeal(page, PEOPLE.me.email);
  await expect(foodCard(page)).toContainText('Lentil curry');
  await page.reload();
  await expect(foodCard(page)).toContainText('Lentil curry', {timeout: 15000});
  await expect(foodCard(page).getByRole('form', {name: 'Connect Meal Prep'})).toHaveCount(0);

  await page.locator('#household-rest > summary').click();
  const markDone = page.getByRole('button', {name: 'Mark done: Water the plants'});
  await markDone.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', {name: 'Reopen: Water the plants'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', {name: 'Mark done: Water the plants'})).toBeFocused();

  await context.close();
});

// Up Next must be the app's own choice (guided action, else getNextPlanItem); it depends on the time of day.
const appNext = page => page.evaluate(() => {
  const t = PlanAuthority.current(), items = PlanAuthority.items(t);
  const id = todayGuidedAction().planItemId || getNextPlanItem(t)?.id;
  return items.find(i => i.id === id && !i.done)?.task || null;
});
test('mobile: Do First drives Start/Stop/Done and partner follows priorities without overflow', async ({browser}) => {
  // Keep the partner publisher connected while asserting her live name and section link.
  const peer = await open(browser, 'alyssa', {taskCount: 6});
  try {
  for (const width of [360, 390, 820]) {
    const {context, page} = await open(browser, 'me', {viewport: {width, height: 800}});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const next = page.getByRole('region', {name: 'Do first', exact: true});
    const expected = await appNext(page);
    expect(expected).toBeTruthy();
    await expect(next.locator('.household-next-title')).toHaveText(expected);
    expect(await page.locator('#household-mine li:visible').allTextContents()).not.toEqual(expect.arrayContaining([expect.stringContaining(expected)]));
    const box = await next.getByRole('button', {name: /^Start:/}).boundingBox();
    expect(box.y + box.height).toBeLessThan(800); // Start is on the first screen
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(partnerCard(page).getByRole('heading')).toHaveText('Alyssa (demo)’s daily tasks').catch(async error => {
      error.message += '\nSynthetic mobile partner state: ' + JSON.stringify({
        server: await env.rtdb.read(`uid_${PEOPLE.alyssa.uid}/shared`),
        client: await page.evaluate(() => ({read: partnerSharedReadState?.state,
          summary: partnerShared, view: partnerViewShared, text: document.getElementById('household-partner').innerText})),
      });
      throw error;
    });
    const mineBox = await page.locator('#household-mine').boundingBox();
    const partnerBox = await page.locator('#household-partner').boundingBox();
    if (width <= 768) expect(partnerBox.y).toBeGreaterThanOrEqual(mineBox.y + mineBox.height);
    else expect(Math.abs(partnerBox.y - mineBox.y)).toBeLessThan(2);
    await expect(page.locator('#household-partner-body > ul li').first()).toBeVisible();
    // Every task control is a touch target of at least 44px.
    const small = await page.evaluate(() => [...document.querySelectorAll('#household-dashboard button')]
      .filter(b => b.offsetParent && (b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44)).map(b => b.getAttribute('aria-label') || b.textContent));
    expect(small).toEqual([]);
    await context.close();
  }
  const {context, page} = await open(browser, 'me', {viewport: {width: 390, height: 844}, clock: true});
  const next = page.getByRole('region', {name: 'Do first', exact: true});
  const first = await appNext(page);
  await next.getByRole('button', {name: `Start: ${first}`} ).click();
  await expect(page.locator('#household-timer')).toBeVisible();
  await expect(page.locator('#household-timer')).toContainText(first);
  await page.clock.fastForward('02:05');
  await page.locator('#household-timer').getByRole('button', {name: 'Stop', exact: true}).click();
  await expect.poll(() => page.evaluate(() => running)).toBe(false);
  // After Stop the app may pick a different next task (e.g. one now due); Up Next follows it.
  const after = await appNext(page);
  await expect(next.locator('.household-next-title')).toHaveText(after);
  await next.getByRole('button', {name: `Mark done: ${after}`} ).click();
  await expect.poll(() => page.evaluate(task => PlanAuthority.items(PlanAuthority.current()).find(i => i.task === task)?.done, after)).toBe(true);
  await expect(next.locator('.household-next-title')).not.toHaveText(after);
  await page.getByRole('button', {name: `Reopen: ${after}`, exact: true}).click();
  await expect.poll(() => page.evaluate(task => PlanAuthority.items(PlanAuthority.current()).find(i => i.task === task)?.done, after)).toBe(false);
  await context.close();
  } finally { await peer.context.close(); }
});

test('QA regression: keyboard Start keeps focus on Stop; idle minutes do not rebuild live lists; no duplicate surfaces', async ({browser}) => {
  const {context, page} = await open(browser, 'me', {viewport: {width: 360, height: 780}, clock: true});
  await expect(page.locator('#household-secondary #accountability-details')).toHaveCount(1);
  const row = ownTask(page, 'Call the bank');
  await row.getByRole('button', {name: 'Start: Call the bank'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#household-timer').getByRole('button', {name: 'Stop', exact: true})).toBeFocused();
  await expect(page.locator('#timer-current-task')).toBeHidden();
  await expect(page.locator('#switch-btn')).toBeHidden();
  await page.clock.fastForward('02:05');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => running)).toBe(false);
  await expect(page.locator('#household-next button').first()).toBeFocused();

  await page.evaluate(() => {
    globalThis.__liveRebuilds = 0;
    for (const id of ['household-partner-body', 'household-mine-body', 'household-next'])
      new MutationObserver(list => { globalThis.__liveRebuilds += list.length; }).observe(document.getElementById(id), {childList: true});
  });
  await page.clock.fastForward('03:00');
  expect(await page.evaluate(() => globalThis.__liveRebuilds)).toBe(0);
  await expect(partnerCard(page).locator('.household-stamp')).toContainText(/Last shared update: \d+ min ago/);
  await context.close();
});

// Existing bookmarked opt-in URLs must still reach the same home after it becomes the default.
test('existing household bookmark still opens the same home', async ({browser}) => {
  const {context, page} = await open(browser);
  await page.goto(env.url() + '?household=1');
  await expect.poll(() => page.evaluate(() => PlanAuthority.items(PlanAuthority.current()).length)).toBe(5);
  await expect(page.locator('#household-partner')).toBeVisible();
  await expect(page.locator('#household-food')).toBeVisible();
  await context.close();
});

test('execution hierarchy: task areas stay open, followed by commitments and capture at desktop and mobile sizes', async ({browser}) => {
  const {context,page} = await open(browser);
  for (const width of [1440,820,390,360]) {
    await page.setViewportSize({width,height:900});
    const boxes = await page.evaluate(() => Object.fromEntries(['household-planning','household-mine','household-partner','household-remember','command-capture-form','household-food']
      .map(id => {const r = document.getElementById(id).getBoundingClientRect();return [id,{x:r.x,y:r.y,bottom:r.bottom,width:r.width}];})));
    expect(boxes['household-planning'].bottom).toBeLessThanOrEqual(boxes['household-mine'].y);
    if (width>768) expect(Math.abs(boxes['household-mine'].y-boxes['household-partner'].y)).toBeLessThan(2);
    else expect(boxes['household-partner'].y).toBeGreaterThanOrEqual(boxes['household-mine'].bottom);
    expect(boxes['household-remember'].y).toBeGreaterThanOrEqual(Math.max(boxes['household-mine'].bottom,boxes['household-partner'].bottom));
    expect(boxes['command-capture-form'].y).toBeGreaterThan(boxes['household-remember'].y);
    expect(boxes['household-food'].y).toBeGreaterThan(boxes['command-capture-form'].y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if (width===1440 || width===390) await page.screenshot({path:test.info().outputPath(`execution-${width}.png`),fullPage:true});
  }
  await expect(page.locator('#household-secondary')).not.toHaveAttribute('open','');
  await expect(page.locator('#household-mine')).toBeVisible();
  await expect(page.locator('#household-partner')).toBeVisible();
  await expect(page.locator('#command-priorities')).toBeHidden();
  await expect(page.locator('#household-planning-status')).toContainText(/Tomorrow: (Planned|Not planned|Open day)/);
  const expectedStreak = await page.evaluate(() => planningStreakForDisplay()?.current);
  await expect(page.locator('#household-planning-status')).toContainText(`${expectedStreak}-day planning streak`);
  await page.locator('#command-capture-text').fill('Unsubmitted thought');
  await page.evaluate(() => HouseholdMyDay.refresh());
  await expect(page.locator('#command-capture-text')).toHaveValue('Unsubmitted thought');
  await page.locator('#command-capture-text').press('Enter');
  await expect(page.locator('#command-capture-status')).toContainText('Captured');
  await expect(page.locator('#command-capture-text')).toHaveValue('');
  await page.screenshot({path:test.info().outputPath('execution-phone.png'),fullPage:true});
  await context.close();
});

test('unplanned timer is always visible in the persistent strip, including after reload', async ({browser}) => {
  const {context,page} = await open(browser,'me',{clock:true});
  await page.locator('#household-planning').getByRole('button',{name:'Start timer',exact:true}).click();
  await page.locator('#hero-task-input').fill('Unplanned execution proof');
  await page.locator('#hero-task-input').press('Enter');
  await expect(page.locator('#household-timer')).toContainText('Unplanned execution proof');
  await expect(page.locator('#household-timer').getByRole('button',{name:'Stop',exact:true})).toBeVisible();
  await page.clock.fastForward('02:05');
  await expect(page.locator('#household-timer-elapsed')).not.toBeEmpty();
  await page.reload();
  await expect(page.locator('#household-timer')).toContainText('Unplanned execution proof');
  await page.locator('#household-timer').getByRole('button',{name:'Stop',exact:true}).click();
  await expect.poll(() => page.evaluate(() => running)).toBe(false);
  await expect(page.locator('#household-timer')).toBeHidden();
  expect(await page.evaluate(() => entries.filter(e=>!e.deleted&&e.activity==='Unplanned execution proof').length)).toBe(1);
  await context.close();
});

test('date-only and earlier commitments stay separate from priorities, never create a plan or expose noon', async ({browser}) => {
  const {context,page} = await open(browser);
  const before = await page.evaluate(() => PlanAuthority.rawItems(PlanAuthority.current()));
  const ids = await page.evaluate(() => {
    const tz = settings.timezone, date = getDateInTZ(Date.now(),tz);
    const results = [CommitmentsRepository.create({title:'Date-only deadline proof',date,precision:'date',timezone:tz}),
      CommitmentsRepository.create({title:'Earlier appointment proof',date:'2020-01-01',time:'09:00',timezone:tz})];
    if(results.some(r=>!r.ok))throw Error(JSON.stringify(results));
    HouseholdMyDay.refresh();return results.map(r=>r.record.id);
  });
  await expect(page.locator('#household-remember')).toContainText('Date-only deadline proof');
  await expect(page.locator('#household-remember')).toContainText('Date only');
  await expect(page.locator('#household-remember')).not.toContainText('12:00');
  await expect(page.locator('#household-remember')).toContainText('earlier commitment');
  expect(await page.evaluate(() => PlanAuthority.rawItems(PlanAuthority.current()))).toEqual(before);
  await page.evaluate(ids=>{for(const id of ids)CommitmentsRepository.remove(id);HouseholdMyDay.refresh();},ids);
  await context.close();
});

test('empty plan stays empty while existing unfinished carry is suggested and requires explicit adoption', async ({browser}) => {
  const {context,page}=await open(browser);
  const saved=await page.evaluate(()=>{
    const t=PlanAuthority.current(),prior=PlanAuthority.previous(t);
    const original={today:PlanAuthority.rawItems(t),prior:PlanAuthority.rawItems(prior)};
    PlanAuthority.saveItems(prior,[createPlanItem('Explicit carry proof','','priority')]);
    const at=Math.max(Date.now(),...original.today.map(i=>i.updatedAt||0))+1;
    PlanAuthority.saveItems(t,PlanAuthority.rawItems(t).map(i=>stampPlanItemMutation({...i,deleted:true},at)));refreshAuthoritativePlanSurfaces();return original;
  });
  await expect.poll(()=>page.evaluate(()=>PlanAuthority.items(PlanAuthority.current()).length)).toBe(0);
  await expect(page.locator('#household-next')).toContainText('Nothing planned');
  await expect(page.locator('#household-yesterday')).toContainText('Explicit carry proof'); // TASK-116: the card of the day before
  await page.evaluate(()=>HouseholdMyDay.refresh());
  expect(await page.evaluate(()=>PlanAuthority.items(PlanAuthority.current()).length)).toBe(0);
  await page.locator('#household-yesterday').getByRole('button',{name:'Add to today: Explicit carry proof',exact:true}).click();
  expect(await page.evaluate(()=>PlanAuthority.items(PlanAuthority.current()).filter(i=>i.task==='Explicit carry proof').length)).toBe(1);
  await page.evaluate(saved=>{
    const t=PlanAuthority.current();
    for(const [target,original] of [[t,saved.today],[PlanAuthority.previous(t),saved.prior]]) {
      const at=Math.max(Date.now(),...PlanAuthority.rawItems(target).map(i=>i.updatedAt||0),...original.map(i=>i.updatedAt||0))+1;
      const rows=new Map(PlanAuthority.rawItems(target).map(i=>[i.id,stampPlanItemMutation({...i,deleted:true},at)]));
      for(const item of original)rows.set(item.id,stampPlanItemMutation({...item},at));
      PlanAuthority.saveItems(target,[...rows.values()]);
    }
    refreshAuthoritativePlanSurfaces();
  },saved);
  await context.close();
});

test('tracking strip uses existing Break, Away and Focus state rather than the prior work label or clock', async ({browser}) => {
  const {context,page}=await open(browser,'me',{clock:true});
  const task=ownTask(page,'Review the budget');
  await task.getByRole('button',{name:'Start: Review the budget'}).click();
  await expect.poll(()=>page.evaluate(()=>running)).toBe(true);
  await page.clock.fastForward('02:05');
  expect(await callApp(page,'startBreak',5)).toBe(true);
  await page.evaluate(()=>HouseholdMyDay.refresh());
  await expect(page.locator('#household-timer strong')).toHaveText('Break');
  await expect(page.locator('#household-timer-elapsed')).toHaveText(/Remaining/);
  expect(await page.locator('#household-timer-elapsed').textContent()).toBe('Remaining '+await page.locator('#break-countdown-text').textContent());
  await page.locator('#household-timer').getByRole('button',{name:'End break',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>running&&!breakActive)).toBe(true);
  await page.clock.fastForward('02:05');
  await page.locator('#household-timer').getByRole('button',{name:'Stop',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>running)).toBe(false);
  await callApp(page,'startAway','Walk');
  await page.clock.fastForward('02:05');
  await page.evaluate(()=>HouseholdMyDay.refresh());
  await expect(page.locator('#household-timer strong')).toHaveText('Walk');
  expect(await page.locator('#household-timer-elapsed').textContent()).toBe(await page.locator('#hero-away-elapsed').textContent());
  await page.locator('#household-timer').getByRole('button',{name:'Back to work',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>awayActive)).toBe(false);
  await callApp(page,'enterFocusMode',{task:'Focus strip proof',autoStart:true});
  await expect.poll(()=>page.evaluate(()=>focusModeOn)).toBe(true);
  await page.clock.fastForward('02:05');
  await page.evaluate(()=>{hideFocusOverlay();HouseholdMyDay.refresh();});
  await expect(page.locator('#household-timer strong')).toHaveText('Focus strip proof');
  expect(await page.locator('#household-timer-elapsed').textContent()).toBe('Remaining '+await page.locator('#focus-countdown').textContent());
  await page.locator('#household-timer').getByRole('button',{name:'Open focus',exact:true}).click();
  await expect(page.locator('#focus-overlay')).toHaveClass(/open/);
  await callApp(page,'confirmExitFocus');
  await expect.poll(()=>page.evaluate(()=>focusModeOn)).toBe(false);
  await context.close();
});

test('partner incomplete tasks remain visible, completed tasks collapse, and previous-day payload is never today', async ({browser}) => {
  const {context,page}=await open(browser);
  const saved=await env.rtdb.read(`uid_${PEOPLE.alyssa.uid}/shared`);
  const rows=saved.partnerView.today.dailyTasks;
  await expect(page.locator('#household-partner-body > ul > li')).toHaveCount(rows.filter(i=>!i.done).length);
  await expect(page.locator('#household-partner-body')).toContainText(`${rows.filter(i=>i.done).length} of ${rows.length} shared tasks completed`);
  await expect(page.locator('#household-partner-body .household-completed')).not.toHaveAttribute('open','');
  await expect(page.locator('#household-partner .household-stamp')).toContainText('Last shared update:');
  const stale=structuredClone(saved);
  stale.publisher.dateKey='2000-01-01';stale.today.dateKey='2000-01-01';stale.partnerView.today.dateKey='2000-01-01';
  try {
    await env.rtdb.seed(`uid_${PEOPLE.alyssa.uid}/shared`,stale);
    await expect(page.locator('#household-partner-body')).toContainText('no current-day shared update');
    await expect(page.locator('#household-partner li')).toHaveCount(0);
  } finally {await env.rtdb.seed(`uid_${PEOPLE.alyssa.uid}/shared`,saved);await context.close();}
});

test('ready-food list is bounded even with more prepared meals and pantry is never rendered', async ({browser}) => {
  const {context,page}=await open(browser);
  const data=FOOD.me();
  data.cookedMeals.push({...data.cookedMeals[0],id:'extra-ready',name:'Extra ready meal'});
  try {
    await mealPut(env.meal.me.uid,data);
    await connectMeal(page,PEOPLE.me.email);
    await expect(page.locator('#household-food .household-meals li')).toHaveCount(3);
    await expect(page.locator('#household-food .household-pantry')).toHaveCount(0);
    await expect(page.locator('#household-food')).not.toContainText('Eggs');
    await expect(page.locator('#household-food').getByRole('link',{name:'Open Meal Prep'})).toHaveAttribute('target','_blank');
  } finally {await mealPut(env.meal.me.uid,FOOD.me());await context.close();}
});

test('TASK-067: a plan Alyssa made outside the app reaches my card as Planned rows; her next app publish supersedes it', async ({browser}) => {
  const uid = PEOPLE.alyssa.uid;
  const sharedAt = `uid_${uid}/shared`;
  const saved = await env.rtdb.read(sharedAt);
  const savedPlans = await env.rtdb.read(`rooms/uid_${uid}/plans`);
  const todayKey = saved.partnerView.today.dateKey;
  const fourDaysAgo = new Date(Date.parse(`${todayKey}T12:00:00Z`) - 4 * 86400000).toISOString().slice(0, 10);
  // Her app last published four days ago and has been closed since (the owner report).
  const old = structuredClone(saved);
  old.publisher.dateKey = old.today.dateKey = old.partnerView.today.dateKey = fourDaysAgo;
  old.publisher.updatedAt = Date.now() - 4 * 86400000;
  const {context, page} = await open(browser);
  const card = partnerCard(page);
  let her;
  try {
    await env.rtdb.seed(sharedAt, old);
    await expect(card).toContainText('no current-day shared update');
    // A plan made outside the app, exactly where an MCP plan write lands for this (legacy) account: her today plan.
    const items = Object.values(savedPlans[todayKey].items);
    await env.rtdb.seed(`rooms/uid_${uid}/plans/${todayKey}/items/${items.length}`,
      {id: 'mcp-groceries', task: 'Groceries run (from Claude)', when: '', done: false, kind: 'task', updatedAt: Date.now(), updatedBy: 'mcp'});
    // The Action API's post-command refresh, through the real user-scoped transport and the real rules (her own token).
    const domain = createUserScopedRtdb({databaseUrl: `http://127.0.0.1:${env.emulatorPort}`, namespace: env.rtdb.name,
      idTokens: {getIdToken: async who => token(who)}});
    expect(await refreshPartnerPlanUpdate({firebaseUid: uid, roomId: `uid_${uid}`}, {domain})).toBe('written');
    await expect(card.locator('li', {hasText: 'Groceries run (from Claude)'})).toContainText('Anytime · Planned', {timeout: 15000});
    await expect(card.locator('li', {hasText: 'Pick up groceries'})).toContainText('17:00 · Planned');
    await expect(card.locator('li', {hasText: 'Book the vet'})).toContainText('Done');
    await expect(card.locator('li')).toHaveCount(items.length + 1);
    await expect(card).toContainText('Progress appears when Alyssa (demo) opens ChronaSense.');
    await expect(card.locator('.household-stamp')).toContainText('Plan updated:');
    await expect(card).not.toContainText(/Not started|In progress|Logged/);
    await expect(card.locator('button,input,select,textarea,a[href],[tabindex]')).toHaveCount(0);
    // She opens ChronaSense: the app's full publish replaces /shared, so planUpdate is gone and her own view shows.
    her = await open(browser, 'alyssa', {taskCount: items.length + 1});
    await expect.poll(async () => (await env.rtdb.read(sharedAt))?.planUpdate === undefined
      && (await env.rtdb.read(sharedAt))?.today?.dateKey === todayKey, {timeout: 15000}).toBe(true);
    await expect(card.locator('.household-stamp')).toContainText('Last shared update:', {timeout: 15000});
    await expect(card).not.toContainText('Progress appears when');
    await expect(card.locator('li', {hasText: 'Groceries run (from Claude)'})).toContainText('Not started');
  } finally {
    await her?.context.close();
    await env.rtdb.seed(`rooms/uid_${uid}/plans`, savedPlans);
    await env.rtdb.seed(sharedAt, saved);
    await context.close();
  }
});

test('TASK-067 rework (review MF-1/MF-2): over her CURRENT app publish, an MCP task added then deleted leaves her app view, not a stale planUpdate', async ({browser}) => {
  const uid = PEOPLE.alyssa.uid;
  const sharedAt = `uid_${uid}/shared`;
  const saved = await env.rtdb.read(sharedAt);
  const savedPlans = await env.rtdb.read(`rooms/uid_${uid}/plans`);
  const todayKey = saved.partnerView.today.dateKey;
  const items = Object.values(savedPlans[todayKey].items);
  const at = `rooms/uid_${uid}/plans/${todayKey}/items/${items.length}`;
  const domain = createUserScopedRtdb({databaseUrl: `http://127.0.0.1:${env.emulatorPort}`, namespace: env.rtdb.name,
    idTokens: {getIdToken: async who => token(who)}});
  const me = {firebaseUid: uid, roomId: `uid_${uid}`};
  const {context, page} = await open(browser);
  const card = partnerCard(page);
  try {
    // Her app published today's list this morning (the summary the env's real app wrote): the card shows her view.
    await expect(card.locator('.household-stamp')).toContainText('Last shared update:');
    // MF-2: the plan is unchanged and her app already shows it (in its own order): the refresh writes nothing.
    expect(await refreshPartnerPlanUpdate(me, {domain})).toBe('unchanged');
    // Claude adds a task: the card shows it as Planned.
    await env.rtdb.seed(at, {id: 'mcp-surprise', task: 'Surprise party plan', when: '', done: false, kind: 'task', updatedAt: Date.now(), updatedBy: 'mcp'});
    expect(await refreshPartnerPlanUpdate(me, {domain})).toBe('written');
    await expect(card.locator('li', {hasText: 'Surprise party plan'})).toContainText('Anytime · Planned', {timeout: 15000});
    // Claude deletes it again: the plan equals her app publish, so the planUpdate is REMOVED, not left on my card.
    await env.rtdb.seed(`${at}/deleted`, true);
    expect(await refreshPartnerPlanUpdate(me, {domain})).toBe('cleared');
    await expect(card.locator('li', {hasText: 'Surprise party plan'})).toHaveCount(0, {timeout: 15000});
    await expect(card.locator('.household-stamp')).toContainText('Last shared update:');
    await expect(card).not.toContainText('Progress appears when');
    expect((await env.rtdb.read(sharedAt)).planUpdate).toBeUndefined();
  } finally {
    await env.rtdb.seed(`rooms/uid_${uid}/plans`, savedPlans);
    await env.rtdb.seed(sharedAt, saved);
    await context.close();
  }
});
