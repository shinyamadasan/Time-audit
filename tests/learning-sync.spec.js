// TASK-084 — one account's Learning Plans and SOPs on two devices, in the app.
//
// Two browser contexts ("phone" and "pc") are signed in to the SAME synthetic account and run the real page, the real
// Firebase database SDK and the real firebase.rules.json on the RTDB emulator (the harness of
// tests/cross-device-acceptance.spec.js, reduced to what these stores need). Synthetic data only; every non-loopback
// request is aborted. Edits are made with the app's own controls. The merge rules themselves are covered exhaustively in
// learning-sync-model.test.js, the bridge in learning-sync.test.js and the server rules in firebase-rules*.test.js.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { addLesson, addPhase, addStep, completeStep, createLearningPlan } from '../learning-plan-model.js';
import { createSop } from '../sop-model.js';
import { LIFE_LEDGER_RUNTIME_KEY } from '../life-ledger-runtime.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UID = 'learner', ROOM = `uid_${UID}`;
const PLANS = `ta3-learning-plans-v1:${ROOM}`, SOPS = `ta3-sops-v1:${ROOM}`;
const SYNC_MS = 10000;
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
let emulator, server, origin;

test.use({ actionTimeout: 15000, serviceWorkers: 'block', timezoneId: 'America/Phoenix' });
test.describe.configure({ timeout: 120000 });
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (file.includes('..') || !/\.(html|js|css|json|svg|png|ico|webp|mp3|woff2?)$/.test(file)) { response.writeHead(404).end(); return; }
    try {
      const data = readFileSync(path.join(root, file));
      response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      response.end(data);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  emulator?.stop();
});

// ── synthetic data ──
const at = value => ({ clock: () => value });
const withId = (id, value = '2026-10-01T10:00:00.000Z') => ({ idGenerator: () => id, clock: () => value });
/** A plan with ids `<id>`, `<id>-phase`, `<id>-lesson` and one step per title: `<id>-s1`, `<id>-s2`, ... */
function planOf(id, title, steps) {
  let plan = addPhase(createLearningPlan({ title }, withId(id)), { title: `${title} phase` }, withId(`${id}-phase`));
  plan = addLesson(plan, `${id}-phase`, { title: `${title} lesson` }, withId(`${id}-lesson`));
  steps.forEach((step, i) => { plan = addStep(plan, `${id}-lesson`, { title: step }, withId(`${id}-s${i + 1}`)); });
  return plan;
}
const plansSlot = (...plans) => ({ [PLANS]: JSON.stringify({ schemaVersion: 1, plans }) });
const sopOf = (id, title, steps) => { let n = 0; return createSop(title, steps, { now: 1790000000000, randomId: () => (n++ ? `${id}-${n - 1}` : id) }); };

// ── devices ──
async function openDevice(browser, world, name, seed = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Phoenix',
    ...(name === 'phone' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } }) });
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(u.hostname) && [String(emulator.port), new URL(origin).port].includes(u.port) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  for (const sdk of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${sdk}-compat.js`,
    route => route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${sdk}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-learning-sync' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(UID))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(UID)},displayName:'Synthetic ${name}',email:'synthetic@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(UID))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ room, device, seed }) => {
    if (location.protocol !== 'http:') return;
    sessionStorage.setItem('ta3-session-started', '1');
    if (localStorage.getItem('__ls-seeded')) return;
    localStorage.setItem('__ls-seeded', '1');
    localStorage.setItem('ta3-onboarded', '1');
    localStorage.setItem('ta3-device-id', `synthetic-${device}`);
    localStorage.setItem(`ta3-settings:${room}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
    localStorage.setItem(`ta3-tz:${room}`, 'America/Phoenix');
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
  }, { room: ROOM, device: name, seed });
  const device = { name, page, context, errors };
  await page.goto(origin);
  await ready(device);
  return device;
}
async function ready({ page }) {
  await page.waitForFunction(room => globalThis.getChronaSenseRoomCode?.() === room && !!window.LearningSync && !!globalThis.SopUI
    && _timeAckOnline?.online && !!window.PlanAuthority?.current(), ROOM, { timeout: 30000 });
}
async function withPair(browser, seeds, run) {
  const world = await emulator.fresh(readFileSync(path.join(root, 'firebase.rules.json'), 'utf8'));
  const phone = await openDevice(browser, world, 'phone', seeds.phone);
  const pc = await openDevice(browser, world, 'pc', seeds.pc);
  try {
    await run({ world, phone, pc });
    expect({ phone: phone.errors, pc: pc.errors }, 'no page error on either device').toEqual({ phone: [], pc: [] });
  } finally { await phone.context.close(); await pc.context.close(); }
}
const offline = async ({ context, page }) => { await context.setOffline(true); await page.evaluate(() => firebase.database().goOffline()); };
const online = async ({ context, page }) => { await context.setOffline(false); await page.evaluate(() => firebase.database().goOnline()); };

// ── reads ──
const slot = ({ page }, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), key);
const plans = async device => (await slot(device, PLANS))?.plans || [];
const stepsOf = plan => (plan?.phases || []).flatMap(phase => phase.lessons.flatMap(lesson => lesson.steps));
const outline = async device => (await plans(device)).map(plan => `${plan.id} ${plan.title}: ${stepsOf(plan).map(step => `${step.id}${step.completed ? '*' : ''}`).join(' ')}`).sort();
const ledger = async device => ((await slot(device, LIFE_LEDGER_RUNTIME_KEY))?.records || []).map(record => record.event);
const eventually = (probe, message) => expect.poll(probe, { timeout: SYNC_MS, message });
/** Both devices hold byte-identical plans and SOPs. */
async function expectSame(phone, pc, message) {
  await eventually(async () => {
    const [a, b] = await Promise.all([phone, pc].map(async device => JSON.stringify([await plans(device), await slot(device, SOPS)])));
    return a === b;
  }, message).toBe(true);
}

// ── the app's own controls ──
const showPlan = async ({ page }, planId) => {
  await page.evaluate(() => showView('learning'));
  await page.locator(`#learning-plan-list [data-plan-id="${planId}"]`).click();
};
const box = ({ page }, stepId) => page.locator(`input[data-lp-action="toggle-step"][data-step-id="${stepId}"]`);
const openRename = ({ page }, stepId) => page.locator(`[data-lp-action="open-rename"][data-rename-key$="${stepId}"]`).click();
const renameField = ({ page }, id) => page.locator(`#learning-plan-rename-${id}`);
async function renameStep(device, stepId, title) {
  await openRename(device, stepId);
  await renameField(device, stepId).fill(title);
  await renameField(device, stepId).press('Enter');
}

test('first sign-in on two devices: each device\'s own plans and SOPs reach the other once, with the same ids, also after a reload', async ({ browser }) => {
  // The same plan was copied to both devices earlier (same ids); one step was already done on the PC copy only.
  const shared = planOf('shared', 'Shared', ['one', 'two']);
  const seeds = {
    phone: { ...plansSlot(shared, planOf('mobile', 'Phone only', ['m'])), [SOPS]: JSON.stringify({ schemaVersion: 1, sops: [sopOf('sop-phone', 'Phone SOP', ['a', 'b'])], links: {}, runs: {} }) },
    pc: { ...plansSlot(completeStep(shared, 'shared-s1', at('2026-10-02T10:00:00.000Z')), planOf('desk', 'PC only', ['d'])),
      [SOPS]: JSON.stringify({ schemaVersion: 1, sops: [sopOf('sop-pc', 'PC SOP', ['c'])], links: {}, runs: {} }) },
  };
  await withPair(browser, seeds, async ({ phone, pc }) => {
    const all = ['desk PC only: desk-s1', 'mobile Phone only: mobile-s1', 'shared Shared: shared-s1* shared-s2'];
    for (const device of [phone, pc]) {
      await eventually(() => outline(device), `${device.name} has every plan once`).toEqual(all);
      await eventually(async () => (await slot(device, SOPS)).sops.map(sop => sop.id).sort(), `${device.name} has both SOPs once`).toEqual(['sop-pc', 'sop-phone']);
    }
    await expectSame(phone, pc, 'identical after the first sync');
    for (const device of [phone, pc]) { await device.page.reload(); await ready(device); }
    for (const device of [phone, pc]) expect(await outline(device), `${device.name} after a reload`).toEqual(all);
    await expectSame(phone, pc, 'identical after a reload');
  });
});

test('an edit on one device appears on the other without a reload, and never disturbs a title being typed there', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    await eventually(() => outline(pc)).toEqual(['p Course: p-s1 p-s2']);
    await showPlan(phone, 'p');
    await showPlan(pc, 'p');
    // The PC is in the middle of renaming step two when the phone completes step one.
    await openRename(pc, 'p-s2');
    await renameField(pc, 'p-s2').fill('two, half typ');
    await box(phone, 'p-s1').check();
    await expect(box(pc, 'p-s1'), 'the completion is shown on the PC').toBeChecked({ timeout: SYNC_MS });
    await expect(renameField(pc, 'p-s2')).toHaveValue('two, half typ');
    await expect(renameField(pc, 'p-s2')).toBeFocused();
    await renameField(pc, 'p-s2').pressSequentially('ed');
    await renameField(pc, 'p-s2').press('Enter');
    await eventually(async () => stepsOf((await plans(phone))[0]).map(step => [step.title, step.completed]), 'the PC rename kept the phone\'s completion')
      .toEqual([['one', true], ['two, half typed', false]]);
    // Deleted on the PC: gone on both, and it stays gone after a reload of the device that still had it.
    await pc.page.locator('[data-lp-action="remove-plan"]').click();
    await eventually(() => outline(phone), 'the delete reached the phone').toEqual([]);
    await phone.page.reload();
    await ready(phone);
    await expectSame(phone, pc, 'the deleted plan does not come back');
    expect(await outline(phone)).toEqual([]);
  });
});

test('both devices edit offline and reconnect: every change survives, and the same title ends the same on both', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two', 'three'])) }, async ({ phone, pc }) => {
    await eventually(() => outline(pc)).toEqual(['p Course: p-s1 p-s2 p-s3']);
    await showPlan(phone, 'p');
    await showPlan(pc, 'p');
    await offline(phone);
    await offline(pc);
    await box(phone, 'p-s1').check();
    await renameStep(phone, 'p-s3', 'three (phone)');
    await box(pc, 'p-s2').check();
    await renameStep(pc, 'p-s3', 'three (pc)');
    await renameStep(pc, 'p-s3', 'three (pc, again)');
    expect(stepsOf((await plans(pc))[0]).map(step => step.completed), 'nothing crossed while offline').toEqual([false, true, false]);
    await online(phone);
    await online(pc);
    await expectSame(phone, pc, 'both devices converge');
    await eventually(async () => stepsOf((await plans(phone))[0]).map(step => [step.id, step.title, step.completed]), 'more edits win the same title; the other changes are all kept')
      .toEqual([['p-s1', 'one', true], ['p-s2', 'two', true], ['p-s3', 'three (pc, again)', false]]);
  });
});

for (const answer of ['Done', 'Continue']) test(`Focus "${answer}" on a synced step writes its Life Ledger history exactly once, on the device that ran it`, async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ world, phone, pc }) => {
    await eventually(() => outline(pc)).toEqual(['p Course: p-s1 p-s2']);
    await showPlan(pc, 'p');
    // focus-mode.js hands a finished session to the Learning Plan UI through this one call.
    await phone.page.evaluate(() => onLearningPlanFocusSessionEnded({ planId: 'p', phaseId: 'p-phase', lessonId: 'p-lesson', stepId: 'p-s1',
      planTitle: 'Course', phaseTitle: 'Course phase', lessonTitle: 'Course lesson', stepTitle: 'one',
      focusEntryId: 'focus-1', focusActivity: 'one', focusStartedAt: Date.now() - 25 * 60000, focusEndedAt: Date.now(), focusDurationMin: 25 }));
    // Another device's change arrives while the question is open: the question stays.
    await renameStep(pc, 'p-s2', 'two (pc)');
    await eventually(async () => stepsOf((await plans(phone))[0])[1].title).toBe('two (pc)');
    const outcome = phone.page.getByRole('region', { name: 'Focus outcome' });
    await outcome.getByRole('button', { name: answer, exact: true }).click();
    await expect(outcome).toHaveCount(0);
    const done = answer === 'Done';
    // The other device shows the answer; a rename there afterwards echoes back to the phone.
    if (done) await expect(box(pc, 'p-s1')).toBeChecked({ timeout: SYNC_MS });
    await renameStep(pc, 'p-s2', 'two (pc, later)');
    await eventually(async () => stepsOf((await plans(phone))[0])[1].title).toBe('two (pc, later)');
    await expectSame(phone, pc, 'identical after the echo');
    await phone.page.reload();
    await ready(phone);
    const events = await ledger(phone);
    const about = text => events.filter(event => JSON.stringify(event).includes(text));
    expect(events.length, `ledger events: ${JSON.stringify(events.map(event => event.eventType))}`).toBe(done ? 2 : 1);
    expect(about('focus-1').length, 'the Focus session itself is recorded').toBeGreaterThan(0);
    expect(new Set(events.map(event => event.logicalKey || event.eventId || event.id)).size, 'no event is recorded twice').toBe(events.length);
    expect(await ledger(pc), 'the device that only received the change records nothing').toEqual([]);
    expect(stepsOf((await plans(pc))[0])[0].completed).toBe(done);
    expect(JSON.parse(await world.read(`${ROOM}/learning/plans`)).c).toBe('plans');
  });
});

test('an SOP saved on one device appears on the other and keeps a half-typed SOP there', async ({ browser }) => {
  await withPair(browser, {}, async ({ phone, pc }) => {
    const openForm = async ({ page }) => { await page.evaluate(() => showView('today')); await page.locator('#household-secondary > summary').click(); await page.evaluate(() => SopUI.reveal()); await page.locator('.sop-new > summary').click(); };
    await openForm(phone);
    await openForm(pc);
    await phone.page.locator('.sop-create-form input[name="sop-title"]').fill('Half typed');
    await pc.page.locator('.sop-create-form input[name="sop-title"]').fill('Close the day');
    await pc.page.locator('.sop-create-form textarea').fill('Inbox\nPlan');
    await pc.page.locator('.sop-create-form button[type="submit"]').click();
    await expect(phone.page.locator('.sop-list')).toContainText('Close the day', { timeout: SYNC_MS });
    await expect(phone.page.locator('.sop-create-form input[name="sop-title"]')).toHaveValue('Half typed');
    await expect(phone.page.locator('.sop-create-form input[name="sop-title"]')).toBeFocused();
    await expectSame(phone, pc, 'same SOP, same ids');
    await phone.page.locator('.sop-list > summary').click();
    await phone.page.locator('[data-sop-delete]').click();
    await eventually(async () => (await slot(pc, SOPS)).sops, 'the delete reached the PC').toEqual([]);
  });
});

test('TASK-087: linked item and session sync, reload, then deleting the item leaves the session readable', async ({ browser }) => {
  await withPair(browser, {}, async ({ phone, pc }) => {
    const id = await phone.page.evaluate(async () => {
      const { createLearningSessionRepository } = await import('./learning-session-repository.js');
      const item = { ...createPlanItem('Practice'), activity: 'learn', learningSessionId: 'lesson' };
      createLearningSessionRepository().saveSession({ id: 'lesson', planItemRef: item.id, objectives: ['Explain'] });
      PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
      return item.id;
    });
    const read = () => pc.page.evaluate(async itemId => {
      const { createLearningSessionRepository } = await import('./learning-session-repository.js');
      const item = PlanAuthority.items(PlanAuthority.current()).find(row => row.id === itemId);
      const session = createLearningSessionRepository().getSession('lesson');
      return [item?.activity ?? null, item?.learningSessionId ?? null, session?.planItemRef, session?.objectives];
    }, id);
    const linked = ['learn', 'lesson', id, ['Explain']];
    await eventually(read, 'both stores synced').toEqual(linked);
    await pc.page.reload();
    await ready(pc);
    await eventually(read, 'reload').toEqual(linked);
    await phone.page.evaluate(itemId => {
      const target = PlanAuthority.current();
      PlanAuthority.saveItems(target, PlanAuthority.rawItems(target).map(row =>
        row.id === itemId ? stampPlanItemMutation({ ...row, deleted: true }) : row));
    }, id);
    await eventually(read, 'session outlives the plan item').toEqual([null, null, id, ['Explain']]);
  });
});

test('TASK-095: a session prepared on one device turns the other device\'s row Ready; Unlink reaches it and keeps the session', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    const id = await phone.page.evaluate(async () => {
      const { createLearningSessionRepository } = await import('./learning-session-repository.js');
      createLearningSessionRepository().saveSession({ id: 'lesson', learningPlanId: 'p' });
      const item = { ...createPlanItem('Practice'), activity: 'learn', learningSessionId: 'lesson' };
      PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
      return item.id;
    });
    const chip = device => device.page.evaluate(itemId => document.querySelector(`[data-plan-item-id="${itemId}"] .learning-chip`)?.textContent ?? null, id);
    await eventually(() => chip(pc), 'the linked row arrives').toContain('Not prepared');
    await phone.page.evaluate(async () => {
      const { createLearningSessionRepository } = await import('./learning-session-repository.js');
      const repo = createLearningSessionRepository();
      repo.saveSession({ ...repo.getSession('lesson'), objectives: ['Explain'], exercises: ['Try'], verification: ['Works'], timebox: { learn: 10, do: 10, verify: 3, teach: 2 },
        materials: [{ title: 'Guide', url: 'https://example.org/', kind: 'doc', access: 'open', reachable: true, checkedAt: Date.now() }] });
    });
    await eventually(() => chip(pc), 'prepared elsewhere, without a reload').toContain('Ready');
    await pc.page.evaluate(itemId => document.querySelector(`[data-learning-unlink="${itemId}"]`).click(), id);
    const read = device => () => device.page.evaluate(async itemId => {
      const { createLearningSessionRepository } = await import('./learning-session-repository.js');
      const item = PlanAuthority.items(PlanAuthority.current()).find(row => row.id === itemId);
      return [item?.task, 'activity' in (item || {}), 'learningSessionId' in (item || {}), createLearningSessionRepository().getSession('lesson')?.objectives];
    }, id);
    const unlinked = ['Practice', false, false, ['Explain']];
    await eventually(read(pc), 'unlinked here').toEqual(unlinked);
    await eventually(read(phone), 'unlinked on the other device').toEqual(unlinked);
    await phone.page.reload();
    await ready(phone);
    await eventually(read(phone), 'after a reload').toEqual(unlinked);
    expect(await chip(phone)).toBeNull();
  });
});

test('TASK-095: a session left during its first part on one device is resumed on the other for the time that is left', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    const id = await phone.page.evaluate(async () => {
      const { createLearningSessionRepository } = await import('./learning-session-repository.js');
      createLearningSessionRepository().saveSession({ id: 'lesson', learningPlanId: 'p', objectives: ['Explain'], timebox: { learn: 20, do: 25, verify: 10, teach: 5 } });
      const item = { ...createPlanItem('Practice'), activity: 'learn', learningSessionId: 'lesson' };
      PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
      return item.id;
    });
    const label = device => () => device.page.evaluate(itemId => { const layer = PlanAuthority, item = layer.items(layer.current()).find(row => row.id === itemId); return item ? LearningUI.startLabel(item) : null; }, id);
    await eventually(label(pc), 'the item arrives').toBe('Start session');
    expect(await phone.page.evaluate(itemId => LearningUI.startFocus(itemId), id)).toBe(true);
    const start = await phone.page.evaluate(() => focusStartTime);
    // The phone works for 8 minutes and exits.
    await phone.page.clock.setFixedTime(start + 8 * 60000);
    expect(await phone.page.evaluate(() => confirmExitFocus())).toBe(true);
    await eventually(label(pc), 'the place in the session').toBe('Resume session');
    await eventually(() => pc.page.evaluate(itemId => entries.filter(entry => !entry.deleted && entry.planItemId === itemId).map(entry => (entry.ts - entry.tsStart) / 60000), id), 'the logged time').toEqual([8]);
    await eventually(() => pc.page.evaluate(() => running || focusModeOn), 'the phone\'s run is over here too').toBe(false);
    await pc.page.clock.setFixedTime(start + 10 * 60000);
    expect(await pc.page.evaluate(itemId => LearningUI.startFocus(itemId), id)).toBe(true);
    expect(await pc.page.evaluate(() => [pomodoroWorkMin, document.querySelector('.learning-phase[aria-current] .learning-time').textContent])).toEqual([52, '12:00 left']);
    // The other device again, after a reload: 5 more minutes there leave 47.
    await pc.page.clock.setFixedTime(start + 15 * 60000);
    expect(await pc.page.evaluate(() => confirmExitFocus())).toBe(true);
    await phone.page.clock.setFixedTime(start + 16 * 60000);
    await phone.page.reload();
    await ready(phone);
    await eventually(() => phone.page.evaluate(itemId => entries.filter(entry => !entry.deleted && entry.planItemId === itemId).length, id), 'both runs').toBe(2);
    await eventually(() => phone.page.evaluate(() => running || focusModeOn), 'no run here').toBe(false);
    expect(await phone.page.evaluate(itemId => LearningUI.startFocus(itemId), id)).toBe(true);
    expect(await phone.page.evaluate(() => pomodoroWorkMin)).toBe(47);
  });
});

// ── TASK-102: a session is finished once for the account ──
const KEPT = `ta3-learning-finish:${ROOM}`, SESSIONS = `ta3-learning-sessions-v1:${ROOM}`;
const outcomeOn = async device => ((await slot(device, SESSIONS))?.sessions || []).find(session => session.id === 'lesson')?.outcome ?? null;
const keptState = async device => (await slot(device, KEPT))?.records?.lesson?.state ?? null;
const finishSheet = device => device.page.locator('#learning-finish');
/** One session on both devices, and its task in My Day. */
async function sharedLesson(phone, pc) {
  const id = await phone.page.evaluate(async () => {
    const { createLearningSessionRepository } = await import('./learning-session-repository.js');
    createLearningSessionRepository().saveSession({ id: 'lesson', learningPlanId: 'p', stepId: 'p-s1', objectives: ['Explain'], timebox: { learn: 20, do: 25, verify: 10, teach: 5 } });
    const item = { ...createPlanItem('Practice'), activity: 'learn', learningSessionId: 'lesson' };
    PlanAuthority.addItem({ destination: PlanAuthority.current(), item });
    return item.id;
  });
  await eventually(async () => !!(await slot(pc, SESSIONS))?.sessions?.length && pc.page.evaluate(id => PlanAuthority.items(PlanAuthority.current()).some(item => item.id === id), id), 'the session and its task arrive').toBe(true);
  return id;
}
async function write(device, proof) {
  await device.page.evaluate(() => LearningFinish.open('lesson'));
  await finishSheet(device).getByLabel('Proof for: Explain').fill(proof);
}
const pressIn = (device, name) => finishSheet(device).getByRole('button', { name }).click();

test('TASK-102: both devices finish the same session: the first one stays, the second keeps its text and changes no step', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    await sharedLesson(phone, pc);
    await write(phone, 'From the phone'); await write(pc, 'From the PC');
    // The PC does not hear of the phone's outcome before it saves its own.
    await offline(pc);
    await pressIn(phone, /^Continue/);
    await expect(finishSheet(phone)).toBeHidden();
    await pressIn(pc, /^Done/);
    await expect(finishSheet(pc)).toContainText('recorded when you are back online', { timeout: 10000 });
    expect([await outcomeOn(pc), stepsOf((await plans(pc))[0]).map(step => step.completed)]).toEqual([null, [false, false]]);
    await online(pc);
    await expect(finishSheet(pc)).toContainText('already finished on another device', { timeout: SYNC_MS });
    await expect(finishSheet(pc)).toContainText('From the phone');
    await expect(finishSheet(pc)).toContainText('From the PC');
    await expectSame(phone, pc, 'plans');
    for (const device of [phone, pc]) {
      expect((await outcomeOn(device)).evidence).toEqual(['Explain: From the phone']);
      expect([stepsOf((await plans(device))[0]).map(step => step.completed), await ledger(device)]).toEqual([[false, false], []]);
    }
    expect([await keptState(phone), await keptState(pc)]).toEqual([null, 'refused']);
    await pc.page.reload(); await ready(pc);
    await pc.page.evaluate(() => LearningFinish.open('lesson'));
    await expect(finishSheet(pc), 'still there after a reload').toContainText('From the PC');
    await pressIn(pc, 'Discard my text');
    await expect(finishSheet(pc)).toBeHidden();
    expect(await keptState(pc)).toBeNull();
  });
});

test('TASK-102: finished offline and reloaded, it is recorded once on the next connection, and only then the step is done', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    await sharedLesson(phone, pc);
    await write(pc, 'Written offline');
    await pc.page.evaluate(() => firebase.database().goOffline());
    await pressIn(pc, /^Done/);
    await expect(finishSheet(pc)).toContainText('recorded when you are back online', { timeout: 10000 });
    await pressIn(pc, 'Close');
    expect([await keptState(pc), await outcomeOn(pc), stepsOf((await plans(pc))[0])[0].completed]).toEqual(['sending', null, false]);
    await pc.page.reload(); await ready(pc);
    await eventually(async () => [(await outcomeOn(phone))?.evidence, stepsOf((await plans(phone))[0])[0].completed], 'the other device has both').toEqual([['Explain: Written offline'], true]);
    expect([await keptState(pc), (await outcomeOn(pc)).evidence]).toEqual([null, ['Explain: Written offline']]);
    await expectSame(phone, pc, 'one completion');
    expect([await ledger(phone), (await ledger(pc)).map(event => event.type)], 'the event is on the device that finished it, as for a tick in Learning Plans').toEqual([[], ['plan_step_completed']]);
  });
});

test('TASK-102: a session finished on the other device closes the form here, and keeps what was typed', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    await sharedLesson(phone, pc);
    await write(pc, 'Half written'); await write(phone, 'Finished here');
    await pressIn(phone, /^Done/);
    await expect(finishSheet(pc)).toContainText('already finished on another device', { timeout: SYNC_MS });
    await expect(finishSheet(pc)).toContainText('Half written');
    await expect(finishSheet(pc).locator('textarea')).toHaveCount(0);
    await eventually(async () => stepsOf((await plans(pc))[0])[0].completed, 'the step from the other device').toBe(true);
    expect(await keptState(pc)).toBe('refused');
  });
});

test('TASK-102: queued offline, another account comes and goes: the next connection records it, without a reload', async ({ browser }) => {
  await withPair(browser, { phone: plansSlot(planOf('p', 'Course', ['one', 'two'])) }, async ({ phone, pc }) => {
    await sharedLesson(phone, pc);
    await write(pc, 'Before the switch');
    await pc.page.evaluate(() => firebase.database().goOffline());
    await pressIn(pc, /^Done/);
    await expect(finishSheet(pc)).toContainText('recorded when you are back online', { timeout: 10000 });
    await pressIn(pc, 'Close');
    const switchTo = room => pc.page.evaluate(room => { roomCode = room; LearningSync.attach(); rebindAccountLocalState(); }, room);
    await switchTo('uid_other'); await switchTo(ROOM);
    await pc.page.evaluate(() => firebase.database().goOnline());
    await eventually(async () => [(await outcomeOn(phone))?.evidence, await keptState(pc)], 'recorded once').toEqual([['Explain: Before the switch'], null]);
    expect(await slot(pc, 'ta3-learning-finish:uid_other')).toBeNull();
  });
});
