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
async function open(browser, {who = 'alyssa', stored = {}, clock, old = false, skew = 0, zone = ZONE, slow = false} = {}) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: zone, serviceWorkers: 'block'}), page = await context.newPage();
  if (clock) await page.clock.install();
  // `skew`: this device's clock is wrong by so many ms (page: __skew). `slow`: the server's answers wait until release(), and again after hold().
  await page.addInitScript(skew => { const Real = Date, now = Real.now.bind(Real); window.__skew = skew;
    globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(now() + window.__skew); } static now() { return now() + window.__skew; } }; }, skew);
  const waiting = []; let release = () => {}, hold = () => {}, sent = [];
  page.on('websocket', socket => socket.on('framesent', frame => sent.push([Date.now(), String(frame.payload)])));
  if (slow) await page.routeWebSocket(/.*/, socket => { const real = socket.connectToServer(); let through = false; socket.onMessage(m => real.send(m));
    real.onMessage(m => { if (through) socket.send(m); else waiting.push(m); }); release = () => { through = true; waiting.splice(0).forEach(m => socket.send(m)); }; hold = () => { through = false; }; });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  if (old) await page.route('**/storage.js*', async route => { // a later function of the same name replaces the earlier one
    const response = await route.fetch();
    await route.fulfill({response, body: `${await response.text()}\n${readFileSync(new URL('../fixtures/settings-sync-before-task123.js.txt', import.meta.url), 'utf8')}`});
  });
  if (stored) await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
    [`ta3-settings:uid_${PEOPLE[who].uid}`, JSON.stringify({...base, ...stored})]);
  await page.goto(env.url(who));
  const ready = () => page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() && _planningSync?.heard.has('settings') && _planningSync.heard.has('live'));
  if (slow) await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() && typeof _planningSync === 'object' && _planningSync); else await ready();
  /** What was written to the settings or templates since then. */
  const writes = since => sent.filter(([at, text]) => at >= since && /"a":"(p|m)"/.test(text) && /settings|templates/.test(text)).length;
  return {context, page, ready, writes, release: () => release(), hold: () => hold(), close: () => context.close(), get: (read, arg) => page.evaluate(read, arg),
    offline: () => page.evaluate(() => fbDb.goOffline()), online: () => page.evaluate(() => fbDb.goOnline())};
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

// ── A press never moves another setting back ──
const OWN = {timezone: ZONE, deepGoal: 33, sleepTime: '22:10', targetRate: 400, presets: [{label: 'Mine', energy: 'deep'}], budgets: {learning: 30}, avatar: '🐼', _savedAt: T};
const pick = copy => ({zone: copy.timezone, goal: copy.deepGoal, sleep: copy.sleepTime, rate: copy.targetRate, presets: Object.values(copy.presets || {}).map(p => p.label), budgets: copy.budgets, avatar: copy.avatar});
const DAY_BLOCK = {id: 'b1', activity: 'Choir', energy: 'social', days: [2], startTime: '19:00', endTime: '20:00', enabled: true, autoLog: false};
const PRESSES = { // name: [the press, what it may change on the server]
  preset: [() => addPreset(), {}], budget: [() => saveBudget('deep', '90'), {}], avatar: [() => selectAvatar('🦊'), {}],
  'sleep times': [() => { document.getElementById('setup-sleep-time').value = '21:15'; saveSleepSetup(); }, {sleep: '21:15'}],
  'day template': [block => { document.getElementById('tpl-activity').value = block.activity; document.getElementById('tpl-energy').value = block.energy; document.getElementById('tpl-start').value = block.startTime;
    document.getElementById('tpl-end').value = block.endTime; document.querySelectorAll('#tpl-day-picker .tpl-day-btn').forEach(b => b.classList.toggle('on', b.dataset.day === '2')); addTemplate(); }, {}],
};
for (const [name, [press, own]] of Object.entries(PRESSES)) {
  test(`a press on a device that has not heard the newest settings changes nothing else: ${name}`, async ({browser}) => {
    await seed(OWN);
    const a = await open(browser, {stored: OWN}), b = await open(browser, {stored: OWN});
    try { // One device is offline while the other changes the time zone and the goal.
      await b.offline();
      await a.page.evaluate(room => { window.__times = []; fbDb.ref(`${room}/settings/_savedAt`).on('value', snap => __times.push(snap.val())); }, ROOM);
      await a.page.evaluate(() => { showView('settings'); document.getElementById('set-timezone').value = 'Asia/Tokyo'; document.getElementById('set-deepgoal').value = '40'; saveSettings(); });
      await expect.poll(async () => (await server()).deepGoal).toBe(40);
      const want = {...pick(await server()), ...own}, savedAt = (await server())._savedAt;
      expect(want).toMatchObject({zone: 'Asia/Tokyo', goal: 40});
      await b.page.evaluate(press, DAY_BLOCK); await b.page.waitForTimeout(100); await b.online();
      if (name === 'day template') await expect.poll(async () => Object.values((await server()).templates || {}).map(t => t.activity)).toEqual(['Choir']);
      await expect.poll(() => b.get(() => [settings.timezone, settings.deepGoal])).toEqual(['Asia/Tokyo', 40]);
      await b.page.waitForTimeout(700);
      await expect.poll(async () => pick(await server())).toEqual(want);
      expect(await a.get(() => [settings.timezone, settings.deepGoal])).toEqual(['Asia/Tokyo', 40]);
      const times = await a.get(() => window.__times);
      expect(times.slice(times.indexOf(savedAt)).filter(at => own.sleep ? at < savedAt : at !== savedAt), 'the settings time never goes back').toEqual([]);
      if (own.sleep) for (const device of [a, b]) await expect.poll(() => device.get(() => settings.sleepTime)).toBe(own.sleep);
    } finally { await a.close(); await b.close(); }

    await seed(OWN); // A new device, in another time zone, pressed before the first answer.
    const fresh = await open(browser, {stored: null, zone: 'America/New_York', slow: true});
    try {
      expect(await fresh.get(() => [..._planningSync.heard])).toEqual([]);
      await fresh.page.evaluate(press, DAY_BLOCK); await fresh.page.waitForTimeout(100); fresh.release(); await fresh.ready();
      await fresh.page.waitForTimeout(700);
      expect(pick(await server())).toEqual({...pick(OWN), ...own});
      expect(await fresh.get(() => [settings.timezone, settings.deepGoal, settings.targetRate])).toEqual([ZONE, 33, 400]);
    } finally { await fresh.close(); }
  });
}

test('sleep times are sent at once; budgets, presets and the avatar go with the next change in Settings, as before', async ({browser}) => {
  await seed({_savedAt: T});
  const a = await open(browser, {stored: {_savedAt: T, ...bad}}), b = await open(browser, {stored: {_savedAt: T}});
  try {
    await a.page.evaluate(() => { saveBudget('deep', '90'); addPreset(); settings.presets.at(-1).label = 'Phone calls'; persist(); selectAvatar('🦊'); });
    await a.page.waitForTimeout(500);
    expect((await server()).budgets).toBeUndefined();
    await a.page.reload(); await a.ready(); // kept on this device
    await a.page.evaluate(() => { document.getElementById('setup-sleep-time').value = '21:15'; saveSleepSetup(); });
    await expect.poll(() => b.get(() => [settings.sleepTime, settings.budgets?.deep, settings.presets.at(-1).label, settings.avatar])).toEqual(['21:15', 90, 'Phone calls', '🦊']);
    expect(await a.get(() => settings._pressed)).toBeUndefined();
    // Without a connection, and closed before it came back: sent at the next start, on top of what is there.
    await a.offline();
    await a.page.evaluate(() => { document.getElementById('setup-sleep-time').value = '20:45'; saveSleepSetup(); });
    await a.page.reload(); await a.ready();
    await expect.poll(() => b.get(() => settings.sleepTime)).toBe('20:45');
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

// ── Clocks ──
for (const [label, skew] of [['right clocks', 0], ['one clock 2 hours ahead', 7_200_000], ['one clock 2 hours behind', -7_200_000]]) {
  test(`the last OFF holds, pressed online or offline, and ON can be set again: ${label}`, async ({browser}) => {
    const shared = {partnerShareDailyTasks: true, _savedAt: T};
    await seed(shared);
    const me = await partner(browser), a = await open(browser, {stored: shared, skew}), b = await open(browser, {stored: shared});
    try {
      await expect.poll(me.now).toBe(true);
      const all = async () => [(await server()).partnerShareDailyTasks, await on(a), await on(b), await me.now()];
      // The other device tried it without a connection and turned it back ON, before this OFF was accepted.
      await a.offline(); await share(a, false); await share(a, true); await a.page.waitForTimeout(50);
      await share(b, false);
      await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(false);
      await expect.poll(me.now).toBe(false);
      const states = (await me.seen()).length;
      await a.online();
      await expect.poll(all).toEqual([false, false, false, false]);
      await a.page.waitForTimeout(500);
      expect(await all()).toEqual([false, false, false, false]);
      expect((await me.seen()).slice(states).filter(Boolean)).toEqual([]);
      // ON again. Then this device is offline and still shows ON; the other one goes OFF and ON; the last press is OFF here.
      await share(b, true); await expect.poll(all).toEqual([true, true, true, true]);
      await b.offline(); await share(a, false); await share(a, true);
      await a.page.waitForTimeout(400);
      await share(b, false); await b.online();
      await expect.poll(all).toEqual([false, false, false, false]);
      await b.page.waitForTimeout(500);
      expect(await all()).toEqual([false, false, false, false]);
      for (const device of [a, b]) { await share(device, true); await expect.poll(all).toEqual([true, true, true, true]); await share(device, false); await expect.poll(all).toEqual([false, false, false, false]); }
    } finally { await a.close(); await b.close(); await me.close(); }
  });
}

test('an OFF pressed offline that a clearly later ON ends is never dropped without a message, also after a reload; one press turns it off', async ({browser}) => {
  const shared = {partnerShareDailyTasks: true, _savedAt: T};
  await seed(shared);
  const a = await open(browser, {stored: shared}), b = await open(browser, {stored: shared});
  try {
    await b.offline(); await b.page.evaluate(() => { window.__skew = -7_200_000; }); // pressed two hours ago, by the clock it had
    await share(b, false);
    await share(a, false); await share(a, true); await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(true);
    await b.page.evaluate(() => { window.__skew = 0; }); await b.online();
    await expect.poll(() => on(b)).toBe(true);
    const toast = b.page.locator('#toast');
    await expect(toast).toContainText('Your partner can see your daily list. Another device turned sharing on after you turned it off here.');
    await b.page.evaluate(() => showToast('Synced ✓'));
    await b.page.reload(); await b.ready();
    await b.page.getByRole('button', {name: 'Turn off'}).click();
    await expect.poll(async () => [(await server()).partnerShareDailyTasks, await on(a)]).toEqual([false, false]);
    await b.page.reload(); await b.ready(); await b.page.waitForTimeout(3500);
    await expect(toast).not.toContainText('Your partner can see');
  } finally { await a.close(); await b.close(); }
});

test('the server’s time is kept on the device; an OFF pressed before it was ever heard holds', async ({browser}) => {
  const shared = {partnerShareDailyTasks: true, _savedAt: T};
  await seed(shared);
  const a = await open(browser, {stored: shared, skew: 7_200_000}), fresh = await open(browser, {stored: shared, slow: true, skew: -7_200_000});
  try {
    expect(Math.abs(await a.get(() => Number(localStorage.getItem('ta3-server-time-offset'))) + 7_200_000)).toBeLessThan(5000);
    expect(await fresh.get(() => localStorage.getItem('ta3-server-time-offset'))).toBeNull();
    await share(fresh, false);
    await share(a, false); await share(a, true); await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(true);
    fresh.release();
    await expect.poll(async () => [(await server()).partnerShareDailyTasks, await on(a), await on(fresh)]).toEqual([false, false, false]);
    await expect.poll(async () => (await server())._partnerShareChoice.at).toBeLessThan(Date.now() + 60_000); // it got the time of its arrival
    await share(a, true); await expect.poll(() => on(fresh)).toBe(true);
  } finally { await a.close(); await fresh.close(); }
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
      // Sharing what only it had was once: a preset that is removed now does not come back from the other device.
      await b.offline();
      await a.page.evaluate(() => { showView('settings'); removePreset(settings.presets.findIndex(p => p.label === 'Only on the second')); saveSettings(); });
      await expect.poll(async () => (await server()).presets.map(p => p.label)).toEqual(['Only on the first']);
      await b.online();
      await expect.poll(() => b.get(() => settings.presets.map(p => p.label).join())).toBe('Only on the first');
      await b.page.waitForTimeout(500);
      expect((await server()).presets.map(p => p.label)).toEqual(['Only on the first']);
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

test('back from offline after an OFF elsewhere, with news for the partner: the news arrives, the list never does; with ON still valid both do', async ({browser}) => {
  const shared = {partnerShareDailyTasks: true, _savedAt: T}, name = () => env.rtdb.read(`uid_${HER}/shared/publisher/displayName`);
  await seed(shared);
  const me = await partner(browser), a = await open(browser, {stored: shared}), b = await open(browser, {stored: shared});
  try {
    await expect.poll(me.now).toBe(true);
    for (const off of [true, false]) {
      if (!off) { await share(a, true); await expect.poll(() => on(b)).toBe(true); await expect.poll(me.now).toBe(true); }
      await b.offline();
      if (off) { await share(a, false); await expect.poll(me.now).toBe(false); }
      const states = (await me.seen()).length, news = off ? 'New name' : 'Newest name';
      await b.page.evaluate(news => { currentUser.displayName = news; publishSharedAccountability(); }, news);
      await b.online();
      await expect.poll(name).toBe(news);
      await b.page.waitForTimeout(600);
      expect((await me.seen()).slice(states).filter(state => state === off), off ? 'the list was never sent' : 'the list stayed').toEqual([]);
    }
  } finally { await a.close(); await b.close(); await me.close(); }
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

test('blocks that only the older schedule had wait in this account’s storage until they are added or dismissed', async ({browser}) => {
  const server5 = {_savedAt: T + 5000, _templatesSavedAt: T + 5000, templates: [template('t1', 'Gym')]};
  const extra = [template('t2', 'Choir', {startTime: '19:00', endTime: '20:00'}), template('t3', 'No time'), ...Array.from({length: 14}, (_, i) => template(`x${i}`, `Block ${i}`, {startTime: '10:00'}))];
  delete extra[1].startTime;
  const old = blocks => ({_savedAt: T + 1000, _templatesSavedAt: T + 1000, templates: [template('t1', 'Gym'), ...blocks], ...bad});
  await seed(server5);
  const a = await open(browser, {stored: old(extra)}), toast = a.page.locator('#toast'), slot = `ta3-settings-notice:uid_${HER}`;
  try {
    await expect(toast).toContainText('Missing from your newest schedule: Choir 19:00, No time, Block 0 10:00 and 13 more.');
    expect(await a.get(() => settings.templates.map(t => t.id))).toEqual(['t1']);
    await a.page.evaluate(() => showToast('Synced ✓')); // another message takes its place, and the app is closed
    await a.page.reload(); await a.ready();
    await expect(toast).toContainText('Choir 19:00');
    // Another account on this device is not asked, and the first one's blocks stay.
    await a.page.goto(env.url('me')); await a.ready(); await a.page.waitForTimeout(3500);
    await expect(toast).not.toContainText('Choir');
    expect(await a.get(() => settings.templates.length)).toBe(0);
    await a.page.goto(env.url('alyssa')); await a.ready();
    await expect(a.page.getByRole('button', {name: 'Add back'})).toBeVisible();
    await a.page.evaluate(block => { settings.templates.push(block); settings._templatesSavedAt = Date.now(); persist(); syncTemplates(); }, extra[0]); // one came back in another way
    await a.page.getByRole('button', {name: 'Add back'}).click();
    await expect.poll(async () => (await server()).templates.map(t => t.id).sort()).toEqual(['t1', ...extra.map(t => t.id)].sort());
    expect(await a.get(key => localStorage.getItem(key), slot)).toBeNull();
    await a.page.reload(); await a.ready(); await a.page.waitForTimeout(3500);
    await expect(toast).not.toContainText('Choir'); // answered
  } finally { await a.close(); }
  await seed(server5);
  const b = await open(browser, {stored: old(extra.slice(0, 1))});
  try {
    await expect(b.page.locator('#toast')).toContainText('Missing from your newest schedule: Choir 19:00.');
    await b.page.getByRole('button', {name: 'Dismiss'}).click();
    expect(await b.get(key => localStorage.getItem(key), slot)).toBeNull();
    expect((await server()).templates.length).toBe(1);
  } finally { await b.close(); }
});

test('a refused day template is not sent in a loop: once, then at the stated times; a later success sends what waits', async ({browser}) => {
  await seed({_savedAt: T});
  const a = await open(browser, {clock: true, stored: {_savedAt: T}});
  try {
    const refuse = refused => rules(all => { for (const key of ['settings', 'templates']) if (refused) all.rooms.$roomId[key]['.write'] = false; });
    expect((await refuse(true)).status).toBe(200);
    let since = Date.now();
    await a.page.evaluate(block => { settings.templates = [block]; settings._templatesSavedAt = Date.now(); persist(); syncTemplates(); }, DAY_BLOCK);
    await a.page.waitForTimeout(4000);
    expect(a.writes(since)).toBe(1);
    for (const [ms, writes] of [[31_000, 1], [31_000, 0], [31_000, 1]]) { // after 30 s, then after a minute
      since = Date.now(); await a.page.clock.fastForward(ms); await a.page.waitForTimeout(1200);
      expect(a.writes(since), `${ms}`).toBe(writes);
    }
    expect((await refuse(false)).status).toBe(200);
    await share(a, true); // the next change works, so the block that waits goes too, without the rest of the two minutes
    await expect.poll(async () => [await server().then(all => all.templates), await env.rtdb.read(`${ROOM}/templates`)].map(list => Object.values(list || {}).map(t => t.activity))).toEqual([['Choir'], ['Choir']]);
    // Signed out while a send waits: nothing is sent.
    await refuse(true);
    await a.page.evaluate(() => { settings.deepGoal = 66; persist(); pushSettings(); }); await a.page.waitForTimeout(800);
    await refuse(false);
    await a.page.evaluate(() => firebase.auth().signOut()); await a.page.waitForTimeout(300);
    since = Date.now(); await a.page.clock.fastForward(700_000); await a.page.waitForTimeout(800);
    expect(a.writes(since)).toBe(0);
    expect((await server()).deepGoal).toBe(20);
    // The same person is back: what waited is sent. And again, with a retry still waiting while the person changes.
    const back = uid => a.page.evaluate(uid => __householdTest.auth.switchTo(uid), uid);
    await back(HER);
    await expect.poll(async () => (await server()).deepGoal).toBe(66);
    await refuse(true);
    await a.page.evaluate(() => { settings.deepGoal = 67; persist(); pushSettings(); }); await a.page.waitForTimeout(800);
    await refuse(false);
    await a.page.evaluate(() => firebase.auth().signOut()); await back(HER);
    await expect.poll(async () => (await server()).deepGoal).toBe(67);
  } finally { await rules(); await a.close(); }
});

test('a change here holds although the clock of the device that saved before is ahead, and a template saved in the same moment does not stop it', async ({browser}) => {
  await seed({_savedAt: T});
  const a = await open(browser, {stored: {_savedAt: T}, skew: DAY}), b = await open(browser, {stored: {_savedAt: T}, slow: true});
  const goal = value => { showView('settings'); document.getElementById('set-deepgoal').value = value; saveSettings(); };
  try {
    b.release(); await b.ready();
    await a.page.evaluate(goal, '31');
    await expect.poll(() => b.get(() => settings.deepGoal)).toBe(31);
    await b.page.evaluate(goal, '32');
    await expect.poll(async () => [(await server()).deepGoal, await a.get(() => settings.deepGoal)]).toEqual([32, 32]);
    // A send that has to run again (something changed there first), and a template write inside the same settings: Firebase would forget the first one.
    b.hold();
    await env.rtdb.seed(`${ROOM}/settings/exitDelay`, 12);
    await b.page.evaluate(block => { window.__said = []; const real = showToast; showToast = text => { __said.push(text); return real(text); };
      settings.deepGoal = 33; pushSettings(); settings.templates = [block]; settings._templatesSavedAt = Date.now(); persist(); syncTemplates(); }, DAY_BLOCK);
    await b.page.waitForTimeout(200); b.release();
    await expect.poll(async () => { const now = await server(); return [now.deepGoal, now.templates?.[0]?.activity]; }).toEqual([33, 'Choir']);
    await expect.poll(() => a.get(() => [settings.deepGoal, settings.templates.length])).toEqual([33, 1]);
    expect(await b.get(() => window.__said)).toEqual([]);
  } finally { await a.close(); await b.close(); }
});

// ── The version before the fix, side by side ────────────────────────────────
for (const [what, pressed] of [['ON', true], ['OFF', false]]) {
  test(`the card in Settings and the message agree when another device's choice holds over an offline ${what}: the card never says "Saved"`, async ({browser}) => { // TASK-118 with TASK-123
    const shared = {partnerShareDailyTasks: true, _savedAt: T};
    await seed(shared);
    const a = await open(browser, {stored: shared}), b = await open(browser, {stored: shared}), note = b.page.locator('#partner-sees-note'), toast = b.page.locator('#toast');
    try {
      await b.get(() => showView('settings'));
      await expect(b.page.locator('#partner-sees li').filter({hasText: 'All your tasks today'})).toHaveCount(1); // the server has answered
      await b.offline();
      if (pressed) { await share(b, false); await share(b, true); await share(a, false); }
      else { await b.get(() => { window.__skew = -7_200_000; }); await share(b, false); await share(a, false); await share(a, true); await b.get(() => { window.__skew = 0; }); }
      await expect.poll(async () => (await server()).partnerShareDailyTasks).toBe(!pressed);
      await b.online();
      await expect.poll(() => on(b)).toBe(!pressed);
      await expect(toast).toContainText(pressed ? 'Sharing with your partner stays off.' : 'Your partner can see your daily list.');
      await expect(b.page.locator('#partner-share-daily-tasks')).toBeChecked({checked: !pressed});
      await expect(b.page.locator('#partner-sees li').filter({hasText: 'All your tasks today'})).toHaveCount(pressed ? 0 : 1);
      await expect(note).toHaveText(''); // the list is true, but the choice made here was not saved
      await b.get(() => showView('today')); await b.get(() => showView('settings'));
      await b.page.waitForTimeout(1500); await expect(note).toHaveText('');
      await share(b, pressed); // pressed again, with a connection: now it holds, and that is said
      await expect(note).toHaveText('Saved. This list is up to date.');
      expect((await server()).partnerShareDailyTasks).toBe(pressed);
    } finally { await a.close(); await b.close(); }
  });
}

test('settings refused: the message and the card say the same, and the card says "Saved" when the waiting send got through', async ({browser}) => { // TASK-118 with TASK-123
  const shared = {partnerShareDailyTasks: true, _savedAt: T};
  await seed(shared);
  const a = await open(browser, {stored: shared, clock: true}), note = a.page.locator('#partner-sees-note'), list = a.page.locator('#partner-sees li').filter({hasText: 'All your tasks today'});
  try {
    await a.get(() => showView('settings'));
    await expect(list).toHaveCount(1);
    await rules(r => { r.rooms.$roomId.settings['.write'] = false; });
    await share(a, false);
    await expect(a.page.locator('#toast')).toContainText('Sync failed');
    await expect(note).toHaveText('Your choice is not saved online yet. Your full list may be shared again.');
    await expect(list).toHaveCount(0);
    await rules();
    await a.page.clock.fastForward(31_000);
    await expect(note).toHaveText('Saved. This list is up to date.');
    expect((await server()).partnerShareDailyTasks).toBe(false);
  } finally { await rules(); await a.close(); }
});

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
