// TASK-108 — the organised Brain Dump: one-tap sorting, four groups, More, Handled, and
// nothing typed or opened is lost when a sync update redraws the list.
//
// Harness: the Firebase stub of tests/brain-dump-plan-tray.spec.js in short form: the remote
// brainDump subtree is held in memory in RTDB's pruned wire form, a committed transaction raises
// the 'value' event before it settles, and __remote(id, patch) is another device's write.

import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let appServer = null;
let appUrl = '';
const UID = 'bdorg-user';
const OTHER_UID = 'bdorg-other';
const NOW = Date.parse('2026-10-01T09:00:00+08:00');

const firebaseStub = `
(() => {
  if (window.firebase) return;
  const clone = value => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
  const snapshot = value => ({ val: () => clone(value), ref: { remove: () => Promise.resolve() } });
  const prune = value => {
    if (value === null || value === undefined) return undefined;
    if (Array.isArray(value) || typeof value !== 'object') return value;
    const out = {};
    for (const [key, child] of Object.entries(value)) { const kept = prune(child); if (kept !== undefined) out[key] = kept; }
    return Object.keys(out).length ? out : undefined;
  };
  const trees = {}, listeners = {}, held = new Map();
  const fire = root => (listeners[root] || new Set()).forEach(cb => cb(snapshot(trees[root] || {})));
  window.__hold = id => held.set(id, []);
  window.__release = id => { const queue = held.get(id) || []; held.delete(id); queue.forEach(fn => fn()); };
  window.__remoteRead = id => clone((trees['rooms/uid_${UID}/brainDump'] || {})[id]);
  window.__remote = records => {
    const root = 'rooms/uid_${UID}/brainDump';
    trees[root] = Object.assign({}, trees[root], prune(records));
    fire(root);
  };
  const makeRef = refPath => ({
    path: refPath, child(childPath) { return makeRef(refPath + '/' + childPath); },
    on(eventName, cb) {
      if (eventName !== 'value') return cb;
      if (/\\/brainDump$/.test(refPath)) { (listeners[refPath] = listeners[refPath] || new Set()).add(cb); setTimeout(() => cb(snapshot(trees[refPath] || {})), 0); return cb; }
      setTimeout(() => cb(snapshot(null)), 0); return cb;
    },
    off() { delete listeners[refPath]; },
    once() { return Promise.resolve(snapshot(null)); }, update() { return Promise.resolve(); },
    set() { return Promise.resolve(); }, remove() { return Promise.resolve(); },
    transaction(updateFn) {
      const m = /^(.*\\/brainDump)\\/([^/]+)$/.exec(refPath);
      if (!m) { const value = updateFn(null); return Promise.resolve({ committed: true, snapshot: snapshot(value) }); }
      const run = () => {
        const tree = trees[m[1]] = trees[m[1]] || {};
        const next = updateFn(tree[m[2]] === undefined ? null : clone(tree[m[2]]));
        if (next === undefined) return { committed: false, snapshot: snapshot(tree[m[2]]) };
        tree[m[2]] = prune(clone(next)); fire(m[1]);
        return { committed: true, snapshot: snapshot(tree[m[2]]) };
      };
      const queue = held.get(m[2]);
      return queue ? new Promise(resolve => queue.push(() => resolve(run()))) : Promise.resolve(run());
    },
    push(value) { const pushed = makeRef(refPath + '/pushed'); pushed.key = 'pushed'; if (value !== undefined) pushed.set(value); return pushed; },
    onDisconnect() { return { set: () => Promise.resolve(), remove: () => Promise.resolve(), cancel: () => Promise.resolve() }; }
  });
  const user = uid => (uid ? { uid, displayName: uid, email: uid + '@example.test', photoURL: '' } : null);
  let authCb = null;
  window.__signInAs = uid => authCb(user(uid));
  const auth = () => ({ onAuthStateChanged(cb) { authCb = cb; setTimeout(() => cb(user('${UID}')), 0); return () => {}; }, signInWithPopup() { return Promise.resolve(); }, signInWithCredential() { return Promise.resolve(); }, signOut() { return Promise.resolve(); } });
  auth.GoogleAuthProvider = function GoogleAuthProvider() {}; auth.GoogleAuthProvider.credential = () => ({});
  window.firebase = { apps: [], initializeApp(config) { const app = { config }; this.apps.push(app); return app; }, app() { return this.apps[0] || this.initializeApp({}); }, database() { return { ref: makeRef }; }, auth };
})();`;

test.beforeAll(async () => {
  appServer = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url || '/', 'http://127.0.0.1');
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
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: firebaseStub }));
  await page.addInitScript(({ now, uids }) => {
    const RealDate = Date;
    const startedAt = RealDate.now();
    const current = () => now + (RealDate.now() - startedAt);
    window.Date = class MockDate extends RealDate { constructor(...args) { super(...(args.length ? args : [current()])); } static now() { return current(); } };
    localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('ta3-onboarded', '1'); sessionStorage.setItem('ta3-session-started', '1');
    localStorage.setItem('ta3-device-id', 'device-bdorg');
    for (const uid of uids) {
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'Asia/Manila');
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'Asia/Manila', hardMode: true, intervalMin: 30, targetRate: 250, deepGoal: 20, exitDelay: 10, presets: [], activityColors: {}, coachTone: 'analyst', reviewHour: 22, reviewTime: '22:00', sleepTime: '23:00', wakeTime: '07:00', sleepReminderMin: 30, sleepSetupDone: true, templates: [] }));
      localStorage.setItem(`ta3-entries:uid_${uid}`, '[]');
      localStorage.setItem(`ta3-plans:uid_${uid}`, '{}');
    }
    localStorage.setItem('ta3-reviews', '{}'); localStorage.setItem('ta3-focus-redemptions', '[]');
  }, { now: NOW, uids: [UID, OTHER_UID] });
  await page.goto(appUrl);
  await page.waitForFunction(uid => typeof window.PlanAuthority === 'object' && typeof window.BrainDumpUI === 'object'
    && typeof window.BrainDumpSync === 'object' && globalThis.getChronaSenseRoomCode?.() === `uid_${uid}`
    && window.PlanAuthority.authorityState() === 'legacy', UID);
  await expect(page.locator('#signin-overlay')).toBeHidden();
  await page.evaluate(() => showView('braindump'));
}

/** rows: [text] = new; [text, important, urgent] = sorted; a 4th value 'archive'/'delegate' = handled. */
function seed(page, rows) {
  return page.evaluate(async rows => {
    const repo = window.BrainDumpRepository;
    const base = Date.now() - 1_000_000;
    const ids = [];
    for (const [n, [text, important, urgent, handled]] of rows.entries()) {
      const stamp = k => ({ now: base + n * 1000 + k, updatedBy: 'device-bdorg' });
      const { id } = repo.create({ text, ...stamp(0) }).record;
      if (important !== undefined) repo.triage(id, { important, urgent, ...stamp(1) });
      if (handled) repo[handled](id, { delegatedTo: 'Alex', ...stamp(2) });
      await window.BrainDumpSync.syncCapture(id);
      ids.push(id);
    }
    window.BrainDumpUI.render();
    return ids;
  }, rows);
}

/** Another device adds one new thought (older than everything here, so it lands on top). */
const remoteAdd = (page, n = 0) => page.evaluate(n => {
  const createdAt = Date.now() - 9_000_000 - n;
  const id = `bremote_${n}`;
  window.__remote({ [id]: { schemaVersion: 1, id, text: `From another device ${n}`, status: 'untriaged', createdAt, updatedAt: createdAt, updatedBy: 'other-phone' } });
}, n);

/** Another device changes one capture. */
const remotePatch = (page, id, patch) => page.evaluate(([id, patch]) => {
  window.__remote({ [id]: { ...window.__remoteRead(id), ...patch, updatedAt: Date.now() + 5000, updatedBy: 'other-phone' } });
}, [id, patch]);

const storage = page => page.evaluate(uid => JSON.parse(localStorage.getItem(`ta3-brain-dump-v1:uid_${uid}`) || '{"captures":{}}').captures, UID);
const section = (page, key) => page.locator(`#bd-root [data-bd-section="${key}"]`);
const rowIn = (page, key, id) => section(page, key).locator(`[data-bd-row="${id}"]`);
const choice = (page, id, key) => rowIn(page, 'new', id).locator(`[data-bd-group="${key}"]`);
const more = (page, id) => page.locator(`#bd-root [data-bd-row="${id}"] [data-bd-act="more"]`);
const settle = page => page.waitForTimeout(400); // past the double-tap guard

// ── One-tap sorting ─────────────────────────────────────────────────────────

const GROUPS = [
  ['do-first', 'Do first', true, true, 'Do today'],
  ['schedule', 'Plan it', true, false, 'Pick a day'],
  ['delegate-candidate', 'Hand off', false, true, 'Hand off'],
  ['archive-candidate', 'Maybe later', false, false, 'Archive'],
];

test('one tap on each group stores the same two answers and writes nothing else; the four groups show in order, each with its one main action', async ({ page }) => {
  await openApp(page);
  const ids = await seed(page, GROUPS.map(([, name]) => [`Thought for ${name}`]));
  const before = await storage(page);
  const device = await page.evaluate(() => globalThis.syncedDeviceId || 'unknown-device'); // what the UI has always stamped
  for (const [n, [key, name, important, urgent, main]] of GROUPS.entries()) {
    await choice(page, ids[n], key).click();
    const record = (await storage(page))[ids[n]];
    const { triagedAt, updatedAt, updatedBy, ...rest } = record;
    const { triagedAt: _t, updatedAt: _u, updatedBy: _b, ...was } = before[ids[n]];
    expect(rest).toEqual({ ...was, status: 'triaged', important, urgent });
    expect(triagedAt).toBe(updatedAt);
    expect(updatedBy).toBe(device);
    expect(await page.evaluate(id => window.__remoteRead(id), ids[n]), 'and it is synced').toMatchObject({ status: 'triaged', important, urgent });
    const row = rowIn(page, key, ids[n]);
    await expect(row).toContainText(`Thought for ${name}`);
    await expect(row.locator('.bd-actions button')).toHaveCount(2);
    await expect(row.locator('.bd-actions button').first()).toHaveText(main);
    await settle(page);
  }
  const headings = await page.locator('#bd-root [data-bd-section]:not([hidden]) h3').allInnerTexts();
  expect(headings.map(text => text.replace(/\s+/g, ' ').trim())).toEqual(['Do first 1', 'Plan it 1', 'Hand off 1', 'Maybe later 1']);
  await expect(page.locator('[data-bd-empty]')).toHaveText('Nothing new to sort.');
});

test('only the first new item is open; after a tap the next opens with keyboard focus in it; Sort opens another one', async ({ page }) => {
  await openApp(page);
  const [a, b, c] = await seed(page, [['First'], ['Second'], ['Third']]);
  await expect(page.locator('#bd-root .bd-choices')).toHaveCount(1);
  await expect(choice(page, a, 'do-first')).toBeVisible();
  await expect(rowIn(page, 'new', b).getByRole('button', { name: 'Sort: Second' })).toHaveAttribute('aria-expanded', 'false');

  await choice(page, a, 'do-first').focus();
  await page.keyboard.press('Enter');
  await expect(choice(page, b, 'do-first')).toBeFocused();
  await expect(page.locator('#bd-root .bd-choices')).toHaveCount(1);

  await rowIn(page, 'new', c).getByRole('button', { name: 'Sort: Third' }).press('Enter');
  await expect(choice(page, c, 'do-first')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); // Plan it
  await expect(rowIn(page, 'schedule', c)).toBeVisible();
  await expect(choice(page, b, 'do-first')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(section(page, 'new')).toBeHidden();
  await expect(page.locator('#bd-title')).toBeFocused();
  await expect(page.locator('#bd-live')).toHaveText('Moved to Do first.');
});

test('a double tap, or a held Enter key, sorts one item and never the next one that slid under it', async ({ page }) => {
  await openApp(page);
  const ids = await seed(page, [['One'], ['Two'], ['Three'], ['Four']]);
  const box = await choice(page, ids[0], 'do-first').boundingBox();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const sorted = async () => Object.values(await storage(page)).filter(item => item.status === 'triaged').length;
  expect(await sorted()).toBe(1);
  await settle(page);
  await choice(page, ids[1], 'do-first').focus();
  for (let n = 0; n < 6; n++) await page.keyboard.down('Enter'); // the 2nd to 6th are key repeats
  await page.keyboard.up('Enter');
  expect(await sorted()).toBe(2);
});

// ── More: the other actions, and moving between groups ──────────────────────

test('More holds the other actions and opens and closes by keyboard; an item moves to another group without losing anything', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Book a dentist', true, false]]);
  await expect(more(page, id)).toHaveAttribute('aria-label', 'More for: Book a dentist');
  await expect(more(page, id)).toHaveAttribute('aria-expanded', 'false');
  await more(page, id).press('Enter');
  await expect(more(page, id)).toHaveAttribute('aria-expanded', 'true');
  const panel = rowIn(page, 'schedule', id).locator('.bd-more');
  await expect(panel.getByRole('button')).toHaveText(['Do today', 'Hand off', 'Archive', 'Do first', 'Hand off', 'Maybe later']);
  await expect(panel.getByRole('button').first()).toBeFocused();
  await more(page, id).press('Enter');
  await expect(more(page, id)).toHaveAttribute('aria-expanded', 'false');
  await expect(more(page, id)).toBeFocused();

  await more(page, id).press('Enter');
  const before = (await storage(page))[id];
  await panel.getByRole('group', { name: 'Move to' }).getByRole('button', { name: 'Maybe later' }).click();
  await expect(rowIn(page, 'archive-candidate', id)).toBeVisible();
  await expect(section(page, 'schedule')).toBeHidden();
  const after = (await storage(page))[id];
  expect(after).toEqual({ ...before, important: false, urgent: false, triagedAt: after.updatedAt, updatedAt: after.updatedAt, updatedBy: after.updatedBy });
  expect(await page.evaluate(id => window.__remoteRead(id), id)).toMatchObject({ status: 'triaged', important: false, urgent: false });
});

test('while an action is unconfirmed: no second Do today or Pick a day, no move; Archive and Hand off stay; it then settles', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Slow server', true, true]]);
  await page.evaluate(id => window.__hold(id), id);
  await rowIn(page, 'do-first', id).getByRole('button', { name: /^Do today/ }).click();
  const row = rowIn(page, 'do-first', id);
  await expect(row).toContainText('Still confirming a previous action…');
  await settle(page);
  await more(page, id).click();
  await expect(row.getByRole('button')).toHaveCount(3);
  await expect(row.locator('.bd-more').getByRole('button')).toHaveText(['Hand off', 'Archive']);
  const before = (await storage(page))[id];
  await page.evaluate(id => { window.BrainDumpUI.sortInto(id, 'schedule'); window.BrainDumpUI.toggleSchedule(id); }, id);
  expect((await storage(page))[id]).toEqual(before);
  await expect(page.locator(`#bd-sched-date-${id}`)).toHaveCount(0);
  await page.evaluate(id => window.__release(id), id);
  await expect.poll(async () => (await storage(page))[id].status).toBe('promoted');
  await expect(section(page, 'handled').locator('.bd-count')).toHaveText('1');
});

test('Hand off asks who in the row; Cancel changes nothing; a name is optional', async ({ page }) => {
  await openApp(page);
  const [a, b] = await seed(page, [['Ask the plumber', false, true], ['Ask the baker', false, true]]);
  const handOff = id => rowIn(page, 'delegate-candidate', id).locator('.bd-actions').getByRole('button', { name: /^Hand off/ });
  await handOff(a).click();
  await expect(page.locator(`#bd-handoff-to-${a}`)).toBeFocused();
  await page.locator(`#bd-handoff-to-${a}`).fill('Someone');
  await rowIn(page, 'delegate-candidate', a).getByRole('button', { name: 'Cancel' }).click();
  expect((await storage(page))[a].status).toBe('triaged');
  await settle(page);
  await handOff(a).click();
  await page.locator(`#bd-handoff-to-${a}`).fill('Sam');
  await page.keyboard.press('Enter');
  expect((await storage(page))[a]).toMatchObject({ status: 'delegated', delegatedTo: 'Sam' });
  await settle(page);
  await handOff(b).click();
  await page.locator(`#bd-handoff-to-${b}`).press('Enter');
  expect((await storage(page))[b]).toMatchObject({ status: 'delegated', delegatedTo: null });
});

// ── Handled ─────────────────────────────────────────────────────────────────

test('Handled is one closed row with a count; it opens to Edit and Reopen, and closing it keeps an unsaved edit', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Return the parcel', false, true, 'delegate'], ['Sort photos', false, false, 'archive']]);
  const head = page.getByRole('button', { name: 'Handled 2' });
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-bd-handled]')).toHaveCount(0);
  await expect(page.locator('[data-bd-empty]')).toContainText('All clear');
  await head.press('Enter');
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  const row = page.locator(`[data-bd-handled="${id}"]`);
  await expect(row).toContainText('Handed off to Alex');
  await expect(row.getByRole('button')).toHaveText(['Edit', 'Reopen']);
  await row.getByRole('button', { name: 'Edit: Return the parcel' }).press('Enter');
  await expect(page.locator(`#bd-edit-text-${id}`)).toBeFocused();
  await page.locator(`#bd-edit-text-${id}`).fill('Return both parcels');
  await head.click();
  await expect(row).toBeHidden();
  await settle(page);
  await head.click();
  await expect(page.locator(`#bd-edit-text-${id}`)).toHaveValue('Return both parcels');
  await row.getByRole('button', { name: 'Save' }).click();
  expect((await storage(page))[id].text).toBe('Return both parcels');
  await settle(page);
  await row.getByRole('button', { name: /^Reopen/ }).click();
  await expect(rowIn(page, 'delegate-candidate', id)).toContainText('Return both parcels');
});

// ── A sync update redraws; nothing is lost ──────────────────────────────────

test('a sync update while typing keeps the same field, its text, focus and caret, and does not add or send anything', async ({ page }) => {
  await openApp(page);
  await seed(page, [['Already here']]);
  const input = page.locator('#bd-capture-text');
  await input.fill('Half a thou');
  await page.evaluate(() => { const el = document.getElementById('bd-capture-text'); el.setSelectionRange(4, 6); window.__field = el; });
  for (let n = 0; n < 3; n++) await remoteAdd(page, n);
  await expect(section(page, 'new').locator('.bd-count')).toHaveText('4');
  await expect(input).toBeFocused();
  expect(await page.evaluate(() => { const el = document.getElementById('bd-capture-text'); return [el === window.__field, el.value, el.selectionStart, el.selectionEnd]; })).toEqual([true, 'Half a thou', 4, 6]);
  // My Day's own capture field also redraws this view.
  await page.evaluate(() => window.BrainDumpUI.capture('Added from My Day'));
  await expect(input).toHaveValue('Half a thou');
  await input.press('End');
  await page.keyboard.type('ght');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('');
  expect(Object.values(await storage(page)).filter(item => item.text === 'Half a thought')).toHaveLength(1);
});

test('a thought that could not be stored stays in the field', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { window.BrainDumpRepository.create = () => ({ ok: false, reason: 'no-account' }); });
  await page.locator('#bd-capture-text').fill('Do not lose me');
  await page.keyboard.press('Enter');
  await expect(page.locator('#bd-capture-text')).toHaveValue('Do not lose me');
  await expect(page.locator('#bd-live')).toContainText('Your text is still here');
});

test('an open day picker keeps its values and focus when the item is changed, or moved to another group, on another device', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Renew passport', true, false], ['Other', true, true]]);
  await rowIn(page, 'schedule', id).getByRole('button', { name: /^Pick a day/ }).click();
  await page.locator(`#bd-sched-date-${id}`).fill('2026-10-12');
  await page.locator(`#bd-sched-time-${id}`).fill('14:30');
  await page.locator(`#bd-sched-duration-${id}`).fill('45');
  await remoteAdd(page);
  await expect(page.locator(`#bd-sched-duration-${id}`)).toBeFocused();
  await remotePatch(page, id, { important: true, urgent: true, triagedAt: NOW + 5000 });
  await expect(rowIn(page, 'do-first', id)).toBeVisible();
  await expect(page.locator(`#bd-sched-date-${id}`)).toHaveValue('2026-10-12');
  await expect(page.locator(`#bd-sched-time-${id}`)).toHaveValue('14:30');
  await expect(page.locator(`#bd-sched-duration-${id}`)).toHaveValue('45');
  await expect(page.locator(`#bd-sched-duration-${id}`)).toBeFocused();
});

test('a day picker whose promotion did not go through comes back with what was filled in', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Renew passport', true, false]]);
  await rowIn(page, 'schedule', id).getByRole('button', { name: /^Pick a day/ }).click();
  await page.locator(`#bd-sched-date-${id}`).fill('2026-10-12');
  await page.locator(`#bd-sched-time-${id}`).fill('14:30');
  await page.evaluate(() => { window.BrainDumpSync.claimPromotionRemote = () => Promise.resolve({ ok: false, reason: 'offline' }); });
  await page.getByRole('button', { name: 'Add to plan' }).click();
  await expect(page.locator('#bd-live')).toContainText('check your connection');
  await expect(page.locator(`#bd-sched-date-${id}`)).toHaveValue('2026-10-12');
  await expect(page.locator(`#bd-sched-time-${id}`)).toHaveValue('14:30');
  expect((await storage(page))[id].status).toBe('triaged');
});

test('an open edit keeps its text, focus and caret when another device edits, reopens or adds items', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Old idea', false, false, 'archive']]);
  await page.locator('#bd-h-handled').click();
  await page.locator(`[data-bd-handled="${id}"]`).getByRole('button', { name: /^Edit/ }).click();
  const field = page.locator(`#bd-edit-text-${id}`);
  await field.fill('Old idea, reworded by me');
  await page.evaluate(id => document.getElementById(`bd-edit-text-${id}`).setSelectionRange(3, 3), id);
  const intact = async () => {
    await expect(field).toHaveValue('Old idea, reworded by me');
    await expect(field).toBeFocused();
    expect(await field.evaluate(el => el.selectionStart)).toBe(3);
  };
  await remoteAdd(page);
  await intact();
  await remotePatch(page, id, { text: 'Old idea, other wording' });
  await expect(page.locator(`[data-bd-handled="${id}"] .bd-text`)).toHaveText('Old idea, other wording');
  await intact();
  // Reopened elsewhere: it can no longer be saved here, but the words are not thrown away.
  await remotePatch(page, id, { status: 'triaged', disposedAt: null, reopenCount: 1, schemaVersion: 2 });
  await expect(rowIn(page, 'archive-candidate', id)).toBeVisible();
  await expect(page.locator(`[data-bd-handled="${id}"]`)).toContainText('This item changed on another device. Copy your text');
  expect(await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map(el => el.id); return ids.filter((id, n) => ids.indexOf(id) !== n); })).toEqual([]);
  await intact();
  await page.locator(`[data-bd-handled="${id}"]`).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator(`[data-bd-handled="${id}"]`)).toHaveCount(0);
  await expect(section(page, 'handled')).toBeHidden();
});

test('an update that adds items above keeps the reading position, and the open new item stays open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await openApp(page);
  const ids = await seed(page, [['New one'], ...Array.from({ length: 9 }, (_, n) => [`Sorted ${n}`, true, true])]);
  await page.evaluate(id => window.scrollTo({ top: document.querySelector(`[data-bd-row="${id}"]`).getBoundingClientRect().top + scrollY - 60, behavior: 'instant' }), ids[4]);
  const top = () => page.evaluate(id => Math.round(document.querySelector(`[data-bd-row="${id}"]`).getBoundingClientRect().top), ids[5]);
  const before = await top();
  await remoteAdd(page, 0);
  await remoteAdd(page, 1);
  await expect(section(page, 'new').locator('.bd-count')).toHaveText('3');
  expect(Math.abs(await top() - before)).toBeLessThanOrEqual(1);
  await expect(choice(page, ids[0], 'do-first')).toHaveCount(1); // not swapped for the one that arrived on top
});

test('another account never sees or inherits what was typed or open', async ({ page }) => {
  await openApp(page);
  const [id] = await seed(page, [['Account A thought', false, false, 'archive']]);
  await page.locator('#bd-h-handled').click();
  await page.locator(`[data-bd-handled="${id}"]`).getByRole('button', { name: /^Edit/ }).click();
  await page.locator(`#bd-edit-text-${id}`).fill('Account A secret edit');
  await page.locator('#bd-capture-text').fill('Account A secret draft');
  await page.evaluate(uid => window.__signInAs(uid), OTHER_UID);
  await page.waitForFunction(uid => globalThis.getChronaSenseRoomCode?.() === `uid_${uid}`, OTHER_UID);
  await expect(page.locator('#bd-capture-text')).toHaveValue('');
  await expect(page.locator('#bd-root')).not.toContainText('Account A');
  await expect(page.locator(`#bd-edit-text-${id}`)).toHaveCount(0);
  await expect(page.locator('[data-bd-empty]')).toContainText('Nothing here yet');
});

// ── Escaping, long lists, sizes ─────────────────────────────────────────────

test('captured text is only ever text: in rows, accessible names, field values and the tray', async ({ page }) => {
  await openApp(page);
  const evil = `"><img src=x onerror="window.__pwned=1"> ' onclick='window.__pwned=1' &amp; <b>x</b>`;
  const [, plan, off] = await seed(page, [[evil], [evil, true, false], [evil, false, true], [evil, false, true, 'delegate'], ['second new']]);
  await page.locator('#bd-h-handled').click();
  await page.evaluate(([plan, off]) => {
    window.BrainDumpUI.toggleMore(plan); window.BrainDumpUI.toggleSchedule(plan); window.BrainDumpUI.toggleHandoff(off);
    window.BrainDumpUI.toggleHandledEdit(document.querySelector('[data-bd-handled]').dataset.bdHandled);
  }, [plan, off]);
  await page.evaluate(() => { window.BrainDumpUI.toggleTray(); });
  expect(await page.locator('#bd-root img, #bd-root b, #bd-plan-tray img, #bd-plan-tray b').count()).toBe(0);
  await expect(page.locator('#bd-root [data-bd-section="new"] .bd-text').first()).toHaveText(evil);
  expect(await page.locator('#bd-root [id^="bd-edit-text-"]').inputValue()).toBe(evil);
  expect(await more(page, plan).getAttribute('aria-label')).toBe(`More for: ${evil.slice(0, 60)}…`);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('200 items: each section starts with 10 rows and can show all; the item just added is confirmed', async ({ page }) => {
  await openApp(page);
  await seed(page, Array.from({ length: 200 }, (_, n) => (n % 2 ? [`New ${n}`] : [`Sorted ${n}`, true, true])));
  await expect(section(page, 'new').locator('[data-bd-row]')).toHaveCount(10);
  await page.locator('#bd-capture-text').fill('Number 101');
  await page.keyboard.press('Enter');
  await expect(page.locator('#bd-live')).toHaveText('Added. 101 new to sort.');
  await section(page, 'new').getByRole('button', { name: 'Show all 101' }).click();
  await expect(section(page, 'new').locator('[data-bd-row]')).toHaveCount(101);
  await expect(section(page, 'new')).toContainText('Number 101');
  await expect(section(page, 'do-first').locator('[data-bd-row]')).toHaveCount(10);
});

for (const [width, text] of [[320, 100], [360, 100], [390, 100], [768, 100], [1280, 100], [320, 200], [390, 200]]) {
  test(`${width} px at ${text}% text: no sideways scroll, every control at least 44 px, the last one clear of the bottom bar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await openApp(page);
    if (text === 200) await page.addStyleTag({ content: 'html{font-size:200%}' });
    const [, , plan, , off, done] = await seed(page, [['New one'], ['New two'], ['W'.repeat(150), true, false], ['Do it', true, true], ['Hand it off', false, true], ['Done', false, true, 'delegate']]);
    await page.locator('#bd-h-handled').click();
    for (const open of [['toggleMore', plan], ['toggleSchedule', plan], ['toggleHandoff', off], ['toggleHandledEdit', done]]) {
      await page.evaluate(([fn, id]) => window.BrainDumpUI[fn](id), open);
      const found = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        small: [...document.querySelectorAll('#bd-root button, #bd-root input')].map(el => [el.getBoundingClientRect(), el.id || el.textContent.trim()])
          .filter(([box]) => box.width && (box.height < 44 || box.width < 44)).map(([box, name]) => `${name} ${box.width}x${box.height}`),
      }));
      expect(found, open[0]).toEqual({ sideways: 0, small: [] });
    }
    // Keyboard focus never ends up under the bar (on a wide screen the navigation is at the side).
    const last = page.locator('#bd-root button').last();
    await last.focus();
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    const clear = await last.evaluate(el => { const box = el.getBoundingClientRect(); const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); return el.contains(hit); });
    expect(clear).toBe(true);
  });
}

test('offline is said in one line; the four names are the same in the My Day tray', async ({ page, context }) => {
  await openApp(page);
  await seed(page, GROUPS.map(([, name, important, urgent]) => [`For ${name}`, important, urgent]));
  await expect(page.locator('[data-bd-offline]')).toBeHidden();
  await context.setOffline(true);
  await expect(page.locator('[data-bd-offline]')).toBeVisible();
  await page.locator('#bd-capture-text').fill('Offline thought');
  await page.keyboard.press('Enter');
  await expect(section(page, 'new')).toContainText('Offline thought');
  await context.setOffline(false);
  await expect(page.locator('[data-bd-offline]')).toBeHidden();
  await page.evaluate(() => { showView('today'); window.BrainDumpUI.toggleTray(); });
  await expect(page.locator('#bd-plan-tray .bdt-chip')).toHaveText(['Do first', 'Plan it', 'Hand off', 'Maybe later']);
});
