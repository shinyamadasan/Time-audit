// TASK-109 — one look for Week, Trends, Life, Learning and Career.
//
// The date range (it read "Dec 21 - 2026 (day: 27)"), and the parts of the five tabs whose structure changed:
// the month opens the right day, filters and folds survive a redraw, saved text is escaped, the keyboard stays
// where it was, an empty tab says how to fill it and a real zero stays a zero, and the five tabs fit a small phone.

import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOSTILE = '<img src=x onerror="window.__pwned=1">';
let appServer = null;
let appUrl = '';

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
      const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
      const filePath = path.resolve(APP_ROOT, `.${decodeURIComponent(pathname)}`);
      if (!filePath.startsWith(APP_ROOT)) { res.writeHead(403).end(); return; }
      const body = await fs.readFile(filePath);
      const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' }[path.extname(filePath)];
      res.writeHead(200, { 'content-type': type || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => appServer.listen(0, '127.0.0.1', resolve));
  appUrl = `http://127.0.0.1:${appServer.address().port}/index.html`;
});

test.afterAll(async () => {
  if (appServer) await new Promise(resolve => appServer.close(resolve));
});

test.use({ locale: 'en-US' });

async function openApp(page, { now = '2026-12-24T08:00:00Z', timezone = 'Etc/UTC', weekly = {}, reviews = {} } = {}) {
  await page.route('https://www.gstatic.com/firebasejs/**', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, timezone, weekly, reviews }) => {
    const RealDate = Date;
    window.Date = class MockDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
    localStorage.clear(); sessionStorage.clear();
    sessionStorage.setItem('ta3-session-started', '1');
    const values = {
      'ta3-onboarded': '1', 'ta3-device-id': 'device-test', 'ta3-tz:uid_u': timezone, 'ta3-focus-redemptions': '[]',
      'ta3-settings:uid_u': JSON.stringify({ timezone, hardMode: true, intervalMin: 30, targetRate: 250, deepGoal: 20, exitDelay: 10, presets: [], activityColors: {}, coachTone: 'analyst', reviewHour: 22, reviewTime: '22:00', sleepTime: '23:00', wakeTime: '07:00', sleepSetupDone: true, templates: [] }),
      'ta3-entries:uid_u': '[]', 'ta3-plans:uid_u': '{}',
      'ta3-reviews:uid_u': JSON.stringify(reviews), 'ta3-weekly-reviews:uid_u': JSON.stringify(weekly)
    };
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  }, { now: Date.parse(now), timezone, weekly, reviews });
  await page.goto(appUrl);
  await page.waitForFunction(() => window.renderLifeView && window.renderCapabilityCareer && window.renderLearningPlans && globalThis.getChronaSenseRoomCode?.() === 'uid_u');
}

// [day, start time, activity, energy, minutes, extra]
async function seedEntries(page, rows) {
  await page.evaluate(rows => {
    entries.length = 0;
    rows.forEach(([date, time, activity, energy, minutes, extra], index) => {
      const tsStart = Date.parse(`${date}T${time}:00Z`);
      entries.push({ id: tsStart + index, tsStart, ts: tsStart + minutes * 60000, blockIntervalMin: minutes, date, activity, energy, category: energy, originalLabel: energy, retro: true, onPlan: null, ...extra });
    });
    entries.sort((a, b) => b.ts - a.ts);
  }, rows);
}

const range = page => page.locator('#week-range');

test('a date range reads correctly within a month, across months and across years', async ({ page }) => {
  await openApp(page);
  const read = await page.evaluate(() => [
    formatDateRange('2026-12-21', '2026-12-27'),
    formatDateRange('2026-11-30', '2026-12-06'),
    formatDateRange('2026-12-28', '2027-01-03'),
    formatDateRange('2026-12-24', '2026-12-24'),
    // Leap day, and a range that ends on it.
    formatDateRange('2028-02-28', '2028-03-05'),
    formatDateRange('2028-02-23', '2028-02-29')
  ]);
  expect(read).toEqual([
    'Dec 21 – 27, 2026', 'Nov 30 – Dec 6, 2026', 'Dec 28, 2026 – Jan 3, 2027', 'Dec 24, 2026',
    'Feb 28 – Mar 5, 2028', 'Feb 23 – 29, 2028'
  ]);
});

test('a browser without formatRange still gets a readable range', async ({ page }) => {
  await openApp(page);
  const read = await page.evaluate(() => {
    delete Intl.DateTimeFormat.prototype.formatRange;
    return [formatDateRange('2026-12-21', '2026-12-27'), formatDateRange('2026-12-24', '2026-12-24')];
  });
  expect(read).toEqual(['Dec 21, 2026 – Dec 27, 2026', 'Dec 24, 2026']);
});

for (const [name, now, timezone, expected, earlier] of [
  ['within a month', '2026-12-24T08:00:00Z', 'Etc/UTC', 'Dec 21 – 27, 2026', 'Dec 14 – 20, 2026'],
  ['across months', '2026-12-02T08:00:00Z', 'Etc/UTC', 'Nov 30 – Dec 6, 2026', 'Nov 23 – 29, 2026'],
  ['across years', '2027-01-01T08:00:00Z', 'Etc/UTC', 'Dec 28, 2026 – Jan 3, 2027', 'Dec 21 – 27, 2026']
]) {
  test(`Week shows its range ${name}, in the title row, the share text and the arrows`, async ({ page }) => {
    await openApp(page, { now, timezone });
    await page.evaluate(() => showView('week'));
    await expect(range(page)).toHaveText(expected);
    expect(await page.evaluate(() => weekShareRangeLabel(getWeekDays(weekRangeOffset)))).toBe(expected);
    await expect(page.locator('#week-status')).toHaveText('');

    await page.getByRole('button', { name: 'Earlier week' }).click();
    await expect(range(page)).toHaveText(earlier);
    await expect(page.locator('#week-status')).toHaveText(earlier);
    await expect(page.getByRole('button', { name: 'Earlier week' })).toBeFocused();
    await page.getByRole('button', { name: 'Later week' }).click();
    await expect(range(page)).toHaveText(expected);
    await expect(page.getByRole('button', { name: 'Later week' })).toBeDisabled();
  });
}

test('a saved week keeps its own dates in Trends, also over the new year', async ({ page }) => {
  await openApp(page);
  // ISO weeks: 2026 has 53, and 2024-W01 starts on January 1.
  expect(await page.evaluate(() => ['2026-W52', '2026-W53', '2027-W01', '2024-W01', '2024-W09', 'not a week'].map(formatWeekLabel))).toEqual([
    'Dec 21 – 27, 2026', 'Dec 28, 2026 – Jan 3, 2027', 'Jan 4 – 10, 2027', 'Jan 1 – 7, 2024', 'Feb 26 – Mar 3, 2024', 'not a week'
  ]);
  await page.evaluate(() => { showView('reflect'); renderReflectView(); });
  await expect(page.locator('#weekly-review-range')).toContainText('Dec 21 – 27, 2026');
  await expect(page.locator('#weekly-plan-range')).toContainText('Dec 28, 2026 – Jan 3, 2027');
});

test('a day pressed in the month opens that day in its own week', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [['2026-12-03', '09:00', 'Client website edits', 'deep', 90]]);
  await page.evaluate(() => showView('week'));
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(range(page)).toHaveText('December 2026');
  await page.evaluate(() => openMonthDay('2026-12-03'));
  await expect(range(page)).toHaveText('Nov 30 – Dec 6, 2026');
  await expect(page.locator('#view-week .tb-day[aria-pressed="true"]')).toHaveAccessibleName('Thursday, December 3');
  await expect(page.locator('#view-week')).toContainText('Client website edits');
  // Sundays belong to the week that started the Monday before.
  await page.evaluate(() => openMonthDay('2026-12-20'));
  await expect(range(page)).toHaveText('Dec 14 – 20, 2026');
});

// Review of the combined tabs: at 768 px and 200% text "Later month" was off the screen.
for (const width of [700, 768, 820, 900, 1280]) {
  test(`${width} px: every month and week range fits with its arrows, at 100%, 175% and 200% text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openApp(page, { now: '2027-01-05T08:00:00Z' });
    await page.evaluate(() => showView('week'));
    for (const size of [100, 175, 200]) {
      const { labels, faults } = await page.evaluate(size => {
        document.documentElement.style.fontSize = `${size}%`;
        const labels = [], faults = [], box = s => document.querySelector(`#view-week ${s}`).getBoundingClientRect();
        for (const [mode, steps] of [['month', 12], ['week', 53]]) {
          setWeekMode(mode);
          while (weekRangeOffset < 0) shiftRange(1);
          for (let i = 0; i < steps; i++, shiftRange(-1)) {
            const text = document.getElementById('week-range'), label = text.textContent; labels.push(label);
            const seg = box('.tb-seg'), when = box('.tb-when'), earlier = box('[data-tb="earlier"]'), later = box('[data-tb="later"]'), name = box('.tb-range-label'), root = document.documentElement;
            const fail = what => faults.push(`${size}% ${label}: ${what}`);
            if (root.scrollWidth > root.clientWidth) fail(`page scrolls sideways by ${root.scrollWidth - root.clientWidth}`);
            if (when.left < 0 || later.right > when.right + .5 || when.right > root.clientWidth) fail('Later is outside');
            for (const b of [earlier, later]) if (b.width < 44 || b.height < 44) fail('an arrow is under 44 px');
            if (!(earlier.right <= name.left && name.right <= later.left) || Math.abs(earlier.top - later.top) > 1) fail('not in the order earlier, name, later');
            if (text.scrollWidth > text.clientWidth || text.getBoundingClientRect().right > name.right + .5) fail('the name is cut off');
            const beside = earlier.left >= seg.right && earlier.top < seg.bottom, below = earlier.top >= seg.bottom;
            if (!beside && !below) fail('Week and Month overlap the range');
            if (size === 100 && !(beside && seg.width === 240 && earlier.left - seg.right === 16)) fail('the normal text size has moved');
            if (below && seg.width < when.width - 1) fail('Week and Month do not fill their own row');
          }
        }
        return { labels, faults };
      }, size);
      expect(faults, `${size}%`).toEqual([]);
      expect(new Set(labels.slice(0, 12).map(l => l.split(' ')[0])).size).toBe(12);
      expect(labels).toContain('Dec 28, 2026 – Jan 3, 2027');
    }
  });
}

test('Week numbers: no entries is unknown, a real zero stays a zero', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => showView('week'));
  await expect(page.locator('#view-week .tb-empty').first()).toBeVisible();

  await seedEntries(page, [['2026-12-22', '09:00', 'Email', 'shallow', 60, { onPlan: false }]]);
  await page.evaluate(() => renderWeek());
  const numbers = page.locator('#view-week .tb-nums').first();
  await expect(numbers).toContainText('0hDeep work');
  await expect(numbers).toContainText('1.0hLogged');
  await expect(numbers).toContainText('0%On plan');
  await expect(page.locator('#view-week')).toContainText('0 of 20h · 0%');
});

test('an open activity stays open over a redraw, and the keyboard stays on it', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [['2026-12-22', '09:00', 'Client website edits', 'deep', 90], ['2026-12-23', '09:00', 'Email', 'shallow', 30]]);
  await page.evaluate(() => showView('week'));
  const fold = page.locator('#view-week details[data-tb-fold="act-client website edits"]');
  await fold.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(fold).toHaveAttribute('open', '');
  await page.evaluate(() => renderWeek());
  await expect(fold).toHaveAttribute('open', '');
  await expect(fold.locator('summary')).toBeFocused();
});

test('saved text never becomes markup in Week and Trends', async ({ page }) => {
  await openApp(page, {
    weekly: { '2026-W51': { overall: HOSTILE, drain: HOSTILE, nextweek: HOSTILE, savedAt: 1, stats: { deepHrs: '1.0', deepPct: 10, wasteMin: 5, worstDist: HOSTILE, topActivity: HOSTILE }, plan: { p1: HOSTILE, p2: '', p3: '', deepgoal: '20', avoid: HOSTILE, savedAt: 1 } } },
    reviews: { '2026-12-21': { win: HOSTILE, waste: HOSTILE, avoid: HOSTILE, tomorrow: HOSTILE, savedAt: 1 } }
  });
  await seedEntries(page, [['2026-12-22', '09:00', HOSTILE, 'deep', 90, { project: HOSTILE }], ['2026-12-23', '09:00', HOSTILE, 'waste', 30]]);
  await page.evaluate(() => showView('week'));
  await expect(page.locator('#view-week')).toContainText(HOSTILE);
  await page.evaluate(() => selectWeekDay('2026-12-22'));
  await expect(page.locator('#view-week')).toContainText(HOSTILE);
  await page.evaluate(() => { setWeekMode('month'); showView('reflect'); renderReflectView(); });
  await expect(page.locator('#view-reflect')).toContainText(HOSTILE);
  expect(await page.locator('#view-week img, #view-reflect img').count()).toBe(0);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('text being typed in the weekly plan survives a redraw of Trends', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { showView('reflect'); renderReflectView(); });
  const field = page.getByLabel('First priority');
  await field.pressSequentially('Finish the video');
  await page.evaluate(() => { renderReflectHistory(); renderHonestSummary(); });
  await expect(field).toHaveValue('Finish the video');
  await expect(field).toBeFocused();
});

test('an empty account: every tab says what to do next, with one main button at most', async ({ page }) => {
  await openApp(page);
  for (const [view, text] of [['week', null], ['reflect', null], ['learning', 'Import a plan or create one manually'], ['career', 'No active target yet']]) {
    await page.evaluate(view => { showView(view); if (view === 'reflect') renderReflectView(); }, view);
    const root = page.locator(`#view-${view}`);
    await expect(root.locator(view === 'learning' ? '.learning-plan-box.is-empty' : '.tb-empty').first()).toBeVisible();
    if (text) await expect(root).toContainText(text);
  }
  for (const view of ['learning', 'career']) {
    await page.evaluate(view => showView(view), view);
    await expect(page.locator(`#view-${view} .btn.primary:visible`)).toHaveCount(1);
  }
});

test('Career: a form opens with the keyboard in it, and Cancel gives the keyboard back', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => showView('career'));
  await page.getByRole('button', { name: 'Add target' }).click();
  await expect(page.getByLabel('Target role or direction')).toBeFocused();
  await page.locator('#cap-career-target-panel').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#cap-career-target-panel')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add target' })).toBeFocused();
  // An import is refused once there is Career data, so the form says so then.
  await page.getByRole('button', { name: 'Import starter profile' }).click();
  await expect(page.locator('#cap-career-import-panel')).not.toContainText('only be saved while this page is empty');
  await page.locator('#cap-career-import-panel').getByRole('button', { name: 'Cancel' }).click();
  await page.locator('[data-cc-action="open-panel"][data-panel="skill"]').click();
  await page.locator('#cap-career-skill-panel').getByLabel('Name').fill('Spreadsheets');
  await page.locator('#cap-career-skill-panel').getByRole('button', { name: 'Add skill' }).click();
  await page.getByRole('button', { name: 'Import starter profile' }).click();
  await expect(page.locator('#cap-career-import-panel')).toContainText('only be saved while this page is empty');
});

for (const [name, width, font] of [['320 px', 320, ''], ['390 px with 200% text', 390, '200%']]) {
  test(`the five tabs fit ${name}: nothing sticks out, controls at least 44 px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page);
    const long = 'Prepare the quarterly bookkeeping spreadsheet https://example.com/an-address-without-any-space/that-keeps-going/and-going';
    await seedEntries(page, [['2026-12-22', '09:00', long, 'deep', 90, { project: long }], ['2026-12-23', '09:00', 'Email', 'shallow', 30]]);
    await page.evaluate(font => { document.documentElement.style.fontSize = font; }, font);
    for (const view of ['week', 'reflect', 'life', 'learning', 'career']) {
      const found = await page.evaluate(view => {
        showView(view); if (view === 'reflect') renderReflectView();
        const root = document.getElementById(`view-${view}`);
        const small = [...root.querySelectorAll('button, summary, select, textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])')]
          .filter(el => el.checkVisibility()).map(el => ({ text: (el.textContent || el.id).trim().slice(0, 30), box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.height < 43.5 || box.width < 43.5).map(({ text, box }) => `${text} ${box.width}x${box.height}`);
        return { over: document.documentElement.scrollWidth - innerWidth, small };
      }, view);
      expect(found, view).toEqual({ over: 0, small: [] });
    }
  });
}

// ── Review round 2 (109-1, 109-2, 109-3) ──

const chartNumbers = page => page.evaluate(() => {
  const text = el => el.textContent.trim();
  const legend = Object.fromEntries([...document.querySelectorAll('#view-week .tb-legend li')].map(li => [text(li.children[1]), text(li.children[2])]));
  const split = Object.fromEntries([...document.querySelectorAll('#w-energy-split-week .tb-measure')].map(row => [text(row.querySelector('.tb-name')), text(row.querySelector('.tb-val')).split(' ')[0]]));
  return { legend, split, deep: text(document.querySelector('#view-week .tb-num-val')) };
});
const CHART_TYPES = ['Deep work', 'Job Work', 'Shallow work', 'Waste'];
const sameAsSplit = ({ legend, split }) => expect(legend).toEqual(Object.fromEntries(CHART_TYPES.map(name => [name, split[name] || '0m'])));

test('Week chart totals equal the time split when blocks cross midnight, for every type in the chart', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [
    ['2026-12-22', '22:30', 'Edit video', 'deep', 150], ['2026-12-21', '23:00', 'Clinic shift', 'nine5', 180],
    ['2026-12-22', '23:45', 'Email', 'shallow', 45], ['2026-12-23', '23:30', 'YouTube', 'waste', 75]
  ]);
  await page.evaluate(() => showView('week'));
  const numbers = await chartNumbers(page);
  expect(numbers.legend).toEqual({ 'Deep work': '2.5h', 'Job Work': '3.0h', 'Shallow work': '45m', Waste: '1.3h' });
  expect(numbers.deep).toBe('2.5h');
  sameAsSplit(numbers);
  // The filter belongs to the list of entries only.
  await page.getByLabel('Type', { exact: true }).selectOption('waste');
  await page.evaluate(() => renderWeek());
  expect(await chartNumbers(page)).toEqual(numbers);
});

test('Week chart totals: a block over the start or the end of the week counts once, in the week it began', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [['2026-12-20', '22:30', 'Edit video', 'deep', 150], ['2026-12-22', '09:00', 'Edit video', 'deep', 30], ['2026-12-13', '23:00', 'YouTube', 'waste', 120]]);
  await page.evaluate(() => showView('week'));
  const now = await chartNumbers(page);
  expect(now.legend).toEqual({ 'Deep work': '30m', 'Job Work': '0m', 'Shallow work': '0m', Waste: '0m' });
  sameAsSplit(now);
  await page.getByRole('button', { name: 'Earlier week' }).click();
  const before = await chartNumbers(page);
  expect(before.legend).toEqual({ 'Deep work': '2.5h', 'Job Work': '0m', 'Shallow work': '0m', Waste: '0m' });
  sameAsSplit(before);
});

test('Week chart totals: overlapping entries are counted once per type, also over midnight', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [
    ['2026-12-22', '22:00', 'Edit video', 'deep', 180], ['2026-12-22', '23:00', 'Report', 'deep', 180],
    ['2026-12-22', '23:30', 'YouTube', 'waste', 60], ['2026-12-23', '09:00', 'Email', 'shallow', 60], ['2026-12-23', '09:30', 'Messages', 'shallow', 60]
  ]);
  await page.evaluate(() => showView('week'));
  const numbers = await chartNumbers(page);
  expect(numbers.legend).toEqual({ 'Deep work': '4.0h', 'Job Work': '0m', 'Shallow work': '1.5h', Waste: '1.0h' });
  sameAsSplit(numbers);
});

for (const [minutes, text] of [[69, '1.1h'], [87, '1.4h'], [117, '1.9h'], [45, '45m']]) {
  test(`Trends shows ${minutes} minutes of waste as ${text} in every place`, async ({ page }) => {
    await openApp(page);
    await seedEntries(page, [['2026-12-22', '20:00', 'YouTube', 'waste', minutes]]);
    await page.evaluate(() => { showView('reflect'); renderReflectView(); });
    const row = name => page.locator('#reflect-insights .tb-row', { hasText: name }).locator('dd');
    await expect(page.locator('#view-reflect .tb-say')).toContainText(`${text} lost to distractions`);
    await expect(row('Lost to waste')).toHaveText(`${text} · mostly YouTube`);
    await expect(row('Top activity')).toHaveText(`YouTube · ${text}`);
    await expect(page.locator('#reflect-week-compare .tb-measure', { hasText: 'Waste' }).locator('.tb-val').first()).toHaveText(text);
  });
}

test('a day keeps the exact minutes of distraction, and the month shows the same hours as the day', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [['2026-12-22', '08:00', 'Client website edits', 'deep', 570], ['2026-12-22', '18:00', 'YouTube', 'waste', 115]]);
  await page.evaluate(() => { showView('week'); selectWeekDay('2026-12-22'); });
  await expect(page.locator('#view-week .tb-row', { hasText: 'Distraction time' }).locator('dd')).toHaveText('115m');
  await expect(page.locator('#view-week .tb-nums')).toContainText('11.4hLogged');
  await page.evaluate(() => setWeekMode('month'));
  await expect(page.locator('#view-week [data-tb="month-2026-12-22"] .tb-day-name')).toHaveText('11.4');
});

test('Week: opening and leaving a day by keyboard keeps the keyboard on that day', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [['2026-12-22', '09:00', 'Client website edits', 'deep', 90], ['2026-12-03', '09:00', 'Email', 'shallow', 30]]);
  await page.evaluate(() => showView('week'));
  const view = page.locator('#view-week');
  const press = async locator => { await locator.focus(); await page.keyboard.press('Enter'); };
  const tuesday = view.locator('.tb-days').getByRole('button', { name: 'Tuesday, December 22' });

  await press(view.locator('[data-tb="chart-2026-12-22"]'));
  await expect(tuesday).toHaveAttribute('aria-pressed', 'true');
  await expect(tuesday).toBeFocused();
  await expect(tuesday).toBeInViewport();

  await press(view.getByRole('button', { name: 'Whole week' }));
  await expect(tuesday).toHaveAttribute('aria-pressed', 'false');
  await expect(tuesday).toBeFocused();

  const seeDay = view.getByRole('button', { name: 'See this day' }).first();
  await press(seeDay);
  await expect(tuesday).toHaveAttribute('aria-pressed', 'true');
  await expect(tuesday).toBeFocused();
  await expect(tuesday).toBeInViewport();

  await page.evaluate(() => setWeekMode('month'));
  await press(view.locator('[data-tb="month-2026-12-03"]'));
  const thursday = view.locator('.tb-days').getByRole('button', { name: 'Thursday, December 3' });
  await expect(thursday).toHaveAttribute('aria-pressed', 'true');
  await expect(thursday).toBeFocused();
});

test('Week: when the pressed control is gone or switched off, the keyboard goes to the nearest sensible place', async ({ page }) => {
  await openApp(page);
  await seedEntries(page, [['2026-12-22', '09:00', 'Client website edits', 'deep', 90]]);
  await page.evaluate(() => { showView('week'); shiftRange(-1); });
  // "Later" is switched off in the current week.
  await page.getByRole('button', { name: 'Later week' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Later week' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Earlier week' })).toBeFocused();
  // An entry that was removed, here or on another device.
  await page.locator('#view-week').getByRole('button', { name: /^Delete Client website edits/ }).focus();
  await page.evaluate(() => { entries.length = 0; renderWeek(); });
  await expect(page.locator('#week-view-title')).toBeFocused();
  // Nobody is moved who was not in Week.
  await page.evaluate(() => { document.activeElement.blur(); renderWeek(); });
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test('Career and Life use plain words, and the same word for the same thing; stored values stay', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => showView('career'));
  const career = page.locator('#view-career');
  await page.locator('[data-cc-action="open-panel"][data-panel="skill"]').click();
  await page.locator('#cap-career-skill-panel').getByLabel('Name').fill('Spreadsheets');
  await page.locator('#cap-career-skill-panel').getByRole('button', { name: 'Add skill' }).click();
  await page.locator('[data-cc-action="open-panel"][data-panel="target"]').first().click();
  await page.getByLabel('Target role or direction').fill('Bookkeeper');
  await page.locator('#cap-career-target-panel').getByRole('button', { name: 'Save target' }).click();
  await expect(career.locator('.cap-career-next')).toContainText('How sure: low');
  for (const [kind, summary] of [['Real work', 'Built the monthly report'], ['Delivered', 'Sent it to the client']]) {
    await career.getByRole('button', { name: 'Add proof for Spreadsheets' }).click();
    const form = page.locator('form[data-cc-form="evidence"]');
    await form.getByLabel('What happened').fill(summary);
    await form.getByLabel('Kind of proof').selectOption({ label: kind });
    await form.getByLabel('Date', { exact: true }).fill('2026-12-23');
    await form.getByRole('button', { name: 'Save proof' }).click();
  }
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ta3-capability-career-v1:uid_u')).profile.evidence.map(item => [item.dimension, item.source]));
  expect(stored).toEqual([['execution', 'manual'], ['shipping', 'manual']]);
  const jargon = /evidence|execution|shipping|confidence|capabilit|artifact|dimension|life ledger/i;
  expect(await career.innerText()).not.toMatch(jargon);
  await page.evaluate(() => { showView('life'); });
  const life = page.locator('#life-character-sheet-root');
  await expect(life).toContainText('Real work');
  await expect(life.locator('dt, span').filter({ hasText: /^Skills$/ }).first()).toBeVisible();
  expect(await life.innerText()).not.toMatch(jargon);
});
