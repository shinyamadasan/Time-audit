// scripts/speed-lab.mjs — TASK-115. The local world the speed profile runs in. Test tooling only, never shipped.
//
// Everything is loopback and made up. Per build (a worktree folder) it serves the real runtime files over HTTP/2 + TLS with
// GitHub Pages' headers (gzip, ETag, max-age=600), the Firebase SDK and the fonts from a second origin, and a stand-in for
// Google's sign-in endpoints, so the REAL Firebase Auth code restores the session. Data comes from the RTDB emulator with the
// real rules. Every byte passes a shaped TCP link (round trip + bandwidth), so service worker, web socket and page all feel
// the same network. Not modelled: DNS, TCP slow start, TLS of the database connection, the Meal Prep connection.
import { chromium } from '@playwright/test';
import { X509Certificate, createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http2 from 'node:http2';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { buildCapture, triageCapture } from '../brain-dump-model.js';
import { buildCommitment } from '../commitments-model.js';
import { realisticPlanSeed } from './startup-profile-plans.mjs';

export const UID = 'speed_owner', PARTNER = 'speed_partner', ZONE = 'Asia/Manila';
export const PROFILES = {
  phone: { cpu: 4, rtt: 70, down: 9e6, up: 3e6, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' } },
  pc: { cpu: 1, rtt: 20, down: 50e6, up: 20e6, context: { viewport: { width: 1366, height: 768 } } },
};
export const SIZES = {
  new: { entries: 0, planDays: 0, items: 0, captures: 0, commitments: 0, reviews: 0 },
  m6: { entries: 2500, planDays: 60, items: 330, captures: 60, commitments: 25, reviews: 60 },
  large: { entries: 3200, planDays: 180, items: 1080, captures: 400, commitments: 80, reviews: 150 }, // about the most this data shape lets browser storage hold
  heavy: { entries: 5200, planDays: 180, items: 1080, captures: 400, commitments: 80, reviews: 150 },
};
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/', DAY = 86400000;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** One shared link: bytes queue for bandwidth, then travel half a round trip. The first byte of a connection waits one more round trip (TCP). */
class Link {
  constructor() { Object.assign(this, { rtt: 0, down: 1e9, up: 1e9, freeDown: 0, freeUp: 0, sockets: new Set(), cut: false, bytesDown: 0 }); }
  set({ rtt, down, up }) { Object.assign(this, { rtt, down, up }); }
  offline(on) { this.cut = on; if (on) for (const s of this.sockets) s.destroy(); }
  async open(targetPort) {
    const server = net.createServer({ allowHalfOpen: true }, client => {
      if (this.cut) { client.destroy(); return; }
      const upstream = net.connect({ port: targetPort, host: '127.0.0.1', allowHalfOpen: true });
      for (const s of [client, upstream]) { s.setNoDelay(true); this.sockets.add(s); s.on('error', () => { client.destroy(); upstream.destroy(); }); s.on('close', () => this.sockets.delete(s)); }
      let first = true;
      // Chunks leave in order: one queue per direction, and the end of the stream waits for the bytes before it.
      const pipe = (from, to, dir, rate) => { const queue = []; let last = 0;
        const send = (at, chunk) => { last = Math.max(last, at); queue.push(chunk);
          setTimeout(() => { const next = queue.shift(); if (!to.destroyed) { if (next) to.write(next); else to.end(); } }, Math.max(0, last - performance.now())); };
        from.on('data', chunk => {
          const begin = Math.max(performance.now(), this[dir]) + chunk.length * 8000 / this[rate]; this[dir] = begin;
          if (dir === 'freeDown') this.bytesDown += chunk.length;
          send(begin + this.rtt / 2 + (dir === 'freeUp' && first ? this.rtt : 0), chunk); if (dir === 'freeUp') first = false;
        });
        from.on('end', () => send(0, null)); };
      pipe(client, upstream, 'freeUp', 'up'); pipe(upstream, client, 'freeDown', 'down');
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    this.servers = [...(this.servers || []), server];
    return server.address().port;
  }
}

const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };

/** Runs in the page right after the SDK tags: the default app points at the emulator and the stand-in sign-in service. */
const bootstrap = ({ google, rtdbPort, ns }) => `<script>(()=>{const real=firebase.initializeApp.bind(firebase);let app;
firebase.initializeApp=(cfg,name)=>{if(name)return real(cfg,name);if(app)return app;
app=real({apiKey:'demo',projectId:'demo-speed',databaseURL:'http://127.0.0.1:${rtdbPort}?ns=${ns}'});
app.auth().useEmulator('${google}',{disableWarnings:true});app.database().useEmulator('127.0.0.1',${rtdbPort});app.database().INTERNAL.forceWebSockets();return app;};
})();</script>`;

/** A build may be `dir+changes.mjs`: the changes ([{ file, from, to }]) are made only in the served copy, to measure what a fix would gain before it is written. */
async function whatIf(builds) {
  const changes = {}; for (const [name, spec] of Object.entries(builds)) { const [dir, file] = spec.split('+'); builds[name] = dir; changes[name] = file ? (await import(pathToFileURL(file))).default : []; }
  return (name, file, text) => { for (const c of changes[name]) if (c.file === file) { if (text.split(c.from).length !== 2) throw new Error(`what-if ${name}: ${file} does not hold this text once: ${c.from.slice(0, 80)}`); text = text.replace(c.from, () => c.to); } return text; };
}

export async function startLab({ builds, assets, authThinkMs = 100 }) {
  const change = await whatIf(builds), changed = (name, file, full) => change(name, file, readFileSync(full, 'utf8').replace(/\r\n/g, '\n'));
  const link = new Link(), emulator = await startEmulator(), worlds = {};
  const tls = { key: readFileSync(path.join(assets, 'key.pem')), cert: readFileSync(path.join(assets, 'cert.pem')), allowHTTP1: true };
  ARGS.push(`--ignore-certificate-errors-spki-list=${createHash('sha256').update(new X509Certificate(tls.cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')}`);
  const state = { maxAge: 600, log: null };
  const rtdbPort = await link.open(emulator.port);
  const cached = new Map();
  const answer = (request, response, key, make, headers) => {
    if (!cached.has(key)) { const raw = make(), type = headers['content-type'] || ''; cached.set(key, { raw, body: /woff|png/.test(type) ? raw : gzipSync(raw), zip: !/woff|png/.test(type), tag: `"${createHash('sha1').update(raw).digest('hex').slice(0, 16)}"` }); }
    const it = cached.get(key), same = request.headers['if-none-match'] === it.tag;
    state.log?.push({ key, status: same ? 304 : 200, bytes: same ? 0 : it.body.length, raw: it.raw.length });
    response.writeHead(same ? 304 : 200, { ...headers, etag: it.tag, 'access-control-allow-origin': '*', ...(it.zip && !same ? { 'content-encoding': 'gzip' } : {}) });
    response.end(same ? undefined : it.body);
  };
  const googleServer = http2.createSecureServer(tls, async (request, response) => {
    const url = new URL(request.url, 'https://127.0.0.1'), p = url.pathname;
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*,content-type,x-client-version,x-firebase-gmpid', 'access-control-max-age': '3600' };
    if (request.method === 'OPTIONS') { response.writeHead(204, cors); response.end(); return; }
    if (p.startsWith('/sdk/')) return answer(request, response, p, () => readFileSync(path.join(Object.values(builds)[0], 'node_modules/firebase', path.basename(p))), { 'content-type': 'text/javascript', 'cache-control': 'public, max-age=31536000' });
    if (p === '/fonts.css') return answer(request, response, p, () => Buffer.from(readFileSync(path.join(assets, 'fonts.css'), 'utf8').replace(/https:\/\/fonts\.gstatic\.com\/[^)]*\//g, '/font/')), { 'content-type': 'text/css', 'cache-control': 'private, max-age=86400' });
    if (p.startsWith('/font/')) { const f = path.join(assets, path.basename(p)); if (!existsSync(f)) { response.writeHead(404, cors); response.end(); return; }
      return answer(request, response, p, () => readFileSync(f), { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=31536000' }); }
    const now = Math.floor(Date.now() / 1000), idToken = token(UID, { iat: now, exp: now + 3600, email: 'owner@example.invalid' });
    const reply = p.includes('securetoken') ? { access_token: idToken, id_token: idToken, refresh_token: 'made-up', expires_in: '3600', token_type: 'Bearer', user_id: UID, project_id: 'demo-speed' }
      : p.endsWith(':lookup') ? { users: [{ localId: UID, email: 'owner@example.invalid', displayName: 'Synthetic Owner', emailVerified: true, providerUserInfo: [], lastLoginAt: '1', createdAt: '1' }] }
        : { idToken, refreshToken: 'made-up', expiresIn: '3600', localId: UID, email: 'owner@example.invalid' };
    state.log?.push({ key: 'auth ' + p.split('/').pop(), status: 200, bytes: 0, raw: 0 });
    await sleep(authThinkMs);
    response.writeHead(200, { ...cors, 'content-type': 'application/json' }); response.end(JSON.stringify(reply));
  });
  await new Promise(r => googleServer.listen(0, '127.0.0.1', r));
  const google = `https://127.0.0.1:${await link.open(googleServer.address().port)}`;
  const servers = [googleServer], origins = {};
  for (const [name, dir] of Object.entries(builds)) {
    const server = http2.createSecureServer(tls, (request, response) => {
      const file = decodeURIComponent(new URL(request.url, 'https://127.0.0.1').pathname).slice(1) || 'index.html', full = path.join(dir, file);
      if (file.includes('..') || !TYPES[path.extname(file)] || !existsSync(full)) { response.writeHead(404); response.end(); return; }
      const ns = worlds[name]?.name || 'none';
      answer(request, response, `${name}/${file}${file === 'index.html' ? ns : ''}`, () => file !== 'index.html' ? /\.(js|css)$/.test(file) ? Buffer.from(changed(name, file, full)) : readFileSync(full)
        : Buffer.from(changed(name, file, full).replace(/https:\/\/fonts\.googleapis\.com\/css2[^"]*/, `${google}/fonts.css`)
          .replace(/(<script src=")https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/(firebase-auth-compat\.js"><\/script>)/, `$1${google}/sdk/$2${bootstrap({ google, rtdbPort, ns })}`)
          .split(SDK).join(`${google}/sdk/`)),
      { 'content-type': TYPES[path.extname(file)], 'cache-control': `max-age=${state.maxAge}` });
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    servers.push(server); origins[name] = `https://127.0.0.1:${await link.open(server.address().port)}/`;
  }
  const rules = Object.fromEntries(Object.entries(builds).map(([n, dir]) => [n, readFileSync(path.join(dir, 'firebase.rules.json'), 'utf8')]));
  return { link, state, origins, worlds, google, emulator,
    async seed(size, nowMs = Date.now()) { let local; for (const n of Object.keys(builds)) { worlds[n] = await emulator.fresh(rules[n]); local = await seedWorld(worlds[n], SIZES[size], nowMs); } return local; },
    stop() { for (const s of [...servers, ...link.servers]) s.close(); link.offline(true); emulator.stop(); } };
}

const ACTS = ['Deep work on the report', 'Email and messages', 'Team meeting', 'Reading', 'Gym', 'Cooking dinner', 'Admin and bills', 'Spanish lesson', 'Client call', 'Walk with the dog'];
const ENERGY = ['deep', 'shallow', 'shallow', 'learning', 'exercise', 'recovery', 'errands', 'learning', 'shallow', 'exercise'];
const manilaDate = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);

export function makeEntries(n, nowMs) {
  const out = {};
  for (let i = 0; i < n; i++) { // about 14 blocks a day, newest one hour ago
    const slot = i % 14, ts = nowMs - 3600000 - Math.floor(i / 14) * DAY - slot * 55 * 60000, id = ts;
    out[`e_${id}`] = { id, activity: ACTS[i % 10] + (i % 4 ? '' : ` ${i % 60}`), energy: ENERGY[i % 10], tsStart: ts - (25 + i % 4 * 8) * 60000, ts, updatedAt: ts, date: manilaDate(ts),
      blockIntervalMin: 30, onPlan: i % 2 === 0, retro: i % 9 === 0, note: i % 5 ? '' : 'Finished the second part, still have to check the numbers with the team', updatedBy: 'synthetic-pc', eventKey: `log:${id}:synthetic-pc`, source: 'timer' };
  }
  return out;
}

async function seedWorld(world, size, now) {
  const room = `uid_${UID}`, data = { settings: { timezone: ZONE, intervalMin: 30, deepGoal: 20, sleepSetupDone: true, partnerShareDailyTasks: true, updatedAt: now - DAY } };
  data.timer = { ownerRoom: room, running: false, stopped: true, intervalSecs: 1800, updatedAt: now - 3600000 };
  if (size.entries) data.entries = makeEntries(size.entries, now);
  const plans = size.planDays ? realisticPlanSeed({ uid: UID, nowMs: now, plans: size.planDays, items: size.items, deadlineDays: 60, priorities: 3 }) : null;
  if (plans) Object.assign(data, plans.remote);
  if (size.captures) { data.brainDump = {};
    for (let i = 0; i < size.captures; i++) { const at = now - (i + 1) * 3 * 3600000, id = `bd-speed-${String(i).padStart(5, '0')}`;
      let r = buildCapture({ id, text: `Idea ${i}: ${ACTS[i % 10]} and think about what comes after it`, now: at, updatedBy: 'synthetic-pc' }).record;
      if (i % 3) r = triageCapture(r, { important: i % 2 === 0, urgent: i % 4 < 2, now: at + 1000, updatedBy: 'synthetic-pc' }).record;
      if (!r) throw new Error('capture seed'); data.brainDump[id] = r; } }
  if (size.commitments) { data.commitments = {};
    for (let i = 0; i < size.commitments; i++) { const id = `cm-speed-${String(i).padStart(4, '0')}`;
      const made = buildCommitment({ id, title: `Appointment ${i}`, date: manilaDate(now + (i - size.commitments / 2) * 3 * DAY), time: '15:00', timezone: ZONE, durationMinutes: 60, now: now - 40 * DAY, updatedBy: 'synthetic-pc' });
      if (!made.ok) throw new Error('commitment seed ' + JSON.stringify(made)); data.commitments[id] = made.record; } }
  if (size.reviews) { data.reviews = {};
    for (let i = 1; i <= size.reviews; i++) data.reviews[manilaDate(now - i * DAY)] = { win: 'Finished the main task', drain: 'Too many messages', tomorrow: 'Start earlier', _savedAt: now - i * DAY }; }
  await world.seed(`rooms/${room}`, data);
  if (size.entries) { // a linked partner, as the owner has
    await world.seed(`${room}/partnerUid`, PARTNER); await world.seed(`uid_${PARTNER}/partnerUid`, UID);
    await world.seed(`uid_${PARTNER}/shared`, { displayName: 'Partner', timezone: ZONE, dateKey: manilaDate(now), updatedAt: now - 600000, tomorrowPrepStatus: 'not-prepared' });
  }
  return plans?.local || {}; // the same plans as this device would already hold them
}

/** Runs before any page script: frames, long tasks, readiness, and tap/key-to-paint timing. */
function probe({ expectTasks }) {
  if (location.protocol !== 'https:') return;
  try { sessionStorage.setItem('ta3-session-started', '1'); if (!localStorage.getItem('ta3-onboarded')) localStorage.setItem('ta3-onboarded', '1'); } catch { /* opaque */ }
  const P = performance, m = window.__m = { long: [], readyAt: null, signinAt: null, firstPaint: null, tap: null, expect: expectTasks, arm: null, done: null };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) m.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch { /* none */ }
  const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const afterPaint = fn => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => fn(P.now()); c.port2.postMessage(0); });
  m.usable = () => { const o = document.getElementById('signin-overlay'); if (!o || getComputedStyle(o).display !== 'none') return false;
    const body = document.getElementById('household-mine-body'), bar = document.getElementById('household-planning');
    if (!shown(body) || !shown(bar) || !bar.querySelector('button')) return false;
    const rows = document.querySelectorAll('#household-mine [data-item-id]').length + (document.querySelector('#household-next .household-next-title') ? 1 : 0);
    return m.expect ? rows >= m.expect : /Nothing planned/.test(body.textContent); };
  const tick = () => { // one cheap check per frame until ready
    if (m.signinAt === null && document.documentElement.dataset.signinState === 'signin' && shown(document.querySelector('#signin-overlay .signin-google-btn'))) m.signinAt = P.now();
    if (m.readyAt === null && document.body && m.usable()) { m.readyAt = P.now(); window.__ready?.(''); return; }
    requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // arm(done): the next tap or key measures from the input's own time to the first paint, and to the paint where done() is true.
  m.armNext = done => { m.done = null; m.arm = { done, t0: null, paint: null }; };
  const start = e => { const a = m.arm; if (!a || a.t0 !== null) return; a.t0 = e.timeStamp;
    afterPaint(t => { a.paint = t - a.t0; });
    const poll = () => { let ok = false; try { ok = !a.done || a.done(); } catch { /* not yet */ }
      if (ok && a.paint !== null) { afterPaint(t => { m.done = { paint: Math.round(a.paint), result: Math.round(t - a.t0) }; m.arm = null; }); return; }
      if (P.now() - a.t0 > 20000) { m.done = { paint: a.paint && Math.round(a.paint), result: null }; m.arm = null; return; } requestAnimationFrame(poll); };
    requestAnimationFrame(poll); };
  addEventListener('click', start, true); addEventListener('keydown', start, true);
}

// The test certificate is trusted by its key: with certificate errors merely ignored, Chrome would never cache a response.
export const ARGS = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-features=PrivateNetworkAccessChecks,LocalNetworkAccessChecks'];
/** A browser with its own disk profile, like a real phone or PC browser: HTTP cache, code cache, service worker and data survive a relaunch. */
export async function openDevice(profile, dir) {
  const own = !dir; dir ||= mkdtempSync(path.join(process.env.TMP || '.', 'speed-'));
  const context = await chromium.launchPersistentContext(dir, { headless: true, args: ARGS, timezoneId: ZONE, locale: 'en-US', serviceWorkers: 'allow', ...PROFILES[profile].context });
  return { context, dir, async close(remove = own) { await context.close(); if (remove) rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } };
}
export async function newPage(device, profile, expectTasks) {
  const page = await device.context.newPage(), cdp = await device.context.newCDPSession(page);
  page.errors = []; page.on('pageerror', e => page.errors.push(String(e).slice(0, 200)));
  await page.addInitScript(probe, { expectTasks });
  let hit; page.ready = new Promise(r => { hit = r; });
  await page.exposeBinding('__ready', () => hit());
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: PROFILES[profile].cpu });
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' }); // CPU time of the page's own thread: other programs disturb it far less than the clock
  return { page, cdp };
}
export const signIn = page => page.evaluate(() => { window.__signinAt = performance.now(); return firebase.auth().signInWithEmailAndPassword('owner@example.invalid', 'made-up').then(() => {}); });
/** The next launch finds a sign-in token older than an hour, like a phone opened after a break. */
export const ageToken = page => page.evaluate(() => new Promise((resolve, reject) => { const open = indexedDB.open('firebaseLocalStorageDb'); open.onerror = () => reject(open.error);
  open.onsuccess = () => { const tx = open.result.transaction('firebaseLocalStorage', 'readwrite'), s = tx.objectStore('firebaseLocalStorage'), all = s.getAll();
    all.onsuccess = () => { for (const r of all.result) if (r.value?.stsTokenManager) { r.value.stsTokenManager.expirationTime = 1; s.put(r); } }; tx.oncomplete = () => { open.result.close(); resolve(); }; }; }));
export const median = v => { const s = v.filter(x => x != null).sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
