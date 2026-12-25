// scripts/speed-use.mjs — TASK-115. The groups of speed-profile.mjs that use the app after it has opened: use, idle, memory, trace, counts.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { PROFILES, median, newPage, sleep } from './speed-lab.mjs';

const short = f => `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
/** Milliseconds per function from a CPU profile: self, and inclusive (a function counted once per stack). */
export function digest(profile, from = 0, to = Infinity) {
  const by = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map(), self = {}, incl = {}; for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  let at = 0, total = 0;
  profile.samples.forEach((id, i) => { const ms = profile.timeDeltas[i] / 1000; at += ms; if (at < from || at > to) return; const leaf = by.get(id).callFrame.functionName; if (leaf === '(idle)') return;
    total += ms; const seen = new Set(); let first = true;
    for (let x = id; x != null; x = parent.get(x)) { const k = short(by.get(x).callFrame); if (first) { self[k] = (self[k] || 0) + ms; first = false; } if (!seen.has(k)) { seen.add(k); incl[k] = (incl[k] || 0) + ms; } } });
  const top = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]));
  return { total: Math.round(total), self: top(self, 40), incl: top(incl, 90) };
}
export async function countCalls(cdp, work) {
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false }); await cdp.send('Profiler.takePreciseCoverage');
  await work(); const { result } = await cdp.send('Profiler.takePreciseCoverage'); await cdp.send('Profiler.stopPreciseCoverage');
  const out = {}; for (const s of result) for (const f of s.functions) if (f.functionName && f.ranges[0].count) { const k = `${f.functionName} ${s.url.split('/').pop().split('?')[0] || 'index.html'}`; out[k] = (out[k] || 0) + f.ranges[0].count; }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]));
}

export function groups({ lab, report, NAMES, SIZE, PROFILE, RUNS, EXPECT, order, calm, usedDevice, show, metrics, cpu, busySince, makeEntries, UID, OUT, LABEL }) {
  const phone = PROFILE === 'phone';
  /** Both builds open and settled, on the profile's CPU and network. */
  async function open(throttle = true) {
    const local = await lab.seed(SIZE), out = {};
    await Promise.all(NAMES.map(async n => { const d = await usedDevice(n, local); await d.page.close(); const next = await newPage(d.device, PROFILE, EXPECT); out[n] = { ...d, ...next }; next.page.on('dialog', x => x.accept().catch(() => {}));
      await next.cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await next.page.goto(lab.origins[n]); await next.page.ready; await sleep(5000); }));
    lab.link.set(PROFILES[PROFILE]);
    if (throttle) for (const n of NAMES) await out[n].cdp.send('Emulation.setCPUThrottlingRate', { rate: PROFILES[PROFILE].cpu });
    return out;
  }
  const quiet = page => page.evaluate(() => new Promise(r => { const end = performance.now() + 12000, look = () => { const last = __m.long.reduce((t, [s, d]) => Math.max(t, s + d), 0), now = performance.now(); if (now - last > 700 || now > end) r(); else setTimeout(look, 100); }; setTimeout(look, 300); }));

  const ALL_TABS = [['Brain Dump', 'braindump', 'Brain Dump'], ['Week', 'week'], ['Trends', 'reflect'], ['Life', 'life', 'Life'], ['Learning', 'learning', 'Learning plans'], ['Career', 'career', 'Career'], ['Settings', 'settings', 'Settings'], ['My Day', 'today']];
  const tabs = process.argv.includes('--tabs') ? process.argv[process.argv.indexOf('--tabs') + 1].split(',') : null; // for example --tabs settings,today: only these, nothing else
  const NAV = ALL_TABS.filter(([, id]) => !tabs || tabs.includes(id));
  const second = new Set(['life', 'learning', 'career', 'settings']);
  /** One input: arm, act, wait for the paint that shows the result. Also how long the page stayed blocked afterwards. */
  async function step(ctx, build, name, done, act) {
    const { page, cdp } = ctx; await calm(); await quiet(page); const before = cpu(), work = (await metrics(cdp)).TaskDuration;
    await page.evaluate(src => { __m.mark = performance.now(); __m.armNext(src ? new Function('return (' + src + ')') : null); }, done || null);
    try { await act(page); await page.waitForFunction(() => __m.done, null, { timeout: 22000 }); } catch (e) { report.rows.push({ build, name, failed: String(e).split('\n')[0].slice(0, 160) }); await page.evaluate(() => { __m.arm = null; }); return; }
    const r = await page.evaluate(() => __m.done); await quiet(page);
    const after = await page.evaluate(() => { const l = __m.long.filter(([s, d]) => s + d > __m.mark); return { longest: Math.max(0, ...l.map(x => x[1])), long: l.reduce((t, [, d]) => t + d, 0) }; });
    report.rows.push({ build, name, paint: r.paint, result: r.result, ...after, cpu: Math.round(((await metrics(cdp)).TaskDuration - work) * 1000), busy: busySince(before) });
  }
  const clickOn = sel => page => page.locator(sel).first().evaluate(el => { for (let x = el; x; x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; el.scrollIntoView({ block: 'center' }); }).then(() => page.locator(sel).first().click({ timeout: 8000 }));
  const goTab = (id, more) => async page => { if (phone && second.has(id)) { await page.evaluate(() => { __m.keep = __m.arm; __m.arm = null; }); await page.locator('#nav-more').click(); await page.evaluate(() => { __m.arm = __m.keep; }); await page.locator('#nav-more-dialog .nav-more-items button', { hasText: more }).click(); } else await page.locator('#nav-' + id).click(); };
  const active = id => `document.getElementById('view-${id}').classList.contains('active') && document.getElementById('view-${id}').innerText.length > 20`;

  return {
    async use() {
      const ctx = await open();
      if (!process.argv.includes('--done-only')) for (const round of ['first', 'second']) for (const [label, id, more] of NAV) for (const n of order(round === 'first' ? 0 : 1)) await step(ctx[n], n, `tab ${label} ${round}`, active(id), goTab(id, more));
      console.log('tabs done');
      for (let i = 0; i < RUNS; i++) {
        const each = async (name, done, act) => { for (const n of order(i)) await step(ctx[n], n, name, typeof done === 'function' ? done(n) : done, act); };
        const plain = async fn => { for (const n of NAMES) { await fn(ctx[n].page); await quiet(ctx[n].page); } };
        const only = process.argv.includes('--done-only'); // just the most used tap, for a short run
        if (i && !only) for (const [label, id, more] of NAV) await each(`tab ${label} again`, active(id), goTab(id, more));
        if (tabs) { console.log('round', i + 1); continue; }
        if (SIZE !== 'new') {
          await each('mark a task done', `!!document.querySelector('#household-mine [aria-label^="Reopen: "]')`, clickOn('#household-mine .household-check[aria-label^="Mark done"]'));
          await plain(async page => { while (await page.locator('#household-mine [aria-label^="Reopen: "]').count() > 1) { await clickOn('#household-mine [aria-label^="Reopen: "]')(page); await quiet(page); } });
          await plain(page => page.evaluate(() => { for (const b of [...document.querySelectorAll('#household-mine [aria-label^="Reopen: "]')].slice(0, 1)) b.click(); }));
        }
        if (only) { console.log('round', i + 1); continue; }
        const task = `Added ${i} ${Date.now() % 1e5}`;
        await plain(async page => { await page.evaluate(() => { document.getElementById('today-commitments').hidden = false; const s = document.getElementById('plan-strip'); if (!s.classList.contains('editing')) [...s.querySelectorAll('button')].find(b => b.textContent.trim() === 'Edit')?.click(); const f = document.getElementById('plan-task-task'); for (let x = f; x; x = x.parentElement) { if (x.tagName === 'DETAILS') x.open = true; } f?.scrollIntoView({ block: 'center' }); }); await page.locator('#plan-task-task').fill(task, { timeout: 8000 }); });
        await each('add a task', `document.getElementById('household-mine').textContent.includes(${JSON.stringify(task)})`, page => page.locator('#plan-task-task').press('Enter'));
        await each('start the timer', `!document.getElementById('household-timer').hidden`, clickOn('#household-mine [aria-label^="Start"]'));
        await sleep(1500);
        await each('stop the timer', `document.getElementById('household-timer').hidden`, clickOn('#household-timer button:has-text("Stop")'));
        await plain(async page => { await page.evaluate(() => { showView('braindump'); }); await page.locator('#bd-capture-text').focus(); });
        for (const key of ['s', 'p', 'e']) await each('type in Brain Dump (per key)', null, page => page.keyboard.press(key));
        await plain(page => page.locator('#bd-capture-text').fill(`Thought ${task}`));
        await each('add to Brain Dump', `/^Added/.test(document.getElementById('toast').textContent) && !document.getElementById('bd-capture-text').value`, page => page.locator('#bd-capture-text').press('Enter'));
        await plain(async page => { await page.evaluate(() => { showView('reflect'); renderReflectView(); }); await page.locator('#wr-overall').focus(); });
        for (const key of ['s', 'p', 'e']) await each('type in the weekly form (per key)', null, page => page.keyboard.press(key));
        await plain(async page => { await page.locator('#nav-today').click(); await quiet(page); await page.evaluate(i => { openRetroLog(); setRetroEnergy('deep'); const hm = m => tzHHMM(Date.now() - m * 60000); document.getElementById('retro-start').value = hm(50 - i * 6); document.getElementById('retro-end').value = hm(46 - i * 6); }, i); await sleep(350); await page.locator('#retro-activity').fill(`Saved ${task}`); });
        await each('save an entry', `entries.some(e => e.activity === ${JSON.stringify(`Saved ${task}`)}) && !document.getElementById('retro-overlay').classList.contains('open')`, page => page.locator('#retro-overlay button[onclick*="saveRetroEntry"]').first().click());
        await plain(page => page.evaluate(() => closeModal('retro-overlay')));
        console.log('round', i + 1);
      }
      for (const n of NAMES) if (ctx[n].page.errors.length) report[`errors ${n}`] = ctx[n].page.errors;
      report.failed = report.rows.filter(r => r.failed); if (report.failed.length) console.log('FAILED STEPS', JSON.stringify(report.failed.slice(0, 6)));
      show(report.rows.filter(r => !r.failed), ['paint', 'result', 'longest', 'cpu', 'busy'], r => `${r.name} ${r.build}`);
    },
    /** What the page does while nobody touches it. Thread work is measured without throttling, so it can be compared between machines. */
    async idle() {
      const ctx = await open(false), SECONDS = 20;
      for (const n of NAMES) { const { page, cdp } = ctx[n]; await page.bringToFront();
        const measure = async (name, ms, act) => { await quiet(page); const a = await metrics(cdp); let act2; const calls = await countCalls(cdp, async () => { act2 = await act?.(); await sleep(ms); }); const b = await metrics(cdp), d = k => Math.round((b[k] - a[k]) * 1000);
          const pick = re => Object.fromEntries(Object.entries(calls).filter(([k]) => re.test(k)));
          const row = { build: n, name, seconds: ms / 1000, task: d('TaskDuration'), script: d('ScriptDuration'), layout: d('LayoutDuration'), style: d('RecalcStyleDuration'), total: Object.values(calls).reduce((x, y) => x + y, 0), key: pick(/^(refresh|renderToday|renderTodayPlan|planTrackedMinFor|getEntriesOverlappingRange|entryTimeRange|reviewEvidenceWindow|itemInstants|refreshAuthoritativePlanSurfaces|publishSharedAccountability|requestAccountingRefresh|renderReflectView|readRecord|memoRead|tzHHMM|updateRing|applyAccounting\w*) /), top: Object.fromEntries(Object.entries(calls).slice(0, 25)), extra: act2 };
          report.rows.push(row); console.log(JSON.stringify({ ...row, top: undefined })); };
        await measure('timer off', SECONDS * 1000);
        await page.evaluate(() => _startTimer('Idle check')); await page.waitForFunction(() => running, null, { timeout: 30000 }); await sleep(3000);
        await measure('timer on', SECONDS * 1000);
        await page.evaluate(() => stopAndLog()); await page.waitForFunction(() => !running, null, { timeout: 30000 }); await sleep(3000);
        const room = `rooms/uid_${UID}`, world = lab.worlds[n], plans = await world.read(`${room}/calendarPlans`) || {};
        const id = Object.keys(plans).sort().at(-8);
        if (id) await measure('another device marks a task done', 4000, async () => { const p = plans[id], items = Object.values(p.items).map((it, i) => i ? it : { ...it, done: !it.done, updatedAt: Date.now(), updatedBy: 'other-device' }); await world.seed(`${room}/calendarPlans/${id}`, { ...p, items, updatedAt: Date.now(), updatedBy: 'other-device' }); return id; });
        const e = Object.values(makeEntries(1, Date.now()))[0]; await measure('another device saves an entry', 4000, () => world.seed(`${room}/entries/e_${e.id}`, { ...e, activity: 'From the other device' }));
        await measure('another device sorts a thought', 4000, async () => { const b = await world.read(`${room}/brainDump`); const k = b && Object.keys(b)[0]; if (k) await world.seed(`${room}/brainDump/${k}`, { ...b[k], text: 'Changed on the other device', updatedAt: Date.now(), updatedBy: 'other-device' }); });
      }
    },
    /** 60 simulated minutes: per minute a tab visit, a change from another device and (every fifth) a task tick, then a forced clean-up. */
    async memory() {
      const ctx = await open(false), MIN = 60;
      await Promise.all(NAMES.map(async n => { const { page, cdp } = ctx[n]; await cdp.send('HeapProfiler.enable');
        const look = async at => { await cdp.send('HeapProfiler.collectGarbage'); const m = await metrics(cdp); report.rows.push({ build: n, minute: at, heapMB: Math.round(m.JSHeapUsedSize / 1e5) / 10, nodes: m.Nodes, listeners: m.JSEventListeners }); };
        await look(0);
        for (let i = 1; i <= MIN; i++) { const [, id] = NAV[i % NAV.length];
          await page.evaluate(id => { document.getElementById('nav-' + id).click(); }, id); await sleep(150); await page.evaluate(() => document.getElementById('nav-today').click()); await sleep(150);
          const e = Object.values(makeEntries(1, Date.now() - i * 1000))[0]; await lab.worlds[n].seed(`rooms/uid_${UID}/entries/e_${e.id}`, e);
          if (i % 5 === 0) await page.evaluate(() => document.querySelector('#household-mine .household-check')?.click()); await sleep(150);
          if (i % 20 === 0) { await quiet(page); await look(i); } } }));
      for (const r of report.rows) console.log(JSON.stringify(r));
    },
    /** CPU profile of each accounting action, unthrottled: what a start, a stop and a saved entry make the page do. */
    async actions() {
      const ctx = await open(false);
      for (const n of NAMES) { const { page, cdp } = ctx[n]; await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
        const profile = async (name, act, until) => { await quiet(page); await cdp.send('Profiler.start'); const t0 = Date.now(); await page.evaluate(act); await page.waitForFunction(until, null, { timeout: 40000 }); const shown = Date.now() - t0; await quiet(page); await sleep(1500);
          const { profile: p } = await cdp.send('Profiler.stop'); writeFileSync(path.join(OUT, `cpu-${n}-${name}-${SIZE}-${PROFILE}${LABEL}.cpuprofile`), JSON.stringify(p)); const cpu = digest(p); report.rows.push({ build: n, name, shown, cpu }); console.log(n, name, 'shown', shown, 'busy ms', cpu.total, JSON.stringify(Object.entries(cpu.self).slice(0, 12))); };
        await profile('start', () => { _startTimer('Profile check'); }, () => running); await sleep(2000);
        await profile('stop', () => { stopAndLog(); }, () => !running); await sleep(2000);
        await page.evaluate(() => { openRetroLog(); setRetroEnergy('deep'); const hm = m => tzHHMM(Date.now() - m * 60000); document.getElementById('retro-start').value = hm(50); document.getElementById('retro-end').value = hm(46); document.getElementById('retro-activity').value = 'Profile entry'; }); await sleep(500);
        await profile('save', () => { document.querySelector('#retro-overlay button[onclick*="saveRetroEntry"]').click(); }, () => entries.some(e => e.activity === 'Profile entry')); }
    },
    /** CPU profile and timeline of one reopen per build (unthrottled, so the profile is about shares), and call counts of another one. */
    async trace() {
      const local = await lab.seed(SIZE);
      await Promise.all(NAMES.map(async n => { const { device, page } = await usedDevice(n, local); await page.close();
        for (const kind of ['profile', 'counts']) { const { page: p, cdp } = await newPage(device, PROFILE, EXPECT); await cdp.send('Emulation.setCPUThrottlingRate', { rate: process.argv.includes('--throttle') ? PROFILES[PROFILE].cpu : 1 }); lab.link.set(PROFILES[PROFILE]);
          if (kind === 'counts') { const calls = await countCalls(cdp, async () => { await p.goto(lab.origins[n]); await p.ready; await sleep(6000); }); report.rows.push({ build: n, kind, total: Object.values(calls).reduce((a, b) => a + b, 0), named: Object.fromEntries(Object.entries(calls).filter(([k]) => /^(load accounting|snapshot accounting|refresh household|renderToday |renderTodayPlan |planTrackedMinFor |entryTimeRange |renderSettings index|renderReflectView |refreshAuthoritativePlanSurfaces |getDateInTZ |rebindAccountLocalState )/.test(k))), calls: Object.fromEntries(Object.entries(calls).slice(0, 400)) }); await p.close(); continue; }
          const events = []; cdp.on('Tracing.dataCollected', e => events.push(...e.value)); await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline,v8.execute,disabled-by-default-v8.compile,v8' });
          await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
          await p.goto(lab.origins[n]); await p.ready; const at = await p.evaluate(() => __m.readyAt); await sleep(6000);
          const { profile } = await cdp.send('Profiler.stop'); const end = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await end;
          writeFileSync(path.join(OUT, `cpu-${n}-${SIZE}-${PROFILE}${LABEL}.cpuprofile`), JSON.stringify(profile));
          const main = events.filter(e => e.ph === 'X' && e.dur), nest = {}; for (const e of main) if (/^(ParseHTML|EvaluateScript|v8\.compile|V8\.CompileCode|v8\.compileModule|v8\.evaluateModule|Layout|UpdateLayoutTree|ParseAuthorStyleSheet|MinorGC|MajorGC|FunctionCall|TimerFire|FireAnimationFrame|Paint|Commit|EventDispatch|HandlePostMessage)$/.test(e.name)) { const x = nest[e.name] ||= { ms: 0, tms: 0, n: 0 }; x.ms += e.dur / 1000; x.tms += (e.tdur || 0) / 1000; x.n++; }
          report.rows.push({ build: n, kind, readyAt: at, timeline: Object.fromEntries(Object.entries(nest).map(([k, v]) => [k, { ms: Math.round(v.ms), threadMs: Math.round(v.tms), n: v.n }])), cpu: digest(profile) }); await p.close(); } }));
      for (const r of report.rows) console.log(r.build, r.kind, r.kind === 'counts' ? `calls ${r.total}\n` + Object.entries(r.calls).slice(0, 30).map(([k, v]) => `${v} ${k}`).join('\n') : JSON.stringify(r.timeline) + '\nTOTAL ' + r.cpu.total + '\nSELF ' + Object.entries(r.cpu.self).slice(0, 18).map(([k, v]) => `${v} ${k}`).join(' | ') + '\nINCL ' + Object.entries(r.cpu.incl).slice(0, 60).map(([k, v]) => `${v} ${k}`).join(' | '));
    },
  };
}
export { median };
