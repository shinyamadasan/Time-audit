// workers/chronasense-conversational-bridge/src/reachability.js
//
// TASK-089 (DECISIONS #67): the Worker's own check that a learning material's link answers. The result (`reachable`,
// `checkedAt`) goes to the Action API with learning_session_prepare; a caller has no parameter for it.
//
// The URL comes from a model, so it is untrusted, and so is every redirect it leads to. Each hop must pass the same rules
// (`refusal`) before a request is made. A request carries a fixed User-Agent and nothing else of ours: no cookie, token,
// user data or referrer. Only the status and, for a redirect, the Location are used; a body is never read or repeated.
// Nothing is cached: every call checks again (`cache: 'no-store'` also bypasses Cloudflare's own cache).
//
// A NAME that resolves to a private address cannot be seen here, because a Worker has no resolver of its own. What stops it
// is Cloudflare: a deployed Worker's `fetch` to a name that resolves to a private, loopback, link-local or broadcast address
// is answered with 530, which is "not reachable" here. That protection always applies:
// https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections
// The flag `global_fetch_strictly_public` (wrangler.jsonc) controls same-zone routing, not address blocking.

/** The most one call may do: 5 links x 4 hops x (HEAD + GET) = 40 requests, under the 50 a request may make on every plan. */
export const PROBE_LIMITS = Object.freeze({ links: 5, redirects: 3, linkTimeoutMs: 5000, totalTimeoutMs: 8000, rangeBytes: 1024 });
export const PROBE_USER_AGENT = 'Mozilla/5.0 (compatible; LinkCheck/1.0)';

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
/** "This method is not for you": the page may still answer a GET. Any other status is the answer. */
const HEAD_REFUSED = new Set([403, 405, 501]);
/** Names that are never public. A name without a dot is refused as well. */
const PRIVATE_SUFFIXES = ['localhost', 'local', 'localdomain', 'internal', 'intranet', 'private', 'corp', 'home', 'lan', 'arpa', 'test', 'invalid', 'onion',
  // Public DNS names whose only purpose is to resolve to an address written in the name, or to 127.0.0.1.
  'nip.io', 'sslip.io', 'xip.io', 'localtest.me', 'lvh.me', 'vcap.me', 'lacolhost.com', 'traefik.me',
  // Cloud metadata services under a public-looking name (Google Cloud, Tencent Cloud). The others are `.internal` or an IP address.
  'metadata.goog', 'metadata.tencentyun.com'];

/** Why this address is not requested at all, or null. `url` is parsed, so every spelling of an IPv4 address (hex, octal, one
 *  number, short forms, other digits) is already dotted decimal, and the host is lower case. */
function refusal(url, blockedHosts) {
  if (url.protocol !== 'https:') return 'not_https';
  if (url.username || url.password) return 'credentials_in_url';
  if (url.port) return 'port_not_allowed';
  const host = url.hostname.replace(/\.+$/, '');
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return 'ip_address';
  if (!host.includes('.') || PRIVATE_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`)) || blockedHosts.includes(host)) return 'private_host';
  return null;
}

const parse = (value, base) => { try { return new URL(value, base); } catch { return null; } };

/** One link, followed to its final answer. @returns {Promise<string|null>} why it is not reachable, or null when it is */
async function follow(start, { fetchImpl, signal, blockedHosts }) {
  let url = start;
  for (let redirects = 0; ; redirects++) {
    let response;
    for (const method of ['HEAD', 'GET']) {
      response = await fetchImpl(url.href, { method, redirect: 'manual', cache: 'no-store', signal,
        headers: { 'User-Agent': PROBE_USER_AGENT, ...(method === 'GET' ? { Range: `bytes=0-${PROBE_LIMITS.rangeBytes - 1}` } : {}) } });
      // The status is all that is needed, however large the body is.
      response.body?.cancel().catch(() => {});
      if (!HEAD_REFUSED.has(response.status)) break;
    }
    const location = REDIRECTS.has(response.status) ? response.headers.get('Location') : null;
    if (!location) return response.status >= 200 && response.status < 400 ? null : `http_${response.status}`;
    if (redirects === PROBE_LIMITS.redirects) return 'too_many_redirects';
    url = parse(location, url);
    if (!url || refusal(url, blockedHosts)) return 'redirect_refused';
  }
}

/** Runs `task(signal)` until it settles, its time is up or `parent` aborts; a task that ignores the signal is left behind. */
async function within(ms, parent, task) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, ms);
  if (parent?.aborted) abort(); else parent?.addEventListener('abort', abort, { once: true });
  try {
    return await Promise.race([task(controller.signal), new Promise((_resolve, reject) => {
      const stop = () => reject(new Error('timeout'));
      if (controller.signal.aborted) stop(); else controller.signal.addEventListener('abort', stop, { once: true });
    })]);
  } catch { return controller.signal.aborted ? 'timeout' : 'network_error'; } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
  }
}

/** Checks the links of a session's materials.
 *  @param {{title:string, url?:string}[]} materials as the caller sent them
 *  @returns {Promise<{materials:object[], report:{index:number, checked:boolean, reachable:boolean, reason:string|null, checkedAt:string|null}[]}>}
 *    the materials with `reachable` on each and `checkedAt` on every link that was requested, and one line of report each */
export async function checkMaterials(materials, { fetchImpl = fetch, now = Date.now, blockedHosts = [], linkTimeoutMs = PROBE_LIMITS.linkTimeoutMs, totalTimeoutMs = PROBE_LIMITS.totalTimeoutMs } = {}) {
  const report = materials.map(({ url }, index) => {
    const parsed = url === undefined ? null : parse(url);
    return { index, url: parsed, checked: false, reachable: false, reason: url === undefined ? 'no_url' : parsed ? refusal(parsed, blockedHosts) : 'invalid_url', checkedAt: null };
  });
  const links = report.filter(entry => entry.reason === null);
  for (const entry of links.slice(PROBE_LIMITS.links)) entry.reason = 'link_limit';
  const total = new AbortController();
  const timer = setTimeout(() => total.abort(), totalTimeoutMs);
  try {
    await Promise.all(links.slice(0, PROBE_LIMITS.links).map(async entry => {
      entry.reason = await within(linkTimeoutMs, total.signal, signal => follow(entry.url, { fetchImpl, signal, blockedHosts }));
      Object.assign(entry, { checked: true, reachable: entry.reason === null, checkedAt: new Date(now()).toISOString() });
    }));
  } finally { clearTimeout(timer); }
  return { materials: materials.map((material, index) => ({ ...material, reachable: report[index].reachable, ...(report[index].checked ? { checkedAt: report[index].checkedAt } : {}) })),
    report: report.map(({ url: _url, ...entry }) => entry) };
}
