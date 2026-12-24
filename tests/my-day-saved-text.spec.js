// TASK-112 — saved text on My Day is shown as text and never becomes part of the page.
// "Yesterday's accountability" put yesterday's waste and avoid text and the names of yesterday's waste entries into
// innerHTML unescaped. An entry takes its name from the plan item it was started from, and a plan item's title can
// come from an AI action (up to 200 characters, not filtered). Only Firebase and the clock are faked.

import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(ROOT, '..');
let appServer = null;
let appUrl = '';
const NOW = Date.parse('2026-09-08T09:00:00Z');

const firebaseStub = `
(() => {
  if (window.firebase) return;
  const snapshot = value => ({ val: () => value, ref: { remove: () => Promise.resolve() } });
  const makeRef = () => ({
    child() { return makeRef(); }, on(e, cb) { if (e === 'value') setTimeout(() => cb(snapshot(null)), 0); return cb; },
    off() {}, once() { return Promise.resolve(snapshot(null)); }, update() { return Promise.resolve(); },
    set() { return Promise.resolve(); }, remove() { return Promise.resolve(); },
    transaction(fn) { return Promise.resolve({ committed: true, snapshot: snapshot(fn(null)) }); },
    push() { const p = makeRef(); p.key = 'k'; return p; },
    onDisconnect() { return { set: () => Promise.resolve(), remove: () => Promise.resolve(), cancel: () => Promise.resolve() }; }
  });
  const auth = () => ({ onAuthStateChanged(cb) { setTimeout(() => cb({ uid: 'u', displayName: 'U', email: 'u@example.test', photoURL: '' }), 0); return () => {}; }, signInWithPopup: () => Promise.resolve(), signOut: () => Promise.resolve() });
  auth.GoogleAuthProvider = function () {}; auth.GoogleAuthProvider.credential = () => ({});
  window.firebase = { apps: [], initializeApp(c) { const a = { config: c }; this.apps.push(a); return a; }, app() { return this.apps[0] || this.initializeApp({}); }, database() { return { ref: makeRef }; }, auth };
})();`;

test.beforeAll(async () => {
  appServer = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
      const filePath = path.resolve(APP_ROOT, `.${decodeURIComponent(pathname)}`);
      if (!filePath.startsWith(APP_ROOT)) { res.writeHead(403).end(); return; }
      const body = await fs.readFile(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'content-type': ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => appServer.listen(0, '127.0.0.1', resolve));
  appUrl = `http://127.0.0.1:${appServer.address().port}/index.html`;
});

test.afterAll(async () => {
  if (appServer) await new Promise(resolve => appServer.close(resolve));
});

async function openApp(page) {
  await page.route('https://www.gstatic.com/firebasejs/**', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now }) => {
    const RealDate = Date;
    window.Date = class MockDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
    localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem('ta3-tz:uid_u', 'Etc/UTC');
    localStorage.setItem('ta3-device-id', 'device-test');
    localStorage.setItem('ta3-settings:uid_u', JSON.stringify({ timezone: 'Etc/UTC', hardMode: true, intervalMin: 30, targetRate: 250, deepGoal: 20, exitDelay: 10, presets: [], activityColors: {}, coachTone: 'analyst', reviewHour: 22, reviewTime: '22:00', sleepTime: '23:00', wakeTime: '07:00', sleepSetupDone: true, templates: [] }));
    localStorage.setItem('ta3-entries:uid_u', '[]'); localStorage.setItem('ta3-focus-redemptions', '[]');
    localStorage.setItem('ta3-reviews', '{}'); localStorage.setItem('ta3-plans:uid_u', '{}');
    localStorage.setItem('ta3-daily-routines-v1', JSON.stringify({ schemaVersion: 1, timezone: 'Etc/UTC', routines: [], manual: {}, links: {}, focus: {}, skips: {} }));
  }, { now: NOW });
  await page.goto(appUrl);
  await page.waitForFunction(() => typeof computeDailySummary === 'function' && typeof hasConfirmedEnergyClassification === 'function');
}

const HOSTILE = `<img src=x class=pwn onerror=window.__pwned=1>`;
const QUOTED = `R&D "pwn' onmouseover="window.__pwned=1" class="pwn`;
const ORDINARY = `R&D <later> "maybe" it's &amp; 5 > 3`;

/** Yesterday's and today's waste entries carry `name`; yesterday's review carries it as waste and avoid text. */
const seed = (page, name, { yesterdayEntries = true } = {}) => page.evaluate(({ now, name, yesterdayEntries }) => {
  const entry = (id, start, activity) => ({ id, tsStart: start, ts: start + 1800000, blockIntervalMin: 30, date: toDateKey(new Date(start)), activity,
    energy: 'waste', originalLabel: 'waste', project: name, category: 'waste' });
  entries = [1, 2, 3, 4].map(i => entry(i, now - (i * 45) * 60000, name));
  if (yesterdayEntries) entries.push(entry(9, now - 86400000, name));
  reviews = { [toDateKey(new Date(now - 86400000))]: { win: '', waste: name, avoid: name, _savedAt: 1 } };
  settings.presets = [{ label: name, energy: 'waste' }];
  settings.learnedEnergy = { [name]: 'waste' };
  _todayRenderKey = '__FORCE__';
  renderToday();
}, { now: NOW, name, yesterdayEntries });

const untouched = async page => {
  await page.waitForTimeout(150); // a broken image reports its error later
  expect(await page.evaluate(() => ({ added: document.querySelectorAll('.pwn, [onmouseover], img[src="x"]').length, ran: window.__pwned }))).toEqual({ added: 0, ran: undefined });
};
const bannerValues = page => page.locator('#yesterday-promise .promise-row-value').allTextContents();

for (const [kind, text] of Object.entries({ hostile: HOSTILE, quoted: QUOTED, ordinary: ORDINARY })) {
  test(`yesterday banner: ${kind} waste, avoid and activity text reads as typed`, async ({ page }) => {
    await openApp(page);
    await seed(page, text, { yesterdayEntries: false });
    expect(await bannerValues(page)).toEqual([text, text]);
    await untouched(page);
    await seed(page, text); // an entry's name replaces the typed waste text
    expect(await bannerValues(page)).toEqual([`${text} (30m)`, text]);
    await untouched(page);
  });

  test(`the rest of My Day: ${kind} names in the timeline, day bar, suggestions, log and recovery windows, and hints`, async ({ page }) => {
    await openApp(page);
    await seed(page, text);
    await page.evaluate(name => {
      showHeroSuggestions(); showRetroSuggestions(); showQuickRetroSuggestions(name);
      renderRecentTaskGrid('ql-recent-tasks', 'ql-recent-wrap', () => {});
      fireBehavioralFeedback(getTodayEntries()[0], getTodayEntries());
      renderAwarenessSignal();
      const state = { shutdownTs: Date.now() - 60000, taskStartTime: Date.now() - 600000, timerStartedAt: Date.now() - 600000, task: name, ownerDeviceId: null };
      const isCurrent = isCurrentTimerRecovery, longTimer = longTimerCheckin;
      isCurrentTimerRecovery = () => true; longTimerCheckin = () => false;
      showRecoveryModal(state);
      isCurrentTimerRecovery = isCurrent; longTimerCheckin = longTimer;
    }, text);
    await untouched(page);
    const shown = await page.evaluate(() => Object.fromEntries(['hero-suggestions', 'quick-retro-suggestions', 'retro-suggestions', 'retro-waste-hint', 'ql-recent-tasks', 'feedback-flash', 'awareness-signal', 'recovery-msg']
      .map(id => [id, document.getElementById(id).textContent])));
    for (const [id, content] of Object.entries(shown)) expect(content, id).toContain(text);
    expect(await page.evaluate(() => [...document.querySelectorAll('#day-bar [title]')].map(el => el.title).filter(t => t !== 'Untracked'))).toEqual([text, text, text, text]);
    // The suggestion still carries the exact text into the field.
    expect(await page.evaluate(() => {
      document.querySelector('#retro-suggestions .hero-sug-item').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      return document.getElementById('retro-activity').value; // read at once: a later redraw of My Day may empty the field
    })).toBe(text);
    await untouched(page);
  });
}
