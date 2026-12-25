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
  const answers = (url, request = {}) => { let answered = false; handlers.fetch({ clientId: request.client || 'c', resultingClientId: 'r', request: { url: new URL(url, scope).href, method: 'GET', mode: 'no-cors', destination: '', ...request }, respondWith: value => { answered = true; Promise.resolve(value).catch(() => {}); }, waitUntil: () => {} }); return answered; };
  return { handlers, deleted, answers };
}
const page = { mode: 'navigate' };

test('the worker answers the app page only; files, data and sign-in requests of a page from the network are left alone', () => {
  const w = worker();
  for (const url of ['./', './?view=today', './index.html']) assert.equal(w.answers(url, page), true, url);
  for (const url of ['./docs/', './browser-extension/popup.html', './style.css', '../other/']) assert.equal(w.answers(url, page), false, url);
  assert.equal(w.answers('./', { ...page, method: 'POST' }), false);
  const seen = worker(); assert.equal(seen.answers('./', { ...page }), true);
  assert.equal(seen.answers('./storage.js?v=1', { destination: 'script', client: 'r' }), false, 'a page this worker has seen come from the network');
  for (const url of ['./storage.js?v=1', './', 'https://x.firebaseio.com/rooms/uid_a.json', 'https://securetoken.googleapis.com/v1/token']) assert.equal(w.answers(url), false, url);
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
