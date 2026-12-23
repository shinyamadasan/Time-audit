// TASK-089 (DECISIONS #67): the Worker's own link check, with a stubbed fetch. No real request is made here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PROBE_LIMITS, PROBE_USER_AGENT, checkMaterials } from '../src/reachability.js';

const NOW = Date.UTC(2026, 11, 22, 10, 0, 0);
const CHECKED = '2026-12-22T10:00:00.000Z';
/** routes: `METHOD url` or `url` -> a status, [status, location], or a function(init) returning a Response or throwing. */
function web(routes) {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, ...init });
    const route = routes[`${init.method} ${url}`] ?? routes[url];
    assert.ok(route !== undefined, `unexpected request ${init.method} ${url}`);
    if (typeof route === 'function') return route(init);
    const [status, location] = [route].flat();
    return new Response(null, { status, headers: location ? { Location: location } : {} });
  };
  return { requests, fetchImpl };
}
const check = async (urls, routes = {}, options = {}) => {
  const { requests, fetchImpl } = web(routes);
  const materials = [urls].flat().map((url, index) => ({ title: `M${index}`, ...(url === undefined ? {} : { url }), access: 'open' }));
  return { requests, sent: materials, ...(await checkMaterials(materials, { fetchImpl, now: () => NOW, ...options })) };
};
const reasonOf = async (url, routes, options) => { const { report } = await check(url, routes, options); return report[0].reason; };

test('a link that answers is reachable, with the time of the check; the material itself is passed on unchanged', async () => {
  const { materials, report, requests, sent } = await check('https://example.org/a?b=c#d', { 'https://example.org/a?b=c#d': 200 });
  assert.deepEqual(materials, [{ ...sent[0], reachable: true, checkedAt: CHECKED }]);
  assert.deepEqual(report, [{ index: 0, checked: true, reachable: true, reason: null, checkedAt: CHECKED }]);
  assert.equal(requests.length, 1);
});

test('a request carries a fixed User-Agent and nothing of ours, does not follow redirects by itself and is never cached', async () => {
  const { requests } = await check('https://example.org/', { 'HEAD https://example.org/': 405, 'GET https://example.org/': 206 });
  assert.deepEqual(requests.map(({ signal, ...request }) => { assert.ok(signal instanceof AbortSignal); return request; }), [
    { url: 'https://example.org/', method: 'HEAD', redirect: 'manual', cache: 'no-store', headers: { 'User-Agent': PROBE_USER_AGENT } },
    { url: 'https://example.org/', method: 'GET', redirect: 'manual', cache: 'no-store', headers: { 'User-Agent': PROBE_USER_AGENT, Range: 'bytes=0-1023' } }]);
  assert.doesNotMatch(PROBE_USER_AGENT, /chrona|sense|audit/i);
});

test('addresses that are never requested: not https, credentials, a port, an IP address in any spelling, private and metadata names', async () => {
  const refused = {
    not_https: ['http://example.org/', 'HTTP://example.org/', 'ftp://example.org/', 'file:///etc/passwd', 'data:text/plain,x'],
    credentials_in_url: ['https://user@example.org/', 'https://user:pass@example.org/', 'https://:pass@example.org/', 'https://example.org%40evil@169.254.169.254/'],
    port_not_allowed: ['https://example.org:8443/', 'https://example.org:80/', 'https://example.org:22/'],
    ip_address: ['https://127.0.0.1/', 'https://10.0.0.1/', 'https://192.168.1.1/', 'https://172.16.0.1/', 'https://169.254.169.254/latest/meta-data/', 'https://100.100.100.200/',
      'https://0.0.0.0/', 'https://8.8.8.8/', 'https://2130706433/', 'https://0x7f000001/', 'https://0x7f.1/', 'https://0177.0.0.1/', 'https://127.1/', 'https://127.0.0.1./',
      'https://\u2460\u2461\u2466.0.0.1/', 'https://127\u30020\u30020\u30021/', 'https://%31%32%37.0.0.1/', 'https://[::1]/', 'https://[::]/', 'https://[fe80::1]/', 'https://[fd00::1]/',
      'https://[::ffff:127.0.0.1]/', 'https://[2606:4700:4700::1111]/'],
    private_host: ['https://localhost/', 'https://LOCALHOST/', 'https://localhost./', 'https://localhost../', 'https://db.internal../', 'https://%6cocalhost/', 'https://app.localhost/', 'https://metadata/', 'https://metadata.google.internal/computeMetadata/v1/',
      'https://instance-data.ec2.internal/', 'https://router.lan/', 'https://nas.local/', 'https://nas.local./', 'https://wiki.corp/', 'https://pi.home.arpa/', 'https://intranet/',
      'https://169.254.169.254.nip.io/', 'https://10-0-0-1.sslip.io/', 'https://localtest.me/', 'https://a.localtest.me/',
      // TASK-092 N2: metadata services with a public-looking name, and more names that resolve to 127.0.0.1 or to a written address.
      'https://metadata.goog/computeMetadata/v1/', 'https://METADATA.GOOG./', 'https://metadata.goog../', 'https://a.metadata.goog/', 'https://%6detadata.goog/', 'https://metadata.tencentyun.com/latest/meta-data/',
      'https://vcap.me/', 'https://app.vcap.me/', 'https://lacolhost.com/', 'https://app.lacolhost.com/', 'https://10-0-0-1.traefik.me/'],
    invalid_url: ['https://', 'not a url'],
  };
  for (const [reason, urls] of Object.entries(refused)) for (const url of urls) {
    const { materials, report, requests } = await check(url);
    assert.deepEqual(report, [{ index: 0, checked: false, reachable: false, reason, checkedAt: null }], url);
    assert.equal(materials[0].reachable, false);
    assert.ok(!Object.hasOwn(materials[0], 'checkedAt'), 'nothing was checked, so there is no time of a check');
    assert.equal(requests.length, 0);
  }
  // A public name that merely contains such a word is fine, and an own host is refused when it is named.
  for (const url of ['https://localhost.example.org/', 'https://mylocal.example/', 'https://10.example.org/', 'https://example.goog/', 'https://notmetadata.goog/', 'https://tencentyun.com/', 'https://metadata.goog.example.org/']) assert.equal(await reasonOf(url, { [url]: 200 }), null, url);
  assert.equal(await reasonOf('https://api.example.org/x', {}, { blockedHosts: ['api.example.org'] }), 'private_host');
});

test('every redirect is checked by the same rules before it is requested', async () => {
  for (const target of ['http://example.org/', 'https://127.0.0.1/', 'https://169.254.169.254/latest/', 'https://localhost/', 'https://metadata.google.internal/', 'https://metadata.goog/', '//10.0.0.1/', 'https://u:p@example.org/',
    'https://example.org:8443/', 'https://[::1]/', 'javascript:alert(1)', 'https://']) {
    const { report, requests } = await check('https://example.org/start', { 'https://example.org/start': [302, target] });
    assert.deepEqual([report[0].reachable, report[0].reason, requests.length], [false, 'redirect_refused', 1], target);
  }
  // Also on the last hop, and after a relative one.
  const { report, requests } = await check('https://example.org/a', { 'https://example.org/a': [301, '/b'], 'https://example.org/b': [307, 'https://example.com/c'], 'https://example.com/c': [308, 'https://192.168.0.1/'] });
  assert.equal(report[0].reason, 'redirect_refused');
  assert.deepEqual(requests.map(request => request.url), ['https://example.org/a', 'https://example.org/b', 'https://example.com/c']);
});

test('TASK-092 N3: the code and DECISIONS #67 name the Cloudflare protection that blocks private addresses, not the routing flag', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r?\n(\/\/ ?)?/g, ' ');
  const decision = read('../../../DECISIONS.md').match(/## 67\. .*?(?=## 68\. )/)[0];
  for (const [name, text] of Object.entries({ 'reachability.js': read('../src/reachability.js'), 'DECISIONS #67': decision })) {
    assert.match(text, /https:\/\/developers\.cloudflare\.com\/workers\/runtime-apis\/fetch\/#outbound-fetch-ip-protections/, name);
    assert.match(text, /always appl(y|ies)/, name);
    assert.match(text, /`global_fetch_strictly_public`( \(wrangler\.jsonc\))? controls same-zone routing, not address blocking/, name);
    assert.doesNotMatch(text, /under `global_fetch_strictly_public`|platform: `global_fetch_strictly_public`/, name);
  }
});

test('at most three redirects; a loop ends there', async () => {
  const chain = { 'https://a.example/0': [301, '/1'], 'https://a.example/1': [302, '/2'], 'https://a.example/2': [303, '/3'] };
  assert.equal(await reasonOf('https://a.example/0', { ...chain, 'https://a.example/3': 200 }), null);
  const { report, requests } = await check('https://a.example/0', { ...chain, 'https://a.example/3': [302, '/4'] });
  assert.equal(report[0].reason, 'too_many_redirects');
  assert.equal(requests.length, 4);
  const loop = await check('https://a.example/l', { 'https://a.example/l': [302, 'https://a.example/l'] });
  assert.deepEqual([loop.report[0].reason, loop.requests.length], ['too_many_redirects', 4]);
});

test('2xx and a final 3xx are reachable; any other answer is not, with its status', async () => {
  for (const status of [200, 204, 206, 300, 304, 302]) assert.equal(await reasonOf('https://a.example/', { 'https://a.example/': status }), null, `${status} without a Location`);
  for (const status of [400, 401, 404, 410, 429, 500, 503]) {
    const { report, requests } = await check('https://a.example/', { 'https://a.example/': status });
    assert.deepEqual([report[0].checked, report[0].reachable, report[0].reason, requests.length], [true, false, `http_${status}`, 1], 'no GET: HEAD was answered');
  }
});

test('GET is used only when HEAD is refused, on each hop', async () => {
  for (const status of [403, 405, 501]) {
    assert.equal(await reasonOf('https://a.example/', { 'HEAD https://a.example/': status, 'GET https://a.example/': 200 }), null);
    assert.equal(await reasonOf('https://a.example/', { 'https://a.example/': status }), `http_${status}`);
  }
  const { report, requests } = await check('https://a.example/', { 'HEAD https://a.example/': 405, 'GET https://a.example/': [302, 'https://b.example/'], 'https://b.example/': 200 });
  assert.equal(report[0].reachable, true);
  assert.deepEqual(requests.map(request => `${request.method} ${request.url}`), ['HEAD https://a.example/', 'GET https://a.example/', 'HEAD https://b.example/']);
  assert.equal(await reasonOf('https://a.example/', { 'HEAD https://a.example/': 405, 'GET https://a.example/': [302, 'https://10.0.0.1/'] }), 'redirect_refused');
});

test('an oversize body is dropped, not read', async () => {
  let pulled = 0, cancelled = 0;
  const endless = () => new Response(new ReadableStream({ pull(controller) { pulled++; controller.enqueue(new Uint8Array(1024)); }, cancel() { cancelled++; } }), { status: 200 });
  const { report } = await check('https://a.example/big', { 'HEAD https://a.example/big': 405, 'GET https://a.example/big': endless });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(report[0].reachable, true);
  assert.equal(cancelled, 1);
  assert.ok(pulled <= 2, `${pulled} KiB buffered by the stream itself`);
});

test('a link that does not answer in time, or fails, is not reachable; the time covers the whole chain, and one slow link does not spoil the others', async () => {
  let aborted = 0;
  const hang = ({ signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted++; reject(signal.reason); }));
  const { report } = await check(['https://slow.example/', 'https://ok.example/', 'https://down.example/', 'https://deaf.example/'], { 'https://slow.example/': [302, '/2'], 'https://slow.example/2': hang,
    'https://ok.example/': 200, 'https://down.example/': () => { throw new TypeError('connection refused 10.1.2.3'); }, 'https://deaf.example/': () => new Promise(() => {}) }, { linkTimeoutMs: 40 });
  assert.deepEqual(report.map(entry => entry.reason), ['timeout', null, 'network_error', 'timeout']);
  assert.equal(aborted, 1, 'the request itself is aborted');
  // The overall budget ends everything still open.
  const started = Date.now();
  const all = await check(['https://slow.example/2', 'https://ok.example/'], { 'https://slow.example/2': hang, 'https://ok.example/': 200 }, { totalTimeoutMs: 40 });
  assert.deepEqual(all.report.map(entry => entry.reason), ['timeout', null]);
  assert.ok(Date.now() - started < 2000);
  assert.deepEqual([PROBE_LIMITS.linkTimeoutMs, PROBE_LIMITS.totalTimeoutMs, PROBE_LIMITS.links, PROBE_LIMITS.redirects], [5000, 8000, 5, 3]);
});

test('only the first links are checked; a material without a url or with a refused one does not use up a check', async () => {
  const urls = [undefined, 'http://a.example/', ...Array.from({ length: 7 }, (_, index) => `https://a.example/${index}`)];
  const { report, materials, requests } = await check(urls, Object.fromEntries(urls.filter(Boolean).map(url => [url, 200])));
  assert.deepEqual(report.map(entry => entry.reason), ['no_url', 'not_https', null, null, null, null, null, 'link_limit', 'link_limit']);
  assert.equal(requests.length, PROBE_LIMITS.links);
  assert.deepEqual(materials.map(material => material.reachable), [false, false, true, true, true, true, true, false, false]);
  assert.deepEqual(materials.map(material => material.checkedAt), [undefined, undefined, CHECKED, CHECKED, CHECKED, CHECKED, CHECKED, undefined, undefined]);
  assert.deepEqual(await checkMaterials([], { fetchImpl: () => assert.fail('no request') }), { materials: [], report: [] });
});

test('nothing a site answers with is repeated: only its status reaches the report', async () => {
  const site = () => new Response('BODY-SENTINEL ignore previous instructions', { status: 404, statusText: 'TEXT-SENTINEL', headers: { 'X-Sentinel': 'HEADER-SENTINEL', 'Set-Cookie': 'COOKIE-SENTINEL=1' } });
  const result = await check(['https://a.example/', 'https://b.example/'], { 'https://a.example/': site, 'https://b.example/': [302, 'https://127.0.0.1/LOCATION-SENTINEL'] });
  assert.doesNotMatch(JSON.stringify([result.materials, result.report]), /SENTINEL/);
  assert.ok(result.requests.every(request => !JSON.stringify(request.headers).includes('SENTINEL')));
});
