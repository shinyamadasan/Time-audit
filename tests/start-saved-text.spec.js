// TASK-112 round 2 — saved text never becomes part of the page, from the moment the app starts.
// Opening My Day also draws the hidden Reflect and Settings pages (storage.js, rebindAccountLocalState), so text
// saved in a reflection or an entry ran there although nobody had opened them. Here every saved text field holds the
// same markup; the app starts as usual, stays on My Day, and then every tab is opened. Only Firebase and the clock are faked.
// A linked partner (TASK-107) shares a name, tasks and planning numbers; the name and the tasks hold the markup too.

import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLearningPlan, addPhase, addLesson, addStep } from '../learning-plan-model.js';
import { createEmptyCapabilityProfile, addSkill, addKnowledgeArea, addTool, addCareerTarget, addProject, addEvidence } from '../capability-career-model.js';
import { createCoarseEvidenceRecord } from '../coarse-life-evidence-model.js';
import { normalizeCommitment } from '../commitments-model.js';
import { normalizeCapture } from '../brain-dump-model.js';
import { createSop } from '../sop-model.js';
import { buildSharedPayload } from '../shared-accountability-model.js';
import { buildPartnerViewProjection } from '../partner-view-model.js';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOM = 'uid_owner', NOW = Date.parse('2026-12-24T15:00:00Z'), HOUR = 3600000, TODAY = '2026-12-24', YESTERDAY = '2026-12-23', TOMORROW = '2026-12-25';
let server, appUrl;

const firebaseStub = `
(() => {
  if (window.firebase) return;
  const tree = JSON.parse(sessionStorage.getItem('fb-tree') || '{}'), listeners = new Map();
  const clone = v => v === undefined ? null : JSON.parse(JSON.stringify(v));
  const get = p => p.split('/').filter(Boolean).reduce((a, k) => a && typeof a === 'object' ? a[k] : undefined, tree);
  const put = (p, v) => { const s = p.split('/').filter(Boolean), last = s.pop(); let n = tree; for (const k of s) { if (typeof n[k] !== 'object' || n[k] === null) n[k] = {}; n = n[k]; } if (v == null) delete n[last]; else n[last] = clone(v); };
  const snap = v => ({ val: () => clone(v), exists: () => v != null });
  const fireUp = p => { for (let q = p; q; q = q.includes('/') ? q.slice(0, q.lastIndexOf('/')) : '') (listeners.get(q) || []).forEach(cb => cb(snap(get(q)))); };
  const write = (p, v) => { put(p, v); fireUp(p); };
  const ref = p => ({
    key: p.split('/').pop(), child: c => ref(p + '/' + c),
    on(ev, cb) { if (ev !== 'value') return cb; listeners.set(p, [...(listeners.get(p) || []), cb]); const answer = () => cb(snap(p === '.info/connected' ? true : get(p)));
      if (p.startsWith('uid_partner/') && document.readyState !== 'complete') window.addEventListener('load', answer); else setTimeout(answer, 0); return cb; }, // the partner's data needs the page's modules, as with a real server
    off() { listeners.delete(p); },
    once(ev, cb) { const s = snap(get(p)); if (typeof cb === 'function') setTimeout(() => cb(s), 0); return Promise.resolve(s); },
    update(map) { Object.entries(map || {}).forEach(([k, v]) => write(p + '/' + k, v)); return Promise.resolve(); },
    set(v) { write(p, v); return Promise.resolve(); }, remove() { write(p, null); return Promise.resolve(); },
    transaction(fn) { const next = fn(clone(get(p))); if (next !== undefined) write(p, next); return Promise.resolve({ committed: next !== undefined, snapshot: snap(get(p)) }); },
    push(v) { const r = ref(p + '/pushed'); if (v !== undefined) r.set(v); return r; },
    onDisconnect: () => ({ set: async () => {}, remove: async () => {}, cancel: async () => {} }),
  });
  // Time entries are read and written over the REST address, in the page, against the same tree.
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, init = {}) => {
    if (!String(url).startsWith('https://fake.invalid/')) return realFetch(url, init);
    const p = decodeURIComponent(new URL(url).pathname).slice(1, -'.json'.length);
    if (init.method === 'PATCH') Object.entries(JSON.parse(init.body)).forEach(([k, v]) => write(p + '/' + k, v));
    if (init.method === 'PUT' && init.body === 'null') return new Response('{}', { status: 401 }); // as the real rules do
    if (init.method === 'PUT') write(p, JSON.parse(init.body));
    return new Response(JSON.stringify(init.method === 'GET' ? clone(get(p)) : {}), { status: 200 });
  };
  const user = { getIdToken: async () => 'fake', uid: 'owner', displayName: 'owner', email: 'owner@example.test', photoURL: '' };
  const auth = () => ({ onAuthStateChanged(cb) { setTimeout(() => cb(user), 0); return () => {}; }, signOut: async () => {}, signInWithPopup: async () => {}, signInWithCredential: async () => {} });
  auth.GoogleAuthProvider = function () {}; auth.GoogleAuthProvider.credential = () => ({});
  window.firebase = { apps: [], initializeApp(c) { const a = { config: c, options: { databaseURL: 'https://fake.invalid/' } }; this.apps.push(a); return a; }, app() { return this.apps[0] || this.initializeApp({}); }, database: () => ({ ref }), auth };
})();`;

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

/** What the partner's app shares: `text` as the name and in every task; numbers and dates in the planning numbers. */
function partnerNode(text) {
  const task = (id, extra = {}) => ({ id, title: text, task: text, done: false, statusLabel: 'Not started', ...extra });
  const week = { planned: 20, done: 14, late: 2, added: 3, addedDone: 1, days: 6, unknownDays: 1 };
  return { public: { name: text }, partnerUid: 'owner', shared: {
    ...buildSharedPayload({ displayName: text, timezone: 'Etc/UTC', dateKey: TODAY, updatedAt: NOW - 60000, todayItems: [task('t1')], tomorrowDateKey: TOMORROW, tomorrowPrepStatus: 'prepared' }),
    partnerView: buildPartnerViewProjection({ dateKey: TODAY, priorities: [task('t1')], soFar: { deepMin: 30, wasteMin: 0 },
      timelineItems: [{ kind: 'actual', tsStart: NOW - HOUR, tsEnd: NOW - HOUR / 2, activity: text, energy: 'deep' }], tomorrowDateKey: TOMORROW, tomorrowPriorities: [task('t2')], dailyTasks: [task('t1'), task('t3', { done: true })],
      planning: { streak: { current: 3, best: 9, unknownBefore: '2026-12-20' }, days7: week, days30: week, through: YESTERDAY, updatedAt: NOW - 60000 } }) } };
}

/** Every store of the account, with `text` in every field a person (or an AI action) can write. */
function stores(text) {
  let n = 0;
  const idGenerator = () => `id-${++n}`, clock = () => new Date(NOW - 48 * HOUR).toISOString(), opts = { idGenerator, clock }, stamp = NOW - 30 * HOUR;
  const entry = (start, energy, activity = text) => ({ id: start + HOUR / 2, tsStart: start, ts: start + HOUR / 2, blockIntervalMin: 30, date: new Date(start).toISOString().slice(0, 10),
    activity, energy, energySource: 'manual', originalLabel: energy, category: energy, project: text, note: text, updatedAt: start + HOUR / 2 });
  const entries = [entry(NOW - 24 * HOUR, 'waste'), entry(NOW - 23 * HOUR, 'deep'), entry(NOW - 5 * HOUR, 'waste'), entry(NOW - 4 * HOUR, 'deep'),
    entry(NOW - 3 * HOUR, 'waste'), entry(NOW - 2 * HOUR, 'waste'), entry(NOW - HOUR, 'waste', text.replace('<img', '<IMG').replace('R&D', 'r&d')),
    entry(NOW - 7 * 24 * HOUR, 'deep')];
  const day = { win: text, waste: text, avoid: text, tomorrow: text, note: text, savedAt: stamp, _savedAt: stamp };
  const week = { overall: text, priorities: text, drain: text, nextweek: text, savedAt: stamp, _savedAt: stamp, stats: { deepHrs: text, deepPct: text, wasteMin: text, worstDist: text, topActivity: text },
    plan: { p1: text, p2: `${text} 2`, p3: `${text} 3`, deepgoal: '20', avoid: text, savedAt: stamp, _savedAt: stamp } };
  const item = (id, extra = {}) => ({ id, task: `${text} ${id}`, notes: text, why: text, done: false, ...extra });
  const plans = { [TODAY]: { items: [item('p1', { time: '16:00', durationMin: 30 }), item('p2'), item('p3', { done: true })], _savedAt: stamp }, [YESTERDAY]: { items: [item('p4')], _savedAt: stamp }, [TOMORROW]: { items: [item('p5')], _savedAt: stamp } };
  let learning = addPhase(createLearningPlan({ title: text, goal: text, description: text }, opts), { title: text }, opts);
  learning = addLesson(learning, learning.phases[0].id, { title: text }, opts);
  learning = addStep(learning, learning.phases[0].lessons[0].id, { title: text, notes: text }, opts);
  let career = addSkill(createEmptyCapabilityProfile(opts), { name: text }, opts);
  const skillIds = [career.skills[0].id];
  career = addKnowledgeArea(career, { name: text, skillIds }, opts);
  career = addTool(career, { name: text, skillIds }, opts);
  career = addCareerTarget(career, { title: text, objective: text, skillIds }, opts);
  career = addProject(career, { title: text, summary: text, skillIds, toolIds: [career.tools[0].id], careerTargetIds: [career.careerTargets[0].id], portfolioStatus: 'candidate' }, opts);
  career = addEvidence(career, { skillId: skillIds[0], dimension: 'practice', source: 'manual', summary: text, observedAt: clock() }, opts);
  const commitment = { schemaVersion: 1, id: 'cmt_11111111-1111-4111-8111-111111111111', title: text, note: text, precision: 'date', date: TODAY, time: null, timezone: 'Etc/UTC', startMs: Date.parse(`${TODAY}T12:00:00Z`), createdAt: stamp, updatedAt: stamp, updatedBy: 'other' };
  const capture = { schemaVersion: 1, id: 'bdc_11111111-1111-4111-8111-111111111111', text, status: 'untriaged', createdAt: stamp, updatedAt: stamp, updatedBy: 'other' };
  const evidence = createCoarseEvidenceRecord({ date: TODAY, timezone: 'Etc/UTC', label: text, estimatedMinutes: 30, now: stamp });
  const sop = createSop(text, [text], { now: stamp, randomId: idGenerator });
  const settings = { timezone: 'Etc/UTC', intervalMin: 30, sleepSetupDone: true, deepGoal: 20, _savedAt: stamp, presets: [{ label: text, energy: 'waste' }], learnedEnergy: { [text]: 'waste' }, activityColors: { [text]: '#ff0000' },
    name: text, displayName: text, avatar: '👤', sleepTime: '23:00', wakeTime: '07:00', reviewHour: 22, reviewTime: '22:00',
    templates: [{ id: 'tp1', activity: text, project: text, energy: 'deep', enabled: true, days: [0, 1, 2, 3, 4, 5, 6], startTime: '17:00', endTime: '18:00' }] };
  const routines = { schemaVersion: 1, timezone: 'Etc/UTC', routines: [{ id: 'routine-1', createdDate: '2026-12-01', title: text, enabled: true, cadence: 'daily', days: [], mode: 'anytime', time: '', endTime: '', cue: text, targetMinutes: 15, minimumMinutes: 5, fallback: text, source: 'manual', planId: '', workoutRoutineId: '' }], manual: {}, links: {}, focus: {}, skips: {} };
  return {
    local: { 'ta3-entries': entries, 'ta3-reviews': { [TODAY]: day, [YESTERDAY]: day }, 'ta3-weekly-reviews': { '2026-W52': week, '2026-W53': week }, 'ta3-plans': plans, 'ta3-settings': settings,
      'ta3-learning-plans-v1': { schemaVersion: 1, plans: [learning] }, 'ta3-capability-career-v1': { schemaVersion: 1, profile: career }, 'ta3-daily-routines-v1': routines,
      'ta3-commitments-v1': { schemaVersion: 1, commitments: { [commitment.id]: commitment } }, 'ta3-brain-dump-v1': { schemaVersion: 1, captures: { [capture.id]: capture } },
      'ta3-coarse-life-evidence-v1': { schemaVersion: 1, records: { [evidence.id]: evidence } }, 'ta3-sops-v1': { schemaVersion: 1, sops: [sop], links: {}, runs: {} } },
    room: { entries: Object.fromEntries(entries.map(e => [e.id, e])), reviews: { [TODAY]: day, [YESTERDAY]: day }, weeklyReviews: { '2026-W52': week, '2026-W53': week }, plans, settings, intention: text,
      commitments: { [commitment.id]: commitment }, brainDump: { [capture.id]: capture }, devices: { other: { name: text, lastSeen: NOW } } },
    partner: partnerNode(text),
    valid: [normalizeCommitment(commitment), normalizeCapture(capture)],
  };
}

async function start(page, text) {
  const { local, room, valid, partner } = stores(text);
  expect(valid.every(Boolean)).toBe(true);
  expect(partner.shared.partnerView.planning.days7.planned).toBe(20); // the partner's own app would send these numbers
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, local, room, name, partner }) => {
    localStorage.clear(); sessionStorage.clear();
    sessionStorage.setItem('fb-tree', JSON.stringify({ rooms: { [name]: room }, uid_owner: { partnerUid: 'partner' }, uid_partner: partner })); localStorage.setItem('ta3-partner-uid', 'partner'); sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', 'device-start'); localStorage.setItem(`ta3-tz:${name}`, 'Etc/UTC');
    for (const [key, value] of Object.entries(local)) localStorage.setItem(`${key}:${name}`, JSON.stringify(value));
    const RealDate = Date; let tick = now;
    window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [tick])); } static now() { return ++tick; } };
  }, { now: NOW, local, room, name: ROOM, partner });
  await page.goto(appUrl);
  await page.waitForFunction(() => globalThis.getChronaSenseRoomCode?.() === 'uid_owner' && entries.length >= 8 && Object.keys(reviews).length === 2, null, { timeout: 8000 });
  await page.waitForTimeout(700); // the server's records arrive and are drawn; a broken image reports its error later
}
const ranOrAdded = page => page.evaluate(() => ({ ran: window.__ran || 0, added: [...document.querySelectorAll('.pwn, [onmouseover]')].map(el => el.closest('[id]')?.id) }));
const clean = { ran: 0, added: [] };
const holds = (page, id, text) => page.evaluate(({ id, text }) => { const view = document.getElementById(id); return view.textContent.toLowerCase().includes(text.toLowerCase()) || [...view.querySelectorAll('input, textarea')].some(el => el.value.includes(text)); }, { id, text });

for (const [kind, text] of Object.entries({
  markup: `<img src=x class=pwn onerror="window.__ran=(window.__ran||0)+1">`,
  quotes: `R&D "pwn' onmouseover="window.__ran=9" class="pwn`,
})) {
  test(`${kind} in every saved field: nothing runs at start on My Day, nor in any tab`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await start(page, text);
    expect(await page.evaluate(() => document.querySelector('.view.active').id)).toBe('view-today');
    for (const id of ['view-today', 'view-reflect']) expect.soft(await holds(page, id, text), id).toBe(true); // Reflect is drawn although nobody opened it
    expect.soft(await ranOrAdded(page), 'start').toEqual(clean);

    // TASK-107's card: the partner's name reads as typed, beside their numbers; the own column has numbers and dates only.
    const theirs = page.locator('#household-numbers-partner'), mine = page.locator('#household-numbers-mine');
    await expect(theirs.locator('h3')).toHaveText(text);
    await expect(theirs).toContainText('At least 3-day planning streak');
    await expect(theirs).toContainText('14 of 20 planned tasks done 70%');
    await expect(mine.locator('h3')).toHaveText('You');
    await expect(mine).not.toContainText('pwn');
    expect(await page.locator('#household-partner-body .household-item-title').allTextContents()).toEqual(expect.arrayContaining([text]));
    expect(await page.locator('#partner-card .partner-stats').textContent()).toContain(text);

    for (const name of ['braindump', 'week', 'reflect', 'life', 'learning', 'career', 'settings', 'today']) {
      await page.evaluate(name => document.getElementById(`nav-${name}`).click(), name);
      await page.waitForTimeout(200);
      expect.soft(await holds(page, `view-${name}`, text), `${name} shows the saved text`).toBe(true);
      expect.soft(await ranOrAdded(page), name).toEqual(clean);
    }
    // The other pages of the Week tab, both days, the reflections list, and the lists in Settings.
    for (const [what, open] of Object.entries({
      month: () => { showView('week'); selectWeekDay('month'); }, today: () => selectWeekDay('2026-12-24'), yesterday: () => selectWeekDay('2026-12-23'),
      'day before on My Day': () => { showView('today'); setViewDate('2026-12-23'); }, 'reflections list': () => openReflectionsHistory(),
      'day of the partner': () => { showView('today'); openPartnerView(); },
      'data doctor': () => { closePartnerView(); showView('settings'); runDataDoctor(); }, 'activity names': () => renderActivityCleanup(), devices: () => updateSyncUI(),
    })) {
      await page.evaluate(`(${open})()`);
      await page.waitForTimeout(150);
      expect.soft(await ranOrAdded(page), what).toEqual(clean);
    }
    expect(await page.evaluate(() => document.querySelector('#presets-editor input').value)).toBe(text);
    await expect(page.locator('#partner-settings-name')).toHaveText(text);

    // Text where numbers and dates belong: the whole set is refused, and the card says so with the name as typed.
    await page.evaluate(text => {
      showView('today');
      const week = { planned: text, done: text, late: text, added: text, addedDone: text, days: text, unknownDays: text };
      fbDb.ref('uid_partner/shared/partnerView/planning').set({ streak: { current: text, best: text, unknownBefore: text }, days7: week, days30: week, through: text, updatedAt: text });
    }, text);
    await expect(theirs).toContainText(`No numbers from ${text} yet.`);
    await expect(theirs).not.toContainText('70%');
    await page.waitForTimeout(150);
    expect.soft(await ranOrAdded(page), 'refused numbers').toEqual(clean);
    expect(errors).toEqual([]);
  });
}
