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
import {openMyDayTools} from './my-day-tools.mjs';
import {token} from '../rtdb-emulator-support.js';
import {buildPartnerPlanUpdate} from '../partner-plan-update-model.js';
import {buildSharedPayload} from '../shared-accountability-model.js';
import {OLD_PAGE_NOTE_TEXT} from '../partner-view-model.js';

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
  [/^public\.(name|avatar|updatedAt|dateKey)$|^shared\.today\.dateKey$|^shared\.publisher\.(displayName|updatedAt|dateKey|timezone)$/, 'Your name, avatar and time zone, and when your app last updated'],
  [/^shared\.partnerView\.today\.(dateKey|dailyTasksShared|dailyTasks\[\]\.(id|title|done|when|statusLabel))$/, 'All your tasks today: name, time, and if you started or finished them', 'on'],
  [/^shared\.planUpdate\.(timezone|dateKey|updatedAt|basedOn|dailyTasksShared|tasks\[\]\.(id|title|done|when))$/, 'All your tasks today: name, time, and if you started or finished them', 'on'],
  [/^shared\.(partnerView|planUpdate)\.previousDay\.(dateKey|tasks\[\]\.(id|title|done|when))$/, 'Before noon, if today has no tasks yet: yesterday’s tasks', 'on'],
  [/^shared\.partnerView\.planning\./, 'Your planning streak, and how many planned tasks you finished, finished late or added in the last 7 and 30 days', 'on'],
];
/** The numbers have their own closed list, so that a new number is noticed too. */
const PLANNING = /^shared\.partnerView\.planning\.(through|updatedAt|streak\.(current|best|unknownBefore|bestAtLeast)|days(7|30)\.(planned|done|late|added|addedDone|days|unknownDays))$/;
/** Says nothing about a person: the number of the record's format, and the fixed line for an older page (TASK-160). Each value is checked too. */
const NOTE = 'shared.partnerView.today.priorities[]';
const FORMAT = {'shared.schemaVersion': 1, 'shared.planUpdate.schemaVersion': 1, [`${NOTE}.title`]: OLD_PAGE_NOTE_TEXT, [`${NOTE}.done`]: false, [`${NOTE}.statusLabel`]: 'Not started'};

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
/**
 * What the partner's own account gets from the server, through the real rules. The rules give the two parts only one by one, and her app can
 * write both between the two reads. So `public` is read again after `shared`: only when it is still the same did both exist at one moment.
 */
async function received() {
  const read = async node => (await fetch(`http://127.0.0.1:${env.emulatorPort}/uid_${HER}/${node}.json?ns=${env.rtdb.name}&auth=${token(ME)}`)).json();
  for (let before = await read('public'), tries = 0; tries < 50; tries++) {
    const shared = await read('shared'), after = await read('public');
    if (JSON.stringify(after) === JSON.stringify(before)) return {public: after, shared};
    before = after;
  }
  throw new Error('her app changed `public` during each of 50 reads');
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
  const {shared} = await received(), readable = !!shared?.publisher, full = !!shared && holdsDay(shared);
  const saved = await env.rtdb.read(`rooms/uid_${HER}/settings/partnerShareDailyTasks`) === true, what = `${step}: ${JSON.stringify({card, readable, full, saved})}`;
  if (readable) expect(card.note, what).not.toContain('Nothing is shared');
  if (full) expect(card.lines.includes(ALL_TASKS) || /^Checking\. .*your tasks and planning/.test(card.note), what).toBe(true);
  if (full) expect(card.foot, what).not.toContain('your tasks, your planning');
  if (card.note.startsWith('Saved')) { expect(card.tick, what).toBe(saved); expect(card.tick, what).toBe(full); }
  return {readable, full, saved};
}
const reopen = page => page.evaluate(() => { showView('today'); showView('settings'); });
const offline = (page, off = true) => page.evaluate(off => off ? fbDb.goOffline() : fbDb.goOnline(), off);
const fullList = view => view.today?.dailyTasksShared === true;
const NO_ANSWER = 'Checking. If you have a partner, they may still see your tasks and planning numbers.';
const CHECKING = 'Checking. Shin (demo) may also see your tasks and planning numbers.', WAITING = 'Your choice is not online yet. Until then, Shin (demo) sees this list.';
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
      const record = await until((view, shared) => (on ? fullList(view) && view.planning : shared.publisher && !holdsDay(shared)));
      if (!on) expectNoDay(record, step);
      for (const words of NOT_SENT) expect(JSON.stringify(record), step).not.toContain(words);
      await expect(card.getByRole('heading')).toHaveText('What Shin (demo) can see now');
      await expect.poll(() => texts(her).then(list => list.length), {message: step}).toBe(on ? 4 : 1);
      const lines = await texts(her);
      expect(new Set(lines), step).toEqual(linesFor(on));
      const {unnamed, unused} = compare(record, lines);
      expect(unnamed, `${step}: shared, but not on the screen`).toEqual([]);
      expect(unused.filter(line => !line.startsWith('Before noon')), `${step}: on the screen, but not shared`).toEqual([]); // that line: next test

      // "Not shared" names only what is really absent.
      const sent = JSON.stringify(record), foot = card.locator('.partner-sees-not');
      await expect(foot).toHaveText(on ? 'Not shared: your timeline, apps and websites, and time totals, your Brain Dump, your reflections, and the notes in your time log. A Brain Dump note you turn into a task for today can show up above.'
        : 'Not shared: your tasks, your planning streak and numbers, your timeline, apps and websites, and time totals, your Brain Dump, your reflections, and the notes in your time log.');
      for (const [what, words] of Object.entries(PRIVATE)) expect(sent.includes(words), `${step}: ${what}`).toBe(on && what === 'task');
      expect('planning' in (record.shared.partnerView || {}), step).toBe(on);
    }
    // The comparison itself notices a new field, at every level of the record.
    const record = await received(), lines = await texts(her);
    for (const add of [r => { r.public.mood = 'ok'; }, r => { r.shared.publisher.phone = 1; }, r => { r.public.deepHrsToday = 1.3; }, r => { r.shared.partnerView = {today: {timeline: [{activity: 'x'}]}}; },
      r => { r.shared.partnerView = {week: {deep: 1}}; }, r => { r.shared.today.priorities = [{title: 'p'}]; }, r => { r.shared.partnerView = {today: {priorities: [{title: 'x'}]}}; }, r => { r.shared.partnerView = {today: {dailyTasks: [{title: 'x'}]}}; }]) {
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
    await expect(her.lines).toHaveCount(4);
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
  const shows = async on => { expect(new Set(await texts(her))).toEqual(linesFor(on)); expect(holdsDay((await received()).shared)).toBe(on); };
  try {
    await settings(page);
    await until((view, shared) => shared.publisher);
    await expect(note).toHaveText('');
    await expect(her.lines).toHaveCount(1);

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
    await expect(her.lines).toHaveCount(4);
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
    await expect(card.locator('.partner-sees-not')).toContainText('your tasks, your planning streak and numbers');
  } finally { await her.context.close(); }
});

test('this device cannot save the change: the text still shows what the server has', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, tick} = her, errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await settings(page);
    await until((view, shared) => shared.publisher);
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

test('an answer that arrives just after the connection was lost does not count: the card does not say "Saved" while offline (TASK-132)', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, tick} = her, note = page.locator('#partner-sees-note');
  try {
    await settings(page); await until((view, shared) => shared.publisher && !holdsDay(shared)); await tick.check(); await expect(note).toHaveText(SAVED);
    // The order, forced: the server has answered, the connection goes, and only then the app gets the answer.
    await page.evaluate(() => { const real = fbDb.ref.bind(fbDb); globalThis.__held = null;
      fbDb.ref = path => { const ref = real(path); if (String(path).endsWith('/settings/partnerShareDailyTasks')) { const get = ref.get.bind(ref); ref.get = () => get().then(snap => new Promise(go => { globalThis.__held = () => go(snap); })); } return ref; };
      globalThis.__real = () => { fbDb.ref = real; }; askWhatPartnerSees(); });
    await page.waitForFunction(() => !!globalThis.__held);
    await offline(page); await page.waitForFunction(() => _partnerSeesWatch?.online === false); await expect(note).toHaveText('');
    await page.evaluate(() => { __real(); __held(); }); await page.waitForTimeout(500);
    expect(await page.evaluate(() => [_partnerSeesWatch.online, _partnerSeesWatch.fresh])).toEqual([false, false]); await expect(note).toHaveText('');
    await truth(her, 'a late answer'); await offline(page, false); await expect(note).toHaveText(SAVED, {timeout: 20000}); // and it counts again
  } finally { await her.context.close(); }
});

test('not known yet: the text says that the partner may see more, never less', async ({browser}) => {
  await setup({sharing: true});
  const her = await open(browser, 'alyssa', {sharing: true, before: page => page.addInitScript(() => localStorage.setItem('ta3-partner-uid', 'cs-me'))});
  try {
    await her.page.waitForFunction(() => partnerData?.name);
    await her.page.evaluate(() => { fbDb.goOffline(); setPartnerDailyTaskSharing(false); showView('settings'); });
    await expect(her.page.locator('#partner-sees-note')).toHaveText('Checking. Shin (demo) may also see your tasks and planning numbers.');
    expect(new Set(await texts(her))).toEqual(linesFor(false));
    await expect(her.card.locator('.partner-sees-not')).toHaveText('Not shared: your timeline, apps and websites, and time totals, your Brain Dump, your reflections, and the notes in your time log. A Brain Dump note you turn into a task for today can show up above.');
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
    await expect(her.page.locator('#partner-sees-list li').last()).toHaveText('The start of your email address as your name, your avatar and time zone, and when your app last updated');
  } finally { await her.context.close(); }
});

test('My Day tells the partner the truth when the day is not shared, and nothing opens a page of the day', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false});
  await until((view, shared) => shared.publisher && !holdsDay(shared));
  await her.context.close();
  const {context, page} = await open(browser, 'me', {sharing: false});
  try {
    const body = page.locator('#household-partner-body');
    await expect(body).toHaveText('Not shared. Alyssa (demo) isn’t sharing their tasks, so this card can’t say what they planned or did. '
      + 'They can share them in their own Settings › Partner.', {timeout: 30000});
    await shot(page.locator('#household-partner'), 'my-day-off-390');
    await page.locator('summary', {hasText: 'Timeline, tracking, planning and other tools'}).click(); // the way the message describes
    await expect(page.locator('#partner-card').getByRole('button')).toHaveText([/^Nudge/]); // the only control of the partner's line
    for (const [width, height] of [[390, 844], [1280, 900]]) { await page.setViewportSize({width, height}); await shot(page.locator('#accountability-details'), `partner-line-${width}`); }
    const left = () => page.evaluate(() => ({page: !!document.getElementById('partner-view-screen'), calls: ['openPartnerView', 'isPartnerViewOpen', 'renderPartnerViewScreen'].filter(name => name in globalThis), words: /\bView day\b/.test(document.getElementById('view-today').textContent) || /Alyssa|[Pp]lanned|No current update/.test(document.getElementById('partner-card').textContent)}));
    for (const step of ['open', 'after a reload']) {
      expect(await left(), step).toEqual({page: false, calls: [], words: false});
      if (step === 'open') { await page.reload(); await expect(body).toContainText('Not shared.', {timeout: 30000}); }
    }
  } finally { await context.close(); }
});

test('readable and usable: every width, 200% text, contrast, keyboard and names', async ({browser}) => {
  const longName = 'Maximiliana-Alexandrina-Konstantinopolitanskaya';
  await setup({sharing: false, name: longName});
  const her = await open(browser, 'alyssa', {sharing: false}), {page, card, tick, lines} = her;
  const section = page.locator('.settings-section', {has: card});
  try {
    await settings(page);
    await until((view, shared) => shared.publisher);
    await expect(card.getByRole('heading')).toHaveText(`What ${longName} can see now`);
    // Keyboard: the tick is reached with Tab, Space changes it, and the focus stays on it.
    await section.getByRole('button', {name: 'Remove partner'}).focus();
    await page.keyboard.press('Tab');
    await expect(tick).toBeFocused();
    await page.keyboard.press('Space');
    await expect(tick).toBeChecked();
    await expect(lines).toHaveCount(4);
    await expect(tick).toBeFocused();
    await expect(page.getByRole('checkbox', {name: 'Share my tasks and planning numbers', exact: true})).toHaveAccessibleDescription('Saved. This list is up to date.');
    await expect(page.getByRole('region', {name: `What ${longName} can see now`}).getByRole('list')).toHaveCount(1);
    await expect(section).not.toContainText('Also sent');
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
    await until((view, shared) => shared.publisher);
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
    await until((view, shared) => shared.publisher && !holdsDay(shared));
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
    await until((view, shared) => shared.publisher && !holdsDay(shared));
    await expect(a.lines.filter({hasText: ALL_TASKS})).toHaveCount(0);
    expect(await truth(a, 'OFF, the record without the choice')).toMatchObject({full: false, saved: true});
    await expect(note).toHaveText('Your choice is not saved online yet. Your day may be shared again.');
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
    await expect(note).toHaveText('Your choice is not saved online yet. Your day may stop being shared.');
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
    await expect.poll(async () => holdsDay((await received()).shared), {timeout: 20000}).toBe(false); // sharing is OFF: the open card replaces what the server's late refresh left (TASK-124)
    await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(0);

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

for (const [what, sharing] of [['a task with logged time, OFF (nothing of it is sent, TASK-124)', false], ['a Brain Dump note made into a task, ON', true]]) {
  test(`"Not shared" is not too absolute: ${what}`, async ({browser}) => {
    const sentence = 'A Brain Dump note you turn into a task for today can show up above.';
    await setup({sharing});
    const her = await open(browser, 'alyssa', {sharing}), {page} = her;
    const has = words => received().then(record => JSON.stringify(record).includes(words));
    try {
      await settings(page);
      await until((view, shared) => sharing ? fullList(view) : shared.publisher && !holdsDay(shared));
      await expect(her.lines.filter({hasText: ALL_TASKS})).toHaveCount(sharing ? 1 : 0);
      expect(await has(PRIVATE.task)).toBe(sharing);
      expect(await has(PRIVATE.dump)).toBe(false);
      if (!sharing) { // time logged on a task that is "not shared"
        await env.rtdb.seed(`rooms/uid_${HER}/entries/e9`, entry('e9', PRIVATE.task, '13:30', '14:10'));
        await page.waitForFunction(() => entries.some(e => e.id === 'e9')); await page.waitForTimeout(1500);
        expect(await has(PRIVATE.task)).toBe(false);
      } else { // a note from the Brain Dump that became a task for today
        const id = await page.evaluate(text => BrainDumpRepository.create({text, now: Date.now(), updatedBy: 'test'}).record.id, `${PRIVATE.dump} new`);
        await page.evaluate(async id => { await BrainDumpSync.syncCapture(id); BrainDumpUI.render(); }, id);
        expect(await has(PRIVATE.dump)).toBe(false);
        await page.evaluate(id => BrainDumpUI.doToday(id), id);
        await expect.poll(() => has(PRIVATE.dump), {timeout: 20000}).toBe(true);
      }
      await settings(page);
      if (sharing) await expect(her.card).toContainText(sentence); else await expect(her.card).not.toContainText(sentence);
      expect(compare(await received(), await texts(her)).unnamed).toEqual([]);
    } finally { await her.context.close(); }
  });
}

// ── TASK-124: OFF sends nothing of the day ──────────────────────────────────────────────────────────

/** Everything the partner may still read with OFF. A closed list: any other field fails. */
const OFF_FIELDS = /^public\.(name|avatar|updatedAt|dateKey)$|^shared\.(schemaVersion|publisher\.(displayName|updatedAt|dateKey|timezone)|today\.dateKey)$/;
/** TASK-160: no longer sent in any state. Activities, sites, apps, blocks, tomorrow and the old field names, all of them in her data of these tests. */
const NOT_SENT = ['PC Time', 'News site', 'Video site', 'Evening walk', 'Visit the supplier', 'timeline', 'soFar', 'deepMin', 'wasteMin', 'deepHrsToday', 'tomorrow', 'prepStatus', 'evidenceLabel', 'energy'];
const DAY_WORDS = ['Edit the shop photos', 'Send the invoice', 'Pack the orders', 'Visit the supplier', 'PC Time', 'News site', 'Video site', 'Evening walk', ...Object.values(PRIVATE)];
function expectNoDay(record, step) {
  expect(leaves(record).filter(([field, value]) => value !== null && !OFF_FIELDS.test(field)).map(([field]) => field), step).toEqual([]);
  const sent = JSON.stringify(record);
  for (const words of DAY_WORDS) expect(sent, step).not.toContain(words);
}
const hasNoDay = async step => { await until((view, shared) => shared.publisher && !holdsDay(shared)); expectNoDay(await received(), step); };
const holdsDay = shared => !!(shared.partnerView?.today || shared.today?.priorities || shared.planUpdate);
/** What a version before TASK-124 sends with OFF: no task list, but activities, times and priorities. */
const oldForm = (extra = {}) => ({
  schemaVersion: 1, publisher: {displayName: 'Alyssa (demo)', timezone: MANILA, dateKey: TODAY, updatedAt: NOW - HOUR},
  today: {dateKey: TODAY, priorities: [{title: 'Pack the orders', status: 'worked-on'}]}, tomorrow: {dateKey: TOMORROW, prepStatus: 'prepared'},
  partnerView: {today: {dateKey: TODAY, priorities: [{title: 'Pack the orders', done: true, plannedTime: '09:00', statusLabel: 'Done'}], soFar: {deepMin: 75, wasteMin: 35},
    timeline: [{kind: 'actual', activity: 'Edit the shop photos', energy: 'deep', tsStart: at(TODAY, '09:00'), tsEnd: at(TODAY, '10:15')}]}, tomorrow: {dateKey: TOMORROW, priorities: [{title: 'Visit the supplier', plannedTime: '09:30', done: false, statusLabel: 'Not started'}]}},
  ...extra});
/** What the version of release 4 (TASK-159) still sent with ON, and with it the hours in the other node: a real record of an app, kept in fixtures. */
const keptOn = () => JSON.parse(readFileSync(new URL('../fixtures/partner-record-on-before-task124.json', import.meta.url), 'utf8'));
const PLAN_UPDATE = () => buildPartnerPlanUpdate({timezone: MANILA, dateKey: TODAY, updatedAt: NOW - HOUR, basedOn: NOW - HOUR, dailyTasksShared: true, items: [{id: 'p1', task: 'Send the invoice', when: '', done: false}]});
/** Another device of hers with an older app: its sender, as far as it matters here (one write for each change, with the day in it also while sharing is OFF). */
const oldVersion = page => page.route('**/storage.js*', async route => {
  const response = await route.fetch();
  await route.fulfill({response, body: `${await response.text()}\npublishSharedAccountability = function () {
    if (!fbDb || !currentUser || !localStorage.getItem('ta3-partner-uid') || _lastSharedPayloadSignature === 'old') return;
    _lastSharedPayloadSignature = 'old';
    const record = ${JSON.stringify(oldForm())}; record.publisher.updatedAt = Date.now();
    fbDb.ref('uid_' + currentUser.uid + '/shared').set(record);
  };`});
});
/** Counts the writes of this page to the shared record. */
const countWrites = page => page.addInitScript(() => { window.__writes = 0; const timer = setInterval(() => { if (typeof fbDb === 'undefined' || !fbDb) return; clearInterval(timer);
  const proto = Object.getPrototypeOf(fbDb.ref('x'));
  for (const method of ['set', 'update', 'transaction']) { const real = proto[method]; proto[method] = function (...args) { if (/\/shared$/.test(String(this))) window.__writes++; return real.apply(this, args); }; } }, 1); });

for (const [what, sharing] of [['OFF', false], ['never chosen', undefined]]) {
  test(`sharing ${what}: the first start replaces the old record without a tap, and no field holds anything of the day`, async ({browser}) => {
    await setup({sharing: sharing ?? null});
    await env.rtdb.seed(`uid_${HER}/shared`, oldForm({planUpdate: PLAN_UPDATE()}));
    const her = await open(browser, 'alyssa', {sharing});
    try {
      await hasNoDay('first start');
      await her.page.evaluate(() => publishPublicStats());
      await her.page.waitForFunction(() => entries.length >= 4); await her.page.waitForTimeout(1500);
      const {shared} = await received();
      expect(Object.keys(shared).sort()).toEqual(['publisher', 'schemaVersion', 'today']);
      // More of the day changes: still nothing of it.
      await env.rtdb.seed(`rooms/uid_${HER}/entries/e8`, entry('e8', 'Video site', '14:00', '14:20', {energy: 'waste'}));
      await her.page.waitForFunction(() => entries.some(e => e.id === 'e8')); await her.page.waitForTimeout(1500);
      expectNoDay(await received(), 'after a new item');
    } finally { await her.context.close(); }
  });
}

// The planning release (TASK-111, 114, 129) on this one: every way in which it stores a task again also calls the sender of the day.
const LATE = 'Older task 1'; // of yesterday, not done
const places = page => page.evaluate(name => { PlanAuthority.invalidate(); return [PlanAuthority.current(), PlanAuthority.upcoming()].map(day => PlanAuthority.items(day).filter(task => task.task === name).length); }, LATE);
/** Yesterday's missed task goes to tomorrow in "Move & edit", then back to today; then it gets another name, and a new deadline is saved. */
async function moveAbout(page, editName) {
  const rowOf = page.locator('#unfinished-recovery-section');
  await page.evaluate(() => showView('today')); await openMyDayTools(page);
  await rowOf.getByRole('button', {name: /^Unfinished/}).first().click();
  await rowOf.locator('[data-pc-stale]', {hasText: LATE}).first().getByRole('button', {name: /^More actions:/}).click();
  await page.getByRole('menuitem', {name: 'Move & edit', exact: true}).click();
  const form = page.locator('#pc-task-form');
  await expect(form.locator('[name="title"]')).toHaveValue(LATE);
  await form.locator('[name="date"]').fill(TOMORROW); await form.locator('button[type="submit"]').click();
  await expect.poll(() => places(page)).toEqual([0, 1]);
  const change = (from, to, patch) => page.evaluate(([name, from, to, patch]) => { // what the same form does when its date is changed again
    const day = PlanAuthority[from](), task = PlanAuthority.items(day).find(item => item.task.startsWith(name));
    PlanAuthority.updateItem({sourceTarget: day, itemId: task.id, destination: PlanAuthority[to](), changes: patch, stamp: stampPlanItemMutation}); persist(); refreshAuthoritativePlanSurfaces(); publishSharedAccountability(); }, [LATE, from, to, patch]);
  await change('upcoming', 'upcoming', {kind: 'priority'}); await page.waitForTimeout(500); // now it is one of the three of tomorrow, which versions before TASK-124 sent also with OFF
  await change('upcoming', 'current', {kind: 'task'});
  await expect.poll(() => places(page)).toEqual([1, 0]);
  await change('current', 'current', {task: editName});
  await page.evaluate(() => { PlanByDeadlineSync.serverTimeNow = () => Date.now(); showView('settings'); });
  await page.locator('#plan-by-deadline-time').fill('11:00');
  await page.locator('#plan-by-deadline-settings').getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.locator('#plan-by-deadline-settings')).toContainText('Saved.');
}
/** Reads what the partner can read, all the time. `days`: how often something of the day was in it. */
function watch() { const seen = {reads: 0, days: 0}; let on = true;
  const done = (async () => { while (on) { const {shared} = await received(); seen.reads++; if (shared && (holdsDay(shared) || JSON.stringify(shared).includes(LATE))) seen.days++; } })().catch(error => { seen.error = error; });
  return async () => { on = false; await done; if (seen.error) throw seen.error; return seen; }; }

for (const [what, sharing] of [['OFF', false], ['never chosen', undefined], ['ON', true]]) {
  test(`sharing ${what}: a missed task moved twice, renamed, and a new deadline: ${sharing ? 'the partner sees the task once, in the day chosen last' : 'nothing of it leaves this device'}`, async ({browser}) => {
    await setup({sharing: sharing ?? null});
    const her = await open(browser, 'alyssa', {sharing}), {page} = her;
    try {
      if (!sharing) await hasNoDay('at the start');
      const stop = sharing ? null : watch(); // the writes of the start are over
      await moveAbout(page, `${LATE} with a new name`);
      await page.evaluate(() => publishPublicStats());
      if (sharing) {
        const {shared} = await until(view => fullList(view) && view.today.dailyTasks.some(task => task.title === `${LATE} with a new name`));
        expect(shared.partnerView.today.dailyTasks.filter(task => task.title.startsWith(LATE))).toHaveLength(1);
        expect(shared.partnerView.planning.through).toBe(YESTERDAY); expect(shared.partnerView.tomorrow).toBeUndefined();
        return;
      }
      await page.waitForTimeout(2500);
      const seen = await stop(); expect(seen.days, `of ${seen.reads} reads`).toBe(0); expect(seen.reads).toBeGreaterThan(20);
      const record = await received(); expectNoDay(record, 'after the moves'); expect(JSON.stringify(record)).not.toContain('Older task');
    } finally { await her.context.close(); }
  });
}

test('sharing turned OFF on another device while this one, still ON, has no connection: a missed task moved here is not sent when it is back', async ({browser}) => {
  await setup({sharing: true});
  const her = await open(browser, 'alyssa', {sharing: true, before: countWrites}), {page} = her;
  try {
    await page.evaluate(() => publishPublicStats()); await until(fullList);
    await offline(page); await page.waitForFunction(() => !_planningSync.heard.has('live'));
    const at = NOW + HOUR, choice = `rooms/uid_${HER}/settings`; // the other device: OFF is on the server, and the record holds no day
    await env.rtdb.seed(choice, {...(await env.rtdb.read(choice)), partnerShareDailyTasks: false, _partnerShareChoice: {at, on: false}, _savedAt: at, _savedId: 'other'});
    const {schemaVersion, publisher, today} = (await received()).shared;
    await env.rtdb.seed(`uid_${HER}/shared`, {schemaVersion, publisher, today: {dateKey: today.dateKey}});
    const stop = watch(), writes = await page.evaluate(() => window.__writes);
    await moveAbout(page, `${LATE} with a new name`);
    expect(await page.evaluate(() => [settings.partnerShareDailyTasks, window.__writes])).toEqual([true, writes]); // still the old ON, and nothing waits to be sent
    await offline(page, false);
    await expect.poll(() => page.evaluate(() => settings.partnerShareDailyTasks), {timeout: 30000}).toBe(false);
    await page.waitForTimeout(2500);
    const seen = await stop(); expect(seen.days, `of ${seen.reads} reads`).toBe(0); expect(seen.reads).toBeGreaterThan(20);
    expectNoDay(await received(), 'after the connection came back');
    expect(await env.rtdb.read(`${choice}/partnerShareDailyTasks`)).toBe(false); // this device did not bring the old ON back
    expect((await env.rtdb.read(`rooms/uid_${HER}/calendarPlans/cal1:${TODAY}`)).items.filter(task => !task.deleted && task.task === `${LATE} with a new name`)).toHaveLength(1); // and the move itself did arrive
  } finally { await her.context.close(); }
});

test('a new device that does not know the choice yet sends nothing', async ({browser}) => {
  await setup({sharing: true});
  await env.rtdb.seed(`uid_${HER}/shared`, {marker: 'as it was'});
  const her = await open(browser, 'alyssa', {before: async page => { await countWrites(page); await page.addInitScript(uid => { localStorage.setItem('ta3-partner-uid', uid);
    const timer = setInterval(() => { if (typeof fbDb !== 'undefined' && fbDb) { clearInterval(timer); fbDb.goOffline(); } }, 1); }, ME); }});
  try {
    await her.page.evaluate(() => { publishPublicStats(); publishSharedAccountability(); });
    await her.page.waitForTimeout(1500);
    expect(await her.page.evaluate(() => window.__writes)).toBe(0);
    await offline(her.page, false);
    await until(fullList); // the choice arrived: ON
  } finally { await her.context.close(); }
});

for (const [which, logged] of [['first', 'same-a'], ['second', 'same-b']]) {
  test(`two tasks with the same name, time on the ${which} only: the partner gets both, and only that one is "Logged"`, async ({browser}) => {
    await setup({sharing: true});
    const SAME = 'Call the supplier', room = `rooms/uid_${HER}`, today = `${room}/calendarPlans/cal1:${TODAY}`;
    await env.rtdb.seed(today, {...(await env.rtdb.read(today)), items: [item(SAME, {id: 'same-a'}), item(SAME, {id: 'same-b'})]});
    await env.rtdb.seed(`${room}/entries/e9`, entry('e9', SAME, '11:00', '11:30', {planItemId: logged}));
    const her = await open(browser, 'alyssa', {sharing: true});
    try {
      const record = await until(view => fullList(view) && Object.values(view.today.dailyTasks).some(task => task.statusLabel === 'Logged'));
      const rows = Object.values(record.shared.partnerView.today.dailyTasks).map(({id, title, done, statusLabel}) => [id, title, done, statusLabel]);
      expect(rows.sort()).toEqual(['same-a', 'same-b'].map(id => [id, SAME, false, id === logged ? 'Logged' : 'Not started']));
    } finally { await her.context.close(); }
  });
}

test('ON sends the list, the numbers and the sender exactly as the version before, and nothing else', async ({browser}) => {
  seq = 5000; // the task ids of the kept record
  await setup({sharing: true});
  const her = await open(browser, 'alyssa', {sharing: true});
  try {
    await her.page.evaluate(() => publishPublicStats());
    const record = await until(view => fullList(view) && view.planning && view.today.dailyTasks.some(task => task.statusLabel === 'Logged')), old = keptOn();
    const sent = JSON.parse(JSON.stringify(record.shared).replace(/"updatedAt":\d+/g, '"updatedAt":0'));
    expect(sent).toEqual({schemaVersion: 1, publisher: old.publisher, today: {dateKey: TODAY}, partnerView: {planning: old.partnerView.planning,
      today: {dateKey: TODAY, dailyTasksShared: true, dailyTasks: old.partnerView.today.dailyTasks, priorities: [{title: OLD_PAGE_NOTE_TEXT, done: false, statusLabel: 'Not started'}]}}});
    expect(Object.keys(record.public).sort()).toEqual(Object.keys(record.public).filter(key => ['avatar', 'dateKey', 'name', 'updatedAt'].includes(key)).sort());
  } finally { await her.context.close(); }
});

// TASK-160: what was sent before is taken out of the shared copy, and nothing else changes.
for (const sharing of [true, false]) test(`sharing ${sharing ? 'ON' : 'OFF'}: the first start of this version removes the old data from the shared copy, and her own data stays as it is`, async ({browser}) => {
  seq = 5000;
  await setup({sharing});
  const sent = keptOn(); sent.publisher.updatedAt = NOW - HOUR; sent.partnerView.planning.updatedAt = NOW - HOUR;
  await env.rtdb.seed(`uid_${HER}/shared`, {...sent, planUpdate: PLAN_UPDATE()});
  await env.rtdb.seed(`uid_${HER}/public`, {name: 'Alyssa (demo)', avatar: '👤', dateKey: TODAY, updatedAt: NOW - HOUR, deepHrsToday: 1.3});
  const own = async () => { const room = await env.rtdb.read(`rooms/uid_${HER}`), {settings, entries, calendarPlans, calendarPlanAuthority, reviews, weeklyReviews, brainDump, templates} = room; return {settings, entries, calendarPlans, calendarPlanAuthority, reviews, weeklyReviews, brainDump, templates}; };
  const others = async () => [await env.rtdb.read(`rooms/uid_${ME}`), await env.rtdb.read(`uid_${ME}`), await env.rtdb.read(`uid_${HER}/partnerUid`)];
  const before = await own(), rest = await others();
  expect(JSON.stringify(await received())).toContain('News site'); // the old data was there, the partner could read it
  const her = await open(browser, 'alyssa', {sharing});
  try {
    await until((view, shared) => !JSON.stringify(shared).includes('News site') && (sharing ? fullList(view) : shared.publisher));
    await expect.poll(async () => 'deepHrsToday' in (await received()).public, {timeout: 20000}).toBe(false);
    await her.page.waitForTimeout(2500);
    const record = await received(), text = JSON.stringify(record);
    for (const words of NOT_SENT) expect(text).not.toContain(words);
    expect(record.public).toMatchObject({name: 'Alyssa (demo)', avatar: '👤'});
    if (sharing) { expect(record.shared.partnerView.today.dailyTasks.map(task => task.title)).toEqual(sent.partnerView.today.dailyTasks.map(task => task.title)); expect(record.shared.partnerView.planning.streak).toEqual(sent.partnerView.planning.streak); }
    else expectNoDay(record, 'OFF');
    expect(await own()).toEqual(before); expect(await others()).toEqual(rest);
  } finally { await her.context.close(); }
});

test('ON to OFF removes the day from the partner’s copy at once; without a connection when it is back, and the card says so', async ({browser}) => {
  await setup({sharing: true});
  const her = await open(browser, 'alyssa', {sharing: true}), {page, tick} = her, note = page.locator('#partner-sees-note');
  try {
    await page.evaluate(() => publishPublicStats());
    await settings(page);
    await until(view => fullList(view) && view.planning);
    await expect(her.lines).toHaveCount(4);
    await tick.uncheck();
    await expect(note).toHaveText(SAVED);
    expectNoDay(await received(), 'OFF'); // the card says "Saved", so it is gone now
    await expect(her.lines).toHaveCount(1);

    await tick.check();
    await expect(note).toHaveText(SAVED);
    await until(fullList);
    await offline(page);
    await tick.uncheck();
    await page.waitForTimeout(1500);
    await expect(note).toHaveText(WAITING);
    await expect(her.lines).toHaveCount(4);
    expect(holdsDay((await received()).shared)).toBe(true);
    await offline(page, false);
    await expect(note).toHaveText(SAVED, {timeout: 20000});
    expectNoDay(await received(), 'back online');

    // The app is closed before the connection is back: the next start does it.
    await tick.check();
    await until(fullList);
    await offline(page);
    await tick.uncheck();
    await page.reload();
    await expect(page.locator('#household-numbers')).toBeVisible({timeout: 30000});
    await hasNoDay('after a restart');
  } finally { await her.context.close(); }
});

test('an older version on her other device: the partner’s new app does not show the day, nobody writes in a loop, and her open card replaces it', async ({browser}) => {
  await setup({sharing: false});
  const now = await open(browser, 'alyssa', {sharing: false, before: countWrites});
  await hasNoDay('the new version');
  const old = await open(browser, 'alyssa', {sharing: false, before: async page => { await countWrites(page); await oldVersion(page); }}), me = await open(browser, 'me', {sharing: false});
  const writes = async () => [await now.page.evaluate(() => window.__writes), await old.page.evaluate(() => window.__writes)];
  const oldSends = () => old.page.evaluate(() => { _lastSharedPayloadSignature = null; publishSharedAccountability(); });
  try {
    await oldSends();
    await until((view, shared) => holdsDay(shared) && !fullList(view));
    const card = me.page.locator('#household-partner-body');
    await expect(card).toContainText('Not shared.', {timeout: 30000});
    const seen = await me.page.evaluate(() => ['household-partner', 'household-numbers', 'partner-card'].map(id => document.getElementById(id).textContent).join() + JSON.stringify([partnerShared, partnerViewShared, partnerPlanUpdateShared]));
    for (const words of DAY_WORDS) expect(seen).not.toContain(words);

    // Both apps are open and nothing changes: no more writes.
    await now.page.waitForTimeout(1500);
    const before = await writes();
    await now.page.waitForTimeout(4000);
    expect(await writes()).toEqual(before);

    // Her card finds it and replaces it: one write for each record of the old version, not more.
    await settings(now.page);
    await hasNoDay('the open card');
    await now.page.waitForTimeout(3000);
    expect(await writes()).toEqual([before[0] + 1, before[1]]);
    await expect(now.lines).toHaveCount(1);
    await now.page.clock.runFor(1000); // the time of the next record is another one
    await oldSends();
    await expect.poll(writes).toEqual([before[0] + 2, before[1] + 1]);
    await hasNoDay('again');
    await now.page.waitForTimeout(3000);
    expect(await writes()).toEqual([before[0] + 2, before[1] + 1]);
  } finally { for (const {context} of [now, old, me]) await context.close(); }
});

test('the server refuses to replace an old record: it is tried once, and the card still names the day', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false, before: countWrites}), {page} = her;
  const rules = value => fetch(`http://127.0.0.1:${env.emulatorPort}/.settings/rules.json?ns=${env.rtdb.name}`, {method: 'PUT', headers: {Authorization: 'Bearer owner'}, body: value});
  const real = readFileSync(new URL('../firebase.rules.json', import.meta.url), 'utf8'), closed = JSON.parse(real);
  closed.rules.$userNode.shared['.write'] = false;
  try {
    await hasNoDay('start');
    await page.waitForFunction(() => entries.length >= 4);
    await page.waitForTimeout(1500);
    expect((await rules(JSON.stringify(closed))).status).toBe(200);
    await env.rtdb.seed(`uid_${HER}/shared`, oldForm());
    const before = await page.evaluate(() => window.__writes);
    await settings(page);
    await expect(page.locator('#partner-sees-note')).toHaveText(WAITING);
    await page.waitForTimeout(4000);
    expect(await page.evaluate(() => window.__writes)).toBe(before + 1);
    await expect(her.lines).toHaveCount(5); // also the line for what an older version sent
  } finally { expect((await rules(real)).status).toBe(200); await her.context.close(); }
});

test('the partner reads "not shared", never "nothing done": My Day card, new and old record, every width and 200% text', async ({browser}) => {
  await setup({sharing: false});
  await env.rtdb.seed(`rooms/uid_${HER}/entries/e7`, entry('e7', 'Video site', '13:20', '13:55', {energy: 'waste'}));
  const her = await open(browser, 'alyssa', {sharing: false});
  await her.page.evaluate(() => publishPublicStats());
  await until((view, shared) => shared.publisher && !holdsDay(shared));
  await her.context.close();
  const name = 'Maximiliana-Alexandrina-Konstantinopolitanskaya', clean = (await received()).shared;
  const {context, page} = await open(browser, 'me', {sharing: false}), body = page.locator('#household-partner-body');
  const zeros = /nothing|no time|no priorities|no upcoming|0 of|completed|hasn’t shared/i;
  try {
    for (const [form, record] of [['new record', clean], ['old record', oldForm()], ['long name', {...clean, publisher: {...clean.publisher, displayName: name}}], ['the record of release 4', {...clean, tomorrow: {dateKey: TOMORROW, prepStatus: 'not-prepared'}, partnerView: {soFar: {deepMin: 75, wasteMin: 35}}}]]) {
      await env.rtdb.seed(`uid_${HER}/shared`, record);
      const who = form === 'long name' ? name : 'Alyssa (demo)';
      await expect(body, form).toHaveText(`Not shared. ${who} isn’t sharing their tasks, so this card can’t say what they planned or did. They can share them in their own Settings › Partner.`, {timeout: 30000});
      await expect(page.locator('#household-numbers-partner'), form).toContainText(`${who} isn’t sharing planning numbers.`);
      expect(await body.textContent(), form).not.toMatch(zeros);
      if (form === 'old record' || form === 'the record of release 4') continue;
      for (const width of [320, 360, 390, 1280]) for (const text of [100, 200]) {
        await page.setViewportSize({width, height: 844});
        await page.evaluate(text => { document.documentElement.style.fontSize = `${text}%`; }, text);
        const box = page.locator('#household-partner');
        const found = await box.evaluate(el => ({out: [...el.querySelectorAll('*')].filter(node => node.getClientRects().length && (node.getBoundingClientRect().right > innerWidth + 1 || node.getBoundingClientRect().left < -1)).map(node => node.className || node.tagName), wide: el.scrollWidth - el.clientWidth}));
        expect(found, `${form}, ${width} px, ${text}%`).toEqual({out: [], wide: 0});
        if (form === 'new record') await shot(box, `partner-card-off-${width}${text === 200 ? '-text200' : ''}`);
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
      await page.setViewportSize(PHONE);
    }
    // A record of yesterday: her last update is old, and that is all it says.
    await env.rtdb.seed(`uid_${HER}/shared`, {...clean, publisher: {...clean.publisher, dateKey: YESTERDAY, updatedAt: NOW - DAY}, today: {dateKey: YESTERDAY}});
    await expect(body).toContainText('no current-day shared update');
  } finally { await context.close(); }
});

test('while the card is on the screen it asks the server again every minute, so a connection that died without a sign shows as "Checking"', async ({browser}) => {
  await setup({sharing: false});
  const her = await open(browser, 'alyssa', {sharing: false, before: page => { page.wire = wire(page); }}), {page} = her, note = page.locator('#partner-sees-note');
  try {
    await settings(page);
    await hasNoDay('start');
    await expect(note).toHaveText('');
    await expect.poll(() => page.evaluate(() => _partnerSeesWatch?.fresh)).toBe(true);
    await page.waitForTimeout(1000);
    let asked = page.wire.asked();
    await page.clock.runFor(61000);
    await expect.poll(() => page.wire.asked()).toBe(asked + 1);
    await expect(note).toHaveText('');
    // Dead without a sign: nothing goes out and nothing comes in, and the library does not notice.
    await page.evaluate(() => { const real = fbDb.ref.bind(fbDb), never = new Promise(() => {}); fbDb.ref = path => { const ref = real(path); ref.onDisconnect = () => ({cancel: () => never}); return ref; }; });
    await page.clock.runFor(66000);
    await expect(note).toHaveText(CHECKING);
    await page.evaluate(() => showView('today'));
    await expect.poll(() => page.evaluate(() => _partnerSeesWatch)).toBeNull();
    asked = page.wire.asked();
    await page.clock.runFor(130000);
    expect(page.wire.asked()).toBe(asked); // not on the screen: it does not ask
  } finally { await her.context.close(); }
});

test('the sign-in page does not say that nobody else can see anything', async ({browser}) => {
  await setup({sharing: false});
  const {context, page} = await open(browser, 'me', {sharing: false});
  try {
    await page.evaluate(() => __householdTest.auth.signOut());
    const words = page.locator('.signin-note');
    await expect(words).toBeVisible();
    await expect(words).toHaveText('Your data is private to your Google account.Only a partner you connect can see part of it.');
    for (const width of [320, 360, 390, 1280]) for (const text of [100, 200]) {
      await page.setViewportSize({width, height: 844});
      await page.evaluate(text => { document.documentElement.style.fontSize = `${text}%`; }, text);
      expect(await words.evaluate(el => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth; }), `${width} px, ${text}%`).toBe(true);
      if (width !== 360) await shot(page, `sign-in-${width}${text === 200 ? '-text200' : ''}`);
    }
  } finally { await context.close(); }
});
