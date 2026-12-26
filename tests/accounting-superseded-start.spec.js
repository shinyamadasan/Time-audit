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

async function open(page, world, uid, device = 'proof-device') {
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
  await page.addInitScript(({ T0, uid, device }) => {
    if (location.protocol !== 'http:') return;
    const RealDate = Date;
    const now = () => Number(localStorage.getItem('__proof-now')) || T0;
    window.__setNow = ts => localStorage.setItem('__proof-now', String(ts));
    window.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
    sessionStorage.setItem('ta3-session-started', '1');
    if (!localStorage.getItem('__proof-seeded')) {
      localStorage.setItem('__proof-seeded', '1'); localStorage.setItem('__proof-now', String(T0));
      localStorage.setItem('ta3-onboarded', '1'); localStorage.setItem('ta3-device-id', device);
      // TASK-065: these cases prove the explicit TASK-062 archive path, so M2's automatic settlement is switched off
      // (its kill switch). The automatic path is proven in tests/accounting-stale-command.spec.js.
      localStorage.setItem('ta3-accounting-flag-no-auto-settle', '1');
      localStorage.setItem(`ta3-settings:uid_${uid}`, JSON.stringify({ timezone: 'America/Phoenix', intervalMin: 30, sleepSetupDone: true, presets: [], templates: [] }));
      localStorage.setItem(`ta3-tz:uid_${uid}`, 'America/Phoenix');
    }
  }, { T0, uid, device });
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
async function peerRestampsAux(page, world, uid, original, tag = '') {
  const aux = await page.evaluate(({ op, tag }) => Object.fromEntries(['awayState', 'breakState'].map(path => {
    const before = op.input.auxBefore[path], shape = before || (path === 'breakState' ? { active: false } : { active: false, ownerRoom: op.owner });
    const once = TimeAckCore.stamp(before, { ...shape, active: false }, 'op_peer_aux_062a' + tag);
    return [path, TimeAckCore.stamp(once, { ...once }, 'op_peer_aux_062b' + tag)];
  })), { op: original, tag });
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
  return staleStart(page, world, uid);
}

// One never-sent phone Start superseded by a newer running peer timer, on an already open page.
async function staleStart(page, world, uid, { task = 'Unconfirmed attempt', observedAt = T0 + 17474, tag = '' } = {}) {
  const pattern = `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
  await page.route(pattern, route => route.abort('failed'));
  await page.evaluate(task => _startTimer(task), task);
  const original = await page.evaluate(async at => {
    const c = accountingCoordinator(); await c.drain();
    const op = c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start');
    await c.observeProvisional(op.id, at); return op;
  }, observedAt);
  const peer = await page.evaluate(({ op, tag }) => TimeAckCore.stamp(op.input.timerBefore, {
    ...op.input.timer, ownerDeviceId: 'peer-device', lastTask: 'Confirmed peer work',
    startedAt: op.at - 60000, taskStartTime: op.at - 60000, blockStartTime: op.at - 60000
  }, 'op_peer_start_062' + tag), { op: original, tag });
  await world.seed(`rooms/uid_${uid}/timer`, peer);
  const aux = await peerRestampsAux(page, world, uid, original, tag);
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

const toastsOn = page => page.evaluate(() => {
  window.__toasts = []; const show = showToast;
  showToast = (message, ...rest) => { window.__toasts.push(message); return show(message, ...rest); };
});
const RETAINED = "Attempt retained; it can't be archived yet. Use Check now and try again.";
const toasts = page => page.evaluate(() => window.__toasts);
const statusText = page => page.locator('#time-ack-status').evaluate(el => el.hidden ? null : el.textContent);
const headOf = page => page.evaluate(() => accountingCoordinator().snapshot().queue[0] || null);
const envelope = page => page.evaluate(() => localStorage.getItem(AccountingCommand.BASE + ':' + roomCode));

test('status offers only the explicit archive action; arm then confirm follows the confirmed PC timer and survives reload', async ({ page }) => {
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
  // The fence is permanent: the first press only arms the action.
  await archive.click();
  await expect(status.getByRole('button', { name: 'Confirm archive attempt' })).toHaveCount(1);
  expect((await headOf(page))?.id).toBe(original.id);
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBeNull();
  await status.getByRole('button', { name: 'Confirm archive attempt' }).click();
  await page.waitForFunction(() => accountingCoordinator().snapshot().queue.length === 0);
  await expect(status).toBeHidden();
  const view = await page.evaluate(() => ({ running, currentTask, timerOwnerDeviceId, entries: entries.length,
    text: document.body.innerText.includes('Confirmed peer work') }));
  expect(view).toEqual({ running: true, currentTask: 'Confirmed peer work', timerOwnerDeviceId: 'peer-device', entries: 0, text: true });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  expect(await world.read(`rooms/uid_${uid}/timeAckCancellations/${original.id}`)).toBe(true);
  await page.reload(); await pinned(page);
  // The page reads the server twice after a load; for some 50 ms the second read is in the queue (seen on main as well).
  await page.waitForFunction(() => accountingCoordinator().snapshot().queue.length === 0 && document.getElementById('time-ack-status').hidden);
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
  // Each tab presses the button it rendered for the same head; the later one reports the archive, not a refusal.
  for (const tab of [page, second]) await toastsOn(tab);
  await Promise.all([page, second].map(tab => tab.evaluate(id => archiveSupersededOrdinaryStart(id), original.id)));
  expect([...await toasts(page), ...await toasts(second)].sort()).toEqual(['Attempt already archived as unconfirmed', 'Attempt archived as unconfirmed; following the other device']);
  await page.evaluate(() => accountingCoordinator().drain());
  const state = await page.evaluate(id => { const s = accountingCoordinator().snapshot();
    return { queue: s.queue.map(op => op.input.name), records: s.history.filter(op => op.id === id).length }; }, original.id);
  expect(state).toEqual({ queue: [], records: 1 });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  await second.close();
});


// What a real Stop publishes (storage.js buildTimerPublication with stopped:true): the stopped timer and the entry it
// logs go out in ONE staged patch, both stamped with the Stop's operation id. RTDB drops the null fields.
const strip = value => JSON.parse(JSON.stringify(value, (key, item) => item === null ? undefined : item));
async function adminPatch(world, at, value) {
  const response = await fetch(`${emulator.base}/${at}.json?ns=${world.name}`, { method: 'PATCH',
    headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(value) });
  expect(response.status).toBe(200);
}
async function peerStops(page, world, uid, { entry = true, updatedBy = 'peer-device', entryOp = null, at = T0 + 600000,
  stopOp = 'op_peer_stop_062', write = true } = {}) {
  const made = await page.evaluate(({ peer, updatedBy, entry, entryOp, at, stopOp }) => ({
    timer: TimeAckCore.stamp(peer, { lastTask: null, running: false, stopped: true, intervalSecs: peer.intervalSecs, startedAt: null,
      taskStartTime: null, trackingStartedAt: null, blockStartTime: null, pausedRemaining: null, ownerDeviceId: null, mode: null,
      focusPhase: null, takeover: false, updatedAt: at, updatedBy, deviceName: 'PC', ownerRoom: peer.ownerRoom }, stopOp),
    record: entry ? TimeAckCore.stamp(null, { id: 88, tsStart: peer.taskStartTime, ts: at, updatedAt: at, blockIntervalMin: 30,
      date: '2026-10-28', activity: peer.lastTask, energy: 'deep', onPlan: true }, entryOp || stopOp) : null,
  }), { peer: await world.read(`rooms/uid_${uid}/timer`), updatedBy, entry, entryOp, at, stopOp });
  const patch = { timer: strip(made.timer), ...made.record ? { 'entries/e_88': strip(made.record) } : {} };
  if (write) await adminPatch(world, `rooms/uid_${uid}`, patch);
  return { patch, stopped: patch.timer, record: patch['entries/e_88'] || null };
}
// Wait until the confirmed view holds exactly what the server holds (timer and entries), then stay quiet.
async function settledOnServer(page, world, uid) {
  const room = await world.read(`rooms/uid_${uid}`);
  await page.waitForFunction(room => {
    const value = accountingCoordinator().snapshot().committed?.value;
    return !!value && TimeAckCore.same(value.serverTimer, room.timer)
      && TimeAckCore.same(value.physicalEntries || {}, room.entries || {}) && !accountingCoordinator().captures(roomCode).length;
  }, room);
  await page.evaluate(() => accountingCoordinator().drain());
}
const ARCHIVED = 'Attempt archived as unconfirmed; following the other device';
const fenceOf = (world, uid, id) => world.read(`rooms/uid_${uid}/timeAckCancellations/${id}`);
const resolvedOf = (page, id) => page.evaluate(async id => ({
  queue: accountingCoordinator().snapshot().queue.length,
  record: accountingCoordinator().snapshot().history.find(op => op.id === id) || null,
  archived: (await AccountingHistoryArchive.read(roomCode)).find(op => op.id === id) || null }), id);
function expectArchived(resolved, original, observedAt) {
  expect(resolved.record).toMatchObject({ resolution: 'archive-unconfirmed-start', phase: 'fenced-reconciled',
    evidence: { provisionalObservedAt: observedAt, disposition: 'archived-unconfirmed-attempt' } });
  expect(resolved.record.evidence.originalOperation.input).toEqual(original.input);
  expect(resolved.archived.evidence).toEqual(resolved.record.evidence);
}

test('a logged peer Stop (timer and entry stamped by one Stop) archives the attempt; the phone follows the stopped timer', async ({ page }) => {
  const uid = 'stopped_peer_logged', world = await emulator.fresh(rules);
  const { original, aux } = await conflict(page, world, uid);
  const { stopped, record } = await peerStops(page, world, uid);
  await settledOnServer(page, world, uid);
  expect(await headOf(page)).toMatchObject({ id: original.id, phase: 'conflict', reason: 'ordinary-timer-source-changed' });
  await toastsOn(page);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  expect(await toasts(page)).toEqual([ARCHIVED]);
  const resolved = await resolvedOf(page, original.id);
  expect(resolved.queue).toBe(0);
  expectArchived(resolved, original, T0 + 17474);
  expect(await page.evaluate(() => ({ running, entries: entries.map(e => [e.id, e.tsStart, e.ts]) })))
    .toEqual({ running: false, entries: [[88, record.tsStart, record.ts]] });
  // The phone wrote only its fence: timer, entry and Away/Break are exactly what the peer wrote.
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual({ e_88: record });
  for (const [path, value] of Object.entries(aux)) expect(await world.read(`rooms/uid_${uid}/${path}`)).toEqual(JSON.parse(JSON.stringify(value)));
  expect(await fenceOf(world, uid, original.id)).toBe(true);
  await page.reload(); await pinned(page);
  const reloaded = await resolvedOf(page, original.id);
  expect(reloaded.queue).toBe(0);
  expectArchived(reloaded, original, T0 + 17474);
  expect(await page.evaluate(() => ({ running, status: document.getElementById('time-ack-status').hidden })))
    .toEqual({ running: false, status: true });
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual({ e_88: record });
});

// Missing evidence in each: a confirmed record, written atomically with the Stop, that names the stopped peer session.
for (const variant of ['no-entry', 'stopped-by-this-device', 'entry-of-another-op']) {
  test(`a peer Stop without proof of its logged session is refused (${variant}) with every fact retained`, async ({ page }) => {
    const uid = 'stop_' + variant.replaceAll('-', '_'), world = await emulator.fresh(rules);
    const { original } = await conflict(page, world, uid);
    const { stopped, record } = await peerStops(page, world, uid, variant === 'no-entry' ? { entry: false }
      : variant === 'stopped-by-this-device' ? { updatedBy: 'proof-device' } : { entryOp: 'op_other_peer_062' });
    await settledOnServer(page, world, uid);
    expect(await headOf(page)).toMatchObject({ id: original.id, phase: 'conflict' });
    const before = await envelope(page);
    await toastsOn(page);
    await page.evaluate(() => archiveSupersededOrdinaryStart());
    expect(await toasts(page)).toEqual([RETAINED]);
    expect(await envelope(page)).toBe(before);
    expect(await fenceOf(world, uid, original.id)).toBeNull();
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
    expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(record ? { e_88: record } : null);
    expect(await page.locator('#time-ack-status').getByRole('button', { name: 'Check now' }).count()).toBe(1);
  });
}

test('a peer Stop landing between the first read and the post-fence read keeps the marker; the retry completes', async ({ page }) => {
  const uid = 'stop_race', world = await emulator.fresh(rules);
  const { original, aux } = await conflict(page, world, uid);
  const { patch, stopped, record } = await peerStops(page, world, uid, { write: false });
  await page.exposeFunction('__peerStopsNow', () => adminPatch(world, `rooms/uid_${uid}`, patch));
  const first = await page.evaluate(async () => {
    const transport = _accountingTransport, cancel = transport.cancel;
    transport.cancel = async (...args) => { const result = await cancel(...args); await window.__peerStopsNow(); return result; };
    try { await archiveSupersededOrdinaryStart(); } finally { transport.cancel = cancel; }
    return accountingCoordinator().snapshot().queue;
  });
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({ id: original.id, resolution: 'archive-unconfirmed-start', replannable: false,
    evidence: { provisionalObservedAt: T0 + 17474 } });
  expect(await fenceOf(world, uid, original.id)).toBe(true);
  await settledOnServer(page, world, uid);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  const resolved = await resolvedOf(page, original.id);
  expect(resolved.queue).toBe(0);
  expectArchived(resolved, original, T0 + 17474);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(stopped);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual({ e_88: record });
  for (const [path, value] of Object.entries(aux)) expect(await world.read(`rooms/uid_${uid}/${path}`)).toEqual(JSON.parse(JSON.stringify(value)));
});

test('a second equivalent conflict on the same phone archives too; both attempts stay retained after reload', async ({ page }) => {
  const uid = 'two_occurrences', world = await emulator.fresh(rules);
  const first = await conflict(page, world, uid);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  expect(await headOf(page)).toBeNull();
  // The peer stops and logs its session; later the phone starts offline again while the peer starts again.
  const { record } = await peerStops(page, world, uid);
  await settledOnServer(page, world, uid);
  await page.evaluate(at => window.__setNow(at), T0 + 700000);
  const second = await staleStart(page, world, uid, { task: 'Second unconfirmed attempt', observedAt: T0 + 709000, tag: '_2' });
  expect(second.original.id).not.toBe(first.original.id);
  expect((await page.evaluate(() => Object.keys(accountingCoordinator().snapshot().provisionalObserved))).sort())
    .toEqual([first.original.id, second.original.id].sort());
  await toastsOn(page);
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  expect(await toasts(page)).toEqual([ARCHIVED]);
  const check = async () => {
    const one = await resolvedOf(page, first.original.id), two = await resolvedOf(page, second.original.id);
    expect(two.queue).toBe(0);
    expectArchived(one, first.original, T0 + 17474);
    expectArchived(two, second.original, T0 + 709000);
    for (const { original } of [first, second]) expect(await fenceOf(world, uid, original.id)).toBe(true);
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(second.peer);
    expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual({ e_88: record });
  };
  await check();
  await page.reload(); await pinned(page);
  await check();
  expect(await page.evaluate(() => ({ running, timerOwnerDeviceId }))).toEqual({ running: true, timerOwnerDeviceId: 'peer-device' });
});

test('an observation key left by a normally landed Start does not block a later archive', async ({ page }) => {
  const uid = 'lingering_key', world = await emulator.fresh(rules);
  await open(page, world, uid); await pinned(page);
  const pattern = `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
  await page.route(pattern, route => route.abort('failed'));
  expect(await page.evaluate(() => _startTimer('Landed phone work'))).toBe(true);
  const landed = await page.evaluate(async at => {
    const c = accountingCoordinator(); await c.drain();
    const op = c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start');
    await c.observeProvisional(op.id, at); return op;
  }, T0 + 5000);
  await page.unroute(pattern); await page.evaluate(() => accountingCoordinator().drain());
  await page.waitForFunction(id => { const s = accountingCoordinator().snapshot();
    return !s.queue.length && s.history.some(op => op.id === id && op.phase === 'local-applied'); }, landed.id);
  await page.evaluate(at => window.__setNow(at), T0 + 300000);
  expect(await page.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
  await page.waitForFunction(() => !accountingCoordinator().snapshot().queue.length);
  await settledOnServer(page, world, uid);
  const logged = await world.read(`rooms/uid_${uid}/entries`);
  expect(Object.values(logged)).toEqual([expect.objectContaining({ activity: 'Landed phone work', tsStart: T0, ts: T0 + 300000 })]);
  await page.evaluate(at => window.__setNow(at), T0 + 400000);
  const { original, peer } = await staleStart(page, world, uid, { task: 'Later unconfirmed attempt', observedAt: T0 + 409000, tag: '_3' });
  expect((await page.evaluate(() => Object.keys(accountingCoordinator().snapshot().provisionalObserved))).sort())
    .toEqual([landed.id, original.id].sort());
  await page.evaluate(() => archiveSupersededOrdinaryStart());
  const resolved = await resolvedOf(page, original.id);
  expect(resolved.queue).toBe(0);
  expectArchived(resolved, original, T0 + 409000);
  expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
  expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(logged);
});

for (const fault of ['receipted', 'focus-peer', 'history-names-id', 'uid-switch']) {
  test(`refuses ${fault} with the envelope unchanged and no fence`, async ({ page }) => {
    const uid = 'refuse2_' + fault.replaceAll('-', '_'), world = await emulator.fresh(rules);
    const { original, peer } = await conflict(page, world, uid);
    const result = await page.evaluate(async ({ fault, id }) => {
      const c = accountingCoordinator(), transport = _accountingTransport, inspect = transport.inspect;
      // A server record stamped with the Start's own operation id: the attempt may have landed.
      if (fault === 'receipted') transport.inspect = async (...args) => ({ ...await inspect(...args), timeAckReceipt: { _csWrite: { operationId: id } } });
      if (fault === 'focus-peer') transport.inspect = async (...args) => { const raw = await inspect(...args); return { ...raw, timer: { ...raw.timer, mode: 'focus' } }; };
      if (fault === 'history-names-id') {
        const state = c.snapshot(), op = state.queue[0];
        state.history.push({ ...op, id: 'op_alias_062', phase: 'coalesced', aliasOf: id });
        localStorage.setItem(AccountingCommand.BASE + ':' + roomCode, JSON.stringify(state));
      }
      const user = currentUser, store = AccountingHistoryArchive.store;
      // Another account becomes current while the evidence is being retained.
      if (fault === 'uid-switch') AccountingHistoryArchive.store = async (...args) => { await store(...args); currentUser = { ...user, uid: 'another_account' }; };
      const before = localStorage.getItem(AccountingCommand.BASE + ':' + roomCode);
      try { await archiveSupersededOrdinaryStart(); }
      finally { transport.inspect = inspect; AccountingHistoryArchive.store = store; currentUser = user; }
      return { before, after: localStorage.getItem(AccountingCommand.BASE + ':' + roomCode) };
    }, { fault, id: original.id });
    expect(result.after).toBe(result.before);
    expect(await fenceOf(world, uid, original.id)).toBeNull();
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(peer);
    expect(await world.read(`rooms/uid_${uid}/entries`)).toBeNull();
  });
}

test('a lone superseded head from another device id keeps the generic recovery and is not offered the archive', async ({ page }) => {
  const uid = 'other_device_head', world = await emulator.fresh(rules);
  await conflict(page, world, uid);
  await page.evaluate(() => {
    const state = accountingCoordinator().snapshot(); state.queue[0].device = 'old-device-id';
    localStorage.setItem(AccountingCommand.BASE + ':' + roomCode, JSON.stringify(state)); renderTimeAckStatus();
  });
  const status = page.locator('#time-ack-status');
  await expect(status.getByRole('button', { name: 'Archive unconfirmed attempt' })).toHaveCount(0);
  await expect(status.getByRole('button', { name: 'Keep server version' })).toHaveCount(1);
});

// Owner scenario through the status UI, with a real second device (the PC) running this same build. The deployed base
// has no exit (the phone's Start stays retained and logging stays paused); the correction archives it in one explicit,
// confirmed action, adds no time and lets logging continue.
async function pcDevice(browser, world, uid) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => proofEndpoint(route.request().url()) ? route.continue() : route.abort());
  const pc = await context.newPage();
  pc.on('pageerror', error => console.error('[runtime-pageerror:pc]', error.message));
  await open(pc, world, uid, 'peer-device'); await pinned(pc);
  return { pc, close: () => context.close() };
}
for (const pcState of ['running', 'stopped-and-logged']) {
  test(`owner scenario: PC timer ${pcState}; the phone's stale Start is archived from the status and logging continues`, async ({ page, browser }) => {
    const uid = 'scenario_' + pcState.replaceAll('-', '_'), world = await emulator.fresh(rules);
    await open(page, world, uid); await pinned(page);
    const pattern = `http://127.0.0.1:${emulator.port}/rooms/uid_${uid}.json*`;
    await page.route(pattern, route => route.abort('failed'));
    expect(await page.evaluate(() => _startTimer('Phone attempt'))).toBe(true);
    const original = await page.evaluate(async at => {
      const c = accountingCoordinator(); await c.drain();
      const op = c.snapshot().queue.find(op => op.input.ordinary?.kind === 'start');
      await c.observeProvisional(op.id, at); return op;
    }, T0 + 17474);
    const { pc, close } = await pcDevice(browser, world, uid);
    await pc.evaluate(at => window.__setNow(at), T0 + 2000);
    expect(await pc.evaluate(() => _startTimer('Finish PC work'))).toBe(true);
    await pc.waitForFunction(() => !accountingCoordinator().snapshot().queue.length);
    if (pcState === 'stopped-and-logged') {
      await pc.evaluate(at => window.__setNow(at), T0 + 600000);
      expect(await pc.evaluate(() => captureOrdinaryTimer('stop'))).toBe(true);
      await pc.waitForFunction(() => !accountingCoordinator().snapshot().queue.length);
    }
    await close();
    const server = await world.read(`rooms/uid_${uid}`);
    if (pcState === 'stopped-and-logged') {
      // The real Stop stamps the stopped timer and the entry it logs with the same operation id.
      expect(server.timer).toMatchObject({ running: false, stopped: true, updatedBy: 'peer-device' });
      expect(Object.values(server.entries).map(entry => entry._csWrite.operationId)).toEqual([server.timer._csWrite.operationId]);
    } else expect(server.timer).toMatchObject({ running: true, ownerDeviceId: 'peer-device' });
    await page.unroute(pattern); await page.evaluate(() => accountingCoordinator().drain());
    await settledOnServer(page, world, uid);
    expect(await headOf(page)).toMatchObject({ id: original.id, phase: 'conflict', reason: 'ordinary-timer-source-changed' });
    // Use whatever this build's status offers for the retained Start.
    await page.evaluate(() => renderTimeAckStatus());
    const status = page.locator('#time-ack-status');
    const offered = await status.getByRole('button').allTextContents();
    const archive = status.getByRole('button', { name: 'Archive unconfirmed attempt' });
    if (await archive.count()) {
      await archive.click();
      const confirm = status.getByRole('button', { name: 'Confirm archive attempt' });
      if (await confirm.count()) await confirm.click();
      await page.waitForFunction(() => !archiveSupersededOrdinaryStart.busy);
    }
    const outcome = await page.evaluate(async id => {
      const el = document.getElementById('time-ack-status');
      return { pending: accountingCoordinator().snapshot().queue.map(op => `${op.input.ordinary?.kind || op.input.name}:${op.phase}`),
        status: el.hidden ? null : el.querySelector('span')?.textContent ?? el.textContent,
        following: { running, owner: running ? timerOwnerDeviceId : null },
        archivedObservedAt: (typeof AccountingHistoryArchive === 'object' && await AccountingHistoryArchive.read(roomCode) || []).find(op => op.id === id)?.evidence?.provisionalObservedAt ?? null };
    }, original.id);
    outcome.fence = await fenceOf(world, uid, original.id);
    expect.soft({ offered, ...outcome }).toEqual({ offered: ['Check now', 'Archive unconfirmed attempt'], pending: [], status: null,
      following: pcState === 'running' ? { running: true, owner: 'peer-device' } : { running: false, owner: null },
      archivedObservedAt: T0 + 17474, fence: true });
    // No time was added or altered by the phone.
    expect(await world.read(`rooms/uid_${uid}/timer`)).toEqual(server.timer);
    expect(await world.read(`rooms/uid_${uid}/entries`)).toEqual(server.entries ?? null);
    if (pcState === 'stopped-and-logged') {
      // Logging continues on the phone: a new Start and Stop land as confirmed time next to the PC's session.
      await page.evaluate(at => window.__setNow(at), T0 + 700000);
      const started = await page.evaluate(() => _startTimer('Next phone work'));
      await page.evaluate(at => window.__setNow(at), T0 + 800000);
      const stopped = await page.evaluate(() => captureOrdinaryTimer('stop'));
      await page.evaluate(() => accountingCoordinator().drain());
      const activities = Object.values(await world.read(`rooms/uid_${uid}/entries`) || {}).map(entry => entry.activity).sort();
      expect({ started, stopped, activities }).toEqual({ started: true, stopped: true, activities: ['Finish PC work', 'Next phone work'] });
    }
  });
}
