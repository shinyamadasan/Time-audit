// TASK-084 (DECISIONS #62): the learning-sync bridge over the real repositories, with two or more simulated devices and
// an in-memory Realtime Database that re-runs a transaction on fresh data, as the SDK does. The same flows run against
// the real SDK, rules and emulator in learning-sync-emulator.test.js, and in the app in tests/learning-sync.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addLesson, addPhase, addStep, completeStep, createLearningPlan, renamePlan, renameStep } from './learning-plan-model.js';
import { createLearningSessionRepository } from './learning-session-repository.js';
import { createLearningPlanRepository, learningPlanKeyForRoom } from './learning-plan-repository.js';
import { createSopRepository } from './sop-repository.js';
import { createSop, linkSop, upsertSop } from './sop-model.js';
import { createLocalLifeLedgerStore, recordLearningPlanStepCompleted } from './life-ledger-runtime.js';
import { createLearningSyncBridge, learningSyncKeyForRoom } from './learning-sync.js';

const ROOM = 'uid_alice';
const opts = id => ({ clock: () => '2026-12-01T10:00:00.000Z', idGenerator: () => id });
function plan(id) {
  let p = createLearningPlan({ title: `Plan ${id}` }, opts(id));
  p = addLesson(addPhase(p, { title: 'Phase' }, opts(`${id}-ph`)), `${id}-ph`, { title: 'Lesson' }, opts(`${id}-le`));
  return addStep(addStep(p, `${id}-le`, { title: 'One' }, opts(`${id}-s1`)), `${id}-le`, { title: 'Two' }, opts(`${id}-s2`));
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const idle = async () => { for (let i = 0; i < 40; i++) await tick(); };

/** One shared server; `client()` is one device's connection. */
function fakeServer() {
  const data = new Map(), clients = [];
  const server = { data, writes: 0, deny: false, client() {
    const c = { online: true, listeners: [], queue: [], cache: new Map() };
    const deliver = l => { if (c.online && c.listeners.includes(l)) { c.cache.set(l.at, data.get(l.at) ?? null); l.cb({ val: () => data.get(l.at) ?? null }); } };
    const flush = () => { while (c.online && c.queue.length) c.queue.shift()(); };
    c.ref = at => ({
      key: at.split('/').at(-1),
      get root() { return c.ref(''); },
      child: name => c.ref(at ? `${at}/${name}` : name),
      on(_type, cb, cancel) { const l = { at, cb, cancel }; c.listeners.push(l); setImmediate(() => { if (server.deny) { c.listeners.splice(c.listeners.indexOf(l), 1); cancel?.(Error('permission_denied')); } else deliver(l); }); return cb; },
      off(_type, cb) { c.listeners = c.listeners.filter(l => l.at !== at || (cb && l.cb !== cb)); },
      transaction: update => new Promise((resolve, reject) => {
        c.queue.push(() => setImmediate(() => {
          if (server.deny) return reject(Error('permission_denied'));
          let guess = c.cache.has(at) ? c.cache.get(at) : null;
          for (;;) {
            const next = update(guess), actual = data.get(at) ?? null;
            if (next === undefined) return resolve({ committed: false, snapshot: { val: () => guess } });
            if (guess !== actual) { guess = actual; continue; }
            data.set(at, next); server.writes++;
            resolve({ committed: true, snapshot: { val: () => next } });
            for (const other of clients) for (const l of [...other.listeners]) if (l.at === at) setImmediate(() => other.deliver(l));
            return undefined;
          }
        }));
        flush();
      }),
    });
    c.deliver = deliver;
    c.offline = () => { c.online = false; };
    c.reconnect = () => { c.online = true; c.listeners.forEach(deliver); flush(); };
    clients.push(c);
    return c;
  } };
  return server;
}

function makeDevice(server, name, { storage: seeded, room = ROOM } = {}) {
  const map = seeded || new Map(), client = server.client();
  const d = { name, map, client, room, fail: null, changes: [], warnings: [] };
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => { if (d.fail?.(k)) throw Error('QuotaExceededError'); map.set(k, String(v)); } };
  const getOwner = () => d.room;
  d.boot = () => {
    d.bridge?.detach();
    d.plans = createLearningPlanRepository({ storage, getOwner, onWrite: () => d.bridge.notifyLocalChange('plans') });
    d.sessions = createLearningSessionRepository({ storage, getOwner, onWrite: () => d.bridge.notifyLocalChange('sessions') });
    d.sops = createSopRepository(storage, { getOwner, onWrite: () => d.bridge.notifyLocalChange('sops') });
    d.ledger = createLocalLifeLedgerStore({ storage });
    d.bridge = createLearningSyncBridge({ storage, writerId: () => name, getRoomId: getOwner, getRoomRef: () => d.room && client.ref(`rooms/${d.room}`),
      plans: d.plans, sops: d.sops, sessions: d.sessions, onRemoteChange: kind => d.changes.push(kind), warn: (...args) => d.warnings.push(args.join(' ')) });
    return d;
  };
  d.join = () => { d.bridge.attach(); return d; };
  d.edit = (id, fn) => d.plans.savePlan(fn(d.plans.getPlan(id)));
  d.steps = id => d.plans.getPlan(id).phases[0].lessons[0].steps;
  return d.boot();
}
const same = (...devices) => { for (const d of devices.slice(1)) { assert.deepEqual(d.plans.listPlans(), devices[0].plans.listPlans()); assert.deepEqual(d.sops.read(), devices[0].sops.read()); } };
const remotePlans = server => server.data.get(`${ROOM}/learning/plans`);

test('first sign-in uploads the local plans and SOPs once, ids unchanged, and the other device gets them', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a'), b = makeDevice(server, 'b');
  a.plans.savePlan(plan('p1')); a.plans.savePlan(plan('p2'));
  a.sops.update(s => upsertSop(s, createSop('Reset', ['x', 'y'], { now: 5, randomId: (n => () => `i${n++}`)(0) })));
  const before = a.plans.listPlans();
  a.join(); await idle(); b.join(); await idle();
  assert.deepEqual(b.plans.listPlans(), before); assert.deepEqual(a.plans.listPlans(), before);
  same(a, b);
  const writes = server.writes;
  a.boot().join(); b.boot().join(); await idle(); await a.bridge.pushAllLocal(); await idle();
  assert.equal(server.writes, writes, 'a reload never uploads again');
});

test('two devices importing at the same moment never duplicate, including the same copied profile', async () => {
  const server = fakeServer(), seed = makeDevice(fakeServer(), 'x');
  seed.plans.savePlan(plan('shared'));
  const a = makeDevice(server, 'a', { storage: new Map(seed.map) }), b = makeDevice(server, 'b', { storage: new Map(seed.map) });
  a.plans.savePlan(plan('only-a')); b.plans.savePlan(plan('only-b'));
  a.join(); b.join(); await idle();
  same(a, b);
  assert.deepEqual(a.plans.listPlans().map(p => p.id).sort(), ['only-a', 'only-b', 'shared']);
});

test('create, complete, rename and delete travel both ways', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join(); await idle();
  a.plans.savePlan(plan('p1')); a.plans.savePlan(plan('p2')); await idle(); same(a, b);
  b.edit('p1', p => completeStep(p, 'p1-s1', opts())); await idle(); same(a, b);
  assert.equal(a.steps('p1')[0].completed, true);
  a.edit('p1', p => renamePlan(p, 'New name', opts())); await idle(); same(a, b);
  b.plans.removePlan('p2'); await idle(); same(a, b);
  assert.deepEqual(a.plans.listPlans().map(p => p.id), ['p1']);
});

test('offline edits survive a reload before reconnecting, then both devices converge', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
  a.plans.savePlan(plan('p1')); a.plans.savePlan(plan('p2')); await idle();
  a.client.offline();
  a.edit('p1', p => completeStep(p, 'p1-s1', opts())); a.plans.removePlan('p2');
  b.edit('p1', p => completeStep(p, 'p1-s2', opts())); await idle();
  a.client.listeners = []; a.client.queue = []; a.boot().join(); await idle(); // the reload drops the SDK's queued work
  assert.equal(a.steps('p1')[0].completed, true);
  a.client.reconnect(); await a.bridge.pushAllLocal(); await idle();
  same(a, b);
  assert.deepEqual([a.plans.listPlans().length, ...a.steps('p1').map(s => s.completed)], [1, true, true]);
});

test('an edit saved while an upload is in flight is kept and uploaded', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
  a.plans.savePlan(plan('p1')); await idle();
  for (const title of ['one', 'two', 'three', 'a']) { a.edit('p1', p => renameStep(p, 'p1-s1', title, opts())); await tick(); }
  a.edit('p1', p => completeStep(p, 'p1-s2', opts()));
  await idle(); same(a, b);
  assert.deepEqual([b.steps('p1')[0].title, b.steps('p1')[1].completed], ['a', true]);
});

test('a refused or failing upload never touches local data, and is retried', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a');
  a.plans.savePlan(plan('p1')); const raw = a.map.get(learningPlanKeyForRoom(ROOM));
  server.deny = true; a.join(); await idle(); a.edit('p1', p => p); await idle();
  assert.equal(a.map.get(learningPlanKeyForRoom(ROOM)), raw); assert.equal(remotePlans(server), undefined);
  server.deny = false; await a.bridge.pushAllLocal(); await idle();
  assert.ok(remotePlans(server));
  const b = makeDevice(server, 'b').join(); await idle(); same(a, b);
});

test('a malformed or newer remote document is neither overwritten nor applied', async () => {
  for (const bad of ['{"v":2,"c":"plans","s":{}}', 'garbage', 7, '{"v":1,"c":"plans","s":{"k":{"p":{"a":0,"f":{"title":["",1,"x"],"createdAt":["no",1,"x"],"updatedAt":["no",1,"x"]}}}}}']) {
    const server = fakeServer(); server.data.set(`${ROOM}/learning/plans`, bad);
    const a = makeDevice(server, 'a'); a.plans.savePlan(plan('p1')); a.join(); await idle();
    a.edit('p1', p => renamePlan(p, 'Still works', opts())); await idle();
    assert.equal(a.plans.getPlan('p1').title, 'Still works');
    assert.equal(remotePlans(server), bad);
    assert.ok(a.warnings.length);
  }
});

test('storage full: a failed local write or checkpoint loses nothing and never turns into a delete', async () => {
  for (const failing of [learningPlanKeyForRoom(ROOM), learningSyncKeyForRoom(ROOM, 'plans')]) {
    const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
    a.plans.savePlan(plan('p1')); await idle();
    b.fail = key => key === failing;
    a.edit('p1', p => completeStep(p, 'p1-s1', opts())); a.plans.savePlan(plan('p2')); await idle();
    b.fail = null; b.boot().join(); await idle();
    same(a, b);
    assert.deepEqual(a.plans.listPlans().map(p => p.id), ['p1', 'p2']);
    assert.equal(a.steps('p1')[0].completed, true);
  }
});

test('a lost local slot is restored from the account, not uploaded as a mass delete', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
  a.plans.savePlan(plan('p1')); await idle();
  b.map.delete(learningPlanKeyForRoom(ROOM)); b.boot().join(); await idle();
  same(a, b); assert.equal(a.plans.listPlans().length, 1);
});

test('unreadable local plans are left exactly as they are and nothing is uploaded from them', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(); a.plans.savePlan(plan('p1')); await idle();
  const b = makeDevice(server, 'b'); b.map.set(learningPlanKeyForRoom(ROOM), '{broken'); const before = remotePlans(server);
  b.join(); await idle();
  assert.equal(b.map.get(learningPlanKeyForRoom(ROOM)), '{broken'); assert.equal(remotePlans(server), before);
});

test('account switch: a late callback and a queued upload of account A never reach account B', async () => {
  const server = fakeServer(), d = makeDevice(server, 'a').join(); d.plans.savePlan(plan('a1')); await idle();
  const lateA = d.client.listeners.find(l => l.at.endsWith('/plans')).cb;
  d.client.offline(); d.edit('a1', p => renamePlan(p, 'Offline', opts()));
  d.room = 'uid_bob'; d.bridge.detach(); d.join(); d.plans.savePlan(plan('b1'));
  lateA({ val: () => remotePlans(server) }); d.client.reconnect(); await idle();
  assert.deepEqual(d.plans.listPlans().map(p => p.id), ['b1']);
  assert.ok(!server.data.get('uid_bob/learning/plans').includes('a1'));
  assert.ok(!remotePlans(server).includes('b1')); assert.ok(!remotePlans(server).includes('Offline'));
  d.room = ROOM; d.bridge.detach(); d.join(); await idle();
  assert.ok(remotePlans(server).includes('Offline'), "A's offline edit uploads when A is back");
});

test('signed out, or in a legacy non-account room, nothing syncs and local rules are as before', async () => {
  for (const room of [null, 'USER-ABC123']) {
    const server = fakeServer(), a = makeDevice(server, 'a', { room }).join();
    if (room) { a.plans.savePlan(plan('p1')); await idle(); assert.equal(a.plans.listPlans().length, 1); } else assert.throws(() => a.plans.savePlan(plan('p1')), /No signed-in account/);
    await a.bridge.pushAllLocal();
    assert.equal(server.data.size, 0);
  }
});

test('a completion is one Life Ledger event on the device that made it; the synced copy and its echo record none', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
  a.plans.savePlan(plan('p1')); await idle();
  recordLearningPlanStepCompleted(a.edit('p1', p => completeStep(p, 'p1-s1', opts())), 'p1-s1', { store: a.ledger, sourceTimezone: 'America/Phoenix' });
  await idle(); await a.bridge.pushAllLocal(); await b.bridge.pushAllLocal(); a.boot().join(); b.boot().join(); await idle();
  assert.equal(b.steps('p1')[0].completed, true);
  assert.deepEqual([a.ledger.listEvents().length, a.ledger.listEvents()[0].revision, b.ledger.listEvents().length], [1, 1, 0]);
});

test('onRemoteChange fires only when another device changed something', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join(); await idle();
  a.plans.savePlan(plan('p1')); a.sops.update(s => linkSop(upsertSop(s, createSop('S', ['x'], { now: 5, randomId: (n => () => `i${n++}`)(0) })), 'pTask', 'i0', 6)); await idle();
  assert.deepEqual([a.changes, b.changes.sort()], [[], ['plans', 'sops']]);
});

test('sessions survive reload, account switching and stale-device replay after deletion', async () => {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
  a.sessions.saveSession({ id: 'session', planItemRef: 'gone', exercises: ['practice'] });
  await idle();
  assert.deepEqual(b.sessions.getSession('session'), a.sessions.getSession('session'));
  const stale = new Map(b.map);
  b.boot().join();
  assert.deepEqual(b.sessions.getSession('session').exercises, ['practice']);
  b.room = 'uid_bob';
  assert.deepEqual(b.sessions.listSessions(), []);
  b.room = null;
  assert.throws(() => b.sessions.saveSession({ id: 'no' }), /account/);
  a.sessions.removeSession('session');
  await idle();
  const c = makeDevice(server, 'c', { storage: stale }).join();
  await idle();
  assert.deepEqual(c.sessions.listSessions(), []);
  assert.deepEqual(a.sessions.listSessions(), []);
  assert.deepEqual(a.warnings, []);
});

test('invalid, duplicate or future session storage never becomes a partial save or deletion', () => {
  const d = makeDevice(fakeServer(), 'a');
  assert.equal(d.sessions.readStored(), null);
  d.sessions.saveSession({ id: 'one' });
  const key = 'ta3-learning-sessions-v1:' + ROOM;
  const current = d.map.get(key);
  assert.throws(() => d.sessions.replaceStored([{ id: 'two' }, { id: 'two' }]), /Duplicate/);
  assert.equal(d.map.get(key), current);
  for (const invalid of ['{', '{"schemaVersion":2,"sessions":[]}', '{"schemaVersion":1,"sessions":[{}]}']) {
    d.map.set(key, invalid);
    assert.throws(() => d.sessions.saveSession({ id: 'two' }));
    assert.equal(d.map.get(key), invalid);
  }
});

// ── TASK-102: a session's outcome is recorded once for the account ──
const lesson = id => ({ id, learningPlanId: 'p1', stepId: 'p1-s1', objectives: ['Explain'] });
const outcomeOf = text => ({ gaps: [text], recordedAt: 5, recordedBy: 'app' });
const shownGaps = d => d.sessions.getSession('l1').outcome?.gaps;
async function twoWithSession() {
  const server = fakeServer(), a = makeDevice(server, 'a').join(), b = makeDevice(server, 'b').join();
  await idle(); a.sessions.saveSession(lesson('l1')); await idle();
  return { server, a, b };
}

test('an outcome is recorded once: the second device is refused, whichever writer id is greater', async () => {
  for (const [first, second] of [['a', 'b'], ['b', 'a']]) {
    const world = await twoWithSession(), one = world[first], two = world[second];
    assert.deepEqual(await one.bridge.recordOutcome('l1', outcomeOf('first')), { status: 'recorded' });
    assert.deepEqual(await two.bridge.recordOutcome('l1', outcomeOf('second')), { status: 'exists' });
    await idle();
    assert.deepEqual([shownGaps(one), shownGaps(two)], [['first'], ['first']]);
    assert.deepEqual(await two.bridge.recordOutcome('l1', { ...outcomeOf('first'), recordedAt: 9 }), { status: 'recorded' }, 'the same facts are the same outcome');
    assert.equal(two.sessions.getSession('l1').outcome.recordedAt, 5, 'and nothing is written for them');
  }
});

test('two devices record at the same moment: one wins, and both devices show that one', async () => {
  const { a, b } = await twoWithSession();
  const statuses = (await Promise.all([a.bridge.recordOutcome('l1', outcomeOf('from a')), b.bridge.recordOutcome('l1', outcomeOf('from b'))])).map(result => result.status);
  await idle();
  assert.deepEqual([...statuses].sort(), ['exists', 'recorded']);
  assert.deepEqual([shownGaps(a), shownGaps(b)], Array(2).fill([statuses[0] === 'recorded' ? 'from a' : 'from b']));
});

test('recorded offline: nothing is shown as recorded until the account has it, and an outcome made meanwhile stays', async () => {
  const { a, b } = await twoWithSession();
  b.client.offline();
  const waiting = b.bridge.recordOutcome('l1', outcomeOf('offline')); await idle();
  assert.equal(shownGaps(b), undefined);
  a.sessions.saveSession({ ...a.sessions.getSession('l1'), progress: { phase: 'do', resumeAt: 3 } });
  await a.bridge.recordOutcome('l1', outcomeOf('online')); await idle();
  b.client.reconnect(); await idle();
  assert.deepEqual(await waiting, { status: 'exists' });
  assert.deepEqual([shownGaps(a), shownGaps(b)], [['online'], ['online']]);
  assert.equal(b.sessions.getSession('l1').progress.phase, 'do');
});

test('an outcome keeps the edits this device has not uploaded, and never revives a deleted session', async () => {
  const { a, b } = await twoWithSession();
  b.client.offline(); b.sessions.saveSession({ ...b.sessions.getSession('l1'), exercises: ['Mine'] });
  const waiting = b.bridge.recordOutcome('l1', outcomeOf('kept')); b.client.reconnect();
  assert.deepEqual(await waiting, { status: 'recorded' }); await idle();
  assert.deepEqual([a.sessions.getSession('l1').exercises, shownGaps(a)], [['Mine'], ['kept']]);
  a.sessions.saveSession(lesson('l2')); await idle(); a.sessions.removeSession('l2'); await idle();
  assert.deepEqual(await b.bridge.recordOutcome('l2', outcomeOf('late')), { status: 'missing' });
  assert.equal(a.sessions.getSession('l2'), null);
});

test('a refused write is an error, not a recorded outcome; without an account there is nothing to record into', async () => {
  const { server, a } = await twoWithSession();
  server.deny = true;
  await assert.rejects(a.bridge.recordOutcome('l1', outcomeOf('x')), /permission_denied/);
  assert.equal(shownGaps(a), undefined);
  a.bridge.detach();
  assert.deepEqual(await a.bridge.recordOutcome('l1', outcomeOf('x')), { status: 'unavailable' });
});

test('an account change while the outcome is on its way records nothing here', async () => {
  const { server, a } = await twoWithSession(), before = server.data.get(`${ROOM}/learning/sessions`);
  a.client.offline();
  const waiting = a.bridge.recordOutcome('l1', outcomeOf('x'));
  a.room = 'uid_bob'; a.bridge.attach(); a.client.reconnect(); await idle();
  assert.deepEqual(await waiting, { status: 'unavailable' });
  assert.deepEqual(a.sessions.listSessions(), []);
  assert.equal(server.data.get(`${ROOM}/learning/sessions`), before, 'nor in the account it was written for: it is sent from there again');
});
