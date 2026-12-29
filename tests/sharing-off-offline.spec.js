// TASK-124 together with TASK-121: sharing OFF sends no day, also when it was pressed without a network in the app opened from its stored files; and the first
// opening after the update takes every file from the new release, never a mix. Real sw.js, real files of both builds, real rules, made-up people (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as L from './offline-lab.mjs';

const BEFORE = '8043407956036c2bd9ee38e580ed0bcf6e320a4d'; // the release before this one: opens offline, and OFF still sends the day
const SECRET = 'Secret walk';
const CHANGED = ['storage.js', 'household-my-day-model.js', 'household-my-day.js', 'partner-view-model.js', 'partner-view.css', 'shared-accountability-model.js'];
let lab, d, world;
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.afterEach(async () => { await d?.close(); d = null; });

const anna = sharing => { const a = L.account('anna', 'Anna work'), ts = Date.now() - 60000, at = Date.now() - 3600000; // a moment ago, so that it is of today
  a.settings = { ...a.settings, partnerShareDailyTasks: sharing, _savedAt: at };
  a.entries[`e_${ts}`] = { ...Object.values(a.entries)[0], id: ts, activity: SECRET, date: new Date(ts - 7 * 3600000).toISOString().slice(0, 10), tsStart: ts - 60000, ts, updatedAt: ts, blockIntervalMin: 1 };
  return a; };
async function begin(build, sharing) {
  Object.assign(lab.state, { build, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on');
  world = await lab.world({ anna: anna(sharing), ben: L.account('ben', 'Ben work', 5) });
  await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
  d = await L.device(lab, 'anna');
}
const record = () => world.read('uid_anna/shared');
const holdsDay = shared => !!(shared?.partnerView?.today || shared?.today?.priorities || shared?.planUpdate || JSON.stringify(shared || {}).includes(SECRET));
const becomes = day => expect.poll(async () => { const shared = await record(); return !!shared?.publisher && holdsDay(shared) === day; }, { timeout: 30000 }).toBe(true);
const visit = async () => { const { page, error } = await d.open({ count: 13 }); expect(error).toBeNull(); expect(await L.stored(page)).toBe(true); return page; };
const fromStoredFiles = async () => { const { page, error } = await d.open({ count: 13 }); expect(error).toBeNull(); expect(await page.evaluate(() => document.documentElement.dataset.appFiles)).toBe('stored'); return page; };
const pressOff = async page => { await page.evaluate(() => showView('settings')); const tick = page.locator('#partner-share-daily-tasks'); await expect(tick).toBeChecked(); await tick.uncheck(); await L.sleep(1500); };

for (const way of ['the connection comes back while the app is open', 'the app is closed and opened again with a connection'])
  test(`OFF pressed without a network in the app opened from its stored files, ${way}: the day goes from the record`, async () => {
    await begin(null, true); await (await visit()).close(); await becomes(true);
    await d.net('offline'); let page = await fromStoredFiles(); await pressOff(page);
    await expect(page.locator('#partner-sees-note')).toHaveText(/not online yet|Checking/); // it does not say that it is done
    await page.close(); expect(holdsDay(await record()), 'nothing can have arrived yet').toBe(true);
    if (way.startsWith('the connection')) { page = await fromStoredFiles(); await d.net('on'); } // the choice also survived the closing
    else { await d.net('on'); page = await visit(); }
    await becomes(false); await expect.poll(() => world.read('rooms/uid_anna/settings/partnerShareDailyTasks'), { timeout: 10000 }).toBe(false); // sent just after the record
    // The day goes at once; the total comes when this device has her entries from the server (TASK-141).
    await expect.poll(async () => { const { partnerView = {} } = await record(); return [Object.keys(partnerView), Object.keys(partnerView.soFar || {}).sort()]; }, { timeout: 30000 }).toEqual([['soFar'], ['deepMin', 'wasteMin']]);
    await page.evaluate(() => showView('settings')); await expect(page.locator('#partner-sees')).not.toContainText('All your tasks today');
    expect(d.errors).toEqual([]);
  });

for (const chosen of ['long ago', 'without a network, in the release before'])
  test(`from the release before, OFF chosen ${chosen}: offline its own files open, then the first opening online is wholly this release and cleans the record`, async () => {
    await begin(BEFORE, chosen !== 'long ago'); await (await visit()).close(); await becomes(true); // the release before sends the day also with OFF
    await d.net('offline'); lab.state.build = null; // this release is out, the device does not know
    const before = await fromStoredFiles(), old = await before.evaluate(() => [document.querySelector('meta[name="pdb-release"]').content, typeof SharedAccountabilityModel.sharedPayloadWithoutDay, typeof sharesDay]);
    expect(old).toEqual(['20261227-offline-overtaken', 'undefined', 'undefined']); // all of the release before
    if (chosen !== 'long ago') await pressOff(before);
    await before.close(); await d.net('on'); const page = await visit(); await page.waitForLoadState('load'); // its module scripts run just before that
    const token = await page.evaluate(() => document.querySelector('meta[name="pdb-release"]').content);
    expect(token).not.toBe(old[0]); expect(await page.evaluate(() => [document.documentElement.dataset.appFiles || null, typeof SharedAccountabilityModel.sharedPayloadWithoutDay, typeof sharesDay])).toEqual([null, 'function', 'function']);
    await becomes(false);
    // The stored set is wholly this release too: one set, its page and every file byte for byte those of the server.
    await expect.poll(() => L.stored(page, token, 1000), { timeout: 20000 }).toBe(true);
    const set = await page.evaluate(async () => { const [name] = (await caches.keys()).filter(key => key.startsWith('chrona-app-files-')), cache = await caches.open(name), out = {};
      for (const request of await cache.keys()) if (request.url.startsWith(location.origin) && /\.(js|css)(\?|$)/.test(request.url)) out[new URL(request.url).pathname.split('/app/')[1] + new URL(request.url).search] = await (await cache.match(request)).text(); return out; });
    expect(Object.keys(set).length).toBeGreaterThan(60); expect(Object.keys(set).filter(url => url.includes(old[0]))).toEqual([]);
    for (const [url, text] of Object.entries(set)) expect(text === readFileSync(path.join(L.APP, url.split('?')[0]), 'utf8'), url).toBe(true);
    for (const file of CHANGED) expect(Object.keys(set)).toContain(`${file}?v=${token}`);
    await page.close(); await d.net('offline'); const again = await fromStoredFiles(); expect(await again.evaluate(() => typeof sharesDay)).toBe('function');
    expect(d.errors).toEqual([]);
  });
