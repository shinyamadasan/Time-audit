// TASK-113 — the week around New Year has one name (2026-W53, Dec 28 - Jan 3), in the real page.
// Before the fix the same week was 2026-W53 until Dec 31 and 2027-W00 from Jan 1 (and, as "next week", from Dec 25),
// so its plan and review went missing by turns. Only Firebase and the clock are faked. The device runs in another
// timezone than the account. No network, no production data.

import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOM = 'uid_owner';
const at = (day, time = '20:00') => Date.parse(`${day}T${time}:00+08:00`);
let server, appUrl;

const firebaseStub = `
(() => {
  if (window.firebase) return;
  const tree = JSON.parse(sessionStorage.getItem('fb-tree') || '{}'), listeners = new Map(), writes = [];
  const clone = v => v === undefined ? null : JSON.parse(JSON.stringify(v));
  const get = p => p.split('/').filter(Boolean).reduce((a, k) => a && typeof a === 'object' ? a[k] : undefined, tree);
  const put = (p, v) => {
    const segs = p.split('/').filter(Boolean), last = segs.pop(); let n = tree;
    for (const k of segs) { if (typeof n[k] !== 'object' || n[k] === null) n[k] = {}; n = n[k]; }
    if (v == null) delete n[last]; else n[last] = clone(v);
    sessionStorage.setItem('fb-tree', JSON.stringify(tree));
  };
  const snap = v => ({ val: () => clone(v), exists: () => v != null });
  const fireUp = p => { for (let q = p; q; q = q.includes('/') ? q.slice(0, q.lastIndexOf('/')) : '') (listeners.get(q) || []).forEach(cb => cb(snap(get(q)))); };
  const write = (p, v) => { writes.push({ path: p, value: clone(v) }); put(p, v); fireUp(p); };
  const ref = p => ({
    key: p.split('/').pop(), child: c => ref(p + '/' + c),
    on(ev, cb) { if (ev !== 'value') return cb; listeners.set(p, [...(listeners.get(p) || []), cb]); setTimeout(() => cb(snap(p === '.info/connected' ? true : get(p))), 0); return cb; },
    off() { listeners.delete(p); },
    once(ev, cb) { const s = snap(get(p)); if (typeof cb === 'function') setTimeout(() => cb(s), 0); return Promise.resolve(s); },
    update(map) { Object.entries(map || {}).forEach(([k, v]) => write(p + '/' + k, v)); return Promise.resolve(); },
    set(v) { write(p, v); return Promise.resolve(); }, remove() { write(p, null); return Promise.resolve(); },
    transaction(fn) { const next = fn(clone(get(p))); if (next !== undefined) write(p, next); return Promise.resolve({ committed: next !== undefined, snapshot: snap(get(p)) }); },
    push(v) { const r = ref(p + '/pushed'); if (v !== undefined) r.set(v); return r; },
    onDisconnect: () => ({ set: async () => {}, remove: async () => {}, cancel: async () => {} }),
  });
  window.__fb = { get: p => clone(get(p)), writes, remote(p, v) { put(p, v); fireUp(p); } };
  const user = { uid: 'owner', displayName: 'owner', email: 'owner@example.test', photoURL: '' };
  const auth = () => ({ onAuthStateChanged(cb) { setTimeout(() => cb(user), 0); return () => {}; }, signOut: async () => {}, signInWithPopup: async () => {}, signInWithCredential: async () => {} });
  auth.GoogleAuthProvider = function () {}; auth.GoogleAuthProvider.credential = () => ({});
  window.firebase = { apps: [], initializeApp(c) { const a = { config: c }; this.apps.push(a); return a; }, app() { return this.apps[0] || this.initializeApp({}); }, database: () => ({ ref }), auth };
})();`;

test.use({ timezoneId: 'America/Phoenix' });

test.beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://127.0.0.1'), file = path.resolve(APP_ROOT, `.${pathname}`);
      if (!file.startsWith(APP_ROOT)) return res.writeHead(403).end();
      const body = await fs.readFile(file);
      res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' }[path.extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  appUrl = `http://127.0.0.1:${server.address().port}/index.html`;
});
test.afterAll(() => new Promise(resolve => server.close(resolve)));

const plan = (p1, savedAt) => ({ plan: { p1, p2: '', p3: '', deepgoal: '', avoid: '', savedAt, _savedAt: savedAt } });
const review = (overall, savedAt) => ({ overall, drain: '', nextweek: '', savedAt, _savedAt: savedAt });

async function openApp(page, now, { weekly = {}, local = weekly } = {}) {
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, weekly, local, room }) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear();
      sessionStorage.setItem('seeded', '1'); sessionStorage.setItem('now', String(now));
      sessionStorage.setItem('fb-tree', JSON.stringify({ rooms: { [room]: { weeklyReviews: weekly } } }));
      for (const [k, v] of Object.entries({ 'ta3-onboarded': '1', 'ta3-device-id': 'device-weeks',
        [`ta3-tz:${room}`]: 'Asia/Manila',
        [`ta3-settings:${room}`]: JSON.stringify({ timezone: 'Asia/Manila', intervalMin: 30, _savedAt: 1 }),
        [`ta3-weekly-reviews:${room}`]: JSON.stringify(local) })) localStorage.setItem(k, v);
    }
    const RealDate = Date; let tick = Number(sessionStorage.getItem('now'));
    window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [tick])); } static now() { return ++tick; } };
    window.__setNow = t => { tick = t; };
  }, { now, weekly, local, room: ROOM });
  await page.goto(appUrl);
  await ready(page);
}
async function ready(page) {
  await page.waitForFunction(room => window.__fb && globalThis.getChronaSenseRoomCode?.() === room && settings.timezone === 'Asia/Manila', ROOM);
  await page.waitForTimeout(250);
  await page.evaluate(() => { showView('reflect'); renderReflectView(); });
}
/** The clock moves on while the page stays open; Reflect is opened again. */
async function setClock(page, now) {
  await page.evaluate(t => { __setNow(t); renderReflectView(); }, now);
}
async function moveTo(page, now) {
  await page.evaluate(t => sessionStorage.setItem('now', String(t)), now);
  await page.reload();
  await ready(page);
}
const cards = page => page.evaluate(() => [...document.querySelectorAll('#reflect-history .reflect-week-card')].map(c => c.innerText.replace(/\s+/g, ' ').trim()));
const count = (texts, needle) => texts.join('\n').split(needle).length - 1;
const suggestions = page => page.evaluate(() => planTomorrowSuggestions({ store: 'legacy', dateKey: getDateInTZ(Date.now(), settings.timezone) }).filter(s => s.tag === 'this week').map(s => s.task));
const stored = page => page.evaluate(room => ({ remote: __fb.get(`rooms/${room}/weeklyReviews`), local: JSON.parse(localStorage.getItem(`ta3-weekly-reviews:${room}`)) }), ROOM);

for (const name of ['2026-W53', '2027-W00']) {
  test(`a plan and a review saved as ${name} are shown once on every date around New Year`, async ({ page }) => {
    const weekly = { [name]: { ...review('Finished the draft', at('2026-12-30')), ...plan('Ship the report', at('2026-12-24', '09:00')) } };
    await openApp(page, at('2026-12-24'), { weekly });
    for (const day of ['2026-12-24', '2026-12-25', '2026-12-28', '2026-12-31', '2027-01-01', '2027-01-03', '2027-01-04']) {
      if (day === '2027-01-01') await moveTo(page, at(day)); else await setClock(page, at(day));
      const shown = await cards(page), current = day >= '2026-12-28' && day <= '2027-01-03';
      expect(count(shown, 'Ship the report'), day).toBe(1);
      expect(count(shown, 'Finished the draft'), day).toBe(1);
      expect(shown.filter(c => /Ship the report/.test(c))[0], day).toMatch(current ? /^THIS WEEK/i : /^DEC 28 – JAN 3/i);
      expect(await page.locator('#wp-p1').inputValue(), day).toBe(day < '2026-12-28' ? 'Ship the report' : '');
      expect(await page.locator('#wr-overall').inputValue(), day).toBe(current ? 'Finished the draft' : '');
      expect(await suggestions(page), day).toEqual(current ? ['Ship the report'] : []);
    }
    expect(await stored(page)).toEqual({ remote: weekly, local: weekly });
  });
}

test('last New Year: reviews saved as 2025-W53 and 2026-W01 are one week, both texts visible', async ({ page }) => {
  await openApp(page, at('2026-01-03'), { weekly: { '2025-W53': review('Before midnight', at('2025-12-30')), '2026-W01': review('After midnight', at('2026-01-02')) } });
  const shown = await cards(page);
  expect(shown).toHaveLength(1);
  expect(shown[0]).toMatch(/After midnight.*another version, saved Dec 30.*Before midnight/i);
  await expect(page.locator('#wr-overall')).toHaveValue('After midnight');
});

test('both names hold a plan: the right name is in the form, the other is announced and shown, and saving replaces neither unseen', async ({ page }) => {
  const weekly = { '2026-W53': plan('Right name', at('2026-12-24')), '2027-W00': plan('Old name', at('2026-12-25')) };
  await openApp(page, at('2026-12-26'), { weekly });
  await expect(page.locator('#wp-p1')).toHaveValue('Right name');
  await expect(page.locator('#weekly-plan-saved')).toContainText('another version is in History');
  expect((await cards(page))[0]).toMatch(/Right name.*another version, saved Dec 25.*Old name/i);
  await page.locator('#wp-p1').fill('Right name, edited');
  await page.locator('#view-reflect').getByRole('button', { name: 'Save plan' }).click();
  const after = await stored(page);
  for (const where of [after.remote, after.local]) {
    expect(where['2027-W00']).toEqual(weekly['2027-W00']);
    expect(where['2026-W53'].plan.p1).toBe('Right name, edited');
  }
  await moveTo(page, at('2027-01-02'));
  expect((await cards(page))[0]).toMatch(/^THIS WEEK.*Right name, edited.*Old name/i);
  expect(await suggestions(page)).toEqual(['Right name, edited']);
});

test('an old-name plan is edited: the edit goes to the right name, the old record stays as it was', async ({ page }) => {
  const weekly = { '2027-W00': plan('Written on the old version', at('2026-12-25')) };
  await openApp(page, at('2026-12-26'), { weekly });
  await expect(page.locator('#wp-p1')).toHaveValue('Written on the old version');
  await page.locator('#view-reflect').getByRole('button', { name: 'Save plan' }).click();
  expect(count(await cards(page), 'Written on the old version')).toBe(1); // the same text under two names is shown once
  await page.locator('#wp-p1').fill('Edited here');
  await page.locator('#view-reflect').getByRole('button', { name: 'Save plan' }).click();
  const { remote, local } = await stored(page);
  expect(remote).toEqual(local);
  expect(remote['2027-W00']).toEqual(weekly['2027-W00']);
  expect(remote['2026-W53'].plan.p1).toBe('Edited here');
  await moveTo(page, at('2026-12-27'));
  await expect(page.locator('#wp-p1')).toHaveValue('Edited here');
});

test('second device: a review save never touches the plan, an edited plan arrives, and an old-version record hides no newer plan', async ({ page }) => {
  await openApp(page, at('2026-12-28'), { weekly: { '2026-W53': plan('First plan', at('2026-12-24')) } });
  // Another device on the old version edits the plan: its record carries no _savedAt of its own.
  await page.evaluate(({ room, record }) => __fb.remote(`rooms/${room}/weeklyReviews/2026-W53`, record), { room: ROOM, record: plan('Edited elsewhere', at('2026-12-27')) });
  await page.evaluate(() => { __fb.writes.length = 0; renderReflectView(); });
  expect(await suggestions(page)).toEqual(['Edited elsewhere']);
  await page.locator('#wr-overall').fill('Good week');
  await page.locator('#wr-overall').blur();
  const paths = await page.evaluate(() => __fb.writes.map(w => w.path).filter(p => p.includes('weeklyReviews')));
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.filter(p => /\/plan|2026-W53$|2027/.test(p))).toEqual([]);
  // The old version then writes its whole record back, with a plan older than ours.
  await page.evaluate(({ room, record }) => __fb.remote(`rooms/${room}/weeklyReviews/2026-W53`, record),
    { room: ROOM, record: { ...review('Review from the other device', at('2026-12-29')), ...plan('First plan', at('2026-12-24')) } });
  await page.evaluate(() => renderReflectView());
  await expect(page.locator('#wr-overall')).toHaveValue('Review from the other device');
  expect(await suggestions(page)).toEqual(['Edited elsewhere']);
});

test('saving a plan tells an older version that the record is new', async ({ page }) => {
  await openApp(page, at('2026-12-25'), { weekly: { '2026-W53': { ...review('r', at('2026-12-20')), ...plan('First plan', at('2026-12-24')) } } });
  await page.locator('#wp-p1').fill('Second plan');
  await page.locator('#view-reflect').getByRole('button', { name: 'Save plan' }).click();
  const { remote } = await stored(page);
  expect(remote['2026-W53']._savedAt).toBeGreaterThan(at('2026-12-24')); // the old listener compares exactly this field
  expect(remote['2026-W53']).toMatchObject({ overall: 'r', savedAt: at('2026-12-20'), plan: { p1: 'Second plan' } });
});

test('a text that arrived while the form was open is shown before a save can replace it', async ({ page }) => {
  await openApp(page, at('2027-01-01'), { weekly: { '2026-W53': review('First', at('2026-12-28')) } });
  const arrive = (overall, day) => page.evaluate(({ room, record }) => __fb.remote(`rooms/${room}/weeklyReviews/2026-W53`, record), { room: ROOM, record: review(overall, at(day)) });
  // Untouched form: leaving a field fills in the newer text and writes nothing.
  await arrive('Second', '2026-12-29');
  await page.locator('#wr-overall').focus();
  await page.locator('#wr-overall').blur();
  await expect(page.locator('#wr-overall')).toHaveValue('Second');
  expect((await stored(page)).remote['2026-W53'].overall).toBe('Second');
  // A form with typed words: the first save is refused and says so, the second one goes through.
  await page.locator('#wr-overall').fill('Typed here');
  await arrive('Third', '2026-12-30');
  await page.locator('#wr-overall').blur();
  await expect(page.locator('#toast')).toContainText('Not saved: another device changed this');
  expect((await cards(page))[0]).toContain('Third');
  await expect(page.locator('#wr-overall')).toHaveValue('Typed here');
  expect((await stored(page)).remote['2026-W53'].overall).toBe('Third');
  await page.locator('#wr-overall').focus();
  await page.locator('#wr-overall').blur();
  expect((await stored(page)).remote['2026-W53'].overall).toBe('Typed here');
});

test('totals and the last-week comparison count each day of the week once', async ({ page }) => {
  const days = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'];
  const entries = days.map((day, i) => ({ id: `e${i}`, tsStart: at(day, '09:00'), ts: at(day, '10:00'), date: day, blockIntervalMin: 60, activity: 'Write', energy: 'deep', energySource: 'manual' }));
  await openApp(page, at('2027-01-03'));
  const minutes = (now, seed) => page.evaluate(({ now, seed }) => {
    __setNow(now); entries = seed;
    return [1, 0, -1, -2].map(o => computeInsights(weekKeyOffsetFromToday(o))?.totalMin ?? 0);
  }, { now, seed });
  expect(await minutes(at('2026-12-31'), entries)).toEqual([60, 420, 60, 0]);
  expect(await minutes(at('2027-01-03'), entries)).toEqual([60, 420, 60, 0]);
  expect(await minutes(at('2027-01-04'), entries)).toEqual([0, 60, 420, 60]);
});

test('week labels show the right dates on any device clock', async ({ browser }) => {
  for (const timezoneId of ['Australia/Sydney', 'Pacific/Kiritimati']) {
    const context = await browser.newContext({ timezoneId }), page = await context.newPage();
    await openApp(page, at('2026-12-24'));
    expect(await page.evaluate(() => ['2026-W15', '2026-W30', '2026-W53', '2027-W00', '2025-W53', '2026-W01', '2027-W01'].map(formatWeekLabel)), timezoneId)
      .toEqual(['Apr 6 – Apr 12, 2026', 'Jul 20 – Jul 26, 2026', 'Dec 28 – Jan 3', 'Dec 28 – Jan 3', 'Dec 29 – Jan 4', 'Dec 29 – Jan 4', 'Jan 4 – Jan 10, 2027']);
    await context.close();
  }
});

test('phone width: the "another version" note stays inside the page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openApp(page, at('2026-12-26'), { weekly: { '2026-W53': plan('Right name', at('2026-12-24')), '2027-W00': plan('Old name', at('2026-12-25')) } });
  const box = await page.locator('#weekly-plan-saved').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
