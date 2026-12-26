// TASK-120, review round 4 (120-13): a phone that cannot send (full, or offline) has ended its session and already begun the next one when
// another device ends that same first session. The server refuses the phone's end; it is kept for review. What was pressed after it must
// stay readable: the app never locks itself, the next session is there once with its own times (sent, or offered as "Log this time"),
// and new sessions work. A device that an earlier build has locked already gets free.
import { test, expect } from '@playwright/test';
import { holdEvaluates } from './accounting-retained-action.js';
import { MIN, PREVIOUS, T0, advance, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, waiting, whenFree } from './full-storage-support.js';

let lab;
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' });
holdEvaluates(test);
test.beforeAll(async () => { lab = await startHarness(); });
test.afterAll(() => lab?.stop());
test.afterEach(() => { lab.build = null; });

const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
/** In the page: after every change of the accounting record, can what waits still be read? Any state between two steps of a send counts,
 *  because a screen can be drawn there, so this does not depend on when the page happens to draw. With `__draw` it is drawn there. */
function watch() {
  window.__unread = []; let asked = false;
  const look = () => { asked = false; if (localStorage.getItem('__draw')) renderOrdinaryProvisional(); try { ordinaryProvisionalState(); } catch (error) { if (!/before initialization|not defined/.test(error.message)) window.__unread.push(error.message); } };
  for (const name of ['setItem', 'removeItem']) {
    const real = Storage.prototype[name];
    Storage.prototype[name] = function (key, ...rest) { const result = real.call(this, key, ...rest); if (/accounting/.test(key) && !asked) { asked = true; queueMicrotask(look); } return result; };
  }
}
async function device(context, uid, build = null) {
  const who = { uid }, world = await lab.world(uid, shortEntries(20)), page = await context.newPage(), errors = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await lab.prepare(context, world, who); await context.addInitScript(watch); lab.build = build; await lab.open(page, who); await settle(page);
  return { who, world, page, uid, how: 'online', errors };
}
const reload = async d => { await lab.open(d.page, d.who, { ready: d.how !== 'offline' }); await settle(d.page); };
async function cut(d, how) {
  d.how = how;
  if (how === 'full') return fillTo(d.page, 30_000);
  d.who.offline = true; await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
const back = async d => { d.how = 'online'; d.who.offline = false; await d.page.evaluate(() => localStorage.removeItem('zz-filler')); await reload(d); await checkNow(d.page); };
/** Nothing waits on that device any more; what is kept for review does not wait. */
const sent = page => expect.poll(() => page.evaluate(() => accountingHasPending()), { timeout: 20_000 }).toBe(false);
/** Another device of the same account does `actions` ([minutes to wait first, press]), then closes. */
async function peer(browser, d, actions, minute) {
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' }), at = minute === undefined ? await d.page.evaluate(() => Date.now()) : T0 + minute * MIN;
  await lab.prepare(other, d.world, { uid: d.uid });
  await other.addInitScript(at => { if (location.protocol === 'http:' && localStorage.getItem('ta3-device-id') === 'proof-device') { localStorage.setItem('ta3-device-id', 'second-device'); localStorage.setItem('__now', String(at)); } }, at);
  const page = await other.newPage(); page.on('dialog', dialog => dialog.accept().catch(() => {}));
  const build = lab.build; lab.build = null; await lab.open(page, { uid: d.uid }); await settle(page); lab.build = build;
  for (const [minutes, press] of actions) { await advance(page, minutes); await whenFree(page, press); await sent(page); }
  await other.close(); await settle(d.page);
}
const locked = page => page.evaluate(() => window._accountingLegacyLoadError || window.__unread[0] || null);
const free = async page => expect(await locked(page)).toBeNull();
/** What the list "to review" offers to log: [activity, [start minute, end minute]]. */
const offered = page => page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable).flatMap(item => item.gaps.map(gap => [item.activity, ...gap.map(at => (at - T0) / 60_000)])), T0);
const start = name => [name => { _startTimer(name); }, name], stop = () => { stopAndLog(); };

// How the first session (from minute 0; what it is from minute 10) ends on the phone at minute 20, and on the other device. `rest`: what
// the server then has of it up to the end the other device gave it; `more`: what of the phone's own first session nobody else has.
const ENDS = {
  Stop: { begin: null, end: [stop], peer: stop, rest: end => [['Work', 0, end]] },
  Away: { begin: () => { startAway('Lunch'); }, end: [() => { toggleAway(); }], peer: () => { toggleAway(); }, rest: end => [['Work', 0, 10], ['Lunch', 10, end]] },
  break: { begin: () => { startBreak(90); }, end: [() => { endBreak(); }, stop], peer: () => { endBreak(); }, rest: end => [['Work', 0, 10], ['Break', 10, end], ['Work', end, end + 2]] },
  Focus: { begin: () => { enterFocusMode({ task: 'Deep reading', workMinutes: 90, autoStart: true }); }, end: [() => { confirmExitFocus(); }],
    peer: async () => { await takeOverSyncedFocusTimer(); }, then: () => { confirmExitFocus(); }, rest: end => [['Work', 0, 10], ['Deep reading', 10, end]] },
  'Away, by a new task': { begin: () => { startAway('Lunch'); }, end: [() => { startOrSwitchTask('Reading'); }, stop], peer: () => { toggleAway(); }, rest: end => [['Work', 0, 10], ['Lunch', 10, end]] },
  'session after a check-in': { begin: null, end: [async () => { await _doQuickSave('Work', 'deep'); }, stop], peer: stop, rest: end => [['Work', 0, end]] },
  'session after a log by hand': { begin: null, end: [() => { const ts = Date.now() - 70 * 60_000; const input = { id: ts, ts, tsStart: ts - 5 * 60_000, blockIntervalMin: 5, date: toDateKey(new Date(ts)), activity: 'By hand', energy: 'shallow', onPlan: true, retro: true };
    stageAccountingChange('retro-log', draft => { draft.entries.unshift(input); }); }, stop], peer: stop, rest: end => [['Work', 0, end]] },
};
const OTHER = ({ peer: end, then }) => [[0, end], ...(then ? [[0, then]] : []), [2, () => { startOrSwitchTask('PC work'); }], [5, stop]];

/** Up to the moment the phone can send again: 'Next' runs from minute 25 to 35 (`last` 'before' the other device) or 55 ('after'). */
async function run(context, browser, { name, how, last, build = null, refresh = false }) {
  const state = ENDS[name], d = await device(context, `over_${how}_${Object.keys(ENDS).indexOf(name)}_${last}${build ? '_' + build : ''}`, build), { page } = d;
  await act(page, ...start('Work')); await advance(page, 10); if (state.begin) await act(page, state.begin); await sent(page);
  await advance(page, 5); await cut(d, how); if (how === 'offline') await reload(d);
  await advance(page, 5); for (const press of state.end) await act(page, press); if (how === 'offline') await reload(d);
  // A refresh of the page itself that waits between the end and the next Start (hosted run 51901547427), forced.
  if (refresh) { await act(page, () => { hydrateAccounting(); }); expect(await page.evaluate(() => accountingHydratePending(accountingCoordinator(), roomCode))).toBe(true); }
  await advance(page, 5); await act(page, ...start('Next'));
  await advance(page, 10); if (last === 'before') await act(page, stop);
  if (how === 'offline') await reload(d);
  await peer(browser, d, OTHER(state), last === 'before' ? 22 : undefined); await advance(page, 20);
  if (last === 'after') await act(page, stop);
  await advance(page, 5); expect((await waiting(page)).page).toEqual([]); expect((await waiting(page)).stored.slice(-1)).toEqual(['stop-and-log']);
  return d;
}
const theirs = (name, last) => { const end = last === 'before' ? 22 : 35; return [...ENDS[name].rest(end), ['PC work', end + 2, end + 7]]; };
/** 'Next' is on the server nowhere: what no other session covers of it is offered, with exactly its own times. */
async function onceAndGoesOn(d, name, last) {
  const { page } = d, left = last === 'before' ? [['Next', 29, 35]] : name === 'break' ? [['Next', 42, 55]] : [['Next', 35, 37], ['Next', 42, 55]];
  await sent(page); await free(page);
  await expect.poll(() => offered(page), { timeout: 20_000 }).toEqual(left); // the page may hear of the other device's entries a moment later
  expect(await serverSince(d.world, d.uid)).toEqual(theirs(name, last));
  await act(page, ...start('Later')); await advance(page, 10); await act(page, stop); await free(page);
  await page.locator('#accounting-review').getByRole('button', { name: 'Log this time' }).first().click(); await page.locator('#accounting-review').getByRole('button', { name: 'Confirm log' }).click(); await settle(page);
  await expect.poll(async () => (await serverSince(d.world, d.uid)).filter(entry => ['Next', 'Later'].includes(entry[0])), { timeout: 20_000 }).toEqual([...left, ['Later', 60, 70]]);
  await reload(d); await checkNow(page); await free(page); expect(await offered(page)).toEqual([]);
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[0] === 'Next')).toEqual(left); expect(d.errors).toEqual([]);
}

for (const how of ['full', 'offline']) for (const name of Object.keys(ENDS)) for (const last of name.includes(' ') ? ['before'] : ['before', 'after'])
  test(`${how}: another device ended the same ${name === 'Stop' ? 'session' : name}, the phone stops its next session ${last} that: nothing locks, and that session is there once`, async ({ context, browser }) => {
    test.setTimeout(120_000);
    const d = await run(context, browser, { name, how, last }), { page } = d;
    await checkNow(page); await free(page);
    // Full: again after a reload there, then with room but without a reload.
    if (how === 'full') { await reload(d); await checkNow(page); await free(page); await page.evaluate(() => localStorage.removeItem('zz-filler')); await checkNow(page); await free(page); }
    await back(d); await free(page); await onceAndGoesOn(d, name, last);
  });

for (const how of ['full', 'offline']) test(`${how}: a refresh of the page that waits between the end of the Focus and the next session changes nothing`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await run(context, browser, { name: 'Focus', how, last: 'after', refresh: true }); await back(d); await free(d.page); await onceAndGoesOn(d, 'Focus', 'after');
  expect(await d.page.evaluate(() => accountingHydratePending(accountingCoordinator(), roomCode))).toBe(false); // the refresh itself is done too
});

// TASK-128 (DECISIONS #85): a Focus that another device took over and ended is no exception any more, so it is in the list above. Until then this
// file expected it to block: the end of the Focus stayed an open conflict and what was pressed after it waited behind it (limit 12 of #79).

// A phone an earlier build has locked: the fourth round's own build, and the released one, which takes a Start only behind a Stop.
for (const [build, name] of [['f4779a46', 'Stop'], ['f4779a46', 'Away'], ['f4779a46', 'break'], [PREVIOUS, 'Stop']]) test(`a phone that ${build.slice(0, 8)} has locked (${name}) gets free with this version, and its session is there once`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await run(context, browser, { name, how: build === PREVIOUS ? 'offline' : 'full', last: 'after', build }), { page } = d;
  await page.evaluate(() => localStorage.setItem('__draw', '1')); // the screen draws itself once a second; here it surely does in the middle of a send
  await back(d); expect(await page.evaluate(() => window._accountingLegacyLoadError)).toBe('ordinary-source-unreadable');
  if (build !== PREVIOUS) { // on the released build a reload can help, on the fourth round's nothing does
    await reload(d); await checkNow(page); expect(await locked(page)).not.toBeNull(); await act(page, ...start('Refused')); expect(await locked(page)).not.toBeNull();
  }
  lab.build = null; await back(d); await free(page); await onceAndGoesOn(d, name, 'after');
});

// The same chain with no other device at fault for the first press: a session started offline, continued after the app was closed ("it was
// accidental"), and stopped, while another device had started one of its own. The Start is archived; Resume and Stop follow something kept.
for (const how of ['full', 'offline']) for (const noted of [false, true]) test(`${how}: a session that was resumed after a crash and overtaken by another device's Start: nothing locks, its time is offered${noted ? ' once, also when the page noted it just before the Stop' : ''}`, async ({ context, browser }) => {
  test.setTimeout(120_000);
  const d = await device(context, `resumed_${how}_${noted}`), { page } = d; await cut(d, how);
  await act(page, ...start('Next'));
  // Really closed before the time passes: an open page would note the session at the new time, and then nothing is asked.
  await page.goto(lab.url + 'style.css'); await page.evaluate(ms => localStorage.setItem('__now', String(Date.now() + ms)), 5 * MIN); await reload(d); await act(page, async () => { await handleRecovery(false); });
  expect((await waiting(page)).stored).toEqual(['start-timer', 'recovery']);
  await peer(browser, d, [[1, () => { _startTimer('PC work'); }], [5, stop]]); await advance(page, 10); if (noted) await act(page, () => observeOrdinaryProvisional()); await act(page, stop); await advance(page, 5);
  await checkNow(page); await free(page); await back(d); await free(page); await checkNow(page);
  await sent(page); expect(await serverSince(d.world, d.uid)).toEqual([['PC work', 6, 11]]);
  // The page notes a running session now and then; just before the Stop, its Resume has the same time as the Stop (review of round 5).
  await expect.poll(() => offered(page), { timeout: 20_000 }).toEqual([['Next', 0, 6], ['Next', 11, 15]]);
  await act(page, ...start('Later')); await advance(page, 10); await act(page, stop); expect(await serverSince(d.world, d.uid)).toContainEqual(['Later', 20, 30]);
});

// The order behind an unsteady case above (hosted run 51901547427, attempt 2), forced. The page notes the running session also while it closes. Noted
// at the very last moment: the app was not closed for long, so nothing is asked, and "No" has nothing to answer. Noted earlier: it asks, and asks
// again when the app is closed before an answer. Either way the session goes on with its true start and no time is lost.
for (const how of ['full', 'offline']) for (const last of [true, false]) test(`${how}: a session that waits, ${last ? 'noted just before the app closed: nothing is asked' : 'and the app was closed for a while: it asks until it is answered'}, and it goes on with its true start`, async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, `asked_${how}_${last}`), { page } = d, question = page.locator('#recovery-overlay'); await cut(d, how); await act(page, ...start('Next'));
  if (last) { await advance(page, 5); await act(page, () => observeOrdinaryProvisional()); await reload(d); await expect(question).toBeHidden(); }
  else {
    await page.goto(lab.url + 'style.css'); await advance(page, 5); await reload(d); await expect(question).toBeVisible(); await page.waitForTimeout(2_500);
    await reload(d); await expect(question).toBeVisible(); await question.getByRole('button', { name: /No, it was accidental/ }).click(); await expect(question).toBeHidden(); await settle(page);
  }
  expect((await waiting(page)).stored).toEqual(last ? ['start-timer'] : ['start-timer', 'recovery']);
  if (last) { await act(page, async () => { await handleRecovery(false); }); expect((await waiting(page)).stored).toEqual(['start-timer']); }
  expect(await page.evaluate(() => shownTimer().running)).toBe(true); await advance(page, 5); await act(page, stop); await back(d); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([['Next', 0, 10]]); expect(await offered(page)).toEqual([]); expect(d.errors).toEqual([]);
});

// Review of round 4, should-fix: "Keep server version" was offered offline on an end or log by hand that was never sent. It could never be
// completed (the time in it is on no server), so the device took nothing any more, and what was pressed after it stayed behind it.
for (const name of ['Away', 'Focus', 'session after a log by hand']) test(`offline: "Keep server version" is not offered for ${name === 'Away' || name === 'Focus' ? `the end of ${name}` : 'a log by hand'} that can still be sent, and everything pressed after it arrives`, async ({ context }) => {
  test.setTimeout(90_000);
  const state = ENDS[name], d = await device(context, `keep_${Object.keys(ENDS).indexOf(name)}`), { page } = d;
  await act(page, ...start('Work')); await advance(page, 10); if (state.begin) await act(page, state.begin); await sent(page); await advance(page, 5); await cut(d, 'offline');
  await advance(page, 5); await act(page, state.end[0]); const only = await waiting(page);
  const refused = async () => {
    await checkNow(page);
    // Of nothing the person did, wherever it stands in line. The button asks about the first one; that can be an automatic refresh of the page.
    const [first, eligible] = await page.evaluate(() => { const queue = accountingCoordinator().snapshot().queue;
      return [queue[0].input.name, queue.filter(op => op.input.name !== 'hydrate-accounting' && accountingKeepServerEligible(op)).map(op => op.input.name)]; });
    expect(eligible).toEqual([]);
    if (first !== 'hydrate-accounting') {
      expect(await page.evaluate(() => accountingKeepServerOffered())).toBe(false);
      await expect(page.locator('#time-ack-status').getByRole('button', { name: /server version/i })).toHaveCount(0);
    }
    // Pressed all the same: nothing that waits changes, and below everything arrives.
    const before = await waiting(page); await page.evaluate(() => timeAckUserAction('keep-server')); await settle(page); expect(await waiting(page)).toEqual(before);
  };
  await refused(); expect(only.stored).toHaveLength(1);
  if (state.end[1]) await act(page, state.end[1]);
  await advance(page, 5); await act(page, ...start('Next')); await advance(page, 10); await act(page, stop); await refused();
  await advance(page, 5); await back(d); await sent(page);
  expect(await serverSince(d.world, d.uid)).toEqual([...state.rest(20), ['Next', 25, 35]]);
});

// Where that button was pressed with an earlier build, the log stays undecided. A Stop behind it is kept readable, with its own times, instead of locking the device.
test('a log by hand whose "Keep server version" was pressed with the fourth round\'s build does not lock the Stop behind it', async ({ context }) => {
  test.setTimeout(90_000);
  const d = await device(context, 'undecided', 'f4779a46'), { page } = d;
  await act(page, ...start('Work')); await sent(page); await advance(page, 15); await cut(d, 'offline'); await act(page, ENDS['session after a log by hand'].end[0]);
  await advance(page, 5); await act(page, stop); await act(page, () => timeAckUserAction('keep-server')); expect(await locked(page)).not.toBeNull();
  lab.build = null; await reload(d); await free(page); await back(d); await free(page);
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.map(item => [item.input.name, item.phase]))).toEqual([['retro-log', 'cancelling'], ['stop-and-log', 'captured']]);
  expect(await page.evaluate(T0 => { const view = ordinaryProvisionalState(); return [view.conflict, view.pendingEntries.map(entry => [entry.activity, (entry.tsStart - T0) / 60_000, (entry.ts - T0) / 60_000])]; }, T0)).toEqual([true, [['Work', 0, 20]]]);
});
