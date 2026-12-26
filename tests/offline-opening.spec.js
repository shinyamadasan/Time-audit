// TASK-121: the app opens without a network, also long after the last visit; online the newest version always opens; one complete set, never a mix.
// Real sw.js, real app files, header max-age=600, real Firebase SDK and database emulator (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { computeClosure } from '../scripts/runtime-mirror.mjs';
import * as L from './offline-lab.mjs';

let lab, d, world;
test.describe.configure({ timeout: 150000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.beforeEach(async () => { Object.assign(lab.state, { age: 0, change: null, fail: null, fontHangs: false }); lab.gate.set('on');
  world = await lab.world({ anna: L.account('anna', 'Anna work'), ben: L.account('ben', 'Ben work', 5) }); });
test.afterEach(async () => { await d?.close(); d = null; });

/** One complete online visit; the tab is closed when the app files are stored. */
async function visit(text) { const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.stored(page, text), 'the app files are stored').toBe(true); return page; }

test('opens with no network 11 minutes, 1 hour and 1 day after the last visit, and after a browser restart, with entries and the running timer', async () => {
  lab.state.age = 660; d = await L.device(lab, 'anna'); // Age 660: every file is 11 minutes old as soon as it arrives
  const first = await d.open({ count: 12 }); await first.page.evaluate(() => _startTimer('Long walk')); await L.settle(first.page); await L.sleep(4500); await first.page.close();
  for (const age of [660, 3600, 86400]) {
    if (age !== 660) { lab.state.age = age; await d.net('on'); const again = await d.open({ count: 12 }); expect(again.error).toBeNull(); await L.sleep(4500); await again.page.close(); }
    await d.net('offline');
    if (age === 86400) { await d.context.close(); await d.start(); await d.net('offline'); }
    const { page, error, ms } = await d.open({ count: 12 });
    expect(error, `${age} s after the last visit`).toBeNull(); expect(ms).toBeLessThan(3000 * (process.env.CI ? 3 : 1));
    expect(await page.evaluate(() => [running, currentTask])).toEqual([true, 'Long walk']); await page.close();
  }
  expect(d.errors).toEqual([]);
});

test('opens on a network that never answers', async () => {
  lab.state.age = 86400; d = await L.device(lab, 'anna'); await (await visit()).close(); await d.net('hang');
  const { error, commit, ms } = await d.open({ count: 12, timeout: 60000 });
  expect(error).toBeNull(); expect(commit).toBeGreaterThan(3500); expect(commit).toBeLessThan(6000);
  expect(ms).toBeLessThan(42000); // 30 s of it is Firebase asking about the sign-in; measured 35 to 36 s, the rest is room for a busy computer
});

test('online: a release shows at the first opening, also within 10 minutes and in a tab that was already open; only app files are stored', async () => {
  d = await L.device(lab, 'anna'); const old = await visit(); // no age: the browser may still use its copy of the page for 10 minutes
  const { names, files } = await L.sets(old); expect(names).toHaveLength(1);
  const local = files.filter(url => url.startsWith(lab.url)).map(url => url.slice(lab.url.length).replace(/\?.*/, '')).sort();
  const closure = computeClosure({ rootDir: L.APP }).files.filter(file => !['sw.js', 'index.html', 'personal-day-boundary-diagnostics.js'].includes(file));
  expect(local.filter(file => file && file !== '__app-files-set' && !file.endsWith('.woff2'))).toEqual(closure.filter(file => /\.(js|css)$/.test(file)));
  expect(files.filter(url => !url.startsWith(lab.url)).map(url => new URL(url).pathname).sort()).toEqual(['/fonts.css', '/sdk/firebase-app-compat.js', '/sdk/firebase-auth-compat.js', '/sdk/firebase-database-compat.js']);
  const text = await old.evaluate(async name => { let all = ''; const cache = await caches.open(name); for (const request of await cache.keys()) all += await (await cache.match(request)).text(); return all; }, names[0]);
  expect(text).not.toContain('Anna work'); expect(text).not.toContain('anna@example.invalid');
  expect(await old.evaluate(() => Object.keys(localStorage).filter(key => /app-files|offline-open/.test(key)))).toEqual([]);

  lab.state.change = L.release('second');
  const next = await d.open({ count: 12 }); expect((await L.running(next.page)).page).toBe('second');
  await old.reload(); await L.usable(old, 12); expect(await L.running(old)).toMatchObject({ page: 'second', files: { 'storage.js': 'second', 'plan-authority.js': 'second' } });
  expect(await L.stored(next.page, 'content="second"')).toBe(true); expect((await L.sets(next.page)).names).toHaveLength(1);
});

test('an online start asks for the same files as before', async () => {
  lab.state.age = 0; d = await L.device(lab, 'anna'); const page = await visit(); await L.sleep(500);
  lab.state.log.length = 0; await page.reload(); await L.usable(page, 12); await L.sleep(4500);
  expect([...new Set(lab.state.log.map(([url]) => url.replace(/\?.*/, '')))].sort()).toEqual(['/app/', '/app/sw.js']); // exactly what 6ae42cb asks for on a reload
  expect(lab.state.log.length).toBeLessThanOrEqual(3); // the page once, sw.js once or twice, as in 6ae42cb
});

test('a download of a new release that is cut in the middle never opens: offline and online the last complete set stays whole', async () => {
  d = await L.device(lab, 'anna'); await (await visit()).close();
  lab.state.change = L.release('second'); lab.state.fail = file => (file === 'plan-authority.js' ? 'break' : null);
  const cut = await d.open(); await L.sleep(6000); expect((await L.running(cut.page)).page).toBe('second'); await cut.page.close();
  for (const mode of ['offline', 'hang']) { await d.net(mode); const { page, error } = await d.open({ count: 12, timeout: 60000 }); expect(error, mode).toBeNull(); expect(await L.running(page)).toEqual({ page: 'first', files: {} }); await page.close(); }
  lab.state.fail = null; await d.net('on'); const whole = await d.open({ count: 12 });
  await expect.poll(() => L.running(whole.page), { timeout: 15000 }).toEqual({ page: 'second', files: { 'storage.js': 'second', 'life-feed-model.js': 'second', 'plan-authority.js': 'second' } });
});

test('two tabs with different versions, and a release while the files are being stored: one whole set, the newer one', async () => {
  d = await L.device(lab, 'anna'); const first = await d.open({ count: 12 }); // stores 3 s after its start ...
  lab.state.change = L.release('second'); const second = await d.open({ count: 12 }); // ... but by then this tab has the next release
  expect(await L.stored(second.page, 'content="second"')).toBe(true); await L.sleep(4000);
  expect((await L.sets(first.page)).names).toHaveLength(1); await first.page.close(); await second.page.close(); await d.net('offline');
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull();
  expect(await L.running(page)).toEqual({ page: 'second', files: { 'storage.js': 'second', 'life-feed-model.js': 'second', 'plan-authority.js': 'second' } });
});

test('a page opened from the stored set takes no file from a newer release, and stores nothing', async () => {
  d = await L.device(lab, 'anna'); await (await visit()).close(); lab.state.change = L.release('second');
  lab.state.fail = file => (file === 'index.html' ? 'slow' : null); // only the page itself is slow: every other file would answer at once, with the next release
  const slow = await d.open({ count: 12 }); expect(slow.error).toBeNull(); expect(slow.commit).toBeGreaterThan(3500); expect(await L.running(slow.page)).toEqual({ page: 'first', files: {} });
  await L.sleep(5000); expect(await L.stored(slow.page, 'content="second"', 1000)).toBe(false);
  // The slow answer did come. The next opening waits longer for it, so a slow line does not stay on an old version.
  const next = await d.open({ count: 12 }); expect((await L.running(next.page)).page).toBe('second');
});

for (const way of ['while it loads', 'asked for by a second tab', 'with two tabs loading']) test(`a new sw.js wants to take over (${way}): a page opened from the stored set still gets every file from that set`, async () => {
  lab.state.age = 660; d = await L.device(lab, 'anna'); await (await visit()).close(); const second = L.release('second'), byTab = way === 'asked for by a second tab';
  const helper = await d.page(); if (byTab) { await helper.goto(lab.url); await L.usable(helper, 12); } else await d.context.addInitScript(() => { navigator.serviceWorker?.getRegistration().then(reg => reg?.update()).catch(() => {}); });
  // The page does not come, everything else does, with the next release. Slowed 6 times, about a slow phone, loading takes 4 s.
  lab.state.fail = file => (file === 'index.html' ? 503 : null); lab.state.change = (file, text) => (file === 'sw.js' ? `${text}\n// the next release\n` : second(file, text)); lab.state.log.length = 0;
  const pages = []; for (let i = 0; i < (way === 'with two tabs loading' ? 2 : 1); i++) { pages.push(await d.page()); await (await d.context.newCDPSession(pages[i])).send('Emulation.setCPUThrottlingRate', { rate: 6 }); }
  await Promise.all(pages.map(page => page.goto(lab.url, { waitUntil: 'commit' }))); if (byTab) await helper.evaluate(() => navigator.serviceWorker.getRegistration().then(reg => reg.update()).then(() => true));
  for (const page of pages) { await L.usable(page, 12, 60000); await page.waitForFunction(() => performance.getEntriesByType('navigation')[0].loadEventEnd > 0); expect(await L.running(page)).toEqual({ page: 'first', files: {} });
    // The page itself says where each file came from. The server's list is no measure: a visit that was just closed can still be asking.
    const own = await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => entry.name.startsWith(location.origin + '/') && ['script', 'link', 'css', 'other'].includes(entry.initiatorType)).map(entry => [entry.name, entry.deliveryType]));
    expect(own.length).toBeGreaterThan(100); expect(own.filter(([, from]) => from !== 'cache-storage'), 'files not from the set').toEqual([]); }
  expect(lab.state.log.some(([url, status]) => url === '/app/sw.js' && status === 200), 'the next sw.js did arrive').toBe(true);
  // When it takes over is not asked here: a debugger on the worker, as Playwright has, can keep the browser waiting (DECISIONS #83). offline-opening.test.js checks that the old worker's work ends.
});

test('a set stored with one old file, while a release was still spreading, repairs itself at the next complete online start; there is a whole set at every moment', async () => {
  d = await L.device(lab, 'anna'); await (await visit()).close();
  const second = L.release('second'); lab.state.change = (file, text) => (file === 'storage.js' ? text : second(file, text)); // the new page, one versioned file still old
  const lag = await visit('content="second"'); expect((await L.running(lag)).files['storage.js']).toBeUndefined(); await lag.close();
  lab.state.change = second; lab.state.age = 660; const session = await d.context.newCDPSession(await d.page()); await session.send('Network.clearBrowserCache'); // the browser's copy is replaced, as after 10 minutes
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect((await L.running(page)).files['storage.js']).toBe('second');
  const seen = await page.evaluate(async () => { const states = new Set(), from = performance.now(); let first = null;
    while (performance.now() - from < 20000) { const whole = [];
      for (const name of (await caches.keys()).filter(key => key.startsWith('chrona-app-files-'))) { const info = await (await caches.match(new URL('__app-files-set', location.href), { cacheName: name }))?.json(); if (!info) continue;
        const kept = new Set((await (await caches.open(name)).keys()).map(request => request.url)); if (info.urls.every(url => kept.has(url)) && kept.has(location.href)) whole.push(name); }
      states.add(whole.length ? 'whole set' : 'none'); first ||= whole[0]; if (whole.length === 1 && whole[0] !== first) break; await new Promise(done => setTimeout(done, 15)); }
    return [...states]; });
  expect(seen).toEqual(['whole set']); await page.close(); await d.net('offline'); const again = await d.open({ count: 12 }); expect(again.error).toBeNull();
  expect(await L.running(again.page)).toEqual({ page: 'second', files: { 'storage.js': 'second', 'life-feed-model.js': 'second', 'plan-authority.js': 'second' } });
});

test('a server fault opens the stored set; a missing set changes nothing', async () => {
  d = await L.device(lab, 'anna'); await (await visit()).close(); lab.state.fail = file => (file === 'index.html' ? 503 : null);
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.running(page)).toEqual({ page: 'first', files: {} });
  await page.evaluate(async () => { for (const name of await caches.keys()) await caches.delete(name); });
  const without = await d.open(); await expect(without.page.locator('h1')).toHaveText('made-up fault');
});

test('time: start online, close, stop and start offline, close, open offline, go online, stop: every session once, exact', async () => {
  test.slow(); lab.state.age = 660; d = await L.device(lab, 'anna'); let page = await visit(); const at = {};
  const press = async (key, act, offline) => { at[key] = await page.evaluate(() => Date.now()); await page.evaluate(act); await L.settle(page, offline); };
  const later = minutes => page.evaluate(ms => localStorage.setItem('__off', String((Number(localStorage.getItem('__off')) || 0) + ms)), minutes * 60000);
  const reopen = async mode => { await page.close(); await d.net(mode); const opened = await d.open({ count: null }); expect(opened.error).toBeNull(); page = opened.page; await L.usable(page); await L.settle(page, mode !== 'on'); };
  await later(-120); await page.reload(); await L.usable(page, 12); await L.settle(page);
  await press('startA', () => _startTimer('Session A')); await reopen('offline'); await later(20); await press('stopA', () => stopAndLog(), true);
  await later(5); await press('startB', () => _startTimer('Session B'), true); await reopen('offline');
  expect(await page.evaluate(() => accountingCoordinator().snapshot().queue.map(item => item.input.name))).toEqual(['stop-and-log', 'start-timer']); // both presses wait on the device, as before this task
  await later(10); await reopen('on'); await press('stopB', () => stopAndLog());
  const logged = async name => Object.values(await world.read(`rooms/${L.room('anna')}/entries`)).filter(entry => entry.activity === name);
  for (const name of ['A', 'B']) { await expect.poll(async () => (await logged(`Session ${name}`)).length, { timeout: 30000 }).toBe(1); const [entry] = await logged(`Session ${name}`);
    expect(Math.abs(entry.tsStart - at[`start${name}`])).toBeLessThanOrEqual(1000); expect(Math.abs(entry.ts - at[`stop${name}`])).toBeLessThanOrEqual(1000); }
});

test('two accounts on one device: offline shows only the signed-in one; signed out shows the sign-in screen with an honest line', async () => {
  d = await L.device(lab, 'anna'); let page = await visit(); await page.evaluate(() => firebase.auth().signOut()); await expect(page.locator('#signin-overlay')).toBeVisible();
  await expect(page.locator('#signin-offline')).toBeHidden(); // online it does not claim anything
  await L.signIn(page, 'ben'); await L.usable(page, 5); await L.sleep(1000); await page.close(); await d.net('offline');
  let opened = await d.open({ count: 5 }); expect(opened.error).toBeNull(); page = opened.page;
  expect(await page.evaluate(() => [roomCode, entries.some(entry => entry.activity.startsWith('Anna')), document.documentElement.outerHTML.includes('Anna work')])).toEqual(['uid_ben', false, false]);
  await page.evaluate(() => firebase.auth().signOut()); await expect(page.locator('#signin-overlay')).toBeVisible(); await page.close();
  opened = await d.open(); expect(opened.error).toBeNull(); page = opened.page; await expect(page.locator('#signin-overlay')).toBeVisible();
  await expect(page.locator('#signin-offline')).toHaveText('No internet connection. You need one to sign in.');
  expect(await page.evaluate(() => [entries.length, /Anna work|Ben work/.test(document.documentElement.outerHTML)])).toEqual([0, false]);
  await d.net('on'); await expect(page.locator('#signin-offline')).toBeHidden(); // back online the line goes away
});

test('from the live worker and page (6ae42cb) to this one and back: the effect is gone, nothing of the person is touched', async () => {
  const { execFileSync } = await import('node:child_process'); const git = file => execFileSync('git', ['show', `6ae42cb:${file}`], { cwd: L.APP, encoding: 'utf8', maxBuffer: 1 << 26 });
  const liveIndex = git('index.html'), liveWorker = git('sw.js');
  const live = (file, text) => { if (file === 'sw.js') return liveWorker; if (file !== 'index.html') return text;
    const cdn = /src="(http:\/\/127\.0\.0\.1:\d+)\/sdk\//.exec(text)[1], boot = /firebase-auth-compat\.js"><\/script>(<script>[\s\S]*?<\/script>)/.exec(text)[1];
    return liveIndex.replace(/https:\/\/fonts\.googleapis\.com\/css2[^"]*/, `${cdn}/fonts.css`).replace(/(firebase-auth-compat\.js"><\/script>)/, all => all + boot).split('https://www.gstatic.com/firebasejs/10.12.2/').join(`${cdn}/sdk/`); };
  lab.state.age = 660; lab.state.change = live; d = await L.device(lab, 'anna'); const open = (await d.open({ count: 12 })).page; await L.sleep(4500); expect((await L.sets(open)).names).toEqual([]);
  // The release: the first visit gets it, the tab that is open keeps working, and one visit is enough to open offline.
  lab.state.change = null; await (await visit()).close(); expect(await open.evaluate(() => [entries.length, !!navigator.serviceWorker.controller])).toEqual([12, true]); await open.close();
  await d.net('offline'); let next = await d.open({ count: 12 }); expect(next.error).toBeNull(); await next.page.close();
  // Rollback to 6ae42cb.
  await d.net('on'); next = await L.newWorker(d, live); expect(next.error).toBeNull();
  await L.sleep(1500); await next.page.reload(); await L.usable(next.page, 12); expect(await next.page.evaluate(() => 'appFiles' in document.documentElement.dataset)).toBe(false); await next.page.close();
  await d.net('offline'); expect((await d.open({ count: 12, timeout: 8000 })).error).not.toBeNull(); // as before the release: it does not open
});

test('the off switch: one changed constant in sw.js deletes the set and gives back the old behaviour; a worker that is broken is replaced', async () => {
  test.setTimeout(240000);
  lab.state.age = 660; d = await L.device(lab, 'anna'); await (await visit()).close();
  const off = text => { const changed = text.replace('const OFFLINE_OPENING = true;', 'const OFFLINE_OPENING = false;'); expect(changed).not.toBe(text); return changed; };
  // First a worker that never answers a page, the worst fault: the safety belt opens the page from the network after 30 s, and then the browser takes the next sw.js.
  await (await L.newWorker(d, (file, text) => (file === 'sw.js' ? text.replace('async function openApp(event) {', 'async function openApp(event) {\n  await new Promise(() => {});') : text))).page.close();
  const stuck = await L.newWorker(d, (file, text) => (file === 'sw.js' ? off(text) : text)); expect(stuck.first.error).toBeNull(); expect(stuck.first.commit).toBeGreaterThan(25000); await stuck.page.close();
  const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); await expect.poll(async () => (await L.sets(page)).names).toEqual([]);
  await L.sleep(4500); expect((await L.sets(page)).names).toEqual([]); await page.close();
  await d.net('offline'); expect((await d.open({ count: 12, timeout: 8000 })).error).not.toBeNull();
});

test('no room for the app files: nothing half is left, the last set stays, and the app works', async () => {
  d = await L.device(lab, 'anna'); await (await visit()).close(); const full = (file, text) => (file === 'sw.js' ? `const __put = Cache.prototype.put; Cache.prototype.put = function (key, value) { return String(key.url || key).includes('storage.js') ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : __put.call(this, key, value); };\n${text}` : text);
  await (await L.newWorker(d, full)).page.close(); lab.state.change = (file, text) => (file === 'sw.js' ? full(file, text) : L.release('second')(file, text)); // the device is full, then a release comes
  const opened = await d.open({ count: 12 }); expect((await L.running(opened.page)).page).toBe('second');
  await L.sleep(9000); await expect.poll(async () => (await L.sets(opened.page)).names.length, { timeout: 20000 }).toBe(1); await opened.page.close();
  await d.net('offline'); const { page, error } = await d.open({ count: 12 }); expect(error).toBeNull(); expect(await L.running(page)).toEqual({ page: 'first', files: {} });
});

test('the font sheet does not hold up the page', async () => {
  d = await L.device(lab, 'anna'); lab.state.fontHangs = true; await d.context.clearCookies(); lab.state.age = 90000; // older than the day a font sheet may be kept
  const session = await d.context.newCDPSession(await d.page()); await session.send('Network.clearBrowserCache');
  const { page, error, ms } = await d.open({ count: 12, timeout: 20000 }); expect(error).toBeNull(); expect(ms).toBeLessThan(15000);
  expect(await L.stored(page, 'ChronaSense', 40000), 'the app files are stored without the font sheet').toBe(true); await page.close();
  await d.net('offline'); expect((await d.open({ count: 12 })).error).toBeNull();
});

test('sounds: a played track is kept, also next to the app files', async () => {
  d = await L.device(lab, 'anna'); const page = await visit();
  const file = readFileSync(path.join(L.APP, 'sw.js'), 'utf8'); expect(file).toContain("const AUDIO_CACHE = 'chrona-audio-v1';");
  await page.evaluate(async () => { const cache = await caches.open('chrona-audio-v1'); await cache.put(new URL('./Sounds/made-up.mp3', location.href).href, new Response('made-up track')); });
  await d.net('offline'); expect(await page.evaluate(() => fetch('./Sounds/made-up.mp3').then(answer => answer.text()))).toBe('made-up track'); expect((await L.sets(page)).names).toHaveLength(1);
});
