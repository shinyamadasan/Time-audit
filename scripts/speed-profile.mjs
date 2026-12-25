#!/usr/bin/env node
// scripts/speed-profile.mjs — TASK-115. Repeatable speed numbers for two builds side by side (see speed-lab.mjs for the world).
//
//   node scripts/speed-profile.mjs <group> --builds main=C:/path,branch=C:/path [--size new|m6|heavy] [--profile phone|pc]
//        [--runs 7] [--calm 40] [--calm-wait 3] [--assets dir] [--out dir]          assets: cert.pem, key.pem, fonts.css and its woff2 files
// Groups:  launch  reopen after a break (stale HTTP cache, aged token), the first open after a release (empty HTTP cache)
//          first   new device: sign-in page, then sign-in to My Day; capped at 60 s
//          offline reopen without a network, within and after 10 minutes
//          use     tabs, taps, typing, saving; both builds alternate step by step
//          idle    30 s of doing nothing, timer off and on, and one change from another device: calls, work, redraws
//          memory  heap, nodes and listeners after a simulated hour
// Builds alternate; every run records how busy the computer was, and a launch on a busy computer is repeated (at most twice).
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROFILES, UID, ageToken, makeEntries, median, newPage, openDevice, signIn, sleep, startLab } from './speed-lab.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const GROUP = process.argv[2], SIZE = arg('size', 'm6'), PROFILE = arg('profile', 'phone'), RUNS = Number(arg('runs', 7)), OUT = arg('out', '.');
const BUILDS = Object.fromEntries(arg('builds', '').split(',').map(x => x.split('='))), NAMES = Object.keys(BUILDS), EXPECT = SIZE === 'new' ? 0 : 3;
const TRACE = process.argv.includes('--trace'), LABEL = arg('label', '');
const cpu = () => os.cpus().reduce((s, c) => { const t = Object.values(c.times).reduce((a, b) => a + b, 0); return [s[0] + t - c.times.idle, s[1] + t]; }, [0, 0]);
const busySince = a => { const b = cpu(); return Math.round(100 * (b[0] - a[0]) / Math.max(1, b[1] - a[1])); };
/** With --calm <percent>: waits until the computer was quieter than that for 4 s (at most --calm-wait minutes, 3 by default), so another job does not end up in the numbers. */
const CALM = Number(arg('calm', 0));
async function calm() { for (const end = Date.now() + Number(arg('calm-wait', 3)) * 60000; CALM && Date.now() < end;) { const a = cpu(); await sleep(4000); if (busySince(a) < CALM) return; } }
const order = i => i % 2 ? [...NAMES].reverse() : NAMES;
const metrics = async cdp => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));

const lab = await startLab({ builds: BUILDS, assets: arg('assets') });
const report = { group: GROUP, size: SIZE, profile: PROFILE, runs: RUNS, at: new Date().toISOString(), builds: BUILDS, rows: [] };
const temp = [];
let stopping = false;
async function finish(code) { if (stopping) return; stopping = true; mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, `${GROUP}-${SIZE}-${PROFILE}${LABEL}.json`), JSON.stringify(report, null, 1)); lab.stop();
  for (const d of temp) try { rmSync(d, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the OS cleans temp */ } process.exit(code); }
setTimeout(() => { console.log('time limit reached: partial results kept'); report.partial = true; finish(2); }, Number(arg('limit', 280)) * 1000).unref();

/** A device that already used the app: signed in, all data stored, service worker installed. Prepared without throttling. */
async function usedDevice(build, local) {
  const dir = mkdtempSync(path.join(process.env.TMP || os.tmpdir(), 'speed-')); temp.push(dir);
  lab.link.set({ rtt: 0, down: 1e9, up: 1e9 }); lab.state.maxAge = 1;
  const device = await openDevice(PROFILE, dir), { page, cdp } = await newPage(device, PROFILE, EXPECT);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.addInitScript(({ local, uid }) => { if (location.protocol !== 'https:' || localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1');
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    localStorage.setItem('ta3-device-id', 'speed-device'); }, { local, uid: UID });
  await page.goto(lab.origins[build]); await signIn(page);
  await page.waitForFunction(n => window._accountingSourcesSeen?.size === 4 && entries.length >= n, SIZE === 'new' ? 0 : 1, { timeout: 90000 });
  await page.ready; await sleep(4000); await ageToken(page);
  return { device, page, cdp, dir };
}

const BUSY = Number(arg('busy', 70));
async function launch(device, build, kind) {
  await calm(); const { page, cdp } = await newPage(device, PROFILE, EXPECT), row = { build, kind };
  if (kind === 'release') await cdp.send('Network.clearBrowserCache');
  lab.link.set(PROFILES[PROFILE]); lab.state.maxAge = 1; lab.state.log = [];
  const before = cpu(), t0 = Date.now(), bytes = lab.link.bytesDown;
  await page.goto(lab.origins[build], { waitUntil: 'commit', timeout: 60000 }).catch(e => { row.failed = String(e).split('\n')[0]; });
  if (!row.failed) {
    await Promise.race([page.ready, sleep(45000)]);
    if (await page.evaluate(() => __m.readyAt !== null)) { // a tap the moment it looks ready: on a heading, so nothing else changes
      await page.evaluate(() => __m.armNext(null));
      const at = await page.evaluate(() => { const r = document.getElementById('household-mine-title').getBoundingClientRect(); return [r.x + 8, r.y + 8]; });
      await page.mouse.click(...at); await page.waitForFunction(() => __m.done, null, { timeout: 45000 });
      row.tap = await page.evaluate(() => ({ delay: __m.done.paint, at: performance.now() }));
    }
    await sleep(Math.max(0, 10000 - (Date.now() - t0))); row.cpu10 = Math.round((await metrics(cdp)).TaskDuration * 1000);
    Object.assign(row, await page.evaluate(() => { const m = __m, nav = performance.getEntriesByType('navigation')[0], mark = n => performance.getEntriesByName('chronasense:' + n)[0]?.startTime;
      const ten = m.long.filter(([s]) => s < 10000);
      return { fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, html: nav.responseEnd, worker: nav.workerStart ? nav.fetchStart - nav.workerStart : null, sdk: mark('firebase-sdk-ready'), modules: nav.domContentLoadedEventEnd, auth: mark('auth-resolved'), bound: mark('account-bound'), rendered: mark('my-day-rendered'),
        ready: m.readyAt, longest: Math.max(0, ...ten.map(x => x[1])), blocked10: ten.reduce((s, [, d]) => s + d - 50, 0), long10: ten.reduce((s, [, d]) => s + d, 0), long: m.long }; }));
    row.usable = row.ready === null ? null : row.ready + (row.tap?.delay ?? 0);
  }
  row.busy = busySince(before); row.requests = lab.state.log.length; row.notModified = lab.state.log.filter(x => x.status === 304).length; row.bodyBytes = lab.state.log.reduce((s, x) => s + x.bytes, 0); row.wireBytes = lab.link.bytesDown - bytes;
  row.errors = page.errors.length ? page.errors : undefined;
  if (!row.failed) await ageToken(page);
  await page.close();
  return row;
}

const show = (rows, keys, by) => { for (const group of [...new Set(rows.map(by))]) { const r = rows.filter(x => by(x) === group);
  console.log(group.padEnd(30) + keys.map(k => { const v = r.map(x => x[k]).filter(x => x != null); return v.length ? `${k} ${Math.round(median(v))} (${Math.round(Math.min(...v))}-${Math.round(Math.max(...v))})` : `${k} -`; }).join(' | ')); } };

const groups = {
  async launch() {
    const local = await lab.seed(SIZE), devices = {};
    await Promise.all(NAMES.map(async n => { devices[n] = await usedDevice(n, local); await devices[n].page.close(); }));
    const kinds = arg('kinds', 'reopen,release').split(',');
    for (let i = 0; i < RUNS; i++) for (const kind of kinds) for (const n of order(i)) {
      let row; for (let attempt = 0; attempt < 3; attempt++) { row = await launch(devices[n].device, n, kind); row.attempt = attempt; if (row.busy < BUSY) break; (report.noisy ||= []).push(row); }
      report.rows.push(row);
    }
    show(report.rows, ['usable', 'ready', 'fcp', 'auth', 'rendered', 'longest', 'blocked10', 'cpu10', 'requests', 'notModified', 'busy'], r => `${r.kind} ${r.build}`);
  },
  async first() {
    for (let i = 0; i < RUNS; i++) for (const n of order(i)) {
      await lab.seed(SIZE); await calm();
      const device = await openDevice(PROFILE), { page } = await newPage(device, PROFILE, EXPECT), row = { build: n }, before = cpu();
      lab.link.set(PROFILES[PROFILE]); lab.state.maxAge = 600; lab.state.log = [];
      await page.goto(lab.origins[n], { waitUntil: 'load', timeout: 60000 }); await sleep(500);
      row.signin = await page.evaluate(() => __m.signinAt); row.bodyBytes = lab.state.log.reduce((s, x) => s + x.bytes, 0); row.requests = lab.state.log.length;
      const t0 = Date.now(); signIn(page).catch(() => {});
      const ok = await Promise.race([page.ready.then(() => true), sleep(60000).then(() => false)]);
      const probe = await Promise.race([page.evaluate(() => { const s = window.__signinAt, l = __m.long.filter(([a]) => a >= s); return { afterSignIn: __m.readyAt - s, longest: Math.max(0, ...l.map(x => x[1])), blocked: l.reduce((t, [, d]) => t + d - 50, 0) }; }), sleep(Math.max(1, 60000 - (Date.now() - t0))).then(() => null)]);
      Object.assign(row, ok && probe ? probe : { over60s: true }, { busy: busySince(before) }); report.rows.push(row);
      console.log(JSON.stringify(row)); await Promise.race([device.close(), sleep(8000)]);
    }
    show(report.rows, ['signin', 'afterSignIn', 'longest', 'blocked', 'busy'], r => r.build);
  },
  async offline() {
    const local = await lab.seed(SIZE);
    for (const n of NAMES) { const { device, page } = await usedDevice(n, local); await page.close();
      for (const [kind, age] of [['within 10 minutes', 600], ['after 10 minutes', 1]]) {
        lab.link.set(PROFILES[PROFILE]); lab.state.maxAge = age; const warm = await newPage(device, PROFILE, EXPECT); await warm.cdp.send('Network.clearBrowserCache'); await warm.page.goto(lab.origins[n]); await Promise.race([warm.page.ready, sleep(20000)]); await sleep(2500);
        await warm.page.close(); await device.context.setOffline(true); const { page: p } = await newPage(device, PROFILE, EXPECT), row = { build: n, kind };
        await p.goto(lab.origins[n], { waitUntil: 'commit', timeout: 20000 }).catch(e => { row.failed = String(e).split('\n')[0]; });
        if (!row.failed) { await Promise.race([p.ready, sleep(20000)]); Object.assign(row, await p.evaluate(() => ({ ready: __m.readyAt, state: document.documentElement.dataset.signinState, sdk: typeof firebase }))); }
        report.rows.push(row); console.log(JSON.stringify(row)); await p.close(); await device.context.setOffline(false);
      } }
  },
};
const more = existsSync(new URL('./speed-use.mjs', import.meta.url)) ? await import('./speed-use.mjs') : {};
Object.assign(groups, more.groups?.({ lab, report, NAMES, SIZE, PROFILE, RUNS, EXPECT, order, calm, usedDevice, show, metrics, cpu, busySince, makeEntries, UID, TRACE, OUT, LABEL, launch }) || {});
try { await groups[GROUP](); await finish(0); } catch (e) { console.error(e); report.error = String(e.stack || e); await finish(1); }
