#!/usr/bin/env node
// scripts/startup-profile.mjs — TASK-063 D1. Repeatable local startup profile. Test tooling only: never shipped,
// never reaches production (every non-loopback request is aborted; synthetic uid on the RTDB emulator).
//
//   node scripts/startup-profile.mjs [--ref working|<commit>] [--runs 5] [--auth-ms 800] [--entries 300] [--out file.json]
//        [--plans none|realistic] [--deadline-days 60] [--count-calls] [--modes signed-out,signed-in]
//
// TASK-064: --plans realistic seeds the signed-in account with the owner's measured plan shape (28 calendar plans,
// ~150 items, one calendar-authority fact, a few legacy operational plans, timezone Asia/Manila — see
// scripts/startup-profile-plans.mjs) in BOTH the account's localStorage slots and the emulator room, exactly as the
// app stores them, and runs the browser in Asia/Manila. --count-calls rewrites the SERVED source (never the files on
// disk) so the hot functions count their calls, and reports the counts per configuration (medians); counting adds a
// little overhead, so timing tables should come from runs without it.
//
// Serves the runtime bytes of --ref (the working tree, or `git show <commit>:<file>`), with the Firebase SDK served
// from node_modules through the SAME throttled local origin (the page's gstatic URLs are rewritten to /__sdk/), and
// launches the real page in Chromium at 390x844 with a 4x CPU throttle and a 9 Mbps / 70 ms network:
//   signed-out  — Firebase reports no user after --auth-ms
//   signed-in   — Firebase reports the synthetic user after --auth-ms (a remembered session being restored); the
//                 account room holds --entries synthetic entries on the emulator
// each "cold" (fresh browser context: empty HTTP cache) and "warm" (reload in the same context: HTTP cache warm).
// Firebase Auth itself is a stub (no Auth emulator here), so --auth-ms models the restore time and is identical
// before and after; what changes between builds is what the page shows meanwhile and the work it does.
//
// Measured from the page, identically for every build (no reliance on the app's own marks):
//   authMs            when the auth callback fired (performance.now)
//   readyMs           signed-in: first frame after auth with the sign-in overlay gone and My Day visible
//                     signed-out: first frame after auth with "Continue with Google" visible
//   idleMs            first idle callback after readyMs
//   longTasks/longTaskMs   long tasks (>50 ms) from navigation to idleMs
//   falseSigninMs     signed-in only: time "Continue with Google" was on screen (sum of frame intervals; target 0)
// Reported per configuration as the median of --runs launches (plus min/max), and every raw run in --out.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { instrumentSource, realisticPlanSeed } from './startup-profile-plans.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const REF = arg('ref', 'working'), RUNS = Number(arg('runs', 5)), AUTH_MS = Number(arg('auth-ms', 800));
const ENTRIES = Number(arg('entries', 300)), OUT = arg('out', null);
const PLANS = arg('plans', 'none'), DEADLINE_DAYS = Number(arg('deadline-days', 60)), COUNT_CALLS = process.argv.includes('--count-calls');
const MODES = arg('modes', 'signed-out,signed-in').split(',');
const ZONE = PLANS === 'realistic' ? 'Asia/Manila' : 'America/Phoenix';
const UID = 'startup_profile';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

const files = new Map();
function runtime(file) {
  if (REF === 'working') return readFileSync(path.join(root, file));
  if (!files.has(file)) files.set(file, execFileSync('git', ['show', `${REF}:${file}`], { cwd: root, maxBuffer: 16 * 1024 * 1024 }));
  return files.get(file);
}

function authStub(emulator, ns, signedIn) {
  const config = { databaseURL: `${emulator.base}?ns=${ns}`, projectId: 'demo-startup-profile' };
  return `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(UID))}});
    app.database().INTERNAL.forceWebSockets();
    const user=${signedIn ? `{uid:${JSON.stringify(UID)},displayName:'Synthetic',email:'synthetic@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(UID))})}` : 'null'};
    let reported=null;
    firebase.auth=()=>({get currentUser(){return reported;},onAuthStateChanged:fn=>{setTimeout(()=>{reported=user;
      window.__profile.authAt=performance.now();fn(user);},${AUTH_MS});return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();`;
}

function serve(emulator, nsBox) {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const cache = { 'cache-control': 'max-age=600' };
    if (pathname === '/__sdk/firebase-auth-compat.js') {
      response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
      response.end(authStub(emulator, nsBox.ns, nsBox.signedIn)); return;
    }
    if (pathname.startsWith('/__sdk/')) {
      response.writeHead(200, { 'content-type': 'text/javascript', ...cache });
      response.end(readFileSync(path.join(root, 'node_modules/firebase', path.basename(pathname)))); return;
    }
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (file.includes('..') || !/\.(html|js|css|json|svg|png|ico|webp|mp3|woff2?)$/.test(file)) { response.writeHead(404).end(); return; }
    try {
      let data = runtime(file);
      if (file === 'index.html') data = Buffer.from(data.toString('utf8').split(SDK).join('/__sdk/'));
      if (COUNT_CALLS) data = Buffer.from(instrumentSource(file, data.toString('utf8')));
      response.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' }[path.extname(file)] || 'application/octet-stream',
        ...(file === 'index.html' ? { 'cache-control': 'no-cache' } : cache) });
      response.end(data);
    } catch { response.writeHead(404).end(); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Installed before any page script: frame sampler, long-task observer, readiness detection.
function instrument() {
  const p = window.__profile = { authAt: null, readyAt: null, idleAt: null, settledAt: null, falseSigninMs: 0, longTasks: [], frames: 0 };
  try { new PerformanceObserver(list => { for (const e of list.getEntries()) p.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]); })
    .observe({ type: 'longtask', buffered: true }); } catch { /* not observable */ }
  let last = null, buttonWasVisible = false;
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const tick = () => {
    const now = performance.now();
    p.frames += 1;
    const overlay = document.getElementById('signin-overlay');
    const overlayShown = !!overlay && getComputedStyle(overlay).display !== 'none';
    const button = overlayShown && visible(overlay.querySelector('.signin-google-btn'));
    if (p.signedIn && buttonWasVisible && last !== null) p.falseSigninMs += now - last;
    buttonWasVisible = button;
    last = now;
    if (p.authAt !== null && p.readyAt === null) {
      const ready = p.signedIn ? !overlayShown && visible(document.getElementById('view-today')) : button;
      if (ready) {
        p.readyAt = now;
        const done = () => { p.idleAt = performance.now(); p.callsAtIdle = globalThis.__calls ? { ...globalThis.__calls } : null; };
        if (window.requestIdleCallback) requestIdleCallback(done, { timeout: 10000 }); else setTimeout(done, 0);
      }
    }
    if (p.idleAt === null) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function launch(browser, origin, world, signedIn, nsBox, planLocal) {
  nsBox.ns = world.name; nsBox.signedIn = signedIn;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: ZONE });
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(u.hostname) ? route.continue() : route.abort();
  });
  await context.addInitScript(({ uid, signedIn, zone, planLocal }) => {
    sessionStorage.setItem('ta3-session-started', '1');
    if (!localStorage.getItem('__profile-seeded')) {
      localStorage.setItem('__profile-seeded', '1');
      localStorage.setItem('ta3-onboarded', '1');
      localStorage.setItem('ta3-device-id', 'synthetic-profile-phone');
      if (signedIn) {
        localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: zone, intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
        localStorage.setItem(`ta3-tz:uid_${uid}`, zone);
        for (const [key, raw] of Object.entries(planLocal || {})) localStorage.setItem(key, raw);
        localStorage.setItem('ta3-auth-session-hint', '1'); // a device that has been signed in before (ignored by builds without the hint)
      }
    }
  }, { uid: UID, signedIn, zone: ZONE, planLocal: signedIn ? planLocal : null });
  await context.addInitScript(instrument);
  await context.addInitScript(signedIn => { window.__profile.signedIn = signedIn; }, signedIn);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 9e6 / 8, uploadThroughput: 9e6 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const measure = async () => {
    await page.waitForFunction(() => window.__profile?.idleAt !== null, null, { timeout: 120000 });
    // TASK-064: the owner's phone stayed saturated long after My Day first painted, so also wait until the main thread
    // has had no long task for 3 s (capped at 90 s after load) and report every long task up to then ("settled").
    await page.waitForFunction(() => {
      const p = window.__profile, now = performance.now();
      const lastEnd = p.longTasks.reduce((m, [start, d]) => Math.max(m, start + d), p.idleAt);
      if (now - lastEnd >= 3000 || now > 90000) { p.settledAt = lastEnd; return true; }
      return false;
    }, null, { timeout: 120000, polling: 250 });
    return page.evaluate(() => {
      const p = window.__profile;
      const all = p.longTasks.filter(([start]) => start <= p.settledAt);
      const tasks = p.longTasks.filter(([start]) => start <= p.idleAt);
      return { authMs: Math.round(p.authAt), readyMs: Math.round(p.readyAt), idleMs: Math.round(p.idleAt),
        longTasks: tasks.length, longTaskMs: tasks.reduce((sum, [, duration]) => sum + duration, 0),
        longTaskTimeline: all.map(([start, d]) => `${start}+${d}`).join(' '),
        settledMs: Math.round(p.settledAt), settledLongTasks: all.length, settledLongTaskMs: all.reduce((sum, [, duration]) => sum + duration, 0),
        falseSigninMs: p.signedIn ? Math.round(p.falseSigninMs) : null, calls: globalThis.__calls ? { ...globalThis.__calls } : null, callsAtIdle: p.callsAtIdle || null,
        appMarks: Object.fromEntries(performance.getEntriesByType('mark').filter(m => m.name.startsWith('chronasense:'))
          .map(m => [m.name.slice('chronasense:'.length), Math.round(m.startTime)])) };
    });
  };
  await page.goto(origin);
  const cold = await measure();
  await page.reload();
  const warm = await measure();
  await context.close();
  return { cold, warm };
}

const median = values => { const s = [...values].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

async function main() {
  const emulator = await startEmulator();
  const nsBox = {};
  const server = await serve(emulator, nsBox);
  const origin = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true });
  const rules = runtime('firebase.rules.json').toString();
  const raw = { 'signed-out': { cold: [], warm: [] }, 'signed-in': { cold: [], warm: [] } };
  try {
    for (let run = 0; run < RUNS; run++) for (const signedIn of [false, true].filter(s => MODES.includes(s ? 'signed-in' : 'signed-out'))) {
      const world = await emulator.fresh(rules);
      if (signedIn) {
        const now = Date.now(), entries = {};
        for (let i = 0; i < ENTRIES; i++) {
          const ts = now - (i + 1) * 2.4 * 3600000, id = 900000 + i;
          entries[`e_${id}`] = { id, activity: `Synthetic block ${i % 12}`, energy: ['deep', 'shallow', 'light'][i % 3], tsStart: ts - 1800000, ts,
            updatedAt: ts, date: new Date(ts).toISOString().slice(0, 10), blockIntervalMin: 30, onPlan: true, retro: false };
        }
        let planLocal = null, planRemote = {};
        if (PLANS === 'realistic') { const seed = realisticPlanSeed({ uid: UID, nowMs: now, deadlineDays: DEADLINE_DAYS }); planLocal = seed.local; planRemote = seed.remote; }
        await world.seed(`rooms/uid_${UID}`, { entries, ...planRemote, timer: { ownerRoom: `uid_${UID}`, running: false, stopped: true, intervalSecs: 1800, updatedAt: now - 3600000 } });
        nsBox.planLocal = planLocal;
      } else nsBox.planLocal = null;
      const result = await launch(browser, origin, world, signedIn, nsBox, nsBox.planLocal);
      const mode = signedIn ? 'signed-in' : 'signed-out';
      raw[mode].cold.push(result.cold); raw[mode].warm.push(result.warm);
      process.stderr.write(`run ${run + 1}/${RUNS} ${mode}: cold ready ${result.cold.readyMs} ms, warm ready ${result.warm.readyMs} ms\n`);
    }
  } finally {
    await browser.close();
    server.close();
    emulator.stop();
  }
  const summary = {};
  for (const [mode, temps] of Object.entries(raw)) for (const [temp, runs] of Object.entries(temps)) {
    const row = {};
    for (const metric of ['authMs', 'readyMs', 'idleMs', 'longTasks', 'longTaskMs', 'settledMs', 'settledLongTasks', 'settledLongTaskMs', 'falseSigninMs']) {
      const values = runs.map(r => r[metric]).filter(v => v !== null);
      row[metric] = values.length ? { median: median(values), min: Math.min(...values), max: Math.max(...values) } : null;
    }
    if (runs.some(r => r.calls)) {
      const names = [...new Set(runs.flatMap(r => Object.keys(r.calls || {})))].sort();
      row.calls = Object.fromEntries(names.map(n => [n, median(runs.map(r => (r.calls && r.calls[n]) || 0))]));
      row.callsAtIdle = Object.fromEntries(names.map(n => [n, median(runs.map(r => (r.callsAtIdle && r.callsAtIdle[n]) || 0))]));
    }
    if (runs.length) summary[`${mode} ${temp}`] = row;
  }
  const report = { ref: REF, runs: RUNS, authMs: AUTH_MS, entries: ENTRIES, plans: PLANS, timezone: ZONE, countCalls: COUNT_CALLS, profile: '390x844, 4x CPU throttle, 9 Mbps / 70 ms, Chromium headless',
    readyMeans: { 'signed-in': 'My Day rendered (overlay gone, Today visible)', 'signed-out': '"Continue with Google" visible' }, summary, raw };
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));
  const fmt = cell => cell ? `${cell.median} (${cell.min}-${cell.max})` : 'n/a';
  console.log(`startup profile — ref ${REF}, ${RUNS} runs per configuration, synthetic auth restore ${AUTH_MS} ms, plans ${PLANS}, zone ${ZONE}${COUNT_CALLS ? ", call counting ON" : ""}, medians (min-max)`);
  console.log('configuration        | auth resolved | ready (My Day / sign-in) | first idle | long tasks | long-task ms | settled (3 s quiet) | settled long tasks | settled long-task ms | false sign-in ms');
  for (const [name, row] of Object.entries(summary)) console.log(`${name.padEnd(20)} | ${fmt(row.authMs)} | ${fmt(row.readyMs)} | ${fmt(row.idleMs)} | ${fmt(row.longTasks)} | ${fmt(row.longTaskMs)} | ${fmt(row.settledMs)} | ${fmt(row.settledLongTasks)} | ${fmt(row.settledLongTaskMs)} | ${fmt(row.falseSigninMs)}`);
  for (const [name, row] of Object.entries(summary)) if (row.calls) {
    console.log(`calls to first idle (median) ${name}: ${Object.entries(row.callsAtIdle).map(([n, c]) => `${n}=${c}`).join(' ')}`);
    console.log(`calls to settled (median) ${name}: ${Object.entries(row.calls).map(([n, c]) => `${n}=${c}`).join(' ')}`);
  }
}

main().catch(error => { console.error(error); process.exit(1); });
