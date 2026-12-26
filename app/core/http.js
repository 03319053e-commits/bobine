// Network access with timeouts, cancellation, polite per-host pacing and a small
// memory cache, so going back to a page you just left is instant.
import { sleep } from './util.js';

export class HttpError extends Error {
  constructor(status, url) { super(`HTTP ${status}`); this.name = 'HttpError'; this.status = status; this.url = url; }
}
export const isAbort = (e) => !!e && e.name === 'AbortError';
export const isRateLimit = (e) => e instanceof HttpError && e.status === 429;

/** Observers (the crawl monitor) learn which hosts are being contacted. */
export const net = { onRequest: null };

// Hosts that publish a request rate. Everything else only has a concurrency cap.
const PACE = { 'musicbrainz.org': 1100 };
const lanes = new Map();
function pace(host, signal) {
  const gap = PACE[host];
  if (!gap) return null;
  const prev = lanes.get(host) || Promise.resolve();
  const turn = prev.then(() => sleep(gap));
  lanes.set(host, turn.catch(() => {}));
  return prev.then(() => { if (signal?.aborted) throw signal.reason; });
}

const cache = new Map();
const CACHE_MAX = 160;
const CACHE_TTL = 6 * 60e3;

/** Reads a long answer piece by piece, so that whoever waits can be told how far it is: tell(bytes, of). */
async function pieces(res, tell) {
  const r = res.body.getReader(); const all = []; let n = 0; const of = Number(res.headers.get('content-length')) || 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; all.push(value); n += value.length; tell(n, of); }
  return JSON.parse(await new Blob(all).text());
}

async function once(url, { signal, timeout = 12000, headers, as = 'json', init, tell } = {}) {
  const host = new URL(url).host;
  await pace(host, signal);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('Timed out', 'TimeoutError')), timeout);
  const onAbort = () => ctrl.abort(signal.reason);
  if (signal?.aborted) ctrl.abort(signal.reason);
  else signal?.addEventListener('abort', onAbort, { once: true });
  net.onRequest?.(host);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers, credentials: 'omit', referrerPolicy: 'no-referrer', ...init });
    if (!res.ok) throw new HttpError(res.status, url);
    if (as !== 'json') return as === 'bytes' ? new Uint8Array(await res.arrayBuffer()) : await res.text();
    const j = tell && res.body ? await pieces(res, tell) : await res.json();
    // MediaWiki reports trouble with a cheerful 200.
    const code = url.includes('/w/api.php') && j?.error?.code;
    if (code) throw new HttpError(/ratelimit/.test(code) ? 429 : /busy|maxlag|readonly/.test(code) ? 503 : 500, url);
    return j;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function get(url, opts = {}) {
  const { patient = false, retries = patient ? 3 : 0, fresh = false } = opts; // patient: told to wait, it waits and asks again
  const key = (opts.as || 'json') + url;
  if (!fresh) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.value;
  }
  for (let i = 0; ; i++) {
    try {
      const value = await once(url, opts);
      if (!opts.noStore) {
        cache.set(key, { at: Date.now(), value });
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      }
      return value;
    } catch (e) {
      const transient = e instanceof HttpError ? e.status === 503 || e.status === 502 || (patient && e.status === 429) : e.name === 'TypeError';
      if (i >= retries || !transient || opts.signal?.aborted) throw e;
      await sleep(900 * (i + 1), opts.signal);
    }
  }
}

export const getJSON = (url, opts) => get(url, { ...opts, as: 'json' });
export const getText = (url, opts) => get(url, { ...opts, as: 'text' });
export const getBytes = (url, opts) => get(url, { ...opts, as: 'bytes' });

/** Run jobs with at most `n` in flight, keeping order. */
export async function pool(jobs, n, run) {
  const out = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (i < jobs.length) {
      const k = i++;
      try { out[k] = await run(jobs[k], k); } catch (e) { if (isAbort(e)) throw e; out[k] = undefined; }
    }
  }));
  return out;
}
