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
  // "Not loaded yet": until release() the server's weekly records are unknown to this page, and saves are not confirmed.
  let held = !!sessionStorage.getItem('fb-hold'); const waiting = [];
  const fireUp = p => { if (held && p.includes('/weeklyReviews')) return; for (let q = p; q; q = q.includes('/') ? q.slice(0, q.lastIndexOf('/')) : '') (listeners.get(q) || []).forEach(cb => cb(snap(get(q)))); };
  const write = (p, v) => { writes.push({ path: p, value: clone(v) }); put(p, v); fireUp(p); };
  const ref = p => ({
    key: p.split('/').pop(), child: c => ref(p + '/' + c),
    on(ev, cb) { if (ev !== 'value') return cb; listeners.set(p, [...(listeners.get(p) || []), cb]); if (!(held && p.endsWith('/weeklyReviews'))) setTimeout(() => cb(snap(p === '.info/connected' ? true : get(p))), 0); return cb; },
    off() { listeners.delete(p); },
    once(ev, cb) { const s = snap(get(p)); if (typeof cb === 'function') setTimeout(() => cb(s), 0); return Promise.resolve(s); },
    update(map) { // atomic, as in Firebase: listeners see all of it or nothing
      const all = Object.entries(map || {}).map(([k, v]) => [p + '/' + k, v]);
      all.forEach(([path, value]) => { writes.push({ path, value: clone(value) }); put(path, value); }); all.forEach(([path]) => fireUp(path));
      return held && all.some(([path]) => path.includes('/weeklyReviews')) ? new Promise(done => waiting.push(done)) : Promise.resolve();
    },
    set(v) { write(p, v); return Promise.resolve(); }, remove() { write(p, null); return Promise.resolve(); },
    transaction(fn) { const next = fn(clone(get(p))); if (next !== undefined) write(p, next); return Promise.resolve({ committed: next !== undefined, snapshot: snap(get(p)) }); },
    push(v) { const r = ref(p + '/pushed'); if (v !== undefined) r.set(v); return r; },
    onDisconnect: () => ({ set: async () => {}, remove: async () => {}, cancel: async () => {} }),
  });
  window.__fb = { get: p => clone(get(p)), writes, remote(p, v) { put(p, v); fireUp(p); },
    release(room) { held = false; sessionStorage.removeItem('fb-hold'); fireUp('rooms/' + room + '/weeklyReviews'); waiting.splice(0).forEach(done => done()); } };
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

async function openApp(page, now, { weekly = {}, local = weekly, hold = false } = {}) {
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, weekly, local, hold, room }) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear();
      if (hold) sessionStorage.setItem('fb-hold', '1');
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
  }, { now, weekly, local, hold, room: ROOM });
  await page.goto(appUrl);
  await ready(page);
}
async function ready(page) {
  await page.waitForFunction(room => window.__fb && globalThis.getChronaSenseRoomCode?.() === room && settings.timezone === 'Asia/Manila', ROOM);
  await page.waitForTimeout(250);
  // The app scrolls smoothly. On a slow machine a click right after fill() then met a moving page: pressed on "Save plan",
  // released beside it, so nothing was clicked, and Playwright (it checks only the press) called the click done.
  await page.addStyleTag({ content: 'html, body { scroll-behavior: auto !important; }' });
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
/** Every saved week with all its text, also of a week that is folded shut (TASK-109). */
const cards = page => page.evaluate(() => [...document.querySelectorAll('#reflect-history .tb-fold')].map(c =>
  [...c.querySelectorAll('summary b, summary .tb-note, h4, dt, dd')].map(el => el.textContent).join(' ').replace(/\s+/g, ' ').trim()));
/** A text the messages point to can be read without opening anything. */
const readable = (page, text) => expect(page.locator('#reflect-history dd').getByText(text, { exact: true })).toBeVisible();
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
      expect(shown.filter(c => /Ship the report/.test(c))[0], day).toMatch(current ? /^This week/ : /^Dec 28, 2026 – Jan 3, 2027/);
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
  await readable(page, 'After midnight'); await readable(page, 'Before midnight');
  await expect(page.locator('#wr-overall')).toHaveValue('After midnight');
});

test('both names hold a plan: the right name is in the form, the other is announced and shown, and saving replaces neither unseen', async ({ page }) => {
  const weekly = { '2026-W53': plan('Right name', at('2026-12-24')), '2027-W00': plan('Old name', at('2026-12-25')) };
  await openApp(page, at('2026-12-26'), { weekly });
  await expect(page.locator('#wp-p1')).toHaveValue('Right name');
  await expect(page.locator('#weekly-plan-saved')).toContainText('another version is below, in Saved reviews and plans');
  expect((await cards(page))[0]).toMatch(/Right name.*another version, saved Dec 25.*Old name/i);
  await readable(page, 'Right name'); await readable(page, 'Old name');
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
  // The same field typed in on both: held, with a message, however often the field is left, until its text is changed.
  await page.locator('#wr-overall').fill('Typed here');
  await arrive('Third', '2026-12-30');
  await page.locator('#wr-overall').blur();
  await expect(page.locator('#toast')).toContainText('Not saved: another device changed this too');
  expect((await cards(page))[0]).toContain('Third');
  await readable(page, 'Third');
  await expect(page.locator('#wr-overall')).toHaveValue('Typed here');
  for (let i = 0; i < 3; i++) {
    expect((await stored(page)).remote['2026-W53'].overall).toBe('Third');
    await page.locator('#wr-overall').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#toast')).toContainText('Not saved: another device changed this too');
    await expect(page.locator('#weekly-review-saved')).toContainText('not all saved');
  }
  await page.evaluate(() => { showView('today'); showView('reflect'); renderReflectView(); });
  await expect(page.locator('#wr-overall')).toHaveValue('Typed here'); // opening the page again keeps the held words
  await page.locator('#wr-overall').fill('Typed here, and Third');
  await page.locator('#wr-overall').blur();
  expect((await stored(page)).remote['2026-W53'].overall).toBe('Typed here, and Third');
  await expect(page.locator('#weekly-review-saved')).not.toContainText('not all saved');
});

// ── Round 2 (review of eb968d7) ──
const W = '2026-W53', DEC = (d, t) => at(`2026-12-${d}`, t);
const saveReview = async (page, text) => { await page.locator('#wr-overall').fill(text); await page.locator('#wr-overall').blur(); };
const savePlan = async page => {
  const button = page.locator('#view-reflect').getByRole('button', { name: 'Save plan' });
  await button.evaluate(el => { window.__planClicks = 0; el.addEventListener('click', () => { window.__planClicks++; }, { once: true }); });
  await button.click();
  expect(await page.evaluate(() => window.__planClicks), 'the click reached "Save plan"').toBe(1);
};
const arrive = (page, record, name = W) => page.evaluate(({ path, record }) => __fb.remote(path, record), { path: `rooms/${ROOM}/weeklyReviews/${name}`, record });
const weeklyWrites = page => page.evaluate(() => __fb.writes.filter(w => w.path.includes('weeklyReviews')));

for (const [name, server, mine, expected] of [
  ['the server has no plan', null, plan('Offline plan', DEC(23)), 'Offline plan'],
  ['the server has an older plan', plan('Older', DEC(22)), plan('Offline plan', DEC(23)), 'Offline plan'],
  ['the server has a newer plan', plan('Newer', DEC(24)), plan('Offline plan', DEC(23)), 'Newer'],
  ['the server has a plan saved at the same moment', plan('Server', DEC(23)), plan('Mine', DEC(23)), 'Server'],
  ['the plan has no save time and the server has none', null, { plan: { p1: 'No time' } }, 'No time'],
  ['neither plan has a save time', { plan: { p1: 'Server' } }, { plan: { p1: 'Mine' } }, 'Server'],
  ['only the plan here has a save time', { plan: { p1: 'Server' } }, plan('Mine', DEC(23)), 'Mine'],
]) test(`a plan saved without signal, then a review: ${name}`, async ({ page }) => {
  await openApp(page, DEC(29), { weekly: server ? { [W]: server } : {}, local: { [W]: mine } });
  expect(await weeklyWrites(page)).toEqual([]); // connecting alone sends nothing
  await saveReview(page, 'Review online');
  const { remote } = await stored(page);
  expect(remote[W]).toMatchObject({ overall: 'Review online', plan: { p1: expected } });
  if (expected !== 'Server' && expected !== 'Newer') expect(remote[W].plan).toEqual(mine.plan);
});

test('a review saved without signal, then a plan for the same week: the whole review is sent, an older version is told', async ({ page }) => {
  const mine = { ...review('Offline review', DEC(24, '09:00')), drain: 'Phone', stats: { deepHrs: '1.0', deepPct: 5, wasteMin: 3 } };
  await openApp(page, DEC(26), { weekly: { [W]: { ...review('Older review', DEC(23)), priorities: 'gone' } }, local: { [W]: mine } });
  await page.locator('#wp-p1').fill('Plan online');
  await savePlan(page);
  const record = (await stored(page)).remote[W], stamps = (await weeklyWrites(page)).filter(w => w.path.endsWith('/_savedAt')).map(w => w.value);
  expect(record).toMatchObject({ overall: 'Offline review', drain: 'Phone', savedAt: mine.savedAt, stats: mine.stats, plan: { p1: 'Plan online' } });
  expect(record.priorities).toBeUndefined();
  expect(stamps).toEqual([record._savedAt - 1, record._savedAt]); // an older version takes the completed record too
});

for (const [name, server, expected] of [['none', null, 'Offline plan'], ['a newer one', plan('Newer', DEC(24)), 'Newer']]) {
  test(`the server's copy is not loaded yet: it decides when it answers (it has ${name})`, async ({ page }) => {
    await openApp(page, DEC(29), { weekly: server ? { [W]: server } : {}, local: { [W]: plan('Offline plan', DEC(23)) }, hold: true });
    await saveReview(page, 'Review online');
    await saveReview(page, 'Review online');
    expect((await weeklyWrites(page)).filter(w => /plan/.test(w.path))).toEqual([]); // unknown is not empty
    await page.evaluate(room => __fb.release(room), ROOM);
    await expect.poll(async () => (await stored(page)).remote[W].plan?.p1).toBe(expected);
    expect((await stored(page)).remote[W].overall).toBe('Review online');
  });
}

test('without a save nothing is sent when the server answers', async ({ page }) => {
  await openApp(page, DEC(29), { local: { [W]: plan('Offline plan', DEC(23)) }, hold: true });
  await page.evaluate(room => __fb.release(room), ROOM);
  await page.waitForTimeout(200);
  expect(await weeklyWrites(page)).toEqual([]);
});

test('an old-name plan that was never sent goes to the server as it is; one that is there is never replaced', async ({ page }) => {
  const old = { ...plan('Offline on the old version', DEC(25)), _savedAt: DEC(25) };
  await openApp(page, DEC(29), { local: { '2027-W00': old } });
  await saveReview(page, 'Review online');
  let { remote } = await stored(page);
  expect(remote['2027-W00']).toEqual(old);
  expect(remote[W].plan).toBeUndefined();
  await page.evaluate(({ room, record }) => { const path = `rooms/${room}/weeklyReviews/2027-W00`; __fb.remote(path, record); }, { room: ROOM, record: plan('Other old text', DEC(24)) });
  await saveReview(page, 'Review again');
  ({ remote } = await stored(page));
  expect(remote['2027-W00']).toEqual(plan('Other old text', DEC(24)));
});

test('review: a field filled on another device survives Tab after Tab, a click away and a save here', async ({ page }) => {
  await openApp(page, DEC(29), { weekly: { [W]: review('Start', DEC(28)) } });
  await page.locator('#wr-overall').click();
  await page.keyboard.press('End');
  await page.keyboard.type(', more');
  await arrive(page, { ...review('Start', DEC(29, '19:00')), drain: 'Phone waste' });
  await page.keyboard.type(' typed');
  await expect(page.locator('#wr-overall')).toHaveValue('Start, more typed');
  await page.keyboard.press('Tab');
  for (let i = 0; i < 3; i++) {
    expect((await stored(page)).remote[W]).toMatchObject({ overall: 'Start, more typed', drain: 'Phone waste' });
    await expect(page.locator('#wr-drain')).toHaveValue('Phone waste');
    if (i === 0) await page.keyboard.press('Tab'); else await page.locator('#reflect-history').click();
  }
  // Typed in both "biggest win" (also changed there) and "one change": the second is saved, the first is held.
  await page.locator('#wr-overall').fill('Mine');
  await arrive(page, { ...review('Theirs', DEC(30)), drain: 'Phone waste' });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('New habit');
  await page.keyboard.press('Tab');
  expect((await stored(page)).remote[W]).toMatchObject({ overall: 'Theirs', drain: 'Phone waste', nextweek: 'New habit' });
  await expect(page.locator('#wr-overall')).toHaveValue('Mine');
  await expect(page.locator('#toast')).toContainText('Not saved: another device changed this too');
});

test('review: a field emptied on purpose is saved empty, one emptied elsewhere empties here, and emptying never removes unseen words', async ({ page }) => {
  await openApp(page, DEC(29), { weekly: { [W]: { ...review('Win', DEC(28)), drain: 'Waste', nextweek: 'Change' } } });
  await page.locator('#wr-overall').fill('');
  await arrive(page, { ...review('Win', DEC(29, '19:00')), drain: '', nextweek: 'Change' });
  await page.keyboard.press('Tab');
  expect((await stored(page)).remote[W]).toMatchObject({ overall: '', drain: '', nextweek: 'Change' });
  await expect(page.locator('#wr-drain')).toHaveValue('');
  await page.locator('#wr-nextweek').fill('');
  await arrive(page, { ...review('', DEC(30)), nextweek: 'Change, longer' });
  await page.keyboard.press('Tab');
  await page.locator('#wr-nextweek').focus();
  await page.keyboard.press('Tab');
  expect((await stored(page)).remote[W].nextweek).toBe('Change, longer');
});

test('plan: Save changes only what was typed here; a priority typed on both devices is held until it is changed', async ({ page }) => {
  const saved = (p1, p2, t) => ({ plan: { ...plan(p1, t).plan, p2 } });
  await openApp(page, DEC(24), { weekly: { [W]: saved('P1', 'P2', DEC(23)) } });
  await page.locator('#wp-p2').fill('P2 mine');
  await arrive(page, saved('P1 theirs', 'P2', DEC(24, '19:00')));
  await savePlan(page);
  await savePlan(page);
  expect((await stored(page)).remote[W].plan).toMatchObject({ p1: 'P1 theirs', p2: 'P2 mine' });
  await page.locator('#wp-p1').fill('P1 mine');
  await arrive(page, saved('P1 again', 'P2 mine', DEC(25)));
  for (let i = 0; i < 3; i++) {
    await savePlan(page);
    await expect(page.locator('#toast')).toContainText('Not saved: another device changed this too');
    expect((await stored(page)).remote[W].plan.p1).toBe('P1 again');
  }
  expect((await cards(page))[0]).toContain('P1 again');
  await readable(page, 'P1 again');
  await page.locator('#wp-p1').fill('P1 both');
  await savePlan(page);
  await expect(page.locator('#toast')).toContainText('Plan saved');
  expect((await stored(page)).remote[W].plan).toMatchObject({ p1: 'P1 both', p2: 'P2 mine' });
  await page.locator('#wp-p2').fill('');
  await savePlan(page);
  expect((await stored(page)).remote[W].plan).toMatchObject({ p1: 'P1 both', p2: '' });
});

// ── Round 3 (recheck of afe21ca) ── typed here, changed on another device, Trends opened again before any message.
const FIELDS = { review: { overall: 'wr-overall', drain: 'wr-drain', nextweek: 'wr-nextweek' },
  plan: { p1: 'wp-p1', p2: 'wp-p2', p3: 'wp-p3', deepgoal: 'wp-deepgoal', avoid: 'wp-avoid' } };
const NOW = { review: DEC(29), plan: DEC(24) };
const HELD = 'Not saved: another device changed this too';
const TEXT = { start: ['Start', '10'], mine: ['Finish', '2'], theirs: ['Finish the tax form', '25'], later: ['Call Ana first', '31'] };
const text = (kind, field) => TEXT[kind][field === 'deepgoal' ? 1 : 0];
const record = (part, kind, t, only) => {
  const fields = Object.fromEntries(Object.keys(FIELDS[part]).map(f => [f, (only && f !== only) || !kind ? '' : text(kind, f)]));
  return part === 'plan' ? { plan: { ...fields, savedAt: t, _savedAt: t }, _savedAt: t } : { ...fields, savedAt: t, _savedAt: t };
};
const box = (page, part, field) => page.locator(`#${FIELDS[part][field]}`);
/** Typing at the end of the field. Nothing is saved: a review field saves only when it is left. */
const typeOn = async (page, part, field, more) => { await box(page, part, field).focus(); await page.keyboard.press('End'); await page.keyboard.type(more); };
/** Another tab and back. A review field is not left for it, because leaving one saves it: there the page is drawn again in place. */
const reopen = (page, part) => page.evaluate(part => { if (part === 'plan') { showView('today'); showView('reflect'); } renderReflectView(); }, part);
/** Saves as a person does and returns the message that this save showed. */
const save = async (page, part, field) => {
  await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
  if (part === 'plan') await savePlan(page); else { await box(page, part, field).focus(); await box(page, part, field).blur(); }
  return page.locator('#toast').textContent();
};

for (const part of ['review', 'plan']) for (const [state, before, name] of [['no earlier text', null, W], ['an earlier text', 'start', W], ['an earlier text under the old name', 'start', '2027-W00']]) {
  const weekly = before ? { [name]: record(part, before, NOW[part] - 864e5) } : {};
  const onServer = async (page, field, week = name) => { const r = (await stored(page)).remote[week]; return (part === 'plan' ? r?.plan : r)?.[field]; };
  /** Every field in turn, each from the same start: typed here and not saved, then changed on the other device. */
  const eachField = async (page, run) => {
    test.setTimeout(120000); // up to five page loads
    for (const [i, field] of Object.keys(FIELDS[part]).entries()) await test.step(field, async () => {
      if (page.url() === 'about:blank') await openApp(page, NOW[part], { weekly });
      else { await page.evaluate(() => sessionStorage.clear()); await page.reload(); await ready(page); }
      await box(page, part, field).fill(text('mine', field));
      await arrive(page, record(part, 'theirs', NOW[part] - 36e5, before ? null : field), name);
      await reopen(page, part);
      await expect(box(page, part, field)).toHaveValue(text('mine', field));
      await run(field, i);
    });
  };

  test(`${part}, ${state}: typing on after Trends was opened again replaces nothing before the message; after it, it does`, async ({ page }) => {
    await eachField(page, async (field, i) => {
      if (i % 2) await reopen(page, part); // opened again once, or twice
      await typeOn(page, part, field, '1');
      expect(await save(page, part, field)).toContain(HELD);
      expect(await onServer(page, field)).toBe(text('theirs', field));
      expect((await cards(page))[0]).toContain(text('theirs', field));
      await expect(page.locator('#reflect-history dd').getByText(text('theirs', field) + (field === 'deepgoal' ? 'h' : ''), { exact: true }).first()).toBeVisible(); // the week is open
      // Shown: typing now replaces it, also when Trends is opened again first.
      await reopen(page, part);
      await typeOn(page, part, field, '2');
      await reopen(page, part);
      expect(await save(page, part, field)).not.toContain(HELD);
      expect(await onServer(page, field, W)).toBe(text('mine', field) + '12');
      if (name !== W) expect(await onServer(page, field)).toBe(text('theirs', field)); // the old record is never rewritten
    });
  });

  test(`${part}, ${state}: a newer text that arrives after the message is shown too before it can be replaced`, async ({ page }) => {
    await eachField(page, async (field, i) => {
      expect(await save(page, part, field)).toContain(HELD);
      await typeOn(page, part, field, '2');
      await arrive(page, record(part, 'later', NOW[part] - 18e5, before ? null : field), name);
      if (i % 2) await reopen(page, part);
      await typeOn(page, part, field, '3');
      expect(await save(page, part, field)).toContain(HELD);
      expect(await onServer(page, field)).toBe(text('later', field));
      expect((await cards(page))[0]).toContain(text('later', field));
      await expect(page.locator('#reflect-history dd').getByText(text('later', field) + (field === 'deepgoal' ? 'h' : ''), { exact: true }).first()).toBeVisible(); // the week is open
      await typeOn(page, part, field, '4');
      expect(await save(page, part, field)).not.toContain(HELD);
      expect(await onServer(page, field, W)).toBe(text('mine', field) + '234');
    });
  });

  for (const [when, left] of before ? [['after the message', before], ['after the message', null], ['before the message', before]] : [['after the message', null], ['before the message', null]]) {
    test(`${part}, ${state}: own words ${left ? 'changed back' : 'removed'} ${when}: the other device's text comes back and stays`, async ({ page }) => {
      await eachField(page, async field => {
        if (when.startsWith('after')) expect(await save(page, part, field)).toContain(HELD);
        await box(page, part, field).fill(left ? text(left, field) : '');
        expect(await save(page, part, field)).not.toContain(HELD);
        await expect(box(page, part, field)).toHaveValue(text('theirs', field));
        await save(page, part, field);
        expect(await onServer(page, field)).toBe(text('theirs', field));
        // Now it is in the field, so it can be emptied on purpose.
        await box(page, part, field).fill('');
        await save(page, part, field);
        expect(await onServer(page, field, W)).toBe('');
      });
    });
  }
}

// TASK-130: a save got this device's own time, also when the text it replaces has a later one. The device with the fast clock
// then kept its old text, showed it, and sent it back over the newer save with its next save. After a year the clock is right again.
for (const part of ['review', 'plan']) for (const [ahead, ms, still] of [['an hour', 36e5, 36e5], ['a day', 864e5, 864e5], ['a year', 365 * 864e5, 0]]) for (const [how, mine] of [['emptied', ''], ['changed', 'Call Ana first']]) {
  test(`${part}: a text from a device whose clock is ${ahead} ahead, then ${how} here: the old text does not come back`, async ({ page, context }) => {
    const [first, second] = Object.keys(FIELDS[part]), there = record(part, 'theirs', NOW[part] + ms, first);
    const text = (record, field = first) => (part === 'plan' ? record.plan : record)[field];
    await openApp(page, NOW[part], { weekly: { [W]: there } });
    await box(page, part, first).fill(mine);
    await save(page, part, first);
    const server = (await stored(page)).remote[W];
    expect(text(server)).toBe(mine);
    // The other device still remembers its own text and hears this save.
    const other = await context.newPage();
    await openApp(other, NOW[part] + still + 6e4, { weekly: { [W]: server }, local: { [W]: there } });
    await expect.soft(box(other, part, first)).toHaveValue(mine);
    await box(other, part, second).fill('Something else');
    await save(other, part, second);
    const back = (await stored(other)).remote[W];
    expect([text(back), text(back, second)]).toEqual([mine, 'Something else']);
    // Its next save is not ignored here either, and neither is the one after that.
    await arrive(page, back);
    await reopen(page, part);
    await expect(box(page, part, second)).toHaveValue('Something else');
    await box(page, part, second).fill('Third save');
    await save(page, part, second);
    await arrive(other, (await stored(page)).remote[W]);
    await reopen(other, part);
    await expect(box(other, part, second)).toHaveValue('Third save');
  });
}

for (const part of ['review', 'plan']) test(`${part}: a device on an older version takes the new text, also when only the server has the latest time of the record`, async ({ page }) => {
  const field = Object.keys(FIELDS[part])[0], T = NOW[part] + 36e5, there = record(part, 'theirs', T, field);
  await openApp(page, NOW[part], { weekly: { [W]: { ...there, _savedAt: T + 5 } }, local: { [W]: { ...there, _savedAt: T } } });
  await box(page, part, field).fill('Call Ana first');
  await save(page, part, field);
  const now = (await stored(page)).remote[W];
  expect(now._savedAt, 'the first versions compare only this').toBeGreaterThan(T + 5);
  expect((part === 'plan' ? now.plan : now).savedAt, '6ae42cb2 compares this').toBeGreaterThan(T);
});

// ── TASK-131 ── leaving a review box saves; what that drew moved "Save plan" away under the press, and no click came.
// Real mouse, the app's own smooth scrolling on. The review has no button of its own: leaving the box is its save.
const planButton = page => page.locator('#view-reflect').getByRole('button', { name: 'Save plan' });
const unsaved = page => page.locator('#weekly-plan-unsaved');
const middle = async locator => { const b = await locator.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2].map(Math.round); };
const atEnd = async (page, width, text) => {
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(text => { document.documentElement.style.setProperty('scroll-behavior', 'smooth', 'important'); document.documentElement.style.fontSize = text === 100 ? '' : `${text}%`; }, text);
};
const settle = async page => { let y; do { y = await page.evaluate(() => scrollY); await page.waitForTimeout(200); } while (y !== await page.evaluate(() => scrollY)); };
for (const [width, text] of [[1280, 100], [1280, 200], [390, 100], [390, 200], [320, 200]]) for (const [before, weekly] of [['nothing saved yet', {}], ['an earlier plan', { [W]: plan('Old text', DEC(20)) }]]) {
  test(`from a review box straight to "Save plan", ${before}: both are saved (${width} px, ${text}% text)`, async ({ page }) => {
    await openApp(page, DEC(24), { weekly });
    await atEnd(page, width, text);
    await box(page, 'plan', 'p1').fill('New text');
    await box(page, 'review', 'nextweek').fill('A review text');
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await planButton(page).scrollIntoViewIfNeeded();
    await settle(page);
    const place = await middle(planButton(page));
    await page.evaluate(() => { __fb.writes.length = 0; });
    await page.mouse.move(...place);
    await page.mouse.down();
    await page.waitForTimeout(150);
    expect(await middle(planButton(page)), 'the button stays under the press').toEqual(place);
    await page.mouse.up();
    await expect(page.locator('#toast')).toHaveText('Plan saved ✓');
    const { remote } = await stored(page);
    expect(remote[W].plan.p1).toBe('New text');
    expect(remote['2026-W52'].nextweek).toBe('A review text');
    expect((await weeklyWrites(page)).filter(w => w.path.endsWith('/plan')), 'one press saves once').toHaveLength(1);
    await expect(page.locator('#weekly-review-saved')).toBeVisible();
    await expect(page.locator('#weekly-plan-saved')).toBeVisible();
    await expect(unsaved(page)).toBeHidden();
    expect((await cards(page)).join()).toMatch(/New text.*A review text/);
  });
}

test('the same with a finger', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, timezoneId: 'America/Phoenix' }), page = await context.newPage();
  await openApp(page, DEC(24));
  await box(page, 'plan', 'p1').fill('New text');
  await box(page, 'review', 'nextweek').fill('A review text');
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await settle(page);
  await page.touchscreen.tap(...await middle(planButton(page)));
  await expect(page.locator('#toast')).toHaveText('Plan saved ✓');
  const { remote } = await stored(page);
  expect([remote[W].plan.p1, remote['2026-W52'].nextweek]).toEqual(['New text', 'A review text']);
  await context.close();
});

for (const [width, text] of [[1280, 100], [390, 100], [390, 200]]) for (const by of [-90, 90]) {
  test(`the page still scrolls under the press on "Save plan": it is saved once (${width} px, ${text}% text, ${by} px)`, async ({ page }) => {
    await openApp(page, DEC(24), { weekly: { [W]: plan('Old text', DEC(20)) } });
    await atEnd(page, width, text);
    await box(page, 'plan', 'p1').fill('New text');
    await expect(async () => { // the page's own smooth scroll to the box can still run and end elsewhere: then the press would miss the screen
      await planButton(page).evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      if (by > 0) await page.evaluate(by => scrollBy({ top: -by, behavior: 'instant' }), by); // room to move down
      await settle(page);
      await expect(planButton(page)).toBeInViewport({ ratio: 1, timeout: 500 });
    }).toPass({ timeout: 15_000 });
    const [x, y] = await middle(planButton(page));
    await page.evaluate(() => { __fb.writes.length = 0; });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.evaluate(by => scrollBy({ top: by, behavior: 'instant' }), by);
    expect((await middle(planButton(page)))[1], 'the button moved').not.toBe(y);
    await page.mouse.up();
    await expect(page.locator('#toast')).toHaveText('Plan saved ✓');
    expect((await weeklyWrites(page)).filter(w => w.path.endsWith('/plan')).map(w => w.value.p1)).toEqual(['New text']);
    await expect(unsaved(page)).toBeHidden();
  });
}

test('sliding off "Save plan" is no press: nothing is saved and the page says so beside the button', async ({ page }) => {
  await openApp(page, DEC(24), { weekly: { [W]: plan('Old text', DEC(20)) } });
  await box(page, 'plan', 'p1').fill('New text');
  await planButton(page).scrollIntoViewIfNeeded();
  const [x, y] = await middle(planButton(page));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 60, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect((await stored(page)).remote[W].plan.p1).toBe('Old text');
  await expect(unsaved(page)).toBeInViewport();
  await expect(page.locator('#weekly-plan-saved')).toBeHidden();
  await savePlan(page);
  await expect(unsaved(page)).toBeHidden();
  await expect(page.locator('#weekly-plan-saved')).toBeVisible();
});

// ── Review of e1fd89a0 ──
// M1: two devices that both know a text from a fast clock, and have not heard each other, save with the same time.
for (const part of ['review', 'plan']) for (const how of ['left alone', 'loaded again', 'typed on']) {
  test(`${part}: two devices save after the same fast text without hearing each other: the later text stays (the first device is ${how})`, async ({ page, browser }) => {
    const [first, second] = Object.keys(FIELDS[part]), fast = record(part, 'theirs', NOW[part] + 864e5, first);
    const text = (record, field = first) => (part === 'plan' ? record.plan : record)[field], time = record => (part === 'plan' ? record.plan : record).savedAt;
    await openApp(page, NOW[part], { weekly: { [W]: fast } });
    await box(page, part, first).fill('A old');
    await save(page, part, first);
    const context = await browser.newContext({ timezoneId: 'America/Phoenix' }), other = await context.newPage(); // its own storage
    await openApp(other, NOW[part] + 36e5, { weekly: { [W]: fast } });
    await box(other, part, first).fill('C newer');
    await save(other, part, first);
    const newer = (await stored(other)).remote[W];
    expect(time(newer), 'the case: the same time').toBe(time((await stored(page)).remote[W]));
    if (how === 'typed on') await box(page, part, first).fill('A typed on');
    await arrive(page, newer);
    if (how === 'loaded again') { await page.reload(); await ready(page); }
    if (how === 'typed on') { // held, as any text that another device changed (DECISIONS #78)
      expect(await save(page, part, first)).toContain(HELD);
      await expect(box(page, part, first)).toHaveValue('A typed on');
      await readable(page, 'C newer');
    } else {
      await reopen(page, part);
      await expect(box(page, part, first)).toHaveValue('C newer');
    }
    await box(page, part, second).fill('More');
    await save(page, part, second);
    const last = (await stored(page)).remote[W];
    expect([text(last), text(last, second)]).toEqual(['C newer', 'More']);
    await arrive(other, last);
    await reopen(other, part);
    await expect(box(other, part, first)).toHaveValue('C newer');
    await expect(box(other, part, second)).toHaveValue('More');
    await context.close();
  });
}

// S1: only a page that moved makes a release beside the button a press.
for (const [name, by, slide, saves] of [['the page stands still, 8 px off the edge', 0, 8, 0], ['the page moves and the pointer slides away', -90, 40, 0], ['the page moves and the pointer stays', -90, 0, 1]]) {
  test(`release beside "Save plan": ${name}`, async ({ page }) => {
    await openApp(page, DEC(24), { weekly: { [W]: plan('Old text', DEC(20)) } });
    await box(page, 'plan', 'p1').fill('New text');
    await planButton(page).evaluate(el => el.scrollIntoView({ block: 'center' }));
    const b = await planButton(page).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height - 3;
    await page.evaluate(() => { __fb.writes.length = 0; });
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (by) await page.evaluate(by => scrollBy({ top: by }), by);
    if (slide) await page.mouse.move(x, y + slide);
    await page.mouse.up();
    await page.waitForTimeout(100);
    expect((await weeklyWrites(page)).filter(w => w.path.endsWith('/plan'))).toHaveLength(saves);
    if (!saves) await expect(unsaved(page)).toBeVisible();
  });
}

// S2: the release goes to another window, or the browser takes the press away. Nothing may wait for it.
for (const end of ['blur', 'pointercancel', 'pagehide']) test(`a press that ends without a release (${end}): the page is drawn at once, and the labels are right`, async ({ page }) => {
  await openApp(page, DEC(24));
  await box(page, 'review', 'nextweek').fill('A review text');
  await planButton(page).scrollIntoViewIfNeeded();
  await page.mouse.move(...await middle(planButton(page)));
  await page.mouse.down();
  await expect(page.locator('#reflect-history .tb-fold')).toHaveCount(0);
  await page.evaluate(end => window.dispatchEvent(new Event(end)), end);
  await expect(page.locator('#reflect-history .tb-fold')).toHaveCount(1);
  await box(page, 'plan', 'p1').evaluate(el => { el.focus(); });
  await page.keyboard.type('New text');
  await planButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#weekly-plan-saved')).toBeVisible();
  await expect(unsaved(page)).toBeHidden();
  await page.mouse.up();
  expect((await stored(page)).remote[W].plan.p1).toBe('New text');
});

// S3: the storage of this device is full, so the save is kept nowhere.
for (const part of ['review', 'plan']) for (const state of ['nothing saved yet', 'an earlier text']) test(`${part}: a save that cannot be stored says so and is never called saved (${state})`, async ({ page }) => {
  const field = Object.keys(FIELDS[part])[0], badge = page.locator(`#weekly-${part}-saved`), weekly = state === 'an earlier text' ? { [W]: record(part, 'start', NOW[part] - 36e5) } : {};
  await openApp(page, NOW[part], { weekly });
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    window.__makeRoom = () => { Storage.prototype.setItem = write; };
    Storage.prototype.setItem = function (key, value) { if (String(key).startsWith('ta3-weekly-reviews')) throw new DOMException('full', 'QuotaExceededError'); return write.call(this, key, value); };
  });
  await box(page, part, field).fill('New text');
  expect(await save(page, part, field)).toContain("Not saved: this device's storage is full");
  for (let i = 0; i < 2; i++) {
    await expect(badge).toBeHidden();
    if (part === 'plan') await expect(unsaved(page)).toBeVisible();
    await expect(box(page, part, field)).toHaveValue('New text');
    expect((await cards(page)).join()).not.toContain('New text');
    await reopen(page, part);
  }
  const { remote, local } = await stored(page);
  expect([remote || {}, local]).toEqual([weekly, weekly]);
  await page.evaluate(() => __makeRoom());
  await save(page, part, field);
  await expect(badge).toBeVisible();
  const after = (await stored(page)).remote[W];
  expect((part === 'plan' ? after.plan : after)[field]).toBe('New text');
});

for (const part of ['review', 'plan']) test(`${part}: "Saved" is never shown beside text that is not saved`, async ({ page }) => {
  const field = Object.keys(FIELDS[part])[0], badge = page.locator(`#weekly-${part}-saved`), saved = record(part, 'start', NOW[part] - 36e5);
  await openApp(page, NOW[part], { weekly: { [W]: saved } });
  await expect(badge).toBeVisible();
  const top = () => box(page, part, field).evaluate(el => Math.round(el.getBoundingClientRect().top + scrollY)), place = await top();
  await typeOn(page, part, field, ' more');
  await expect(badge).toBeHidden();
  expect(await top(), 'typing moves nothing above it').toBe(place);
  await reopen(page, part);
  await expect(badge).toBeHidden();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
  await expect(badge).toBeVisible(); // back to what is saved
  await box(page, part, field).fill('New text');
  await save(page, part, field);
  await expect(badge).toBeVisible();
  // Held (DECISIONS #78): "not all saved" is true and stays.
  await box(page, part, field).fill('Mine');
  await arrive(page, record(part, 'theirs', NOW[part] + 36e5, field));
  expect(await save(page, part, field)).toContain(HELD);
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('not all saved');
  if (part === 'plan') await expect(unsaved(page)).toBeVisible();
});

for (const part of ['review', 'plan']) {
  test(`${part}: a field emptied here before the message is held, and the user is not stuck`, async ({ page }) => {
    const field = Object.keys(FIELDS[part])[0], server = async () => { const r = (await stored(page)).remote[W]; return (part === 'plan' ? r.plan : r)[field]; };
    await openApp(page, NOW[part], { weekly: { [W]: record(part, 'start', NOW[part] - 864e5) } });
    await box(page, part, field).fill('');
    await arrive(page, record(part, 'theirs', NOW[part] - 36e5));
    await reopen(page, part);
    for (let i = 0; i < 2; i++) { expect(await save(page, part, field)).toContain(HELD); expect(await server()).toBe('Finish the tax form'); }
    await typeOn(page, part, field, 'Mine');
    expect(await save(page, part, field)).not.toContain(HELD);
    expect(await server()).toBe('Mine');
  });

  test(`${part}: a reload shows the other device's text, before and after the message; then typing replaces it`, async ({ page }) => {
    const [field, other] = Object.keys(FIELDS[part]), server = async () => { const r = (await stored(page)).remote[W]; return (part === 'plan' ? r.plan : r); };
    await openApp(page, NOW[part], { weekly: { [W]: record(part, 'start', NOW[part] - 864e5) } });
    for (const [told, kind] of [[false, 'theirs'], [true, 'later']]) {
      await box(page, part, field).fill('Finish');
      await arrive(page, record(part, kind, NOW[part] + (told ? 36e5 : -36e5)));
      await reopen(page, part);
      if (told) expect(await save(page, part, field)).toContain(HELD);
      await moveTo(page, NOW[part] + (told ? 72e5 : 0));
      await expect(box(page, part, field)).toHaveValue(text(kind, field));
      await typeOn(page, part, field, ', more');
      expect(await save(page, part, field)).not.toContain(HELD);
      expect(await server()).toMatchObject({ [field]: text(kind, field) + ', more', [other]: text(kind, other) });
    }
  });
}

// ── Review of the combined tabs ── a week closed earlier in the session opens when a message sends the user there.
const savedWeek = page => page.locator(`#reflect-history [data-tb-fold="history-${W}"]`);
const closeWeek = async page => { await savedWeek(page).locator('summary').click(); await expect(savedWeek(page)).not.toHaveAttribute('open'); };

for (const part of ['review', 'plan']) {
  test(`${part}: a saved week closed before opens with the message, and can be closed again`, async ({ page }) => {
    const field = Object.keys(FIELDS[part])[0];
    await openApp(page, NOW[part], { weekly: { [W]: record(part, 'start', NOW[part] - 864e5, field) } });
    await savedWeek(page).locator('summary').click();
    await closeWeek(page);
    await box(page, part, field).fill('Finish');
    await arrive(page, record(part, 'theirs', NOW[part] - 36e5, field));
    expect(await save(page, part, field)).toContain(HELD);
    await readable(page, 'Finish the tax form');
    // Closed again after the message: it stays closed, also when Trends is opened again.
    await closeWeek(page);
    await reopen(page, part);
    await expect(savedWeek(page)).not.toHaveAttribute('open');
    if (part === 'review') { // leaving the field shows the message during the press on the week: the press must not shut it again
      await box(page, part, field).focus();
      await savedWeek(page).locator('summary').click();
      await expect(page.locator('#toast')).toContainText(HELD);
      await readable(page, 'Finish the tax form');
      await closeWeek(page);
    }
    // The next message sends the user there again.
    expect(await save(page, part, field)).toContain(HELD);
    await readable(page, 'Finish the tax form');
    await closeWeek(page);
  });
}

test('another version: a saved week closed before opens when the note about it appears, and can be closed again', async ({ page }) => {
  await openApp(page, DEC(24), { weekly: { [W]: plan('Right name', DEC(23)) } });
  await savedWeek(page).locator('summary').click();
  await closeWeek(page);
  await arrive(page, plan('Old name', DEC(22)), '2027-W00');
  await reopen(page, 'plan');
  await expect(page.locator('#weekly-plan-saved')).toContainText('another version is below');
  await readable(page, 'Old name');
  await closeWeek(page);
  await reopen(page, 'plan');
  await expect(savedWeek(page)).not.toHaveAttribute('open');
});

test('two names: a field filled elsewhere under the right name is taken in while the old text is on screen', async ({ page }) => {
  const old = plan('Old name', DEC(25));
  await openApp(page, DEC(26), { weekly: { '2027-W00': old } });
  await page.locator('#wp-p3').fill('Third here');
  await arrive(page, plan('Right name', DEC(26, '19:00')));
  await savePlan(page);
  const { remote } = await stored(page);
  expect(remote[W].plan).toMatchObject({ p1: 'Right name', p3: 'Third here' });
  expect(remote['2027-W00']).toEqual(old);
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
      .toEqual(['Apr 6 – 12, 2026', 'Jul 20 – 26, 2026', 'Dec 28, 2026 – Jan 3, 2027', 'Dec 28, 2026 – Jan 3, 2027', 'Dec 29, 2025 – Jan 4, 2026', 'Dec 29, 2025 – Jan 4, 2026', 'Jan 4 – 10, 2027']);
    await context.close();
  }
});

test('phone width: the "another version" note and card stay inside the page, also at 200% text', async ({ page }) => {
  await openApp(page, at('2026-12-26'), { weekly: { '2026-W53': plan('Right name', at('2026-12-24')), '2027-W00': plan('Old name', at('2026-12-25')) } });
  for (const [width, text] of [[360, 100], [320, 100], [320, 200], [390, 200]]) {
    await page.setViewportSize({ width, height: 780 });
    await page.evaluate(text => { document.documentElement.style.fontSize = `${text}%`; }, text);
    for (const part of [page.locator('#weekly-plan-saved'), page.locator('#reflect-history h4 .tb-note')]) {
      const box = await part.boundingBox();
      expect(box.x, `${width} ${text}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${width} ${text}`).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} ${text}`).toBeLessThanOrEqual(width);
  }
});

// ── An emptied plan field ── a hosted run found the old text still on the server: the click had missed the button (see ready()).
// Every order in which the old text could come back is forced here; `old` is what the server had before.
test('a page that would still be scrolling does not make the click on Save plan miss', async ({ page }) => {
  await openApp(page, NOW.plan, { weekly: { [W]: record('plan', 'theirs', NOW.plan - 36e5, 'p1') } });
  await box(page, 'plan', 'p1').fill('');
  // What a slow machine did: while the page scrolls smoothly, it moves on between press and release.
  await page.evaluate(() => addEventListener('mousedown', () => {
    if ([document.documentElement, document.body].some(el => getComputedStyle(el).scrollBehavior === 'smooth')) window.scrollBy({ top: -90, behavior: 'instant' });
  }, { once: true }));
  await savePlan(page);
  expect((await stored(page)).remote[W].plan.p1).toBe('');
});

const old = record('plan', 'theirs', NOW.plan - 36e5, 'p1');
const empty = page => box(page, 'plan', 'p1').fill('');
for (const [order, run, held] of [
  ['the old text is heard again before Save', async page => { await empty(page); await arrive(page, old); await savePlan(page); }],
  ['Trends is opened and drawn again before Save', async page => { await empty(page); await reopen(page, 'plan'); await reopen(page, 'plan'); await savePlan(page); }],
  ['Save is pressed twice', async page => { await empty(page); await savePlan(page); await savePlan(page); }],
  ['a review is saved just before', async page => { await empty(page); await saveReview(page, 'Review'); await savePlan(page); }],
  ['the save never reached the server, the page is loaded again, and another field is saved', async page => {
    await empty(page); await savePlan(page); await arrive(page, old);
    await page.reload(); await ready(page);
    await expect(box(page, 'plan', 'p1')).toHaveValue('');
    await box(page, 'plan', 'p2').fill('Second'); await savePlan(page);
  }],
  ['two saves are unconfirmed until the server answers', async page => {
    await empty(page); await savePlan(page); await box(page, 'plan', 'p2').fill('Second'); await savePlan(page);
    await page.evaluate(room => __fb.release(room), ROOM);
  }, true],
]) test(`an emptied plan field stays empty: ${order}`, async ({ page }) => {
  await openApp(page, NOW.plan, { weekly: { [W]: old }, hold: !!held });
  await expect(box(page, 'plan', 'p1')).toHaveValue('Finish the tax form');
  await run(page);
  await expect(box(page, 'plan', 'p1')).toHaveValue('');
  const { remote, local } = await stored(page);
  expect([remote[W].plan.p1, local[W].plan.p1]).toEqual(['', '']);
});
