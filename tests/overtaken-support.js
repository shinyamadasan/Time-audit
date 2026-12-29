// The two devices of the TASK-128 tests: a phone that cannot send (`cut`), and another device of the same account (`peer`).
import { expect } from '@playwright/test';
import { MIN, T0, checkNow, fillTo, serverSince, settle, shortEntries, startHarness, whenFree } from './full-storage-support.js';

export let lab;
export const openLab = async () => { lab = await startHarness(); };

export const act = async (page, action, arg) => { const result = await page.evaluate(action, arg); await settle(page); return result; };
export async function device(context, uid, build = null) {
  const who = { uid }, world = await lab.world(uid, shortEntries(12)), page = await context.newPage(), errors = [], held = [];
  page.on('dialog', dialog => dialog.accept().catch(() => {})); page.on('pageerror', error => errors.push(error.message));
  await lab.prepare(context, world, who);
  const base = new URL(lab.emulator.base).port;
  // `silent`: the connection stands, so the app thinks it is online, but no request is ever answered.
  await context.route(url => url.port === base, async route => { if (who.silent) held.push(route); else await route.fallback(); });
  who.free = async () => { who.silent = false; for (const route of held.splice(0)) await route.abort().catch(() => {}); };
  lab.build = build; await lab.open(page, who); await settle(page);
  return { who, world, page, uid, how: 'online', errors };
}
export const reload = async d => { await lab.open(d.page, d.who, { ready: d.how !== 'offline' }); await settle(d.page); };
export async function cut(d, how) {
  d.how = how;
  if (how === 'full') return fillTo(d.page, 30_000);
  // The app gives up on a request after 60 s, and leaving Focus is shown only after two or three of those. Here that is 3 s each.
  if (how === 'silent') { d.who.silent = true; return d.page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (run, ms, ...rest) => real(run, ms === 60_000 ? 3_000 : ms, ...rest); }); }
  d.who.offline = true; await d.page.evaluate(() => firebase.database().goOffline());
  await expect.poll(() => d.page.evaluate(() => _timeAckOnline.online)).toBe(false);
}
export async function back(d, { reloads = true } = {}) {
  d.how = 'online'; d.who.offline = false; await d.who.free(); await d.page.evaluate(() => localStorage.removeItem('zz-filler'));
  if (reloads) await reload(d); else await d.page.evaluate(() => firebase.database().goOnline()); await checkNow(d.page);
}
export const sent = page => expect.poll(() => page.evaluate(() => accountingHasPending()), { timeout: 20_000 }).toBe(false);
/** Another device of the same account does `actions` ([minute, press]), then closes. */
export async function peer(browser, d, actions) {
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix' }), at = T0 + actions[0][0] * MIN;
  await lab.prepare(other, d.world, { uid: d.uid });
  await other.addInitScript(at => { if (location.protocol === 'http:' && localStorage.getItem('ta3-device-id') === 'proof-device') { localStorage.setItem('ta3-device-id', 'second-device'); localStorage.setItem('__now', String(at)); } }, at);
  const page = await other.newPage(); page.on('dialog', dialog => dialog.accept().catch(() => {}));
  const build = lab.build; lab.build = null; await lab.open(page, { uid: d.uid }); await settle(page); lab.build = build;
  for (const [minute, press] of actions) { await page.evaluate(at => localStorage.setItem('__now', String(at)), T0 + minute * MIN); await whenFree(page, press); await sent(page); }
  await other.close();
  if (d.how === 'online') await settle(d.page);
}
export const to = (page, minute) => page.evaluate(at => localStorage.setItem('__now', String(at)), T0 + minute * MIN);
/** The app is closed while the time passes; an open page would note the running session at the new time. */
export const closedUntil = async (page, minute) => { await page.goto(lab.url + 'style.css'); await to(page, minute); };
export const running = page => page.evaluate(() => { // the way-back build has no shownTimer(), the live one no accountingWaitingBefore()
  if (typeof shownTimer === 'function') return shownTimer().running;
  const view = ordinaryProvisionalState() || (typeof accountingWaitingBefore === 'function' ? accountingWaitingBefore() : null); return view ? !!view.frame.running && !view.conflict : running;
});
export const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
export const start = async (page, task) => {
  await button(page, /^Start timer$/).click();
  await page.locator('#hero-task-input').fill(task); await page.locator('#hero-task-input').press('Enter');
  await expect.poll(() => running(page), { timeout: 7_000 }).toBe(true); await settle(page);
};
/** The app asks about a session that ran while it was closed: "No, it was accidental" keeps it running. */
export const keepOn = async page => { const no = page.getByRole('button', { name: /No, it was accidental/ }); if (await no.isVisible()) { await no.click(); await settle(page); } };
export const stop = async page => { await keepOn(page); await button(page, /^Stop$/).click(); await expect.poll(() => running(page), { timeout: 7_000 }).toBe(false); await settle(page); };
export const review = page => page.locator('#accounting-review');
/** What the list "to review" offers to log: [activity, start minute, end minute]. */
export const offered = page => page.evaluate(T0 => accountingReviewItems().filter(item => item.loggable)
  .flatMap(item => item.gaps.map((gap, i) => [item.names?.[i] || item.activity, ...gap.map(at => Math.round((at - T0) / 60_000))])), T0);
export const timer = async d => { const now = await d.world.read(`rooms/uid_${d.uid}/timer`); return now.running ? [now.lastTask, (now.taskStartTime - T0) / MIN, now.ownerDeviceId] : null; };
export const log = async page => { await keepOn(page); await review(page).getByRole('button', { name: 'Log this time' }).first().click(); await review(page).getByRole('button', { name: 'Confirm log' }).click(); await settle(page); };
export const none = d => { expect(d.errors).toEqual([]); };
/** The device takes new time: a session from `minute` for 10 minutes, once on the server, also after a reload. */
export async function takesNew(d, minute, name = 'Later') {
  await to(d.page, minute); await start(d.page, name); await to(d.page, minute + 10); await stop(d.page); await reload(d); await checkNow(d.page); await sent(d.page);
  expect((await serverSince(d.world, d.uid)).filter(entry => entry[0] === name)).toEqual([[name, minute, minute + 10]]);
  expect(await d.page.evaluate(() => window._accountingLegacyLoadError || null)).toBeNull();
}
/** The phone: Work from 0, cut at 15, Stop at 20, Next from 25. */
export async function phone(context, uid, how, { reloads = true, build = null } = {}) {
  const d = await device(context, uid, build), { page } = d;
  await start(page, 'Work'); await sent(page); await to(page, 15); await cut(d, how); if (reloads) await reload(d);
  await to(page, 20); await stop(page); if (reloads) await reload(d);
  await to(page, 25); await start(page, 'Next'); if (reloads) await reload(d);
  return d;
}
export const stopHere = () => { stopAndLog(); };
