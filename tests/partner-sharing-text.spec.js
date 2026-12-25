// TASK-118 — Settings says truthfully what the partner can see.
//
// The text is held to the data: Alyssa's real app publishes her day, the partner's own account reads it back through the real
// rules, and every field of that record must be named by a line on her Settings screen. A new shared field without a line fails.
// Real Firebase SDK, RTDB emulator, real firebase.rules.json (tests/household-env.mjs without Meal Prep). Synthetic data only.
// Set PARTNER_SHARING_SHOTS=<folder> to keep the screenshots.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import path from 'node:path';

import {startHouseholdEnv, PEOPLE} from './household-env.mjs';
import {token} from '../rtdb-emulator-support.js';
import {buildPartnerPlanUpdate} from '../partner-plan-update-model.js';

const HER = PEOPLE.alyssa.uid, ME = PEOPLE.me.uid, MANILA = 'Asia/Manila', HOUR = 3_600_000, DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-24T15:00:00+08:00'), MORNING = Date.parse('2026-12-24T08:00:00+08:00');
const TODAY = '2026-12-24', TOMORROW = '2026-12-25', YESTERDAY = '2026-12-23';
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);
const PHONE = {width: 390, height: 844};
let env, seq = 0;

test.use({serviceWorkers: 'block'});
test.describe.configure({timeout: 120000});
test.beforeAll(async () => { env = await startHouseholdEnv({meals: false, seed: false}); });
test.afterAll(async () => { await env?.stop(); });

// ── The record and the text, field by field ─────────────────────────────────
// Every field the partner can read -> the words on the screen that name it. `on`: only while the full list is shared.
const NAMED = [
  [/^public\.(name|avatar|updatedAt|dateKey)$|^shared\.publisher\.(displayName|updatedAt|dateKey|timezone)$/, 'Your name, avatar and time zone, and when your app last updated'],
  [/^public\.deepHrsToday$|^shared\.partnerView\.today\.soFar\.(deepMin|wasteMin)$/, 'Your deep work and waste time today'],
  [/^shared\.partnerView\.today\.dateKey$|^shared\.partnerView\.today\.timeline\[\]\.(activity|tsStart|tsEnd|energy)$/, 'Today’s timeline: what you did and when, its category, recorded computer time, apps and websites, blocks from your day templates, and empty times'],
  [/^shared\.partnerView\.today\.timeline\[\]\.evidenceLabel$/, 'Today’s timeline: what you did and when, its category, recorded computer time, apps and websites, blocks from your day templates, and empty times'],
  [/^shared\.partnerView\.today\.timeline\[\]\.(kind|autoLog)$/, 'Today’s timeline: what you did and when, its category, recorded computer time, apps and websites, blocks from your day templates, and empty times'],
  [/^shared\.today\.dateKey$|^shared\.(partnerView\.)?today\.priorities\[\]\.(title|status|plannedTime|done|statusLabel)$/, 'Your top 3 priorities today and tomorrow: name, time, if you started or finished them, and if tomorrow is planned'],
  [/^shared\.tomorrow\.(dateKey|prepStatus)$|^shared\.partnerView\.tomorrow\.(dateKey|priorities\[\]\.(title|plannedTime|done|statusLabel))$/, 'Your top 3 priorities today and tomorrow: name, time, if you started or finished them, and if tomorrow is planned'],
  [/^shared\.partnerView\.today\.(dailyTasksShared|dailyTasks\[\]\.(id|title|done|when|statusLabel))$/, 'All your tasks today: name, time, and if you started or finished them', 'on'],
  [/^shared\.planUpdate\.(timezone|dateKey|updatedAt|basedOn|dailyTasksShared|tasks\[\]\.(id|title|done|when))$/, 'All your tasks today: name, time, and if you started or finished them', 'on'],
  [/^shared\.(partnerView|planUpdate)\.previousDay\.(dateKey|tasks\[\]\.(id|title|done|when))$/, 'Before noon, if today has no tasks yet: yesterday’s tasks', 'on'],
  [/^shared\.partnerView\.planning\./, 'Your planning streak, and how many planned tasks you finished, finished late or added in the last 7 and 30 days', 'on'],
];
/** The numbers have their own closed list, so that a new number is noticed too. */
const PLANNING = /^shared\.partnerView\.planning\.(through|updatedAt|streak\.(current|best|unknownBefore|bestAtLeast)|days(7|30)\.(planned|done|late|added|addedDone|days|unknownDays))$/;
/** Says nothing about a person: the number of the record's format. Its value is checked too. */
const FORMAT = {'shared.schemaVersion': 1, 'shared.planUpdate.schemaVersion': 1};

function leaves(value, at = '') {
  if (value === null || typeof value !== 'object') return [[at, value]];
  const list = Array.isArray(value) || (Object.keys(value).length && Object.keys(value).every(key => /^\d+$/.test(key)));
  return Object.entries(value).flatMap(([key, child]) => leaves(child, list ? `${at}[]` : at ? `${at}.${key}` : key));
}
/** Fields without a line, and lines without a field. Both must be empty. */
function compare(record, lines) {
  const unnamed = new Set(), used = new Set();
  for (const [field, value] of leaves(record)) {
    if (field in FORMAT && FORMAT[field] === value) continue;
    const words = NAMED.find(([pattern]) => pattern.test(field))?.[1];
    if (!words || !lines.includes(words) || (field.startsWith('shared.partnerView.planning.') && !PLANNING.test(field))) unnamed.add(field);
    else used.add(words);
  }
  return {unnamed: [...unnamed], unused: lines.filter(line => !used.has(line))};
}
const linesFor = on => new Set(NAMED.filter(([, , when]) => on || when !== 'on').map(([, words]) => words));

// ── Her day ─────────────────────────────────────────────────────────────────
const item = (task, extra = {}) => ({id: `p${(1_700_000_000_000 + ++seq).toString(36)}`, task, when: '', done: false, kind: 'task', updatedAt: NOW - 9 * HOUR, updatedBy: 'test', ...extra});
const day = (date, items, extra = {}) => ({createdAt: at(date, '00:30'), updatedAt: NOW - 9 * HOUR, timezone: MANILA, items, ...extra});
const entry = (id, activity, from, to, extra = {}) => ({id, activity, energy: 'deep', date: TODAY, tsStart: at(TODAY, from), ts: at(TODAY, to),
  blockIntervalMin: (at(TODAY, to) - at(TODAY, from)) / 60000, updatedAt: at(TODAY, to), retro: true, ...extra});
const PRIVATE = {note: 'PRIVATE-entry-note', dump: 'PRIVATE-brain-dump', reflection: 'PRIVATE-reflection', weekly: 'PRIVATE-weekly', task: 'PRIVATE-other-task', yesterday: 'PRIVATE-yesterday-task'};
const SITE = {source: 'browser-extension', browserUsage: true, quickLogged: true, energy: 'waste'};

function herRoom({sharing, empty = false, clock = NOW}) {
  const plans = {};
  for (let i = 1; i <= 9; i++) {
    const date = new Date(Date.parse(TODAY) - i * DAY).toISOString().slice(0, 10);
    plans[`cal1:${date}`] = day(date, [item(i === 1 ? PRIVATE.yesterday : `Old task ${i}`, {when: '09:00', done: true, doneAt: at(date, '17:00')}), item(`Older task ${i}`)]);
  }
  plans[`cal1:${TODAY}`] = day(TODAY, empty ? [] : [
    item('Edit the shop photos', {kind: 'priority', when: '13:00'}), item('Send the invoice', {kind: 'priority', done: true, doneAt: at(TODAY, '10:00')}),
    item('Pack the orders', {kind: 'priority'}), item(PRIVATE.task, {when: '18:00'})]);
  plans[`cal1:${TOMORROW}`] = day(TOMORROW, [item('Visit the supplier', {kind: 'priority', when: '09:30'}), item(PRIVATE.task)]);
  const entries = clock < NOW ? [entry('e1', 'Breakfast', '06:00', '06:30', {energy: 'recovery', note: PRIVATE.note})]
    : [entry('e1', 'Pack the orders', '09:00', '10:15', {note: PRIVATE.note, rate: 25}), entry('e2', 'PC Time', '10:30', '12:00', {energy: 'shallow', source: 'pc-time'}),
      entry('e3', 'News site', '10:40', '10:55', SITE), entry('e4', 'Video site', '13:00', '13:20', SITE)];
  const activation = {schemaVersion: 1, id: 'ca1-her', activatedAtMs: at('2026-08-01', '09:00'), timezone: MANILA, activationDate: '2026-08-01', deviceId: 'phone'};
  return {settings: {timezone: MANILA, partnerShareDailyTasks: sharing, _savedAt: NOW - DAY, templates: TEMPLATES, _templatesSavedAt: NOW - DAY}, templates: TEMPLATES, templatesSavedAt: NOW - DAY,
    entries: Object.fromEntries(entries.map(e => [e.id, e])),
    calendarPlanAuthority: {[activation.id]: activation}, calendarPlans: plans,
    reviews: {[TODAY]: {win: PRIVATE.reflection, savedAt: NOW - HOUR}}, weeklyReviews: {'2026-W52': {worked: PRIVATE.weekly, _savedAt: NOW - HOUR}},
    brainDump: {c1: {id: 'c1', text: PRIVATE.dump, createdAt: NOW - HOUR, updatedAt: NOW - HOUR, status: 'inbox'}}};
}
const TEMPLATES = [{id: 't1', activity: 'Evening walk', energy: 'exercise', days: [0, 1, 2, 3, 4, 5, 6], start: '17:00', end: '17:30', startTime: '17:00', endTime: '17:30', enabled: true, autoLog: false}];

async function setup(options) {
  for (const uid of [ME, HER]) await env.rtdb.seed(`uid_${uid}`, null);
  await env.rtdb.seed(`rooms/uid_${HER}`, herRoom(options));
  await env.rtdb.seed(`rooms/uid_${ME}`, {settings: {timezone: MANILA, partnerShareDailyTasks: false, _savedAt: NOW - DAY}});
  await env.rtdb.seed(`uid_${ME}/public`, {name: options.name || PEOPLE.me.displayName, updatedAt: NOW});
  if (options.linked !== false) { await env.rtdb.seed(`uid_${HER}/partnerUid`, ME); await env.rtdb.seed(`uid_${ME}/partnerUid`, HER); }
}
async function open(browser, who, {sharing, clock = NOW, size = PHONE, before} = {}) {
  const context = await browser.newContext({viewport: size, timezoneId: MANILA, serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.install({time: clock});
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.addInitScript(() => { // the completion server: nothing was finished after its day
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => real(/\/chronasenseCompletionApi$/.test(String(input)) ? '/test-completion-server' : input, init);
  });
  await page.route('**/test-completion-server', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({outcome: 'CONFIRMED', uid: PEOPLE[who].uid,
    timezone: MANILA, views: (route.request().postDataJSON().identities || []).map(identity => ({identity, state: 'unfinished', record: null, itemHash: null, sourceRevision: 'r'}))})}));
  await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [`ta3-settings:uid_${PEOPLE[who].uid}`,
    JSON.stringify({timezone: MANILA, intervalMin: 30, sleepSetupDone: true, presets: [], templates: who === 'alyssa' ? TEMPLATES : [], _templatesSavedAt: NOW - DAY, ...(sharing === undefined ? {} : {partnerShareDailyTasks: sharing, _savedAt: NOW - DAY})})]);
  await before?.(page);
  await page.goto(env.url(who));
  await expect(page.locator('#household-numbers')).toBeVisible({timeout: 30000});
  return {context, page, card: page.locator('#partner-sees'), lines: page.locator('#partner-sees li'), tick: page.locator('#partner-share-daily-tasks')};
}
const settings = page => page.evaluate(() => showView('settings'));
/** What the partner's own account gets from the server, through the real rules. */
async function received() {
  const read = async node => (await fetch(`http://127.0.0.1:${env.emulatorPort}/uid_${HER}/${node}.json?ns=${env.rtdb.name}&auth=${token(ME)}`)).json();
  return {public: await read('public'), shared: await read('shared')};
}
async function until(ready) {
  let record;
  await expect.poll(async () => { record = await received(); try { return !!ready(record.shared.partnerView, record.shared); } catch { return false; } }, {timeout: 30000}).toBe(true).catch(error => { error.message += JSON.stringify(record).slice(0, 3000); throw error; });
  return record;
}
const texts = async her => (await her.lines.allTextContents()).map(text => text.trim());
async function shot(target, name) {
  if (process.env.PARTNER_SHARING_SHOTS) await target.screenshot({path: path.join(process.env.PARTNER_SHARING_SHOTS, `${name}.png`), style: '.nav{visibility:hidden!important}'});
}

/** Listens on the wire: which records this page is subscribed to now, and how many requests went out. */
function wire(page) {
  const open = new Map();
  let asked = 0;
  page.on('websocket', socket => { open.clear(); socket.on('framesent', ({payload}) => {
    let body; try { body = JSON.parse(payload).d; } catch { return; }
    if (body?.a === 'q') open.set(body.b.p, (open.get(body.b.p) || 0) + 1);
    if (body?.a === 'n') open.set(body.b.p, (open.get(body.b.p) || 0) - 1);
    if (body?.a === 'oc' && body.b.p.endsWith('/shared')) asked++;
  }); });
  return {listens: uid => open.get(`/uid_${uid}/shared`) || 0, asked: () => asked};
}
const ALL_TASKS = 'All your tasks today: name, time, and if you started or finished them';
/** The card beside what the partner's own account reads at this moment. The card may say more than that, never less. */
async function truth(her, step) {
  const card = await her.page.evaluate(() => ({tick: document.getElementById('partner-share-daily-tasks').checked, note: document.getElementById('partner-sees-note').textContent,
    foot: document.querySelector('.partner-sees-not').textContent, lines: [...document.querySelectorAll('#partner-sees li')].map(li => li.textContent)}));
  const {shared} = await received(), readable = !!shared?.publisher, full = [shared?.partnerView?.today, shared?.planUpdate].some(part => part?.dailyTasksShared === true);
  const saved = await env.rtdb.read(`rooms/uid_${HER}/settings/partnerShareDailyTasks`) === true, what = `${step}: ${JSON.stringify({card, readable, full, saved})}`;
  if (readable) expect(card.note, what).not.toContain('Nothing is shared');
  if (full) expect(card.lines.includes(ALL_TASKS) || /^Checking\. .*full task list/.test(card.note), what).toBe(true);
  if (full) expect(card.foot, what).not.toContain('the rest of your task list');
  if (card.note.startsWith('Saved')) { expect(card.tick, what).toBe(saved); expect(card.tick, what).toBe(full); }
  return {readable, full, saved};
}
const reopen = page => page.evaluate(() => { showView('today'); showView('settings'); });
const offline = (page, off = true) => page.evaluate(off => off ? fbDb.goOffline() : fbDb.goOnline(), off);
const fullList = view => view.today.dailyTasksShared === true;
const NO_ANSWER = 'Checking. If you have a partner, they may still see your day, your full task list and planning numbers.';
const CHECKING = 'Checking. Shin (demo) may also see your full task list and planning numbers.', WAITING = 'Your choice is not online yet. Until then, Shin (demo) sees this list.';
const SAVED = 'Saved. This list is up to date.', NOTHING = 'Nothing is shared until then.';

test('every field the partner receives has a line, and every line a field: OFF, ON, OFF again', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false});
  const {page, card, tick} = her;
  try {
    await page.evaluate(() => publishPublicStats()); // the app sends this with each save of the time log
    await settings(page);
    for (const [step, on] of [['OFF', false], ['ON', true], ['OFF again', false]]) {
      if (step !== 'OFF') await tick.setChecked(on);
      const record = await until(view => (view.today.dailyTasksShared === true) === on && view.today.timeline.length >= 7 && (!on || view.planning));
      expect(new Set(record.shared.partnerView.today.timeline.map(row => row.kind)), step).toEqual(new Set(['actual', 'observed', 'gap', 'template']));
      await expect(card.getByRole('heading')).toHaveText('What Shin (demo) can see now');
      await expect.poll(() => texts(her).then(list => list.length), {message: step}).toBe(on ? 7 : 4);
      const lines = await texts(her);
      expect(new Set(lines), step).toEqual(linesFor(on));
      const {unnamed, unused} = compare(record, lines);
      expect(unnamed, `${step}: shared, but not on the screen`).toEqual([]);
      expect(unused.filter(line => !line.startsWith('Before noon')), `${step}: on the screen, but not shared`).toEqual([]); // that line: next test

      // "Not shared" names only what is really absent.
      const sent = JSON.stringify(record), foot = card.locator('.partner-sees-not');
      await expect(foot).toHaveText(on ? 'Not shared: your Brain Dump, your reflections, and the notes in your time log. A task you log time on, or a Brain Dump note you turn into a task, can show up above.'
        : 'Not shared: the rest of your task list, your planning streak and numbers, your Brain Dump, your reflections, and the notes in your time log. A task you log time on, or a Brain Dump note you turn into a task, can show up above.');
      for (const [what, words] of Object.entries(PRIVATE)) expect(sent.includes(words), `${step}: ${what}`).toBe(on && what === 'task');
      expect('planning' in record.shared.partnerView, step).toBe(on);
    }
    // The comparison itself notices a new field, at every level of the record.
    const record = await received(), lines = await texts(her);
    for (const add of [r => { r.public.mood = 'ok'; }, r => { r.shared.publisher.phone = 1; }, r => { r.shared.partnerView.today.timeline[0].note = 'x'; },
      r => { r.shared.partnerView.week = {deep: 1}; }, r => { r.shared.today.priorities[0].id = 'p'; }, r => { r.shared.partnerView.today.dailyTasks = [{title: 'x'}]; }]) {
      const changed = structuredClone(record); add(changed);
      expect(compare(changed, lines).unnamed, String(add)).toHaveLength(1);
    }
  } finally { await her.context.close(); }
});

test('before noon with an empty day, yesterday’s tasks have a line too, also in the update that a plan made outside the app sends', async ({browser}) => {
  await setup({sharing: true, empty: true, clock: MORNING});
  const her = await open(browser, 'alyssa', {sharing: true, clock: MORNING});
  try {
    await her.page.evaluate(() => publishPublicStats());
    await settings(her.page);
    const record = await until(view => view.previousDay && view.today.dailyTasksShared);
    await expect(her.lines).toHaveCount(7);
    const lines = await texts(her), items = [{id: 'p1', task: 'A', when: '09:00', done: false}];
    expect(compare(record, lines).unnamed).toEqual([]);
    expect(JSON.stringify(record)).toContain(PRIVATE.yesterday);
    for (const part of [{items}, {items: [], previousDay: {dateKey: YESTERDAY, items}}]) {
      const planUpdate = buildPartnerPlanUpdate({timezone: MANILA, dateKey: TODAY, updatedAt: MORNING, basedOn: 0, dailyTasksShared: true, ...part});
      expect(leaves(planUpdate).length).toBeGreaterThan(8);
      expect(compare({shared: {planUpdate}}, lines).unnamed).toEqual([]);
    }
  } finally { await her.context.close(); }
});

test('the list follows what the server accepted: offline and refused changes are not shown as done', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, card, tick} = her;
  const note = page.locator('#partner-sees-note'), waiting = 'Your choice is not online yet. Until then, Shin (demo) sees this list.', saved = 'Saved. This list is up to date.';
  const shows = async on => { expect(new Set(await texts(her))).toEqual(linesFor(on)); expect((await received()).shared.partnerView.today.dailyTasksShared === true).toBe(on); };
  try {
    await settings(page);
    await until(view => view.today);
    await expect(note).toHaveText('');
    await expect(her.lines).toHaveCount(4);

    // No connection: the partner still has the old record, also after a while. With the connection the change arrives.
    await page.evaluate(() => fbDb.goOffline());
    await tick.check();
    await expect(note).toHaveText(CHECKING); // an old "OFF" is no news about now
    await page.waitForTimeout(1500);
    await expect(note).toHaveText(CHECKING);
    await shows(false);
    await reopen(page);
    await expect(note).toHaveText(CHECKING);
    await shows(false);
    await page.evaluate(() => fbDb.goOnline());
    await expect(note).toHaveText(saved, {timeout: 20000});
    await expect(her.lines).toHaveCount(7);
    await shows(true);

    // The same with a complete record waiting: the database library then answers from its own unsent copy.
    await until(view => view.planning);
    await page.evaluate(() => fbDb.goOffline());
    await tick.uncheck();
    await expect(note).toHaveText(waiting);
    await page.waitForTimeout(1500);
    await expect(note).toHaveText(waiting);
    await shows(true);
    await page.evaluate(() => fbDb.goOnline());
    await expect(note).toHaveText(saved, {timeout: 20000});
    await shows(false);
    await tick.check();
    await expect(note).toHaveText(saved, {timeout: 20000});
    await shows(true);

    // The server refuses it: she turned it off, but the partner still has the full list, so the text still says so.
    const rules = value => fetch(`http://127.0.0.1:${env.emulatorPort}/.settings/rules.json?ns=${env.rtdb.name}`, {method: 'PUT', headers: {Authorization: 'Bearer owner'}, body: value});
    const real = readFileSync(new URL('../firebase.rules.json', import.meta.url), 'utf8'), closed = JSON.parse(real);
    closed.rules.$userNode.shared['.write'] = false;
    expect((await rules(JSON.stringify(closed))).status).toBe(200);
    try {
      await tick.uncheck();
      await expect(note).toHaveText(waiting);
      await page.waitForTimeout(1500);
      await expect(note).toHaveText(waiting);
      await shows(true);
    } finally { expect((await rules(real)).status).toBe(200); }
    await page.evaluate(() => publishSharedAccountability()); // the app sends it again with its next change; no press on the tick
    await expect(note).toHaveText(saved, {timeout: 20000});
    await shows(false);
    await expect(card.locator('.partner-sees-not')).toContainText('the rest of your task list');
  } finally { await her.context.close(); }
});

test('this device cannot save the change: the text still shows what the server has', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, tick} = her, errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await settings(page);
    await until(view => view.today);
    await expect(page.locator('#partner-sees-note')).toHaveText(''); // the server has answered
    await page.evaluate(() => { const real = persist; persist = () => { if (window.event?.target?.id === 'partner-share-daily-tasks') throw new Error('storage full'); return real(); }; }); // only for the tick: timers save too
    await tick.check();
    await expect(page.locator('#partner-sees-note')).toHaveText('Saved. This list is up to date.');
    expect(new Set(await texts(her))).toEqual(linesFor(true));
    await expect.poll(() => errors).toEqual(['storage full']); // the error is not hidden
    await truth(her, 'not saved on this device');
    await offline(page);
    await expect(page.locator('#partner-sees-note')).toHaveText('');
    expect(new Set(await texts(her))).toEqual(linesFor(true)); // a remembered ON stays
    await offline(page, false); // the app sends the choice when it connects, as before
    await expect(page.locator('#partner-sees-note')).toHaveText('Saved. This list is up to date.', {timeout: 20000});
    expect((await received()).shared.partnerView.today.dailyTasksShared).toBe(true);
  } finally { await her.context.close(); }
});

test('not known yet: the text says that the partner may see more, never less', async ({browser}) => {
  await setup({sharing: true});
  const her = await open(browser, 'alyssa', {sharing: true, before: page => page.addInitScript(() => localStorage.setItem('ta3-partner-uid', 'cs-me'))});
  try {
    await her.page.waitForFunction(() => partnerData?.name);
    await her.page.evaluate(() => { fbDb.goOffline(); setPartnerDailyTaskSharing(false); showView('settings'); });
    await expect(her.page.locator('#partner-sees-note')).toHaveText('Checking. Shin (demo) may also see your full task list and planning numbers.');
    expect(new Set(await texts(her))).toEqual(linesFor(false));
    await expect(her.card.locator('.partner-sees-not')).toHaveText('Not shared: your Brain Dump, your reflections, and the notes in your time log. A task you log time on, or a Brain Dump note you turn into a task, can show up above.');
    await her.page.evaluate(() => fbDb.goOnline());
    await expect(her.page.locator('#partner-sees-note')).toHaveText('Saved. This list is up to date.', {timeout: 20000});
  } finally { await her.context.close(); }
});

test('without a partner the card says what will be shared, before the invitation is accepted, and nothing is sent', async ({browser}) => {
  await setup({sharing: false, linked: false});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, card} = her;
  try {
    await settings(page);
    for (const step of ['no partner', 'someone asks', 'waiting for them']) {
      await page.evaluate(step => { _pendingPairClaim = step === 'someone asks' ? 'cs-me' : null; _pairAwaitingAccept = step === 'waiting for them'; renderPartnerSettings(); }, step);
      await expect(card.getByRole('heading'), step).toHaveText('What your partner will see once you are connected', {timeout: 20000}); // the server has answered
      await expect(page.locator('#partner-sees-note'), step).toHaveText('Nothing is shared until then.');
      expect(new Set(await texts(her)), step).toEqual(linesFor(false));
      if (step === 'someone asks') {
        await expect(page.locator('#partner-pending-body')).toContainText('What they will see is listed below.');
        await expect(page.getByRole('button', {name: 'Accept'})).toBeVisible();
        await shot(page.locator('.settings-section', {has: card}), 'claim-390');
      }
    }
    await page.evaluate(() => { settings.partnerShareDailyTasks = true; _pairAwaitingAccept = false; renderPartnerSettings(); }); // still on from an earlier partner
    expect(new Set(await texts(her))).toEqual(linesFor(true));
    expect(await env.rtdb.read(`uid_${HER}/shared`)).toBeNull();
    for (const node of ['public', 'shared']) expect((await fetch(`http://127.0.0.1:${env.emulatorPort}/uid_${HER}/${node}.json?ns=${env.rtdb.name}&auth=${token(ME)}`)).status).toBe(401);
  } finally { await her.context.close(); }
});

test('an account without a name shares the start of the email address, and the text says that', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false});
  try {
    await her.page.evaluate(() => { currentUser = {...currentUser, displayName: null}; publishPublicStats(); showView('settings'); });
    await until((view, shared) => shared.publisher.displayName === 'alyssa');
    expect((await received()).public.name).toBe('alyssa');
    await expect(her.lines.last()).toHaveText('The start of your email address as your name, your avatar and time zone, and when your app last updated');
  } finally { await her.context.close(); }
});

test('My Day tells the partner the truth when the full list is not shared, and View day shows the rest', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false});
  await until(view => view.today.timeline.length >= 7);
  await her.context.close();
  const {context, page} = await open(browser, 'me', {sharing: false});
  try {
    const body = page.locator('#household-partner-body');
    await expect(body).toHaveText('Alyssa (demo) isn’t sharing their full daily list. You can still see other parts of their day, like their timeline and top priorities: open “Timeline, tracking, planning and other tools” below and press “View day”. '
      + 'They can share the full list in their own Settings › Partner.', {timeout: 30000});
    await shot(page.locator('#household-partner'), 'my-day-off-390');
    await page.locator('summary', {hasText: 'Timeline, tracking, planning and other tools'}).click(); // the way the message describes
    await page.getByRole('button', {name: 'View day', exact: true}).click();
    for (const words of ['Pack the orders', 'Edit the shop photos', 'News site', 'Visit the supplier', 'Evening walk']) await expect(page.locator('#partner-view-screen')).toContainText(words);
    await expect(page.locator('#partner-view-screen')).not.toContainText(PRIVATE.task);
  } finally { await context.close(); }
});

test('readable and usable: every width, 200% text, contrast, keyboard and names', async ({browser}) => {
  const longName = 'Maximiliana-Alexandrina-Konstantinopolitanskaya';
  await setup({sharing: false, name: longName});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, card, tick, lines} = her;
  const section = page.locator('.settings-section', {has: card});
  try {
    await settings(page);
    await until(view => view.today);
    await expect(card.getByRole('heading')).toHaveText(`What ${longName} can see now`);
    // Keyboard: the tick is reached with Tab, Space changes it, and the focus stays on it.
    await section.getByRole('button', {name: 'Remove partner'}).focus();
    await page.keyboard.press('Tab');
    await expect(tick).toBeFocused();
    await page.keyboard.press('Space');
    await expect(tick).toBeChecked();
    await expect(lines).toHaveCount(7);
    await expect(tick).toBeFocused();
    await expect(page.getByRole('checkbox', {name: 'Share my full task list and planning numbers', exact: true})).toHaveAccessibleDescription('Saved. This list is up to date.');
    await expect(page.getByRole('region', {name: `What ${longName} can see now`}).getByRole('list')).toBeVisible();
    await expect(card.getByRole('status')).toHaveText('Saved. This list is up to date.');
    for (const state of ['on', 'claim', 'no-partner']) {
      if (state !== 'on') await page.evaluate(state => { localStorage.removeItem('ta3-partner-uid'); localStorage.setItem('ta3-pair-code', 'ABC123'); _pendingPairClaim = state === 'claim' ? 'cs-me' : null; renderPartnerSettings(); }, state);
      for (const width of [320, 360, 390, 1280]) for (const text of [100, 200]) {
        await page.setViewportSize({width, height: 844});
        await page.evaluate(text => { document.documentElement.style.fontSize = `${text}%`; }, text);
        const found = await section.evaluate(el => {
          const box = el.getBoundingClientRect(), parts = [...el.querySelectorAll('*')].filter(node => node.getClientRects().length && node.getAttribute('aria-hidden') !== 'true');
          const rgb = value => { const c = document.createElement('canvas').getContext('2d', {willReadFrequently: true}); c.fillStyle = value; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const light = value => { const [r, g, b] = rgb(value).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
          const back = light(getComputedStyle(el).backgroundColor);
          return {out: parts.filter(node => { const r = node.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1 || r.right > innerWidth || node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline'; }).map(node => node.className || node.tagName),
            small: Math.min(...parts.filter(node => node.type !== 'checkbox').map(node => parseFloat(getComputedStyle(node).fontSize))),
            contrast: Math.min(...parts.filter(node => node.type !== 'checkbox').map(node => (light(getComputedStyle(node).color) + .05) / (back + .05))),
            row: Math.min(...parts.filter(node => node.matches('button, input[type=text], .partner-share-daily')).map(node => node.getBoundingClientRect().height))};
        });
        expect(found.out, `${state}, ${width} px, ${text}%`).toEqual([]);
        expect(found.small, `${state}, ${width} px, ${text}%`).toBeGreaterThanOrEqual(text === 200 ? 24 : 12);
        expect(found.contrast, state).toBeGreaterThanOrEqual(4.5);
        expect(found.row, state).toBeGreaterThanOrEqual(44);
        await shot(section, `settings-${state}-${width}${text === 200 ? '-text200' : ''}`);
      }
    }
  } finally { await her.context.close(); }
});

// ── Round 2 of the review: the card never says less than the partner reads ──────────────────────────

test('"Nothing is shared" only after the server said that there is no partner: Remove offline, a lost Remove, a new device', async ({browser}) => {
  await setup({sharing: true});
  let her = await open(browser, 'alyssa', {sharing: true}), {page} = her;
  const note = () => her.page.locator('#partner-sees-note'), title = () => her.card.getByRole('heading');
  try {
    page.on('dialog', dialog => dialog.accept());
    await settings(page);
    await until(fullList);
    await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(1);
    await offline(page);
    await page.locator('#partner-connected').getByRole('button', {name: /^Remove/}).click();
    await page.waitForTimeout(1500);
    expect(await truth(her, 'Remove while offline')).toMatchObject({readable: true, full: true});
    await expect(note()).toHaveText(NO_ANSWER);
    await expect(title()).toHaveText('What your partner can see');
    await reopen(page);
    await expect(note()).toHaveText(NO_ANSWER);

    // Closed before the connection came back: that Remove never reached the server, so the partner is there again.
    await page.reload();
    await expect(page.locator('#household-numbers')).toBeVisible({timeout: 30000});
    await settings(page);
    await expect(title()).toHaveText('What Shin (demo) can see now', {timeout: 20000});
    expect(await truth(her, 'the Remove was lost')).toMatchObject({readable: true, full: true});

    // With a connection: said only when the partner is really refused.
    await page.locator('#partner-connected').getByRole('button', {name: /^Remove/}).click();
    await expect(note()).toHaveText(NOTHING);
    expect(await truth(her, 'removed')).toMatchObject({readable: false});
    await expect(title()).toHaveText('What your partner will see once you are connected');
    // Old news again without a connection: another device of hers may connect a partner in the meantime.
    await offline(page);
    await env.rtdb.seed(`uid_${HER}/partnerUid`, ME);
    await expect(note()).toHaveText(NO_ANSWER);
    expect(await truth(her, 'connected by another device')).toMatchObject({readable: true, full: true});
    await offline(page, false);
    await expect(title()).toHaveText('What Shin (demo) can see now', {timeout: 20000});
    await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(1);
    await her.context.close();

    // A new device: nothing is known yet, not even that there is a partner.
    her = await open(browser, 'alyssa', {before: page => page.addInitScript(() => { const timer = setInterval(() => { if (typeof fbDb !== 'undefined' && fbDb) { clearInterval(timer); fbDb.goOffline(); } }, 1); })});
    await settings(her.page);
    await her.page.waitForTimeout(1500);
    expect(await truth(her, 'new device, no answer')).toMatchObject({readable: true, full: true});
    await expect(note()).toHaveText(NO_ANSWER);
    await shot(her.page.locator('.partner-settings'), 'new-device-390');
    await offline(her.page, false);
    await expect(title()).toHaveText('What Shin (demo) can see now', {timeout: 20000});
    await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(1);
    await expect(note()).toHaveText('');
    await truth(her, 'new device, with the answer');
  } finally { await her.context.close(); }
});

test('an old answer is not "now": OFF without a connection reads as Checking, ON stays', async ({browser}) => {
  await setup({sharing: false});
  const a = await open(browser, 'alyssa', {sharing: false}), b = await open(browser, 'alyssa', {sharing: false}), note = a.page.locator('#partner-sees-note');
  const has = on => expect(a.lines.filter({hasText: ALL_TASKS})).toHaveCount(on ? 1 : 0, {timeout: 20000});
  try {
    await settings(a.page); await settings(b.page);
    await until(view => view.today);
    await expect(note).toHaveText('');
    await a.page.evaluate(() => showView('today'));
    await offline(a.page);
    await b.tick.check();
    await until(fullList);
    await settings(a.page);
    await a.page.waitForTimeout(1500);
    expect(await truth(a, 'opened offline, the other device turned it on')).toMatchObject({full: true});
    await expect(note).toHaveText(CHECKING);
    await shot(a.page.locator('.partner-settings'), 'checking-390');
    await offline(a.page, false);
    await has(true);
    await expect(note).toHaveText('');

    // ON without a connection: it may say too much, never too little.
    await offline(a.page);
    await b.tick.uncheck();
    await until(view => !fullList(view));
    await reopen(a.page);
    await has(true);
    await offline(a.page, false);
    await has(false);
    await expect(note).toHaveText('');

    // The connection goes while the card is open, without opening it again.
    await offline(a.page);
    await expect(note).toHaveText(CHECKING);
    await b.tick.check();
    await until(fullList);
    expect(await truth(a, 'left open')).toMatchObject({full: true});
    await offline(a.page, false);
    await has(true);
    await b.tick.uncheck(); // with a connection the open card follows the other device
    await has(false);
    await expect(note).toHaveText('');
    // The phone was asleep: back on the screen, the answer is asked for again.
    await a.page.evaluate(() => { fbDb.ref('.info'); const real = _partnerSeesWatch; document.dispatchEvent(new Event('visibilitychange')); return !!real; });
    await expect(note).toHaveText('');
    await truth(a, 'back on the screen');
  } finally { await a.context.close(); await b.context.close(); }
});

test('"Saved" only when the choice is saved online too, and an open card follows the record', async ({browser}) => {
  await setup({sharing: true});
  const a = await open(browser, 'alyssa', {sharing: true}), b = await open(browser, 'alyssa', {sharing: true}), {page, tick} = a, note = page.locator('#partner-sees-note');
  const publish = her => her.page.evaluate(() => { publishSharedAccountability(); });
  try {
    await settings(page);
    await until(view => fullList(view) && view.planning);
    await b.page.waitForFunction(() => _lastSharedPlanningSignature);
    await offline(b.page); // it sends its own list by itself whenever something changes; here only when the test wants it
    // The settings do not get through (as with a name like "Email / admin", TASK-123): first nothing is sent, and the next change of the day sends the record.
    await page.evaluate(() => { window.__push = pushSettings; pushSettings = () => { throw new Error('refused name'); }; });
    await tick.uncheck();
    await expect(note).toHaveText(WAITING);
    expect(await truth(a, 'OFF, not saved')).toMatchObject({full: true, saved: true});
    await publish(a);
    await until(view => !fullList(view));
    await expect(a.lines.filter({hasText: ALL_TASKS})).toHaveCount(0);
    expect(await truth(a, 'OFF, the record without the choice')).toMatchObject({full: false, saved: true});
    await expect(note).toHaveText('Your choice is not saved online yet. Your full list may be shared again.');
    await shot(page.locator('.partner-settings'), 'not-saved-390');

    // The other device never heard of it and sends the full list again; the card on the screen says so by itself.
    await b.page.evaluate(() => { _lastSharedPayloadSignature = null; fbDb.goOnline(); });
    await until(fullList);
    await expect(note).toHaveText(WAITING);
    expect(await truth(a, 'the other device shared it again')).toMatchObject({full: true});
    await offline(b.page); // it would send its list again by itself
    // The same from the server, after the assistant changed the plan.
    await page.evaluate(() => { _lastSharedPayloadSignature = null; publishSharedAccountability(); });
    await expect(a.lines.filter({hasText: ALL_TASKS})).toHaveCount(0);
    await env.rtdb.seed(`uid_${HER}/shared/planUpdate`, buildPartnerPlanUpdate({timezone: MANILA, dateKey: TODAY, updatedAt: NOW + 1000, basedOn: NOW, dailyTasksShared: true, items: [{id: 'p1', task: 'A', when: '', done: false}]}));
    await expect(a.lines.filter({hasText: ALL_TASKS})).toHaveCount(1);
    expect(await truth(a, 'the server shared it again')).toMatchObject({full: true});

    // Saved at last. The same the other way round, for ON.
    await page.evaluate(() => { const failing = pushSettings; pushSettings = window.__push; pushSettings(); window.__failing = failing; _lastSharedPayloadSignature = null; publishSharedAccountability(); });
    await expect(note).toHaveText(SAVED);
    expect(await truth(a, 'OFF, saved')).toMatchObject({full: false, saved: false});
    await page.evaluate(() => { pushSettings = window.__failing; });
    await tick.check();
    await publish(a);
    await until(fullList);
    await expect(note).toHaveText('Your choice is not saved online yet. Your full list may stop being shared.');
    expect(await truth(a, 'ON, the record without the choice')).toMatchObject({full: true, saved: false});
    await page.reload(); // the choice is not changed again here, but it is still not saved, or it was saved at the start
    await expect(page.locator('#household-numbers')).toBeVisible({timeout: 30000});
    await settings(page);
    await expect(note).toHaveText('', {timeout: 20000});
    await expect.poll(async () => (await truth(a, 'after a reload')).saved, {timeout: 20000}).toBe(true);
  } finally { await a.context.close(); await b.context.close(); }
});

test('the card listens only while it is on the screen: left, signed out, another account', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false, before: page => { page.wire = wire(page); }}), {page} = her;
  const listens = (uid, count) => expect.poll(() => page.wire.listens(uid)).toBe(count);
  try {
    await listens(HER, 0);
    await settings(page);
    await listens(HER, 1);
    await page.evaluate(() => { for (let i = 0; i < 5; i++) renderPartnerSettings(); });
    await expect(page.locator('#partner-sees-note')).toHaveText('');
    await listens(HER, 1);
    await page.evaluate(() => showView('today'));
    await listens(HER, 0);
    const asked = page.wire.asked();
    await env.rtdb.seed(`uid_${HER}/shared/planUpdate`, buildPartnerPlanUpdate({timezone: MANILA, dateKey: TODAY, updatedAt: NOW, basedOn: 0, dailyTasksShared: true, items: [{id: 'p1', task: 'A', when: '', done: false}]}));
    await page.waitForTimeout(6000); // longer than the time after which a question is repeated
    expect(page.wire.asked()).toBe(asked);
    await settings(page);
    await listens(HER, 1);
    await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(1);

    // Another account on this device: the first person's record is not followed, and nothing of it is shown as this person's.
    await page.evaluate(() => __householdTest.auth.switchTo('cs-third'));
    await listens(HER, 0);
    await expect(page.locator('#partner-sees-note')).toHaveText(/^Checking\./);
    await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(0);
    await page.evaluate(() => __householdTest.auth.signOut());
    expect(await page.evaluate(() => _partnerSeesWatch)).toBeNull(); // the server refused that person's listener itself: nothing to count on the wire
    await expect(her.card).toBeHidden();
    await page.evaluate(uid => __householdTest.auth.switchTo(uid), HER);
    await listens(HER, 1);
    await expect(async () => { // the first person again: the card equals the record, whatever the app has sent at this new start
      const {full} = await truth(her, 'the first person again');
      expect(await page.evaluate(() => _partnerSeesWatch.fresh)).toBe(true);
      expect(await her.lines.filter({hasText: ALL_TASKS}).count()).toBe(full ? 1 : 0);
    }).toPass({timeout: 20000});
    await page.evaluate(() => __householdTest.auth.signOut());
    await listens(HER, 0);
  } finally { await her.context.close(); }
});

for (const [what, sharing] of [['a task with logged time, OFF', false], ['a Brain Dump note made into a task, ON', true]]) {
  test(`"Not shared" is not too absolute: ${what}`, async ({browser}) => {
    const sentence = 'A task you log time on, or a Brain Dump note you turn into a task, can show up above.';
    await setup({sharing});
    const her = await open(browser, 'alyssa', {sharing}), {page} = her;
    const has = words => received().then(record => JSON.stringify(record).includes(words));
    try {
      await settings(page);
      await until(view => view.today);
      await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(sharing ? 1 : 0);
      expect(await has(PRIVATE.task)).toBe(sharing);
      expect(await has(PRIVATE.dump)).toBe(false);
      if (!sharing) { // time logged on a task that is "not shared"
        await env.rtdb.seed(`rooms/uid_${HER}/entries/e9`, entry('e9', PRIVATE.task, '13:30', '14:10'));
        await expect.poll(() => has(PRIVATE.task), {timeout: 20000}).toBe(true);
      } else { // a note from the Brain Dump that became a task for today
        const id = await page.evaluate(text => BrainDumpRepository.create({text, now: Date.now(), updatedBy: 'test'}).record.id, `${PRIVATE.dump} new`);
        await page.evaluate(async id => { await BrainDumpSync.syncCapture(id); BrainDumpUI.render(); }, id);
        expect(await has(PRIVATE.dump)).toBe(false);
        await page.evaluate(id => BrainDumpUI.doToday(id), id);
        await expect.poll(() => has(PRIVATE.dump), {timeout: 20000}).toBe(true);
      }
      await settings(page);
      await expect(her.card).toContainText(sentence);
      expect(compare(await received(), await texts(her)).unnamed).toEqual([]);
    } finally { await her.context.close(); }
  });
}
