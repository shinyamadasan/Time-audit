// TASK-123 — every settings change reaches the database, the other devices and the partner's copy, whatever an activity is called.
//
// Real Firebase SDK, RTDB emulator, real firebase.rules.json (tests/household-env.mjs without Meal Prep). Two devices of one
// account and the partner's own account, which writes down every state of the shared record it is ever sent. Synthetic data only.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

import {startHouseholdEnv, PEOPLE} from './household-env.mjs';
import {token} from '../rtdb-emulator-support.js';
import {createUserScopedRtdb} from '../functions/src/user-scoped-rtdb.js';
import {refreshPartnerPlanUpdate} from '../functions/src/partner-plan-update.js';

const HER = PEOPLE.alyssa.uid, ME = PEOPLE.me.uid, ZONE = 'Asia/Manila', DAY = 86_400_000;
const ROOM = `rooms/uid_${HER}`, SLOT = `ta3-settings:uid_${HER}`;
const T = Date.now() - 30 * DAY; // the changes made before the update
const NAME = 'Email / admin', COLOR = '#123456';
const NAMES = [NAME, 'shop.example.com', '#1 goal', 'Save $5', '[draft]', 'tab\there', 'line\nbreak', '\u007f', '', '.sv', '.value', 'x'.repeat(900), '日本語'.repeat(120),
  '__proto__', 'constructor', '100%2F', '50% done', 'Café ☕', 'Ελληνικά', 'كتابة', '👩‍👩‍👧 family', '\ud800 half', '7', 'Plain name'];
const template = (id, activity, more = {}) => ({id, activity, energy: 'exercise', days: [1], startTime: '07:00', endTime: '07:30', enabled: true, autoLog: false, ...more});
let env;

test.use({serviceWorkers: 'block'});
test.describe.configure({timeout: 90000});
test.beforeAll(async () => { env = await startHouseholdEnv({meals: false, seed: false}); });
test.afterAll(async () => { await env?.stop(); });

const base = {timezone: ZONE, intervalMin: 30, deepGoal: 20, sleepSetupDone: true, presets: [], templates: []};
/** The account on the server, linked with the partner. */
async function seed(settings) {
  for (const uid of [ME, HER]) { await env.rtdb.seed(`uid_${uid}`, null); await env.rtdb.seed(`rooms/uid_${uid}`, null); }
  await env.rtdb.seed(`uid_${HER}/partnerUid`, ME); await env.rtdb.seed(`uid_${ME}/partnerUid`, HER);
  await env.rtdb.seed(`${ROOM}/settings`, {...base, ...settings});
}
/** One device. `stored`: what it held before this start (a device before the update holds the names as they are). */
async function open(browser, {who = 'alyssa', stored = {}, clock, old = false, offline = false} = {}) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: ZONE, serviceWorkers: 'block'}), page = await context.newPage();
  if (clock) await page.clock.install();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  if (old) await page.route('**/storage.js*', async route => { // a later function of the same name replaces the earlier one
    const response = await route.fetch();
    await route.fulfill({response, body: `${await response.text()}\n${readFileSync(new URL('../fixtures/settings-sync-before-task123.js.txt', import.meta.url), 'utf8')}`});
  });
  await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
    [`ta3-settings:uid_${PEOPLE[who].uid}`, JSON.stringify({...base, ...stored})]);
  if (offline) await page.addInitScript(() => { window.__offline = true; });
  await page.goto(env.url(who));
  await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() && _planningSync?.heard.has('settings') && _planningSync.heard.has('live'));
  return {context, page, close: () => context.close(), get: read => page.evaluate(read)};
}
/** The partner, who writes down whether the full list was in every state of the record that arrived. */
async function partner(browser) {
  const me = await open(browser, {who: 'me'});
  await me.page.evaluate(uid => { window.__seen = []; fbDb.ref(`uid_${uid}/shared`).on('value', snap => { const shared = snap.val();
    __seen.push(shared?.partnerView?.today?.dailyTasksShared === true || !!shared?.planUpdate || /Only with sharing ON|New task/.test(JSON.stringify(shared))); }); }, HER);
  return {...me, seen: () => me.page.evaluate(() => window.__seen), now: () => me.page.evaluate(() => window.__seen.at(-1))};
}
const server = () => env.rtdb.read(`${ROOM}/settings`);
const share = (device, on) => device.page.evaluate(on => setPartnerDailyTaskSharing(on), on);
const on = device => device.page.evaluate(() => settings.partnerShareDailyTasks);
const bad = {activityColors: {[NAME]: COLOR}};
const rules = change => { const value = JSON.parse(readFileSync(new URL('../firebase.rules.json', import.meta.url), 'utf8')); change?.(value.rules);
  return fetch(`http://127.0.0.1:${env.emulatorPort}/.settings/rules.json?ns=${env.rtdb.name}`, {method: 'PUT', headers: {Authorization: 'Bearer owner'}, body: JSON.stringify(value)}); };

test('any activity name: a change in Settings reaches the server and the other device, with the same names and colours', async ({browser}) => {
  await seed({_savedAt: T});
  const a = await open(browser, {stored: {_savedAt: T}}), b = await open(browser, {stored: {_savedAt: T}});
  try {
    const want = NAMES.map((name, i) => [name, `#0000${String(i + 10)}`]);
    await a.page.evaluate(want => {
      settings.activityColors = Object.fromEntries(want); settings.learnedEnergy = Object.fromEntries(want.map(([name]) => [name, 'waste']));
      showView('settings'); const goal = document.getElementById('set-deepgoal'); goal.value = '33'; goal.dispatchEvent(new Event('change', {bubbles: true}));
    }, want);
    await expect.poll(async () => (await server()).deepGoal).toBe(33);
    await expect.poll(() => b.get(() => settings.deepGoal)).toBe(33);
    for (const [who, device] of [['the other device', b], ['this device', a]]) {
      const got = await device.get(() => [Object.entries(settings.activityColors), Object.keys(settings.learnedEnergy)]);
      const sort = list => list.map(item => JSON.stringify(item)).sort();
      expect(sort(got[0]), who).toEqual(sort(want));
      expect(sort(got[1]), who).toEqual(sort(NAMES));
    }
    // Sent on by the other device, and read again after a restart: still the same names (nothing is changed twice).
    await b.page.evaluate(() => { settings.deepGoal = 34; pushSettings(); });
    await expect.poll(() => a.get(() => settings.deepGoal)).toBe(34);
    await a.page.reload(); await a.page.waitForFunction(() => _planningSync?.heard.has('live'));
    expect((await a.get(() => Object.keys(settings.activityColors))).sort()).toEqual([...NAMES].sort());
    expect(await a.page.evaluate(names => names.filter(Boolean).filter(name => typeof getActivityColor(name) !== 'string'), NAMES)).toEqual([]);
  } finally { await a.close(); await b.close(); }
});

test('budgets, presets, the avatar and the sleep times reach the other device too', async ({browser}) => {
  await seed({_savedAt: T, ...{}});
  const a = await open(browser, {stored: {_savedAt: T, ...bad}}), b = await open(browser, {stored: {_savedAt: T}});
  try {
    const presets = await a.get(() => settings.presets.length);
    for (const [step, change, read, value] of [
      ['budget', () => saveBudget('deep', '90'), () => settings.budgets?.deep, 90],
      ['preset', () => { addPreset(); }, () => settings.presets.length, presets + 1],
      ['preset name', () => { const input = [...document.querySelectorAll('#presets-editor input')].at(-1); input.value = 'Phone calls'; input.dispatchEvent(new Event('change')); }, () => settings.presets.at(-1).label, 'Phone calls'],
      ['avatar', () => selectAvatar('🦊'), () => settings.avatar, '🦊'],
      ['sleep', () => { document.getElementById('setup-sleep-time').value = '21:15'; saveSleepSetup(); }, () => settings.sleepTime, '21:15'],
    ]) {
      await a.page.evaluate(change);
      await expect.poll(() => b.get(read), {message: step}).toBe(value);
    }
  } finally { await a.close(); await b.close(); }
});

test('sharing OFF with such a name: the partner, the server and the other device all follow at once, and stay so', async ({browser}) => {
  await seed({partnerShareDailyTasks: true, _savedAt: T});
  const me = await partner(browser), stored = {partnerShareDailyTasks: true, _savedAt: T, ...bad};
  const a = await open(browser, {stored}), b = await open(browser, {stored});
  try {
    await expect.poll(me.now).toBe(true);
    await share(a, false);
    await expect.poll(me.now, {timeout: 3000}).toBe(false);
    await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(false);
    await expect.poll(() => on(b)).toBe(false);
    await b.page.evaluate(() => publishPublicStats()); // what every saved time entry does
    await a.page.waitForTimeout(800);
    expect(await me.now()).toBe(false);
    // And ON again, from the other device.
    await share(b, true);
    await expect.poll(me.now).toBe(true);
    await expect.poll(() => on(a)).toBe(true);
    expect((await server()).partnerShareDailyTasks).toBe(true);
  } finally { await a.close(); await b.close(); await me.close(); }
});

test('the settings are refused for another reason: the partner loses the list at once, it is said, and it is sent again', async ({browser}) => {
  await seed({partnerShareDailyTasks: true, _savedAt: T});
  const me = await partner(browser), a = await open(browser, {clock: true, stored: {partnerShareDailyTasks: true, _savedAt: T}});
  try {
    await expect.poll(me.now).toBe(true);
    expect((await rules(all => { all.rooms.$roomId.settings['.write'] = false; })).status).toBe(200);
    await a.page.evaluate(() => { window.__said = []; const real = showToast; showToast = text => { __said.push(text); return real(text); }; });
    await share(a, false);
    await expect.poll(me.now, {timeout: 3000}).toBe(false);
    await expect.poll(() => a.get(() => window.__said)).toContain('Sync failed — saved locally');
    expect((await server()).partnerShareDailyTasks).toBe(true);
    expect((await rules()).status).toBe(200);
    await a.page.clock.fastForward(35_000); // no press, no reconnect
    await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(false);
  } finally { await rules(); await a.close(); await me.close(); }
});

// ── Nothing gives the list back after an OFF: not another device, not the server's own refresh after a plan change by the assistant ──
// Found in the review of TASK-118 (N2, N3 and p-server.txt): the OFF had not reached the saved settings, and both of them go by those.
const LISTED = {partnerShareDailyTasks: true, ...bad};
for (const [label, first, second, start] of [
  ['devices in step', {...LISTED, _savedAt: T}, {...LISTED, _savedAt: T}, 'both'],
  ['drifted apart before the update, OFF device first', {...LISTED, partnerShareDailyTasks: false, _savedAt: T + 1000}, {...LISTED, _savedAt: T + 2000}, 'both'],
  ['drifted apart before the update, OFF device last', {...LISTED, partnerShareDailyTasks: false, _savedAt: T + 1000}, {...LISTED, _savedAt: T + 2000}, 'other first'],
  ['drifted apart, the other device starts only after the OFF and its clock is a day ahead', {...LISTED, _savedAt: T}, {...LISTED, deepGoal: 24, _savedAt: T + 31 * DAY}, 'other later'],
]) {
  test(`sharing OFF, then a task changes and the assistant's refresh runs: ${label}`, async ({browser}) => {
    await seed({partnerShareDailyTasks: true, _savedAt: T});
    const today = new Intl.DateTimeFormat('en-CA', {timeZone: ZONE}).format(Date.now()), item = (id, task, kind) => ({id, task, when: '', done: false, kind, updatedAt: T, updatedBy: 'seed'});
    const plan = [item('p1', 'First priority', 'priority'), item('p2', 'Second priority', 'priority'), item('p3', 'Third priority', 'priority'), item('t1', 'Only with sharing ON', 'task')];
    await env.rtdb.seed(`${ROOM}/plans/${today}`, {items: plan, updatedAt: T});
    const me = await partner(browser);
    const domain = createUserScopedRtdb({databaseUrl: `http://127.0.0.1:${env.emulatorPort}`, namespace: env.rtdb.name, idTokens: {getIdToken: async uid => token(uid, {})}});
    const refresh = () => refreshPartnerPlanUpdate({firebaseUid: HER, roomId: `uid_${HER}`}, {domain});
    const listed = async () => (await me.seen()).filter(Boolean).length, states = async () => (await me.seen()).length;
    const devices = {}, openA = async () => { devices.a = await open(browser, {stored: first}); }, openB = async () => { devices.b = await open(browser, {stored: second}); };
    try {
      if (start === 'other first') { await openB(); await expect.poll(me.now).toBe(true); await openA(); }
      else { await openA(); if (start === 'both') await openB(); }
      if (first.partnerShareDailyTasks) { // the owner turns it OFF now, by the tick in Settings
        await expect.poll(me.now).toBe(true);
        await devices.a.page.evaluate(() => showView('settings'));
        await devices.a.page.locator('#partner-share-daily-tasks').uncheck();
      }
      await expect.poll(me.now).toBe(false);
      await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(false);
      const before = await listed();
      if (start === 'other later') await openB();
      await expect.poll(() => on(devices.b)).toBe(false);

      for (const round of ['at once', 'after a restart of both']) {
        if (round !== 'at once') for (const device of [devices.b, devices.a]) { await device.page.reload(); await device.page.waitForFunction(() => _planningSync?.heard.has('settings') && _planningSync.heard.has('live')); }
        // The other device adds a task, and ticks a priority: that one the partner does see, so the app has to send something.
        const sent = await states();
        await devices.b.page.evaluate(id => { PlanAuthority.addItem({destination: PlanAuthority.current(), item: createPlanItem('New task', '', 'task')}); togglePlanDone(id); refreshAuthoritativePlanSurfaces(); publishSharedAccountability(); }, round === 'at once' ? 'p1' : 'p2');
        await expect.poll(states, {message: `${round}: the change was published`}).toBeGreaterThan(sent);
        // The server's refresh, as it runs after every plan change by the assistant.
        expect(await refresh(), round).toBe('not-shared');
        await devices.a.page.waitForTimeout(700);
        expect([await listed(), await me.now()], round).toEqual([before, false]);
        expect((await server()).partnerShareDailyTasks, round).toBe(false);
      }
      // The assistant alone, with every device closed.
      await devices.a.close(); await devices.b.close();
      const node = `${ROOM}/plans/${today}`, stored = await env.rtdb.read(node);
      await env.rtdb.seed(node, {...stored, items: [...Object.values(stored.items), item('t9', 'Added by the assistant', 'task')], updatedAt: Date.now()});
      expect(await refresh()).toBe('not-shared');
      await me.page.waitForTimeout(500);
      expect([await listed(), await me.now()]).toEqual([before, false]);
      // The check itself can fail: with the saved choice ON the same refresh does send the list.
      await env.rtdb.seed(`${ROOM}/settings/partnerShareDailyTasks`, true);
      expect(await refresh()).toBe('written');
      await expect.poll(me.now).toBe(true);
    } finally { for (const device of Object.values(devices)) await device.close(); await me.close(); }
  });
}

test('this device is full: the choice still reaches the partner and the server, and the error is not hidden', async ({browser}) => {
  await seed({partnerShareDailyTasks: true, _savedAt: T});
  const me = await partner(browser), a = await open(browser, {stored: {partnerShareDailyTasks: true, _savedAt: T}});
  try {
    await expect.poll(me.now).toBe(true);
    const error = await a.page.evaluate(() => { const real = persist; persist = () => { throw new Error('storage full'); }; try { setPartnerDailyTaskSharing(false); return null; } catch (e) { return e.message; } finally { persist = real; } });
    expect(error).toBe('storage full');
    await expect.poll(me.now).toBe(false);
    await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(false);
  } finally { await a.close(); await me.close(); }
});

// ── The first start after the update ────────────────────────────────────────
// Before it, nothing of these two devices reached the server: one turned sharing OFF, the other changed something else LATER.
const OFF_DEVICE = {partnerShareDailyTasks: false, deepGoal: 21, _savedAt: T + 1000, presets: [{label: 'Only on the first', energy: 'deep'}], budgets: {deep: 60},
  templates: [template('t1', 'Gym')], _templatesSavedAt: T, activityColors: {[NAME]: COLOR, Reading: '#aaaaaa'}};
const LATER_DEVICE = {partnerShareDailyTasks: true, deepGoal: 22, _savedAt: T + 2000, presets: [{label: 'Only on the second', energy: 'deep'}], budgets: {waste: 15},
  templates: [template('t1', 'Gym')], _templatesSavedAt: T, activityColors: {[NAME]: '#654321', 'site.example': '#bbbbbb'}};
for (const [order, first, second] of [['OFF first', OFF_DEVICE, LATER_DEVICE], ['OFF last', LATER_DEVICE, OFF_DEVICE]]) {
  test(`two devices that drifted apart, ${order}: OFF holds, the newest settings win, nothing is lost`, async ({browser}) => {
    await seed({partnerShareDailyTasks: true, _savedAt: T, templates: [template('t1', 'Gym')], _templatesSavedAt: T});
    const a = await open(browser, {stored: first});
    await expect.poll(async () => (await server()).deepGoal).toBe(first.deepGoal);
    await a.page.waitForTimeout(300);
    const b = await open(browser, {stored: second});
    try {
      const both = async read => [await a.get(read), await b.get(read)];
      await expect.poll(() => both(() => settings.partnerShareDailyTasks)).toEqual([false, false]);
      await expect.poll(() => both(() => settings.deepGoal)).toEqual([22, 22]);
      await expect.poll(() => both(() => settings.presets.map(p => p.label).sort().join())).toEqual(Array(2).fill('Only on the first,Only on the second'));
      await expect.poll(() => both(() => `${settings.budgets.deep} ${settings.budgets.waste}`)).toEqual(['60 15', '60 15']);
      expect(await both(() => settings.templates.map(t => t.id).join())).toEqual(['t1', 't1']);
      expect(await both(name => null)).toEqual([null, null]);
      const colours = await both(() => JSON.stringify(Object.entries(settings.activityColors).filter(([name]) => /\/|Reading|\./.test(name)).sort()));
      expect(colours[0]).toBe(colours[1]);
      expect(JSON.parse(colours[0])).toEqual([[NAME, '#654321'], ['Reading', '#aaaaaa'], ['site.example', '#bbbbbb']]);
      expect(await server()).toMatchObject({partnerShareDailyTasks: false, deepGoal: 22, budgets: {deep: 60, waste: 15}});
      // It comes to rest: no more writes, also after both start again.
      const rest = async () => JSON.stringify(await server()), before = await rest();
      await a.page.reload(); await b.page.reload();
      for (const device of [a, b]) await device.page.waitForFunction(() => _planningSync?.heard.has('live'));
      await a.page.waitForTimeout(1000);
      expect(await rest()).toBe(before);
    } finally { await a.close(); await b.close(); }
  });
}

test('after sharing was turned OFF, a device with the old choice never sends the list: not at its start, not from offline', async ({browser}) => {
  await seed({partnerShareDailyTasks: false, _savedAt: T + 1000}); // OFF arrived from the first device
  const me = await partner(browser), seen = async () => (await me.seen()).filter(Boolean).length;
  const b = await open(browser, {stored: {partnerShareDailyTasks: true, _savedAt: T + 2000, ...bad}}), a = await open(browser, {stored: {partnerShareDailyTasks: false, _savedAt: T + 1000}});
  try {
    await expect.poll(() => on(b)).toBe(false);
    await expect.poll(async () => (await me.seen()).length).toBeGreaterThan(1);
    expect(await seen()).toBe(0);
    // ON for both; then one goes offline, the other turns it OFF, and the first changes something else and comes back.
    await share(a, true);
    await expect.poll(() => on(b)).toBe(true);
    await b.page.evaluate(() => fbDb.goOffline());
    await share(a, false);
    await expect.poll(me.now).toBe(false);
    const before = await seen();
    await b.page.evaluate(() => { settings.deepGoal = 44; settings._savedAt = Date.now(); persist(); pushSettings(); publishPublicStats(); });
    await a.close();
    await b.page.evaluate(() => fbDb.goOnline());
    await expect.poll(async () => (await server()).deepGoal).toBe(44);
    await expect.poll(() => on(b)).toBe(false);
    await b.page.waitForTimeout(500);
    expect((await server()).partnerShareDailyTasks).toBe(false);
    expect(await seen()).toBe(before);
  } finally { await b.close(); await me.close(); }
});

test('a saved schedule had already moved the server’s time: the settings that never left are still sent', async ({browser}) => {
  // The version before the fix sent this device's time with its templates, but not the settings that belong to it.
  await seed({deepGoal: 20, sleepTime: '23:00', _savedAt: T + 1000, _templatesSavedAt: T + 1000, templates: [template('t1', 'Gym')]});
  const stored = {deepGoal: 27, sleepTime: '22:10', _savedAt: T + 1000, _templatesSavedAt: T + 1000, templates: [template('t1', 'Gym')], ...bad};
  const a = await open(browser, {stored});
  try {
    await expect.poll(async () => { const now = await server(); return [now.deepGoal, now.sleepTime]; }).toEqual([27, '22:10']);
    const b = await open(browser, {stored: {deepGoal: 20, _savedAt: T + 1000}});
    try { await expect.poll(() => b.get(() => settings.deepGoal)).toBe(27); } finally { await b.close(); }
  } finally { await a.close(); }
});

test('a block that only the older schedule had is named, and one press brings it back', async ({browser}) => {
  await seed({_savedAt: T + 5000, _templatesSavedAt: T + 5000, templates: [template('t1', 'Gym')]});
  const a = await open(browser, {stored: {_savedAt: T + 1000, _templatesSavedAt: T + 1000, templates: [template('t1', 'Gym'), template('t2', 'Choir', {startTime: '19:00', endTime: '20:00'})], ...bad}});
  try {
    const toast = a.page.locator('#toast');
    await expect(toast).toContainText('Choir 19:00');
    expect(await a.get(() => settings.templates.map(t => t.id))).toEqual(['t1']);
    await a.page.getByRole('button', {name: 'Add back'}).click();
    await expect.poll(async () => (await server()).templates.map(t => t.activity)).toEqual(['Gym', 'Choir']);
    await a.page.reload(); await a.page.waitForFunction(() => _planningSync?.heard.has('live'));
    await a.page.waitForTimeout(500);
    await expect(toast).not.toContainText('Choir'); // said once
  } finally { await a.close(); }
});

// ── The version before the fix, side by side ────────────────────────────────
test('old and new version side by side: both keep working, the names survive, and the writing stops', async ({browser}) => {
  await seed({_savedAt: T, partnerShareDailyTasks: true});
  const a = await open(browser, {stored: {_savedAt: T, partnerShareDailyTasks: true, activityColors: {[NAME]: COLOR, Reading: '#aaaaaa'}}});
  const old = await open(browser, {old: true, stored: {_savedAt: T, partnerShareDailyTasks: true, activityColors: {Reading: '#aaaaaa'}}});
  try {
    const errors = []; old.page.on('pageerror', error => errors.push(error.message));
    await a.page.evaluate(() => { settings.deepGoal = 31; settings._savedAt = Date.now(); persist(); pushSettings(); });
    await expect.poll(() => old.get(() => settings.deepGoal)).toBe(31);
    await old.page.evaluate(() => { settings.deepGoal = 32; settings._savedAt = Date.now(); persist(); pushSettings(); });
    await expect.poll(() => a.get(() => settings.deepGoal)).toBe(32);
    expect(await a.get(() => settings.activityColors['Email / admin'])).toBe(COLOR);
    expect(Object.keys((await server()).activityColors)).toEqual(['Reading']);
    // OFF on the new one reaches the old one; OFF on the old one reaches the new one.
    await share(a, false);
    await expect.poll(() => on(old)).toBe(false);
    await share(a, true);
    await expect.poll(() => on(old)).toBe(true);
    await old.page.evaluate(() => { settings.partnerShareDailyTasks = false; settings._savedAt = Date.now(); persist(); pushSettings(); });
    await expect.poll(() => on(a)).toBe(false);
    // The old one now has such a name itself: it cannot send, as before, and the new one still can.
    await old.page.evaluate(() => { getActivityColor('Email / admin'); });
    await a.page.evaluate(() => { settings.deepGoal = 35; settings._savedAt = Date.now(); persist(); pushSettings(); });
    await expect.poll(() => old.get(() => settings.deepGoal)).toBe(35);
    const writes = await env.rtdb.read(`${ROOM}/settings/_savedAt`);
    await a.page.waitForTimeout(1500);
    expect(await env.rtdb.read(`${ROOM}/settings/_savedAt`)).toBe(writes);
    expect(errors).toEqual([]);
    // The old device is updated: the colour it was sent is still there.
    await old.page.unroute('**/storage.js*'); await old.page.reload();
    await old.page.waitForFunction(() => _planningSync?.heard.has('live'));
    expect(await old.get(() => settings.activityColors['Email / admin'])).toBe(COLOR);
  } finally { await a.close(); await old.close(); }
});
