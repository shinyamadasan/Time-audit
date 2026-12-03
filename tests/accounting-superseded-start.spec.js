import { test, expect } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEmulator, token } from '../rtdb-emulator-support.js';
import { computeClosure } from '../scripts/runtime-mirror.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = readFileSync(path.join(root, 'firebase.rules.json'), 'utf8');
const allowed = new Set([...computeClosure({ rootDir: root }).files, 'sw.js']);
const T0 = Date.parse('2026-10-28T16:00:00Z');
let emulator, server, url;
const proofEndpoint = value => {
  const parsed = new URL(value);
  return ['127.0.0.1', 'localhost'].includes(parsed.hostname) && [String(emulator?.port), url && new URL(url).port].includes(parsed.port);
};

test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => {
  emulator = await startEmulator();
  server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    if (!allowed.has(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream' });
    const baseline = process.env.TASK062_BASE_RUNTIME && path.join(process.env.TASK062_BASE_RUNTIME, file);
    response.end(readFileSync(baseline && existsSync(baseline) ? baseline : path.join(root, file)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); emulator?.stop(); });
test.beforeEach(async ({ context, page }) => {
  page.on('pageerror', error => console.error('[runtime-pageerror]', error.message));
  await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
});

async function open(page, world, uid) {
  for (const name of ['app', 'database']) await page.route(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}-compat.js`, route => route.fulfill({
    contentType: 'text/javascript', body: readFileSync(path.join(root, `node_modules/firebase/firebase-${name}-compat.js`), 'utf8') }));
  const config = { databaseURL: `${emulator.base}?ns=${world.name}`, projectId: 'demo-storage-durability' };
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', route => route.fulfill({ contentType: 'text/javascript', body: `(()=>{
    const app=firebase.initializeApp(${JSON.stringify(config)});firebase.initializeApp=()=>app;
    app.database().useEmulator('127.0.0.1',${emulator.port},{mockUserToken:${JSON.stringify(token(uid))}});
    app.database().INTERNAL.forceWebSockets();
    const user={uid:${JSON.stringify(uid)},displayName:'Local proof',email:'proof@example.invalid',getIdToken:()=>Promise.resolve(${JSON.stringify(token(uid))})};
    firebase.auth=()=>({currentUser:user,onAuthStateChanged:fn=>{setTimeout(()=>fn(user),0);return()=>{};},signOut:async()=>{}});
    firebase.auth.GoogleAuthProvider=class{};firebase.auth.GoogleAuthProvider.credential=()=>({});
  })();` }));
  await page.addInitScript(({ T0, uid }) => {
    if (location.protocol !== 'http:') return;
    const RealDate = Date;
    const now = () => Number(localStorage.getItem('__proof-now')) || T0;
    window.__setNow = ts => localStorage.setItem('__proof-now', String(ts));
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (!localStorage.getItem('__proof-seeded')) {
      localStorage.setItem('__proof-seeded', '1'); localStorage.setItem('__proof-now', String(T0));
      localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', 'proof-device');
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
    }
  }, { T0, uid });
  await page.goto(url);
  await page.waitForFunction(owner => globalThis.getChronaSenseRoomCode?.() === owner && _timeAckOnline?.online, `uid_${uid}`);
}
async function pinned(page) {
  await page.waitForFunction(() => window._accountingSourcesSeen?.size === 4);
  await page.evaluate(() => accountingCoordinator().drain());
}
async function installQuotaFault(page) {
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      const mode = this === localStorage && this.getItem('__quota-mode');
      if (mode === 'envelope' && key === AccountingCommand.BASE + ':' + roomCode
        || mode === 'intake' && key.startsWith(AccountingCommand.INTAKE + ':' + roomCode + ':')) {
        throw new DOMException('Injected full storage', 'QuotaExceededError');
      }
      return write.call(this, key, value);
    };
  });
}

const setFault = (page, mode) => page.evaluate(mode => localStorage.setItem('__quota-mode', mode), mode);
const beforeUnloadWarns = page => page.evaluate(() => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});

async function receipt(page, id) {
  return page.evaluate(id => accountingCoordinator().snapshot().history.filter(op => op.id === id), id);
}

// The real PC re-stamped inactive Away/Break (newer revisions, otherwise unchanged) when it started its timer.
async function peerRestampsAux(page, world, uid, original) {
  const aux = await page.evaluate(op => Object.fromEntries(['awayState', 'breakState'].map(path => {
    const before = op.input.auxBefore[path], shape = before || (path === 'breakState' ? { active: false } : { active: false, ownerRoom: op.owner });
    const once = TimeAckCore.stamp(before, { ...shape, active: false }, 'op_peer_aux_062a');
    return [path, TimeAckCore.stamp(once, { ...once }, 'op_peer_aux_062b')];
  })), original);
  for (const [path, value] of Object.entries(aux)) await world.seed(`rooms/uid_${uid}/${path}`, JSON.parse(JSON.stringify(value)));
  return aux;
}

// Listener-driven refreshes land asynchronously: wait until the confirmed view holds the peer state, then stay quiet.
async function settledOn(page, peer, aux) {
  await page.waitForFunction(({ peer, aux }) => {
    const value = accountingCoordinator().snapshot().committed?.value;
    return !!value && TimeAckCore.same(value.serverTimer, peer) && TimeAckCore.same(value.serverAway, aux.awayState)
      && TimeAckCore.same(value.serverBreak, aux.breakState) && !accountingCoordinator().captures(roomCode).length;
  }, JSON.parse(JSON.stringify({ peer, aux })));
  await page.evaluate(() => accountingCoordinator().drain());
}

async function conflict(page, world, uid) {
  await open(page, world, uid); await pinned(page);
  const pattern = `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
  await page.route(pattern, route => route.abort('failed'));
  await page.evaluate(() => _startTimer('Unconfirmed attempt'));
  const original = await page.evaluate(async at => {
    const c = accountingCoordinator(); await c.drain();
    const op = c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start');
    await c.observeProvisional(op.id, at); return op;
  }, T0 + 17474);
  const peer = await page.evaluate(op => TimeAckCore.stamp(op.input.timerBefore, {
    ...op.input.timer, ownerDeviceId: 'peer-device', lastTask: 'Confirmed peer work',
    startedAt: op.at - 60000, taskStartTime: op.at - 60000, blockStartTime: op.at - 60000
  }, 'op_peer_start_062'), original);
  await world.seed(`rooms/uid_${uid}/timer`, peer);
  const aux = await peerRestampsAux(page, world, uid, original);
  await page.unroute(pattern); await page.evaluate(() => accountingCoordinator().drain());
  await settledOn(page, peer, aux);
  return { original, peer, aux };
}

test('explicit archive retains original Start and exact observation after reload without changing peer timer', async ({ page }) => {
  const uid = 'start_archive', world = await emulator.fresh(rules);
  const confirmed = {id:77,tsStart:T0-600000,ts:T0-300000,updatedAt:T0-300000,blockIntervalMin:5,date:'2026-10-28',activity:'Confirmed PC history',energy:'deep',onPlan:true,
    _csWrite:{v:1,baseExists:false,baseRevision:0,revision:1,operationId:'op_pc_history_062'}};
  await world.seed(`rooms/uid_${uid}/entries/e_77`,confirmed);
  await open(page, world, uid); await pinned(page);
  const pattern = `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
  await page.route(pattern, route => route.abort('failed'));
  expect(await page.evaluate(() => _startTimer('Unconfirmed attempt'))).toBe(true);
  const original = await page.evaluate(async at => {
    const c = accountingCoordinator(); await c.drain();
    const op = c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start');
    await c.observeProvisional(op.id, at);
    return op;
  }, T0 + 17474);
  const peer = await page.evaluate(op => TimeAckCore.stamp(op.input.timerBefore, {
    ...op.input.timer, ownerDeviceId: 'peer-device', lastTask: 'Confirmed peer work',
    startedAt: op.at - 60000, taskStartTime: op.at - 60000, blockStartTime: op.at - 60000
  }, 'op_peer_start_062'), original);
  await world.seed(`rooms/uid_${uid}/timer`, peer);
  const aux = await peerRestampsAux(page, world, uid, original);
  await page.unroute(pattern);
  await page.evaluate(() => accountingCoordinator().drain());
  await settledOn(page, peer, aux);
  const head = await page.evaluate(() => accountingCoordinator().snapshot().queue[0]);
  expect(head).toMatchObject({ id: original.id, phase: 'conflict', reason: 'ordinary-timer-source-changed' });
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  const result = await page.evaluate(async () => ({state: accountingCoordinator().snapshot(), archive: await AccountingHistoryArchive.read(roomCode)}));
  expect(result.state.queue).toEqual([]);
  const resolved = result.state.history.find(op => op.id === original.id);
  expect(resolved).toMatchObject({resolution:'archive-unconfirmed-start',phase:'fenced-reconciled',evidence:{provisionalObservedAt:T0+17474,disposition:'archived-unconfirmed-attempt'}});
  expect(resolved.evidence.originalOperation.input).toEqual(original.input);
  expect(result.archive.find(op => op.id === original.id).evidence).toEqual(resolved.evidence);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual({e_77:confirmed});
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBe(true);
  for (const [path, value] of Object.entries(aux)) expect(await world.read(`rooms/uid_${uid}/${path}`)).toEqual(JSON.parse(JSON.stringify(value)));
  await page.reload(); await pinned(page);
  expect(await page.evaluate(async id => (await AccountingHistoryArchive.read(roomCode)).find(op=>op.id===id).evidence.provisionalObservedAt, original.id)).toBe(T0+17474);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  const cut = await page.evaluate(async id => {
    localStorage.setItem('ta3-accounting-flag-history-cut','1');
    localStorage.setItem('ta3-accounting-history-keep-ops','50');
    // Recreate the coordinator on reload below to use the explicit existing archive policy.
    return id;
  }, original.id);
  await page.reload(); await pinned(page);
  const retained = await page.evaluate(async id => {
    const c=accountingCoordinator();
    for(let n=0;n<115;n++){c.capture({name:'hydrate-accounting',confirmedOnly:true});await c.drain();}
    await AccountingHistoryArchive.read(roomCode); await c.drain();
    const state=c.snapshot();
    return {dropped:Object.keys(state.droppedIds||{}).length,record:state.history.find(op=>op.id===id),archive:await AccountingHistoryArchive.read(roomCode)};
  },cut);
  expect(retained.dropped).toBeGreaterThan(0);
  expect(retained.record.evidence).toEqual(resolved.evidence);
  expect(retained.archive.find(op=>op.id===original.id).evidence).toEqual(resolved.evidence);
  // The peer stops through a separately stamped authoritative transition; the phone follows it.
  const stopped = await page.evaluate(peer => TimeAckCore.stamp(peer,{...peer,running:false},'op_peer_stop_062'),peer);
  await world.seed(`rooms/uid_${uid}/timer`,stopped);
  await page.evaluate(()=>hydrateAccounting());
  expect(await page.evaluate(()=>_startTimer('New confirmed phone work'))).toBe(true);
  await page.evaluate(at=>window.__setNow(at),T0+60000);
  expect(await page.evaluate(()=>captureOrdinaryTimer('stop'))).toBe(true);
  const entries=Object.values(await world.read(`rooms/uid_${uid}/entries`)||{});
  expect(entries).toEqual(expect.arrayContaining([confirmed,expect.objectContaining({activity:'New confirmed phone work',tsStart:T0,ts:T0+60000})]));
  expect(entries).toHaveLength(2);
});

for (const fault of ['archive-failure', 'archive-read-failure', 'child', 'intake', 'effect', 'sealed', 'attempted', 'wrong-device', 'wrong-head', 'sent', 'quota', 'page-held', 'account-switch', 'auxiliary', 'aux-rewound']) {
  test(`refuses ${fault} before writing a fence or retiring facts`, async ({page}) => {
    const uid = 'refuse_' + fault.replaceAll('-', '_'), world = await emulator.fresh(rules);
    const {original, peer} = await conflict(page, world, uid);
    const result = await page.evaluate(async ({fault, id}) => {
      const c = accountingCoordinator();
      if (fault === 'archive-failure') AccountingHistoryArchive.store = async () => {};
      if (fault === 'archive-read-failure') AccountingHistoryArchive.read = async () => {throw Error('read failure');};
      if (['quota','page-held'].includes(fault)) {
        const set=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(key.startsWith(fault==='quota'?AccountingCommand.BASE:AccountingCommand.INTAKE))throw new DOMException('quota','QuotaExceededError');
          return set.call(this,key,value);
        };
        if(fault==='page-held')try{c.capture({name:'hydrate-accounting',confirmedOnly:true});}catch{}
      }
      if(fault==='account-switch') {
        const store=AccountingHistoryArchive.store;
        AccountingHistoryArchive.store=async (...args)=>{await store(...args);_syncGeneration++;};
      }
      // An Away/Break that changed without a newer peer revision is not a proven peer supersession.
      if(fault==='aux-rewound') {const inspect=_accountingTransport.inspect;_accountingTransport.inspect=async (...args)=>{const raw=await inspect(...args);
        return {...raw,awayState:{...(raw.awayState||{active:false,ownerRoom:roomCode}),deviceName:'rewound',_csWrite:{v:1,baseExists:false,baseRevision:0,revision:0,operationId:'op_rewound_062'}}};};}
      if(fault==='auxiliary') {const inspect=_accountingTransport.inspect;_accountingTransport.inspect=async (...args)=>({...await inspect(...args),awayState:{active:true,ownerRoom:roomCode,startedAt:Date.now()}});}
      if (fault === 'intake') c.capture({name:'hydrate-accounting',confirmedOnly:true});
      if (['child','effect','sealed','attempted','wrong-device','sent'].includes(fault)) {
        const state = c.snapshot(), op = state.queue[0];
        if (fault === 'child') state.queue.push({...op,id:'op_child_062',dependsOn:id});
        if (fault === 'effect') state.sources=[{...op,id:'op_source_062'}];
        if (fault === 'sealed') op.proposal={};
        if (fault === 'sent') {op.phase='unknown';op.attempts=1;}
        if (fault === 'attempted') op.attempts=0;
        if (fault === 'wrong-device') op.device='someone-else';
        localStorage.setItem(AccountingCommand.BASE+':'+roomCode,JSON.stringify(state));
      }
      const before = localStorage.getItem(AccountingCommand.BASE+':'+roomCode);
      if (fault === 'wrong-head') {
        await c.archiveSupersededStart('op_wrong_head', {projectPeer:projectSupersededOrdinaryStart,retain:async()=>true});
      } else await archiveSupersededOrdinaryStart();
      return {before, after:localStorage.getItem(AccountingCommand.BASE+':'+roomCode)};
    }, {fault,id:original.id});
    expect(result.after).toBe(result.before);
    expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBeNull();
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
    expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  });
}

for (const fault of ['lost-fence-reply', 'fence-read-failure', 'peer-race', 'archive-race']) {
  test(`${fault} retains evidence and supports explicit safe retry`, async ({page}) => {
    const uid = fault.replaceAll('-', '_'), world = await emulator.fresh(rules);
    const {original, peer, aux} = await conflict(page, world, uid);
    const result = await page.evaluate(async fault => {
      const transport = _accountingTransport, inspect = transport.inspect, cancel = transport.cancel;
      const store = AccountingHistoryArchive.store;
      let fenced = false;
      transport.cancel = async (...args) => {const result = await cancel(...args); fenced=true; if(fault==='lost-fence-reply') throw Error('lost'); return result;};
      transport.inspect = async (...args) => {
        if(fenced && fault==='fence-read-failure') throw Error('read failed');
        const raw=await inspect(...args);
        if(fenced && fault==='peer-race') raw.timer={...raw.timer,lastTask:'Changed while fencing'};
        return raw;
      };
      if(fault==='archive-race') AccountingHistoryArchive.store=async (...args)=>{await store(...args);accountingCoordinator().capture({name:'hydrate-accounting',confirmedOnly:true});};
      await archiveSupersededOrdinaryStart();
      transport.inspect=inspect;transport.cancel=cancel;AccountingHistoryArchive.store=store;
      return {queue:accountingCoordinator().snapshot().queue.length,archive:await AccountingHistoryArchive.read(roomCode)};
    },fault);
    expect(result.archive.find(op=>op.id===original.id).evidence.originalOperation.input).toEqual(original.input);
    expect(result.queue).toBe(fault==='lost-fence-reply'?0:1);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
    if(['fence-read-failure','peer-race','archive-race'].includes(fault)) {
      // Reload mid-resolution: the retained head (and, after a fence, its durable resolution marker) resumes safely.
      await page.reload();await pinned(page);await settledOn(page, peer, aux);
      await page.evaluate(()=>archiveSupersededOrdinaryStart());
      const after = await page.evaluate(async id=>({queue:accountingCoordinator().snapshot().queue.length,
        record:accountingCoordinator().snapshot().history.filter(op=>op.id===id),archive:(await AccountingHistoryArchive.read(roomCode)).filter(op=>op.id===id)}),original.id);
      expect(after.queue).toBe(0);
      expect(after.record).toHaveLength(1);
      expect(after.record[0]).toMatchObject({resolution:'archive-unconfirmed-start',phase:'fenced-reconciled'});
      expect(after.archive).toHaveLength(1);
      expect(after.archive[0].evidence).toEqual(after.record[0].evidence);
      expect(after.record[0].evidence.originalOperation.input).toEqual(original.input);
      expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBe(true);
    }
    expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  });
}

const statusText = page => page.locator('#time-ack-status').evaluate(el => el.hidden ? null : el.textContent);
const headOf = page => page.evaluate(() => accountingCoordinator().snapshot().queue[0] || null);
const envelope = page => page.evaluate(() => localStorage.getItem(AccountingCommand.BASE + ':' + roomCode));

test('status offers only the explicit archive action; one click follows the confirmed PC timer and survives reload', async ({ page }) => {
  const uid = 'ui_archive', world = await emulator.fresh(rules);
  const { original, peer } = await conflict(page, world, uid);
  await page.evaluate(() => renderTimeAckStatus());
  expect(await statusText(page)).toContain('This Start conflicts with another device. Archive the attempt as unconfirmed evidence to follow its confirmed timer; no work time will be added.');
  const status = page.locator('#time-ack-status');
  // The generic Keep server version cannot settle this case (it fences and then stays cancelling): not offered.
  await expect(status.getByRole('button', { name: 'Keep server version' })).toHaveCount(0);
  const archive = status.getByRole('button', { name: 'Archive unconfirmed attempt' });
  await expect(archive).toHaveCount(1);
  // Explicit action only: nothing is retired by load, drain or the periodic recheck.
  await page.evaluate(() => accountingCoordinator().drain());
  expect((await headOf(page))?.id).toBe(original.id);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBeNull();
  await archive.click();
  await page.waitForFunction(() => accountingCoordinator().snapshot().queue.length === 0);
  await expect(status).toBeHidden();
  const view = await page.evaluate(() => ({ running, currentTask, timerOwnerDeviceId, entries: entries.length,
    text: document.body.innerText.includes('Confirmed peer work') }));
  expect(view).toEqual({ running: true, currentTask: 'Confirmed peer work', timerOwnerDeviceId: 'peer-device', entries: 0, text: true });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBe(true);
  await page.reload(); await pinned(page);
  const reloaded = await page.evaluate(async id => ({ queue: accountingCoordinator().snapshot().queue.length,
    recovery: getComputedStyle(document.getElementById('recovery-overlay')).display, running, currentTask, timerOwnerDeviceId,
    status: document.getElementById('time-ack-status').hidden,
    archived: (await AccountingHistoryArchive.read(roomCode)).find(op => op.id === id)?.evidence }), original.id);
  expect(reloaded).toMatchObject({ queue: 0, recovery: 'none', running: true, currentTask: 'Confirmed peer work',
    timerOwnerDeviceId: 'peer-device', status: true });
  expect(reloaded.archived).toMatchObject({ provisionalObservedAt: T0 + 17474, disposition: 'archived-unconfirmed-attempt' });
  expect(reloaded.archived.originalOperation.input).toEqual(original.input);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
});

test('offline the archive action refuses without a fence; after reconnect the same action completes', async ({ page }) => {
  const uid = 'reconnect_archive', world = await emulator.fresh(rules);
  const { original, peer } = await conflict(page, world, uid);
  const pattern = `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
  await page.route(pattern, route => route.abort('failed'));
  const before = await envelope(page);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  expect(await envelope(page)).toBe(before);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBeNull();
  await page.unroute(pattern);
  await page.evaluate(() => timeAckUserAction('check'));
  expect((await headOf(page))?.id).toBe(original.id);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  expect(await headOf(page)).toBeNull();
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
});

test('two tabs pressing archive together settle the attempt exactly once', async ({ page }) => {
  const uid = 'two_tabs_archive', world = await emulator.fresh(rules);
  const { original, peer, aux } = await conflict(page, world, uid);
  const second = await page.context().newPage();
  second.on('pageerror', error => console.error('[runtime-pageerror]', error.message));
  await open(second, world, uid); await pinned(second); await settledOn(second, peer, aux); await settledOn(page, peer, aux);
  await Promise.all([page.evaluate(() => archiveSupersededOrdinaryStart()), second.evaluate(() => archiveSupersededOrdinaryStart())]);
  await page.evaluate(() => accountingCoordinator().drain());
  const state = await page.evaluate(id => { const s = accountingCoordinator().snapshot();
    return { queue: s.queue.map(op => op.input.name), records: s.history.filter(op => op.id === id).length }; }, original.id);
  expect(state).toEqual({ queue: [], records: 1 });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  await second.close();
});

test('a peer timer already stopped is outside this resolution: refused with every fact retained', async ({ page }) => {
  const uid = 'stopped_peer', world = await emulator.fresh(rules);
  const { original, peer } = await conflict(page, world, uid);
  const stopped = await page.evaluate(peer => TimeAckCore.stamp(peer, { ...peer, running: false }, 'op_peer_stop_062'), peer);
  await world.seed(`rooms/uid_${uid}/timer`, stopped);
  await page.evaluate(() => accountingCoordinator().drain());
  expect(await headOf(page)).toMatchObject({ id: original.id, phase: 'conflict', reason: 'ordinary-timer-source-changed' });
  const before = await envelope(page);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  expect(await envelope(page)).toBe(before);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBeNull();
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
});
