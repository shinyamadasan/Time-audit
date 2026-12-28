// TASK-121 lab for tests/offline-opening.spec.js. Loopback and made-up data only. Serves the real app files (index.html: only the Firebase and
// font origins and the database/auth endpoints point at this computer), the real sw.js, GitHub Pages' cache header (max-age=600), the real
// Firebase SDK files, a stand-in for Google's token endpoints and the real RTDB emulator with the real rules.
// The time since the last visit is given by the standard Age header, so the browser's own cache rules decide what is too old.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = ms => new Promise(done => setTimeout(done, ms));
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
const SCOPE = '/app/'; // like /Time-audit/ on GitHub Pages: not the root of the site

/** A file of the app: of this checkout, or of another build (a commit), read from git once. */
const old = new Map();
const read = (build, file) => { if (!build) return readFileSync(path.join(APP, file)); const key = `${build}:${file}`;
  if (!old.has(key)) old.set(key, execFileSync('git', ['show', key], { cwd: APP, maxBuffer: 256 * 1024 * 1024 })); return old.get(key); };

/** One switchable connection for everything the device reaches: on | cut (reset) | hang (accepted, never answered). */
class Gate {
  constructor() { this.mode = 'on'; this.sockets = new Set(); this.servers = []; }
  set(mode) { this.mode = mode; for (const socket of this.sockets) socket.destroy(); this.sockets.clear(); }
  async open(target) {
    const server = net.createServer(client => {
      client.on('error', () => {}); this.sockets.add(client); client.on('close', () => this.sockets.delete(client));
      if (this.mode === 'cut') { client.destroy(); return; }
      if (this.mode === 'hang') return;
      const up = net.connect(target, '127.0.0.1'); up.on('error', () => client.destroy()); client.on('close', () => up.destroy());
      client.pipe(up); up.pipe(client);
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done)); this.servers.push(server); return server.address().port;
  }
}

export const room = uid => `uid_${uid}`;
export const account = (uid, name, count = 12) => ({
  settings: { timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, updatedAt: Date.now() - 86400000 },
  timer: { ownerRoom: room(uid), running: false, stopped: true, intervalSecs: 1800, updatedAt: Date.now() - 3600000 },
  entries: Object.fromEntries(Array.from({ length: count }, (_, i) => { const ts = Date.now() - 26 * 3600000 - i * 2400000;
    return [`e_${ts}`, { id: ts, activity: `${name} ${i}`, energy: 'deep', date: new Date(ts - 7 * 3600000).toISOString().slice(0, 10), tsStart: ts - 1800000, ts, updatedAt: ts,
      blockIntervalMin: 30, onPlan: false, retro: false, category: 'focused', originalLabel: 'deep' }]; }))
});

export async function startLab() {
  const gate = new Gate(), emulator = await startEmulator(), rules = readFileSync(path.join(APP, 'firebase.rules.json'), 'utf8'), servers = [], rtdb = await gate.open(emulator.port);
  // `change(file, text)`: another release. `fail(file)`: 'break' ends the answer in the middle, 'slow' answers after 6 s, a number is that HTTP status.
  // `build`: the commit whose files are served; null: the files of this checkout.
  const state = { build: null, age: 0, log: [], ns: null, change: null, fail: null, fontHangs: false };
  const listen = async (handler, gated = true) => { const server = http.createServer(handler); await new Promise(done => server.listen(0, '127.0.0.1', done)); servers.push(server); return gated ? gate.open(server.address().port) : server.address().port; };
  const answer = (request, response, body, headers) => {
    const etag = `"${createHash('sha1').update(body).digest('hex').slice(0, 16)}"`, same = request.headers['if-none-match'] === etag;
    state.log.push([request.url, same ? 304 : 200]);
    response.writeHead(same ? 304 : 200, { etag, age: String(state.age), 'access-control-allow-origin': '*', ...headers }); response.end(same ? undefined : body);
  };
  const cdn = await listen((request, response) => {
    const url = new URL(request.url, 'http://x'), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*,content-type,x-client-version,x-firebase-gmpid' };
    if (request.method === 'OPTIONS') { response.writeHead(204, cors).end(); return; }
    if (url.pathname.startsWith('/sdk/')) { answer(request, response, readFileSync(path.join(APP, 'node_modules/firebase', path.basename(url.pathname))), { 'content-type': 'text/javascript', 'cache-control': 'public, max-age=31536000' }); return; }
    if (url.pathname === '/fonts.css') { if (!state.fontHangs) answer(request, response, Buffer.from('/* made-up font sheet */'), { 'content-type': 'text/css', 'cache-control': 'private, max-age=86400' }); return; }
    let sent = ''; request.on('data', chunk => { sent += chunk; }).on('end', () => {
      const uid = /"email":"(\w+)@/.exec(sent)?.[1] || /refresh_token=(\w+)/.exec(sent)?.[1] || (() => { try { return JSON.parse(Buffer.from(JSON.parse(sent).idToken.split('.')[1], 'base64url')).sub; } catch { return 'nobody'; } })();
      const now = Math.floor(Date.now() / 1000), id = token(uid, { iat: now, exp: now + 3600, email: `${uid}@example.invalid` });
      response.writeHead(200, { ...cors, 'content-type': 'application/json' });
      response.end(JSON.stringify(url.pathname.includes('securetoken') ? { access_token: id, id_token: id, refresh_token: uid, expires_in: '3600', token_type: 'Bearer', user_id: uid, project_id: 'demo-offline' }
        : url.pathname.endsWith(':lookup') ? { users: [{ localId: uid, email: `${uid}@example.invalid`, displayName: uid, emailVerified: true, providerUserInfo: [], lastLoginAt: '1', createdAt: '1' }] }
          : { idToken: id, refreshToken: uid, expiresIn: '3600', localId: uid, email: `${uid}@example.invalid` }));
    });
  });
  const CDN = `http://127.0.0.1:${cdn}`;
  const app = await listen((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (!pathname.startsWith(SCOPE)) { response.writeHead(404).end(); return; }
    const file = pathname.slice(SCOPE.length) || 'index.html', full = path.join(APP, file), fail = state.fail?.(file);
    if (file.includes('..') || !TYPES[path.extname(file)] || !existsSync(full)) { response.writeHead(404).end(); return; }
    if (typeof fail === 'number') { state.log.push([request.url, fail]); response.writeHead(fail, { 'content-type': 'text/html' }).end('<h1>made-up fault</h1>'); return; }
    let body = read(state.build, file);
    if (file === 'index.html') { const boot = `<script>(()=>{const real=firebase.initializeApp.bind(firebase);let app;firebase.initializeApp=(cfg,name)=>{if(name)return real(cfg,name);if(app)return app;
      app=real({apiKey:'demo',projectId:'demo-offline',databaseURL:'http://127.0.0.1:${rtdb}?ns=${state.ns}'});app.auth().useEmulator('${CDN}',{disableWarnings:true});app.database().useEmulator('127.0.0.1',${rtdb});app.database().INTERNAL.forceWebSockets();return app;};})();</script>`;
      body = Buffer.from(body.toString('utf8').replace(/https:\/\/fonts\.googleapis\.com\/css2[^"]*/, `${CDN}/fonts.css`)
        .replace(/(firebase-auth-compat\.js"><\/script>)/, (all) => all + boot).split('https://www.gstatic.com/firebasejs/10.12.2/').join(`${CDN}/sdk/`)); }
    if (state.change && path.extname(file) !== '.woff2') body = Buffer.from(state.change(file, body.toString('utf8')));
    const headers = { 'content-type': TYPES[path.extname(file)], 'cache-control': 'max-age=600' };
    if (fail === 'break') { state.log.push([request.url, 0]); response.writeHead(200, { ...headers, 'content-length': body.length }); response.write(body.subarray(0, body.length >> 1)); setTimeout(() => response.destroy(), 50); return; }
    if (fail === 'slow') { setTimeout(() => answer(request, response, body, headers), 6000); return; }
    answer(request, response, body, headers);
  });
  return { gate, state, emulator, url: `http://127.0.0.1:${app}${SCOPE}`,
    async world(rooms) { const world = await emulator.fresh(rules); state.ns = world.name; for (const [uid, value] of Object.entries(rooms)) await world.seed(`rooms/${room(uid)}`, value); return world; },
    stop() { gate.set('cut'); for (const server of [...servers, ...gate.servers]) { server.close(); server.closeAllConnections?.(); } emulator.stop(); } };
}

/** A device: one browser profile on disk, so it can be closed and started again. */
export async function device(lab, uid) {
  const dir = mkdtempSync(path.join(realpathSync.native(os.tmpdir()), 'cs-offline-'));
  const d = { lab, dir, context: null, offset: 0, errors: [] };
  d.start = async () => {
    d.context = await chromium.launchPersistentContext(dir, { headless: true, serviceWorkers: 'allow', timezoneId: 'America/Phoenix', locale: 'en-US', viewport: { width: 1200, height: 850 }, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    await d.context.addInitScript(() => { if (location.protocol !== 'http:') return;
      sessionStorage.setItem('ta3-session-started', '1'); localStorage.setItem('ta3-onboarded', '1');
      const Real = Date, off = () => Number(localStorage.getItem('__off')) || 0; // a clock that can be moved, kept over reopening
      window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + off()])); } static now() { return Real.now() + off(); } }; });
  };
  d.net = async mode => { lab.gate.set(mode === 'offline' ? 'cut' : mode); await d.context.setOffline(mode === 'offline'); };
  d.page = async () => { const page = await d.context.newPage(); page.on('pageerror', error => d.errors.push(String(error))); page.on('dialog', dialog => dialog.accept().catch(() => {})); return page; };
  /** Opens the app in a new tab. Returns the page, the error if it did not open, and the time until it was usable. */
  d.open = async ({ count = null, timeout = 45000, suffix = '' } = {}) => { const page = await d.page(), from = Date.now(); let error = null;
    await page.goto(lab.url + suffix, { waitUntil: 'commit', timeout }).catch(e => { error = String(e.message).split('\n')[0]; });
    const commit = Date.now() - from; if (!error && count !== null) await usable(page, count, timeout).catch(() => { error = 'opened, but not usable'; });
    return { page, error, commit, ms: Date.now() - from }; };
  d.close = async () => { await d.context.close(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); } catch { /* Windows may still hold a file of the closed browser; it is a temporary folder */ } };
  await d.start();
  if (uid) { const page = await d.page(); await page.goto(lab.url); await signIn(page, uid); await usable(page); await page.close(); }
  return d;
}
export const signIn = (page, uid) => page.evaluate(name => firebase.auth().signInWithEmailAndPassword(`${name}@example.invalid`, 'made-up').then(() => true), uid);
export const usable = (page, count = null, timeout = 30000) => page.waitForFunction(n => { const o = document.getElementById('signin-overlay');
  return !!o && getComputedStyle(o).display === 'none' && typeof entries !== 'undefined' && (n === null ? entries.length > 0 : entries.length === n); }, count, { timeout });
/** The names of the stored sets, and the files of the last one. */
export const sets = page => page.evaluate(async () => { const names = (await caches.keys()).filter(name => name.startsWith('chrona-app-files-')); if (!names.length) return { names, files: [] };
  return { names, files: (await (await caches.open(names.at(-1))).keys()).map(request => request.url) }; });
/** Waits until exactly one complete set is stored, and its page contains `text`. */
export const stored = async (page, text = 'ChronaSense', timeout = 20000) => { const look = () => page.evaluate(async wanted => { const names = (await caches.keys()).filter(name => name.startsWith('chrona-app-files-')); if (names.length !== 1) return false;
  const base = location.href.split('#')[0].split('?')[0], info = await caches.match(`${base}__app-files-set`, { cacheName: names[0] }), html = info && await caches.match(base, { cacheName: names[0] }); return !!html && (await html.text()).includes(wanted); }, text).catch(() => false);
  for (const from = Date.now(); Date.now() - from < timeout; await sleep(250)) if (await look()) return true;
  return false; };
/** The time a press reached the page, by the page's own clock. The time before the press can be seconds older on a busy PC. */
export async function pressTime(page, type, press) {
  await page.evaluate(name => { window.__pressed = null; addEventListener(name, event => { if (event.isTrusted) window.__pressed = Date.now(); }, { capture: true, once: true }); }, type);
  await press(); const at = await page.evaluate(() => window.__pressed); if (!at) throw Error(`no ${type} reached the page`); return at;
}
/** A clock jump is written in another tab, and a busy app page hears of it up to a second later: go on only when every open page has it. */
export async function clockHeard(d, off) { const pages = d.context.pages().filter(page => page.url().startsWith(d.lab.url));
  for (const from = Date.now(); Date.now() - from < 20000; await sleep(50)) if ((await Promise.all(pages.map(page => page.evaluate(() => localStorage.getItem('__off')).catch(() => off)))).every(seen => seen === off)) return;
  throw Error('an open page did not hear of the clock jump'); }
/** Releases another sw.js and opens the app until it has taken over: during this opening, or at the next one, after a restart of the browser (DECISIONS #83). Later is a fault.
 *  Returns the opening in which it took over, and the `first` one. */
/** `had`: an earlier page may have fetched this sw.js already; then the browser only asks and hears 304. The caller must check something that only the new sw.js does. */
export async function newWorker(d, change, had = false) {
  const { state } = d.lab; state.change = change; state.log.length = 0; let first = null;
  const ready = page => page.evaluate(() => navigator.serviceWorker.ready.then(reg => !reg.installing && !reg.waiting && reg.active.state === 'activated')).catch(() => false);
  for (let i = 0; i < 2; i++) { const opened = await d.open({ timeout: 60000 }); first ||= { error: opened.error, commit: opened.commit };
    await opened.page.waitForLoadState('load', { timeout: 20000 }).catch(() => {}); // the app asks for sw.js only when the page has loaded, and a busy PC can need long for that
    for (const from = Date.now(); Date.now() - from < 12000; await sleep(200)) if (state.log.some(([url, status]) => url.endsWith('/sw.js') && (status === 200 || had && status === 304))) { await sleep(700); if (await ready(opened.page)) return { ...opened, first }; }
    if (!i) { await opened.page.close(); await d.context.close(); await d.start(); } } // Playwright's debugger can keep the browser waiting for ever; closing the browser ends that
  throw Error(`the new sw.js did not take over by the second opening; asked for: ${JSON.stringify(state.log.filter(([url]) => url.endsWith('/sw.js')))}`);
}
/** Another release: a new token on every governed file, and a mark in the page, in a versioned file and in one without a version. */
export const release = name => (file, text) => { const mark = `\n/* release ${name} */\n;(globalThis.__release ||= {})[${JSON.stringify(file)}] = ${JSON.stringify(name)};\n`;
  if (file === 'index.html') return text.replaceAll(/name="pdb-release" content="([^"]+)"/.exec(text)[1], `release-${name}`).replace('<title>ChronaSense</title>', `<title>ChronaSense</title><meta name="lab-release" content="${name}">`);
  return ['storage.js', 'life-feed-model.js', 'plan-authority.js'].includes(file) ? text + mark : text; };
export const running = page => page.evaluate(() => ({ page: document.querySelector('meta[name="lab-release"]')?.content || 'first', files: globalThis.__release || {} }));
/** Waits until nothing waits on this device any more (online), or has stopped changing (offline). */
export async function settle(page, offline = false) { let last = '', since = Date.now(); const from = Date.now();
  while (Date.now() - from < 25000) { const now = await page.evaluate(() => { const c = accountingCoordinator(), s = c.snapshot(); return JSON.stringify([s.queue.length, c.captures(roomCode).length, c.failedCaptureCount(roomCode), s.generation]); }).catch(() => '');
    if (now !== last) { last = now; since = Date.now(); } else if (Date.now() - since > (now.startsWith('[0,0,0') ? 800 : offline ? 2500 : 15000)) return now; await sleep(200); }
  return last; }
