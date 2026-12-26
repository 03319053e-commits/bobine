/* Bobine service worker. Two small jobs:
   1. Feed torrent pieces to the <audio> element as a normal seekable stream.
   2. Keep a copy of the app itself, so it opens without a connection.
   App files are always checked against the server first, so an update shows up on
   the next visit instead of waiting for a cache to expire. */
const CACHE = 'bobine-app-20';
const SCOPE = self.registration.scope;

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(stock().catch(() => {})); });

/** Put the app on the shelf after the very first visit. Its files are found by following
    the references from the start page, so there is no list to keep up to date. The large
    lists and the vendored libraries are left for when they are needed. */
async function stock() {
  const cache = await caches.open(CACHE);
  const seen = new Set();
  const LATER = /\/(data\/(?:index|radio|airwaves)\.json|vendor\/|docs\/|sw\.js)|og\.png$/;
  const REF = /(?:from|import)\s*\(?\s*'(\.[^']+)'|new (?:URL|Worker)\(\s*(?:new URL\()?'([^']+)'|(?:href|src)="([^":#]+)"|url\(\s*["']?([^"')]+)/g;
  const take = async (url) => {
    if (seen.has(url) || !url.startsWith(SCOPE) || LATER.test(url)) return;
    seen.add(url);
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return;
    const text = /\.(js|css)$/.test(url) || url === SCOPE ? await res.clone().text() : '';
    await cache.put(url, res);
    const css = url.endsWith('.css'); // in a script, url(…) is a function
    await Promise.all([...text.matchAll(REF)].map((m) => m[1] || m[2] || m[3] || (css && m[4])).filter((r) => r && !/^(data|https?|blob|mailto):/.test(r)).map((r) => take(new URL(r, url).href.replace(/[?#].*$/, ''))));
  };
  await take(SCOPE);
}
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('bobine-app') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const { url, method } = e.request;
  if (!url.startsWith(SCOPE)) return;
  if (url.startsWith(SCOPE + 'webtorrent/')) { e.respondWith(torrent(e.request)); return; }
  if (method === 'GET' && !e.request.headers.has('range')) e.respondWith(shell(e.request));
});

async function shell(request) {
  const cache = await caches.open(CACHE);
  const plain = request.url.replace(/[?#].*$/, '');
  const home = plain === SCOPE || plain === `${SCOPE}index.html`;
  const key = home ? SCOPE : plain;
  try {
    const res = await fetch(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' }));
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key) || (request.mode === 'navigate' ? await cache.match(SCOPE) : null);
    if (hit) return hit;
    throw err;
  }
}

// ---- torrents: the protocol WebTorrent's browser server speaks ------------------

let cancelled = false;
async function torrent(request) {
  const { url, method, headers, destination } = request;
  if (url.startsWith(SCOPE + 'webtorrent/keepalive/')) return new Response();
  if (url.startsWith(SCOPE + 'webtorrent/cancel/')) return new Response(new ReadableStream({ cancel() { cancelled = true; } }));
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const [data, port] = await new Promise((resolve) => {
    for (const w of windows) {
      const ch = new MessageChannel();
      ch.port1.onmessage = ({ data: d }) => resolve([d, ch.port1]);
      w.postMessage({ url, method, headers: Object.fromEntries(headers.entries()), scope: SCOPE, destination, type: 'webtorrent' }, [ch.port2]);
    }
  });
  let timer = null;
  const end = () => { port.postMessage(false); clearTimeout(timer); port.onmessage = null; };
  if (data.body !== 'STREAM') { end(); return new Response(data.body, data); }
  return new Response(new ReadableStream({
    pull(ctrl) {
      return new Promise((res) => {
        port.onmessage = ({ data: d }) => { if (d) ctrl.enqueue(d); else { end(); ctrl.close(); } res(); };
        if (!cancelled) { clearTimeout(timer); if (destination !== 'document') timer = setTimeout(() => { end(); res(); }, 5000); }
        port.postMessage(true);
      });
    },
    cancel() { end(); },
  }), data);
}
