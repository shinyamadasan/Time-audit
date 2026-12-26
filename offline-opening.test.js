// TASK-121: sw.js outside a browser: where it must stay out of the way (Android app, switched off, anything but the app page), and the off switch.
// The behaviour in a real browser is tests/offline-opening.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const source = read('sw.js'), html = read('index.html');
const SWITCH = 'const OFFLINE_OPENING = true;';

function worker({ origin = 'https://app.example', off = false, names = [] } = {}) {
  const handlers = {}, deleted = [], scope = `${origin}/app/`;
  vm.runInContext(off ? source.replace(SWITCH, SWITCH.replace('true', 'false')) : source, vm.createContext({ URL, console, setTimeout: (...a) => setTimeout(...a).unref(), clearTimeout, fetch: () => new Promise(() => {}),
    self: { location: new URL(`${scope}sw.js`), registration: { scope }, addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting: () => {} },
    clients: { claim: async () => {} }, caches: { keys: async () => names, delete: async name => { deleted.push(name); }, match: async () => undefined, open: async () => { throw Error('nothing may be opened'); } } }));
  const answers = (url, request = {}) => { let answered = false; handlers.fetch({ clientId: 'c', resultingClientId: 'r', request: { url: new URL(url, scope).href, method: 'GET', mode: 'no-cors', ...request }, respondWith: value => { answered = true; Promise.resolve(value).catch(() => {}); }, waitUntil: () => {} }); return answered; };
  return { handlers, deleted, answers };
}
const page = { mode: 'navigate' };

test('the worker answers the app page only; files, data and sign-in requests of a page from the network are left alone', () => {
  const w = worker();
  for (const url of ['./', './?view=today', './index.html']) assert.equal(w.answers(url, page), true, url);
  for (const url of ['./docs/', './browser-extension/popup.html', './style.css', '../other/']) assert.equal(w.answers(url, page), false, url);
  assert.equal(w.answers('./', { ...page, method: 'POST' }), false);
  for (const url of ['./storage.js?v=1', './', 'https://x.firebaseio.com/rooms/uid_a.json', 'https://securetoken.googleapis.com/v1/token']) assert.equal(w.answers(url), false, url);
});

test('while a page from the set still has to get files, the worker has work (so no new sw.js replaces it); the last file, with time to arrive, or the time limit ends that', async () => {
  const scope = 'https://app.example/app/', own = ['a.js?v=1', 'b.js', 'c.css'].map(file => scope + file), other = 'https://cdn.example/sdk.js', timers = [], handlers = {}, waits = [];
  const cache = { match: async url => (url === scope ? 'the page' : url), put: async () => {} };
  vm.runInContext(source, vm.createContext({ URL, console, Response: { error: () => 'error' }, setTimeout: (done, ms) => timers.push({ done, ms }), clearTimeout: () => {}, fetch: () => Promise.reject(Error('no network')), clients: {},
    self: { location: new URL(`${scope}sw.js`), registration: { scope }, addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting: () => {} },
    caches: { keys: async () => ['chrona-app-files-1'], open: async () => cache, match: async () => ({ json: async () => ({ seq: 1, urls: [...own, other] }) }) } }));
  const open = async id => { let answer; waits.length = 0; handlers.fetch({ request: { url: scope, method: 'GET', mode: 'navigate' }, resultingClientId: id, respondWith: value => { answer = value; }, waitUntil: promise => waits.push(promise) }); assert.equal(await answer, 'the page');
    const state = { over: false }; Promise.all(waits).then(() => { state.over = true; }); return state; };
  const ask = async (id, url) => { let answer; handlers.fetch({ request: { url, method: 'GET', mode: 'no-cors' }, clientId: id, respondWith: value => { answer = value; } }); const got = await answer; await new Promise(setImmediate); return got; };
  const first = await open('one'), firstLimit = timers.filter(timer => timer.ms === 60000); assert.equal(firstLimit.length, 1);
  for (const url of [own[0], own[0], own[1], other]) assert.equal(await ask('one', url), url);
  assert.equal(first.over, false); // one own file is missing
  const second = await open('two'); assert.equal(await ask('one', own[2]), own[2]);
  assert.equal(first.over, false); // the last file is asked for, but may not have arrived: a new worker now would cut it off
  timers.filter(timer => timer.ms === 5000).at(-1).done(); await new Promise(setImmediate);
  assert.deepEqual([first.over, second.over], [true, false]); // each page for itself
  assert.equal(await ask('one', own[0]), own[0]); // asked again: still from the set
  timers.filter(timer => timer.ms === 60000).at(-1).done(); await new Promise(setImmediate); assert.equal(second.over, true);
});

test('inside the Android app (https://localhost) the worker answers no page and stores nothing', () => {
  assert.equal(JSON.parse(read('capacitor.config.json')).server.androidScheme, 'https');
  const w = worker({ origin: 'https://localhost' });
  assert.equal(w.answers('./', page), false);
  w.handlers.message({ data: { action: 'store-app-files', html: '<html >', urls: [], openedAt: 1 }, source: { id: 'c' }, waitUntil: () => assert.fail('nothing is stored') });
  assert.match(html, /if \(fromSet \|\| isNative \|\|/); // the page does not ask for it there either
});

test('the off switch is one constant: no page is answered, nothing is stored, and every set is deleted, but no sound', async () => {
  assert.equal(source.split(SWITCH).length, 2);
  const names = ['chrona-app-files-1', 'chrona-app-files-2', 'chrona-audio-v1', 'another-app'];
  const w = worker({ off: true, names }), done = [];
  assert.equal(w.answers('./', page), false);
  w.handlers.message({ data: { action: 'store-app-files', html: '<html >', urls: [], openedAt: 1 }, source: { id: 'c' }, waitUntil: () => assert.fail('nothing is stored') });
  w.handlers.activate({ waitUntil: promise => done.push(promise) }); await Promise.all(done);
  assert.deepEqual(w.deleted, ['chrona-app-files-1', 'chrona-app-files-2']);
  const on = worker({ names }), waits = []; on.handlers.activate({ waitUntil: promise => waits.push(promise) }); await Promise.all(waits);
  assert.deepEqual(on.deleted, []); // switched on, an update of sw.js keeps the set
});

test('the font sheet is named exactly as the browser asks for it, and does not block the page', () => {
  const [tag, href] = /<link href="(https:\/\/fonts\.googleapis\.com\/[^"]+)"[^>]*>/.exec(html);
  assert.equal(new URL(href).href, href);
  assert.match(tag, /media="print" onload="this\.media='all'"/);
});
