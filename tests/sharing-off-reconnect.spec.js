// TASK-124: a write of the day that the server never answered must not be sent again when the connection is back, if sharing was turned OFF
// on another device in the meantime. The Firebase SDK keeps such a write and repeats it by itself, before the app hears anything.
// The order is forced on the wire (WIRE), so it does not depend on the speed of the computer. Made-up people, the real rules and SDK (tests/offline-lab.mjs).
import { test, expect } from '@playwright/test';
import * as L from './offline-lab.mjs';

const SECRET = 'Secret walk', NEWER = 'Secret walk home';
const BUILD = process.env.SHARING_START_BUILD || null; // another commit, to show what an older version does
let lab, d, world;
test.describe.configure({ timeout: 240000 });
test.beforeAll(async () => { lab = await L.startLab(); });
test.afterAll(() => lab?.stop());
test.afterEach(async () => { await d?.close(); d = null; });

/** Every message between the page and the database, with its time. `__wire.lose`: 'answer' = the server gets a write of the shared record, its answer is lost;
 *  'write' = the write itself is lost. `__wire.cutAgain`: the next connection hears nothing and ends after 0.3 s. `__wire.slow`: every answer on a new connection comes so many ms later. `__wire.slowOut`: the same for every message to the server. */
const WIRE = () => { if (location.protocol !== 'http:') return;
  const wire = globalThis.__wire = { log: [], lose: null, cutAgain: false, slow: 0, slowOut: 0, sockets: 0 }, Real = WebSocket, puts = new Set();
  const joiner = () => { let left = 0, text = ''; return data => { if (typeof data !== 'string') return null; if (!left && /^\d{1,6}$/.test(data)) { left = Number(data); text = ''; return null; }
    if (left) { text += data; if (--left) return null; data = text; } try { return JSON.parse(data); } catch { return null; } }; };
  const isShared = body => (body?.a === 'p' || body?.a === 'm') && /^\/uid_[^/]+\/shared$/.test(body.b?.p || '');
  globalThis.WebSocket = class extends Real {
    constructor(...args) { super(...args); this.n = ++wire.sockets; this.out = joiner(); this.in = joiner(); this.late = []; }
    send(data) { const body = this.out(data)?.d;
      if (body?.a) wire.log.push({ t: Date.now(), n: this.n, way: 'out', a: body.a, p: body.b?.p, h: body.b?.h, r: body.r, ...(isShared(body) ? { day: JSON.stringify(body.b.d).includes('Secret walk'), list: JSON.stringify(body.b.d).includes('"dailyTasksShared":true'), text: JSON.stringify(body.b.d) } : {}) });
      if (isShared(body)) { const id = `${this.n}:${body.r}`; if (wire.lose) puts.add(id); if (wire.lose === 'write') { if (this.late.length) throw Error('a split write cannot be lost here'); return; }
      }
      if (wire.cutAgain && this.n > 1 && body?.a === 'q' && /\/settings$/.test(body.b.p)) { wire.cutAgain = false; this.deaf = true; setTimeout(() => fbDb.goOffline(), 300); }
      if (wire.slowOut) setTimeout(() => super.send(data), wire.slowOut); else super.send(data); }
    set onmessage(handler) { super.onmessage = event => { const body = this.in(event.data)?.d;
      const lost = this.deaf || (body && !body.a && puts.delete(`${this.n}:${body.r}`));
      if (body) wire.log.push({ t: Date.now(), n: this.n, way: 'in', a: lost ? 'lost' : body.a || 'answer', p: body.b?.p, s: body.b?.s, r: body.r });
      if (lost) return;
      if (this.n > 1 && wire.slow) setTimeout(() => handler(event), wire.slow); else handler(event); }; } }; };

const person = uid => { const a = L.account(uid, `${uid} work`, uid === 'anna' ? 12 : 5), ts = Date.now() - 60000, at = Date.now() - 3600000;
  a.settings = { ...a.settings, partnerShareDailyTasks: true, _savedAt: at };
  a.entries[`e_${ts}`] = { ...Object.values(a.entries)[0], id: ts, activity: SECRET, date: new Date(ts - 7 * 3600000).toISOString().slice(0, 10), tsStart: ts - 60000, ts, updatedAt: ts, blockIntervalMin: 1 };
  /* The list of today is what the partner gets (TASK-160), so the day in these tests is a task. */
  const key = new Date(Date.now() - 7 * 3600000).toISOString().slice(0, 10), day = Date.parse(`${key}T00:00:00-07:00`), since = day - 20 * 86400000;
  a.calendarPlanAuthority = { [`ca1-${uid}`]: { schemaVersion: 1, id: `ca1-${uid}`, activationDate: new Date(since - 7 * 3600000).toISOString().slice(0, 10), activatedAtMs: since + 3600000, timezone: 'America/Phoenix', deviceId: 'other' } };
  a.calendarPlans = { [`cal1:${key}`]: { createdAt: day, updatedAt: day, timezone: 'America/Phoenix', items: [{ id: 'w1', task: SECRET, kind: 'task', when: '', done: false, doneAt: null, updatedAt: day, updatedBy: 'other' }] } };
  return a; };
const record = () => world.read('uid_anna/shared');
const holdsList = shared => shared?.partnerView?.today?.dailyTasksShared === true || shared?.planUpdate?.dailyTasksShared === true;
const holdsDay = shared => !!(shared?.partnerView?.today || shared?.today?.priorities || shared?.planUpdate || JSON.stringify(shared || {}).includes(SECRET));
/** The app is open and ON, and every write of the shared record was answered. */
async function begin() {
  Object.assign(lab.state, { build: BUILD, age: 660, change: null, fail: null, fontHangs: false }); lab.gate.set('on');
  world = await lab.world({ anna: person('anna'), ben: person('ben') });
  await world.seed('uid_anna/partnerUid', 'ben'); await world.seed('uid_ben/partnerUid', 'anna');
  d = await L.device(lab, 'anna'); const page = await d.page(); await page.addInitScript(WIRE); await page.goto(lab.url); await L.usable(page, 13); await L.settle(page);
  await expect.poll(async () => holdsList(await record())).toBe(true); await quiet(page); return page;
}
const waiting = page => page.evaluate(() => { const asked = new Set(); for (const { way, a, p, n, r } of __wire.log) { if (n !== __wire.sockets) continue; if (way === 'out' && 'pm'.includes(a) && p.endsWith('/shared')) asked.add(`${n}:${r}`); if (way === 'in' && a === 'answer') asked.delete(`${n}:${r}`); } return asked.size; });
const quiet = async page => { await expect.poll(async () => { if (await waiting(page)) return false; await L.sleep(700); return !(await waiting(page)); }, { timeout: 30000 }).toBe(true); };
/** A new task in the day, and the app publishes it. */
const more = (page, name = NEWER) => page.evaluate(name => { PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem(name, '', 'task') }); publishSharedAccountability(); }, name);
/** The same, and time logged on it (kept on this device until the server has it): after a reconnect her entries are read from the server again, and only then does the day go out (TASK-141). */
const logged = async (page, activity = NEWER) => {
  // The page does the work by itself and leaves a note. page.evaluate() may not wait for it: when the browser clears its memory just as the work is done, the answer
  // gets lost, and Playwright then says "Execution context was destroyed, most likely because of a navigation" although the page never moved.
  await page.evaluate(name => { const note = globalThis.__logged = { done: false, error: null }; void (async () => { const at = Date.now() - 1000;
  PlanAuthority.addItem({ destination: PlanAuthority.current(), item: createPlanItem(name, '', 'task') }); // first, so that the first message holds the new day
  await stageAccountingChange('retro-log', draft => { draft.entries.unshift({ ...draft.entries[0], id: at, ts: at, tsStart: at - 60000, blockIntervalMin: 1, retro: true, updatedAt: at, activity: name }); }); publishSharedAccountability(); })().catch(error => { note.error = String(error); }).finally(() => { note.done = true; }); }, activity);
  await expect.poll(() => page.evaluate(() => globalThis.__logged), { timeout: 60000, intervals: [20, 50, 100] }).toEqual({ done: true, error: null }); };
/** The app sends the new day, and `lose` (see WIRE) happens to it. */
async function losing(page, lose, change = more) { await page.evaluate(how => { __wire.lose = how; }, lose); await change(page); await expect.poll(() => waiting(page)).toBeGreaterThan(0);
  if (lose === 'answer') await expect.poll(async () => JSON.stringify(await record()).includes(NEWER)).toBe(true); await L.sleep(500); }
/** Another device, with this version: OFF is on the server, and the record holds no day. */
async function offElsewhere() {
  const path = 'rooms/uid_anna/settings', at = Date.now(), { schemaVersion, publisher, today } = await record();
  await world.seed(path, { ...(await world.read(path)), partnerShareDailyTasks: false, _partnerShareChoice: { at, on: false }, _savedAt: at, _savedId: 'other' });
  await world.seed('uid_anna/shared', { schemaVersion, publisher, today: { dateKey: today.dateKey } });
}
/** Reads the record all the time. `days`/`lists`: how often it held something of the day, or the list of tasks; `clean`: how often not. */
function watch() { const seen = { reads: 0, days: 0, lists: 0, clean: 0, from: null, to: null }; let on = true;
  const done = (async () => { while (on) { const shared = await record(), now = Date.now(); seen.reads++; if (holdsList(shared)) seen.lists++; if (holdsDay(shared)) { seen.days++; seen.from ??= now; seen.to = now; } else seen.clean++; await L.sleep(3); } })();
  return { seen, stop: async () => { on = false; await done; return seen; } }; }
const net = async (page, on) => { await d.net(on ? 'on' : 'offline'); await page.evaluate(back => { if (back) fbDb.goOnline(); else fbDb.goOffline(); }, on); if (!on) await L.sleep(300); };
/** What the new connection did, in order: for the report. */
async function report(page, name, seen) { const last = await page.evaluate(() => { const { log, sockets } = __wire, own = log.filter(m => m.n > 1), zero = own[0]?.t || 0, asked = new Map();
  return { sockets, days: own.filter(m => m.day).length, lists: own.filter(m => m.list).length, frames: own.filter(m => { if (m.way === 'out') { asked.set(`${m.n}:${m.r}`, m.p); return /\/(shared|settings|answered)$/.test(m.p || ''); } if (m.a === 'answer' || (m.a === 'lost' && !m.p)) { m.p = asked.get(`${m.n}:${m.r}`); } return /\/?(shared|settings|answered)$/.test(m.p || ''); })
    .map(m => `${m.t - zero}ms #${m.n} ${m.way} ${m.a} ${m.p}${m.h && m.a !== 'q' ? ' (only if unchanged)' : ''}${m.day ? ' WITH THE DAY' : m.list ? ' WITH THE LIST' : ''}${m.s && m.s !== 'ok' ? ` ${m.s}` : ''}`) }; });
  const line = { build: BUILD || 'checkout', name, sentDays: last.days, sentLists: last.lists, reads: seen.reads, days: seen.days, lists: seen.lists, readableMs: seen.from ? seen.to - seen.from : 0 };
  test.info().annotations.push({ type: 'measured', description: JSON.stringify(line) }); if (process.env.SHARING_MEASURE) console.log(`MEASURED ${JSON.stringify(line)}\n${last.frames.slice(0, 40).join('\n')}`);
  const list = BUILD && process.env.SHARING_LIST_ONLY; // versions before TASK-124 send some of the day also with OFF
  expect([list ? last.lists : last.days, list ? seen.lists : seen.days], 'writes with the day on the new connection, and reads with it').toEqual([0, 0]); expect(seen.reads).toBeGreaterThan(50); }
const heardOff = page => expect.poll(() => page.evaluate(() => settings.partnerShareDailyTasks), { timeout: 60000 }).toBe(false);
async function nothingSent(page, eye, name) { await heardOff(page); await L.sleep(2000); await report(page, name, await eye.stop()); expect(holdsDay(await record())).toBe(!!BUILD && !!process.env.SHARING_LIST_ONLY); }

for (const [lose, what] of [['answer', 'the server got the write, but its answer was lost'], ['write', 'the write was lost on the way']]) {
  test(`${what}; OFF elsewhere, then back online: it is not sent again`, async () => {
    const page = await begin(); await losing(page, lose); await net(page, false); await page.evaluate(() => { __wire.lose = null; }); await offElsewhere();
    const eye = watch(); await L.sleep(500); expect(eye.seen.days).toBe(0); await net(page, true); await nothingSent(page, eye, `lost ${lose}`);
  });
}
test('every write was answered; the day changes without a connection, OFF elsewhere, then back online: nothing of the day is sent', async () => {
  const page = await begin(); await net(page, false); await more(page); await offElsewhere(); const eye = watch(); await net(page, true); await nothingSent(page, eye, 'nothing waited');
});
test('the connection ends again right after it came back: the day does not stay readable until the next one', async () => {
  const page = await begin(); await losing(page, 'answer'); await net(page, false); await page.evaluate(() => { __wire.lose = null; __wire.cutAgain = true; }); await offElsewhere();
  const eye = watch(); await net(page, true); await L.sleep(5000); expect(eye.seen.reads).toBeGreaterThan(50); await more(page, `${NEWER} again`);
  await d.net('offline'); await L.sleep(300); await net(page, true); await nothingSent(page, eye, 'cut again'); // what the connection before asked for does not count as an answer of this one
});
test('several writes waited, and the server answers late while the day goes on changing: nothing of it is sent before the choice is heard', async () => {
  const page = await begin(); await losing(page, 'write'); for (const n of [2, 3]) { await more(page, `${NEWER} ${n}`); await L.sleep(100); }
  await net(page, false); await page.evaluate(() => { __wire.lose = null; __wire.slow = 1500; }); await offElsewhere(); const eye = watch(); await net(page, true);
  for (const n of [4, 5, 6]) { await L.sleep(300); await more(page, `${NEWER} ${n}`); } await nothingSent(page, eye, 'several, late');
});
for (const lose of ['answer', 'write']) {
  test(`still ON, and the ${lose} was lost: the partner keeps the day all the time and gets the newest one when the connection is back`, async () => {
    const page = await begin(), eye = watch(); await losing(page, lose, logged); await logged(page, `${NEWER} 2`); await net(page, false); await page.evaluate(() => { __wire.lose = null; }); await logged(page, `${NEWER} 3`); await net(page, true);
    await expect.poll(async () => JSON.stringify(await record()).includes(`${NEWER} 3`), { timeout: 30000 }).toBe(true);
    await quiet(page); const seen = await eye.stop(); expect(seen.clean, 'reads without the day').toBe(0); expect(seen.reads).toBeGreaterThan(50);
  });
}
test('ON with a connection: a change goes out in one message, so closing the app right after it loses nothing', async () => {
  const page = await begin(); await more(page); await quiet(page); await page.evaluate(() => { __wire.from = __wire.log.length; }); await more(page, `${NEWER} 2`); await quiet(page);
  const sent = await page.evaluate(() => __wire.log.slice(__wire.from).filter(m => m.way === 'out' && 'pm'.includes(m.a) && /\/shared$/.test(m.p))); expect(sent[0].text).toContain(`${NEWER} 2`); expect(sent.length).toBeLessThan(3); // a second one may only bring the same tasks in their stored order
  const tasks = ({ text }) => Object.values(JSON.parse(text).partnerView.today.dailyTasks).map(item => item.title).sort(); for (const one of sent) expect(tasks(one)).toEqual(tasks(sent[0]));
  expect(JSON.stringify(await record())).toContain(`${NEWER} 2`);
});
test('a write is still on its way when OFF is stored elsewhere: the server does not take it', async () => {
  const page = await begin(); await page.evaluate(() => { __wire.slowOut = 1500; }); await more(page); await L.sleep(300); await offElsewhere(); const eye = watch(); await nothingSent(page, eye, 'on its way');
});
test('ON with a connection: a second change while the first is still on its way goes by itself afterwards', async () => { // case p13 of the review
  const page = await begin(); await page.evaluate(() => { __wire.slowOut = 700; }); await more(page, `${NEWER} 1`); await L.sleep(100); await more(page, `${NEWER} 2`);
  await expect.poll(async () => JSON.stringify(await record()).includes(`${NEWER} 2`), { timeout: 10000 }).toBe(true);
});
test('a send that failed is made again at the next trigger, also when the day is the same', async () => { // case p14 of the review
  const page = await begin(); await page.evaluate(() => { const first = Object.getPrototypeOf(fbDb.ref('x')), proto = Object.hasOwn(first, 'transaction') ? first : Object.getPrototypeOf(first), real = proto.transaction; globalThis.__refused = 0;
    proto.transaction = function (...args) { if (/\/shared$/.test(String(this)) && !__refused) { __refused++; return Promise.reject(new Error('maxretry')); } return real.apply(this, args); }; });
  await more(page, `${NEWER} 9`); expect(await page.evaluate(() => __refused)).toBe(1); await L.sleep(500);
  await page.evaluate(() => publishPublicStats()); await expect.poll(async () => JSON.stringify(await record()).includes(`${NEWER} 9`), { timeout: 10000 }).toBe(true);
});
