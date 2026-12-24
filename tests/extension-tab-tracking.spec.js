// TASK-100: the unpacked extension in real Chromium, loopback only. Real chrome.storage (it returns object keys sorted, which a
// mock that keeps insertion order hides), real tab, window and alarm events, real worker stops.
//
// Time inside the worker runs `scale` times faster (Date.now and the alarm period only), so a one-minute stay takes two seconds. The
// computer's own idle state is replaced by __idle(), because the machine running this may really be idle. Window focus loss is
// sent through the listener Chrome was given: headless Chromium has no other program to switch to.
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIN = 60000, T0 = Date.parse('2026-12-01T10:00:00Z');
// To see what an older extension does: TASK100_EXTENSION_DIR=<its browser-extension folder>.
const PAUSED = 'Active session readback failed';
test.setTimeout(150000);

async function database() {
  const rooms = {}, db = { rooms, workerStarts: 0, timeline: [] }, server = http.createServer(async (request, response) => {
    if (request.url.startsWith('/note/')) { const [, , what, detail] = request.url.split('/'); if (what === 'worker-started') db.workerStarts++; db.timeline.push([Date.now(), what, detail]); response.writeHead(204).end(); return; }
    let body = ''; for await (const chunk of request) body += chunk;
    const [, room, kind, id] = decodeURIComponent(new URL(request.url, 'http://x').pathname).slice(1).replace(/\.json$/, '').split('/');
    const entries = rooms[room] ??= {}; let value = kind === 'settings' ? 'UTC' : id ? entries[id] ?? null : entries;
    if (request.method === 'PUT') value = entries[id] = JSON.parse(body);
    response.writeHead(200, { 'content-type': 'application/json', ETag: 'proof' }).end(JSON.stringify(value));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return Object.assign(db, { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) });
}

/** A running browser with the extension signed in as alice and no site open. */
async function track(run, scale = 30) {
  fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
  const directory = fs.mkdtempSync(path.join(root, 'test-results/task100-')), extension = path.join(directory, 'extension');
  fs.cpSync(process.env.TASK100_EXTENSION_DIR || path.join(root, 'browser-extension'), extension, { recursive: true });
  const db = await database(), began = Date.now(); let slept = 0; const now = () => T0 + Math.floor((Date.now() - began) * scale) + slept;
  const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*']; fs.writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(extension, 'firebase-config.js'), `{
    const real = Date.now.bind(Date), network = fetch.bind(globalThis), focus = [], idle = []; let state = 'active', skew = 0;
    const note = (what, detail = '') => network(${JSON.stringify(db.base)} + '/note/' + what + '/' + detail).catch(() => {}); note('worker-started');
    chrome.alarms.onAlarm.addListener(alarm => note('alarm', Math.round(real() - alarm.scheduledTime)));
    Date.now = () => ${T0} + Math.floor((real() - ${began}) * ${scale}) + skew;
    globalThis.fetch = (input, options) => { if (new URL(String(input)).origin !== ${JSON.stringify(db.base)}) throw Error('Blocked before network'); return network(input, options); };
    const create = chrome.alarms.create.bind(chrome.alarms), get = chrome.alarms.get.bind(chrome.alarms);
    chrome.alarms.create = (name, info) => create(name, { periodInMinutes: info.periodInMinutes / ${scale} });
    chrome.alarms.get = async name => { const alarm = await get(name); return alarm && { ...alarm, periodInMinutes: Math.round(alarm.periodInMinutes * ${scale}) }; };
    chrome.idle.queryState = async () => state;
    chrome.idle.onStateChanged.addListener = listener => idle.push(listener);
    const listen = chrome.windows.onFocusChanged.addListener.bind(chrome.windows.onFocusChanged);
    chrome.windows.onFocusChanged.addListener = listener => { focus.push(listener); listen(listener); };
    globalThis.__idle = next => { state = next; for (const listener of idle) listener(next); };
    globalThis.__focus = id => { for (const listener of focus) listener(id); };
    globalThis.__events = [];
    chrome.tabs.onActivated.addListener(({ tabId }) => __events.push([Date.now(), 'activated', tabId]));
    chrome.tabs.onUpdated.addListener((tabId, change, tab) => __events.push([Date.now(), 'updated', tabId, JSON.stringify(change).slice(0, 80), tab.active]));
    globalThis.__sleep = ms => { skew += ms; };
    globalThis.__chronasenseExtensionAccountingCapability = { protocol: 'staged-command-v1', physicalIdentity: true, cancellation: true, rulesHash: '${'a'.repeat(64)}' };
  }\n` + fs.readFileSync(path.join(root, 'browser-extension/firebase-config.js'), 'utf8').replace(/databaseURL: "[^"]+"/, `databaseURL: ${JSON.stringify(db.base + '/')}`));
  let context;
  const launch = async () => {
    context = await chromium.launchPersistentContext(path.join(directory, 'profile'), { channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    await context.route(/^https:/, route => route.fulfill({ contentType: 'text/html', body: '<title>Synthetic page</title>' }));
    return context.serviceWorkers()[0] || context.waitForEvent('serviceworker', { timeout: 30000 });
  };
  try {
    let worker = await launch();
    await worker.evaluate(() => chrome.storage.local.set({ uid: 'alice', authToken: 'synthetic' }));
    await context.close(); worker = await launch();
    const t = {
      db, now, get context() { return context; },
      evaluate: (action, argument) => context.serviceWorkers().at(-1).evaluate(action, argument),
      stored: () => t.evaluate(async () => (await chrome.storage.local.get(['activeTab'])).activeTab ?? null),
      title: () => t.evaluate(() => chrome.action.getTitle({})),
      /** Performs the action, waits until the extension records `domain` as current, returns the moments it lies between. */
      async on(domain, action) {
        const from = now(); await action();
        await expect.poll(async () => (await t.stored())?.domain ?? null, { timeout: 15000, message: `the extension must record ${domain}` }).toBe(domain);
        return { from, to: now() };
      },
      /** Another page of the site that is already current: wait for that page, and for the heartbeat it gives. */
      async pageOn(page, url) {
        const from = now(); await page.goto(url);
        await expect.poll(() => t.evaluate(async from => { const { activeTab, lastHeartbeat } = await chrome.storage.local.get(['activeTab', 'lastHeartbeat']); return lastHeartbeat > from && activeTab?.url; }, from), { timeout: 15000 }).toBe(url);
        return { from, to: now() };
      },
      async open(url) { const page = await context.newPage(); await page.goto(url); return page; },
      visit: (domain, url = `https://${domain}/`) => { let page; return t.on(domain, async () => { page = await t.open(url); }).then(span => ({ ...span, page })); },
      /** The periodic alarm is itself proof of use while Chrome says "active": wait until none rings in the next minutes. */
      noAlarmFor: minutes => expect.poll(() => t.evaluate(async () => (await chrome.alarms.get('flush')).scheduledTime).then(next => next - Date.now()), { timeout: 30000 })
        .toBeGreaterThan(minutes * MIN / scale + 1000),
      /** The computer sleeps: the clock jumps, nothing runs. */
      async sleep(ms) { slept += ms; await t.evaluate(ms => __sleep(ms), ms); },
      stay: minutes => new Promise(resolve => setTimeout(resolve, minutes * MIN / scale)),
      entries: () => Object.values(db.rooms.uid_alice || {}).sort((a, b) => a.tsStart - b.tsStart),
      /** An account's own outbox on this device: what it logged, sent or still waiting for that account to sign in again. */
      outbox: uid => t.evaluate(async key => { const { queue, history } = JSON.parse((await chrome.storage.local.get([key]))[key] || '{"queue":[],"history":[]}');
        return Object.values(Object.fromEntries([...history, ...queue].map(item => [item.entry.id, item.entry]))).sort((a, b) => a.tsStart - b.tsStart); }, `ta3-extension-writes-v1:${uid}`),
      async window(state) { return t.evaluate(async state => { const { id } = await chrome.windows.getLastFocused(); await chrome.windows.update(id, state); return id; }, state); },
      /** The user moves to another program / back to the browser. */
      async leaveBrowser() { await t.window({ state: 'minimized' }); await t.evaluate(() => __focus(chrome.windows.WINDOW_ID_NONE)); },
      async returnToBrowser() { const id = await t.window({ state: 'normal', focused: true }); await t.evaluate(id => __focus(id), id); },
      /** Chrome stops an unused worker after 30 seconds; the next event starts a new one. */
      async stopWorker() {
        const cdp = await context.browser().newBrowserCDPSession(), workers = async () => (await cdp.send('Target.getTargets')).targetInfos.filter(item => item.type === 'service_worker');
        // Chrome never stops a worker that is handling an event, so do not force that: wait until the last start or alarm is over
        // and no alarm is about to ring.
        await expect.poll(async () => {
          const next = await t.evaluate(async () => { const alarm = await chrome.alarms.get('flush'); return alarm ? alarm.scheduledTime : Infinity; });
          return Math.min(Date.now() - db.timeline.at(-1)[0], next - Date.now());
        }, { timeout: 15000 }).toBeGreaterThan(1500);
        const starts = db.workerStarts; db.timeline.push([Date.now(), 'stop wanted']);
        // Ask again while it is still running: a worker that is just starting ignores the request. An event that was already
        // waiting may start the next worker at once.
        await expect.poll(async () => {
          const [worker] = await workers();
          if (!worker || db.workerStarts > starts) return true;
          db.timeline.push([Date.now(), 'stop sent']); await cdp.send('Target.closeTarget', { targetId: worker.targetId }).catch(() => {});
          return (await workers()).length === 0;
        }, { timeout: 15000, intervals: [1000] }).toBe(true);
      },
      /** Exactly these entries in this order: [label, start span, end span]; none overlapping. */
      async logged(expected, read = t.entries) {
        // The last update of an entry can arrive after its first part, so everything is checked until it holds.
        await expect(async () => {
          const entries = await read();
          expect(entries.map(entry => entry.activity)).toEqual(expected.map(([label]) => label));
          expected.forEach(([label, start, end], index) => {
            const entry = entries[index];
            for (const [name, at, span] of [['start', entry.tsStart, start], ['end', entry.ts, end]]) {
              expect(at, `${label} ${name} not before`).toBeGreaterThanOrEqual(span.from); expect(at, `${label} ${name} not after`).toBeLessThanOrEqual(span.to);
            }
            expect(entry.blockIntervalMin).toBe(Math.round((entry.ts - entry.tsStart) / MIN));
            if (index) expect(entry.tsStart, `${label} must not overlap the entry before it`).toBeGreaterThanOrEqual(entries[index - 1].ts);
          });
          expect(await t.title()).toBe('Chronasense Tracker'); // nothing paused, nothing waiting
        }).toPass({ timeout: 15000 });
      },
    };
    try { await run(t); } catch (error) {
      const state = await Promise.race([t.evaluate(async () => ({ now: Date.now(), stored: await chrome.storage.local.get(null), title: await chrome.action.getTitle({}), events: __events,
        windows: (await chrome.windows.getAll({ populate: true })).map(({ id, focused, state, tabs }) => ({ id, focused, state, tabs: tabs.map(({ id, active, url, status }) => [id, active, url, status]) })) })), new Promise(resolve => setTimeout(resolve, 5000))]).catch(String);
      await test.info().attach('extension-state', { contentType: 'application/json', body: JSON.stringify({ state, sent: db.rooms, workerStarts: db.workerStarts, timeline: db.timeline.map(([at, ...what]) => [((at - began) * scale / MIN).toFixed(2), ...what].join(' ')) }, null, 1) });
      throw error;
    }
  } finally { await context?.close(); await db.close(); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10 }); }
}

test('several tab changes in a row log each tracked site once, back to back, and never pause tracking', () => track(async t => {
  const github = await t.visit('github.com'); await t.stay(1.5);
  const youtube = await t.visit('youtube.com'); await t.stay(1.5);
  const unknown = await t.visit('example.org'); await t.stay(1.5);
  const reddit = await t.visit('reddit.com'); await t.stay(1.5);
  const again = await t.on('github.com', () => github.page.bringToFront()); await t.stay(1.5);
  const end = await t.on(null, () => t.open('about:blank'));
  await t.logged([['GitHub', github, youtube], ['YouTube', youtube, unknown], ['Reddit', reddit, again], ['GitHub', again, end]]);
  const entries = t.entries(); expect(entries[0].ts).toBeLessThanOrEqual(entries[1].tsStart);
}));

test('a stored session that is missing or really different still pauses tracking', () => track(async t => {
  await t.evaluate(() => { const get = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = async keys => { const values = await get(keys); if (values.activeTab?.domain === 'youtube.com') values.activeTab.startedAt--; return values; }; });
  await t.visit('github.com');
  await t.open('https://youtube.com/');
  await expect.poll(() => t.title()).toContain(PAUSED);
  const kept = await t.stored(); await t.open('https://reddit.com/'); await t.stay(0.5);
  expect(await t.stored()).toEqual(kept);
}));

test('pages and tabs of the same site under a minute apart are one stay', () => track(async t => {
  const other = await t.open('https://github.com/other-tab'), github = await t.visit('github.com'); await t.stay(0.6);
  await github.page.goto('https://github.com/second'); await t.stay(0.6);
  await github.page.evaluate(() => history.pushState({}, '', '/third')); await t.stay(0.6);
  await other.bringToFront(); await t.stay(0.6); await github.page.bringToFront(); await t.stay(0.6);
  const end = await t.visit('youtube.com');
  await t.logged([['GitHub', github, end]]);
}));

test('leaving the browser ends the site, and nothing is recorded until the browser is back in front', () => track(async t => {
  const github = await t.visit('github.com'); await t.stay(1.5);
  const left = await t.on(null, () => t.leaveBrowser());
  // Coming back from idle in another program, and a page that reloads itself, are not use of the browser.
  await t.evaluate(() => { __idle('idle'); __idle('active'); }); await github.page.reload(); await t.stay(1.5);
  expect(await t.stored()).toBeNull();
  const back = await t.on('github.com', () => t.returnToBrowser()); await t.stay(1.5);
  const end = await t.visit('youtube.com');
  await t.logged([['GitHub', github, left], ['GitHub', back, end]]);
}));

test('the periodic alarm keeps a long stay, also when the worker stops and page events keep waking it', () => track(async t => {
  test.setTimeout(300000);
  const github = await t.visit('github.com'), alarm = () => t.evaluate(() => chrome.alarms.get('flush'));
  const { scheduledTime, periodInMinutes } = await alarm(); expect(periodInMinutes).toBe(4);
  for (let part = 0; part < 3; part++) {
    await t.stopWorker(); const starts = t.db.workerStarts;
    await github.page.evaluate(part => { document.title = `Synthetic ${part}`; }, part);
    await expect.poll(() => t.db.workerStarts, { timeout: 30000 }).toBeGreaterThan(starts); // 6 seconds were seen on a busy computer
    expect((await alarm()).scheduledTime, 'a worker start must not restart the alarm').toBe(scheduledTime);
  }
  await t.stopWorker();
  await expect.poll(() => t.entries().length, { timeout: 120000 }).toBe(1); // the alarm woke a stopped worker, which logged the stay so far
  await t.stay(1.5);
  const end = await t.visit('youtube.com');
  await t.logged([['GitHub', github, end]]);
  expect(t.entries()[0].ts - t.entries()[0].tsStart).toBeGreaterThan(5 * MIN);
}, 3)); // slower: the minute between the alarm (4) and the gap rule (5) is 20 seconds here, for a busy computer that rings it late

for (const state of ['idle', 'locked']) {
  test(`${state} time is never counted and does not join the stays around it`, () => track(async t => {
    const github = await t.visit('github.com'); await t.stay(1.5); await t.noAlarmFor(2);
    const active = await t.pageOn(github.page, 'https://github.com/last-activity'); await t.stay(1.5);
    await t.on(null, () => t.evaluate(state => __idle(state), state)); await t.stay(1.5);
    const back = await t.on('github.com', () => t.evaluate(() => __idle('active'))); await t.stay(1.5);
    const end = await t.visit('youtube.com');
    await t.logged([['GitHub', github, active], ['GitHub', back, end]]);
  }));
}

test('a computer that slept while the worker was running does not count the sleep', () => track(async t => {
  const github = await t.visit('github.com'); await t.stay(1.5); await t.noAlarmFor(0.5);
  const active = await t.pageOn(github.page, 'https://github.com/last-activity');
  await t.sleep(60 * MIN);
  await t.visit('youtube.com');
  await t.logged([['GitHub', github, active]]);
}));

test('waking with only an active signal counts no sleep, also when a page loaded by itself before the computer slept', () => track(async t => {
  const github = await t.visit('github.com'); await t.stay(1.5); await t.noAlarmFor(0.5);
  const active = await t.pageOn(github.page, 'https://github.com/last-activity');
  const woke = await t.on('github.com', async () => { await t.sleep(8 * 60 * MIN); await t.evaluate(() => __idle('active')); });
  await expect.poll(async () => (await t.stored())?.startedAt).toBeGreaterThan(woke.from); await t.stay(1.5); await t.noAlarmFor(0.5);
  const again = await t.pageOn(github.page, 'https://github.com/last-activity-2');
  await t.on(null, () => t.evaluate(() => __idle('idle'))); await github.page.reload(); await t.stay(0.5);
  await t.sleep(8 * 60 * MIN);
  const back = await t.on('github.com', () => t.evaluate(() => __idle('active'))); await t.stay(1.5);
  const end = await t.visit('youtube.com');
  await t.logged([['GitHub', github, active], ['GitHub', { from: woke.from, to: again.from }, again], ['GitHub', back, end]]);
}));

for (const [what, reload] of [['an advert frame', page => page.evaluate(() => { const frame = document.querySelector('iframe'); frame.src = `https://ads.example/${Math.random()}`; })],
  ['the whole page', page => page.reload()]]) {
  test(`${what} that reloads by itself while the user is away logs nothing, and the return starts one new stay`, () => track(async t => {
    const github = await t.visit('github.com'); await t.stay(1.5); await t.noAlarmFor(0.5);
    const active = await t.pageOn(github.page, 'https://github.com/last-activity');
    await github.page.evaluate(() => { document.body.innerHTML = '<iframe></iframe>'; });
    await t.on(null, () => t.evaluate(() => __idle('idle')));
    const loads = () => t.evaluate(() => __events.filter(([, , , change]) => change?.includes('"complete"')).length), before = await loads();
    // 9 minutes cover two periodic alarms.
    for (let load = 0; load < 12; load++) { await t.stay(0.75); await reload(github.page); expect(await t.stored()).toBeNull(); }
    await t.stay(0.5); expect(await loads(), 'Chrome must have reported these loads (all but a new frame\'s first)').toBeGreaterThanOrEqual(before + 11); expect(await t.stored()).toBeNull();
    const back = await t.on('github.com', () => t.evaluate(() => __idle('active'))); await t.stay(0.6);
    await reload(github.page); await t.stay(0.9); // with the user there, the same load neither ends nor doubles the stay
    const end = await t.visit('youtube.com');
    await t.logged([['GitHub', github, active], ['GitHub', back, end]]);
  }));
}

test('a restarted worker continues the same session across tab changes', () => track(async t => {
  const github = await t.visit('github.com'); await t.stay(1.5); await t.stopWorker();
  const youtube = await t.visit('youtube.com'); await t.stay(1.5); await t.stopWorker();
  const back = await t.on('github.com', () => github.page.bringToFront()); await t.stay(1.5); await t.stopWorker();
  const end = await t.on(null, () => t.open('about:blank'));
  await t.logged([['GitHub', github, youtube], ['YouTube', youtube, back], ['GitHub', back, end]]);
}, 10));

test('sign-out and a different account keep each stay with the account that made it', () => track(async t => {
  const github = await t.visit('github.com'); await t.stay(1.5);
  // The real sign-in, with only Google's window and the three identity replies replaced.
  await t.evaluate(() => {
    chrome.identity.launchWebAuthFlow = (_options, done) => done('https://synthetic.invalid/#access_token=synthetic');
    const database = globalThis.fetch;
    globalThis.fetch = async (input, options) => { const url = String(input);
      if (url.includes('userinfo')) return Response.json({ email: 'synthetic@example.invalid' });
      if (url.includes('signInWithIdp')) return Response.json({ localId: __next, idToken: 'synthetic', refreshToken: 'synthetic' });
      return database(input, options); };
  });
  const popup = await t.context.newPage(); await popup.goto(`chrome-extension://${new URL(t.context.serviceWorkers().at(-1).url()).hostname}/popup.html`);
  await expect.poll(async () => (await t.stored())?.domain).not.toBe('github.com');
  const send = type => popup.evaluate(type => chrome.runtime.sendMessage({ type }), type);
  await t.on('github.com', () => github.page.bringToFront()); await t.stay(1.5);
  const out = await t.on(null, () => send('SIGN_OUT'));
  await t.open('https://reddit.com/'); await t.stay(1.5); expect(await t.stored()).toBeNull(); // signed out: nobody's time
  await t.evaluate(() => { globalThis.__next = 'bob'; });
  const bob = await t.on('reddit.com', async () => expect(await send('SIGN_IN')).toMatchObject({ ok: true, uid: 'bob' })); await t.stay(1.5);
  await t.evaluate(() => { globalThis.__next = 'alice'; }); // straight from one account to the other
  const alice = await t.on('reddit.com', async () => { expect(await send('SIGN_IN')).toMatchObject({ ok: true, uid: 'alice' }); expect((await t.stored()).ownerUid).toBe('alice'); });
  await t.stay(1.5); const end = await t.visit('youtube.com');
  await t.logged([['GitHub', github, out], ['Reddit', alice, end]]);
  await t.logged([['GitHub', github, out], ['Reddit', alice, end]], () => t.outbox('alice'));
  await t.logged([['Reddit', bob, alice]], () => t.outbox('bob'));
  expect(Object.keys(t.db.rooms).sort()).toEqual(['uid_alice', 'uid_bob']); expect(t.db.rooms.uid_bob).toEqual({}); // bob's waits for bob
}));
