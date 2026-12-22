// Peer-to-peer playback for torrents that have no web seed. WebTorrent is loaded
// only when needed; the service worker (sw.js) turns its pieces into a normal,
// seekable stream. A browser can only reach WebRTC peers, so a torrent shared
// solely from classic desktop clients won't connect. The UI says so.
import { torrentTracks } from '../core/torrents.js';

const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev', 'wss://tracker.btorrent.xyz'];
let client = null;
const files = new Map(); // hash → original .torrent bytes, when the user gave us the file

async function getClient() {
  if (client) return client;
  if (!('serviceWorker' in navigator) || !window.RTCPeerConnection) throw new Error('unsupported');
  const [{ default: WebTorrent }, reg] = await Promise.all([import('../../vendor/webtorrent.min.js'), navigator.serviceWorker.ready]);
  client = new WebTorrent();
  client.on('error', (e) => console.warn('torrent', e.message));
  client.createServer({ controller: reg });
  return client;
}
export const keepTorrentFile = (hash, bytes) => files.set(hash, bytes);

function withMeta(id, { signal, timeout = 45000, onStatus } = {}) {
  return getClient().then((c) => new Promise((res, rej) => {
    const hash = typeof id === 'string' ? /btih:([a-z0-9]+)/i.exec(id)?.[1]?.toLowerCase() : null;
    const have = c.torrents.find((t) => t.infoHash === hash);
    const t = have || c.add(id, { announce: TRACKERS });
    const fail = (e) => { clearTimeout(timer); clearInterval(tick); if (!have) t.destroy(); rej(e); };
    const timer = setTimeout(() => fail(new Error('nopeers')), timeout);
    const tick = setInterval(() => onStatus?.({ peers: t.numPeers }), 700);
    const ok = () => { clearTimeout(timer); clearInterval(tick); res(t); };
    signal?.addEventListener('abort', () => fail(signal.reason), { once: true });
    t.on('error', fail);
    if (t.ready) ok(); else t.on('ready', ok);
  }));
}

/** Ask the swarm what a magnet link contains. */
export async function openMagnet(uri, opt) {
  const t = await withMeta(uri, opt);
  t.files.forEach((f) => f.deselect?.());
  const shape = { name: t.name, multi: t.files.length > 1, hash: t.infoHash, trackers: [], seeds: [], files: t.files.map((f) => ({ path: f.path.split('/').slice(t.files.length > 1 ? 1 : 0), length: f.length })) };
  return { album: { kind: 'album', key: `album:torrent:${t.infoHash}`, src: 'torrent', id: t.infoHash, title: t.name, artist: '', art: null, origin: 'Torrent', count: 0, link: null }, tracks: torrentTracks(shape, { magnet: uri }), magnet: uri };
}

/** variant.torrent → a URL an <audio> element can play. */
export async function torrentUrl({ hash, index, magnet }, opt) {
  const t = await withMeta(files.get(hash) || magnet, opt);
  const f = t.files[index];
  if (!f) throw new Error('File missing from torrent');
  t.files.forEach((x) => { if (x !== f) x.deselect?.(); });
  f.select?.();
  return new URL(f.streamURL, location.href).href;
}
export const torrentStatus = (hash) => { const t = client?.torrents.find((x) => x.infoHash === hash); return t ? { peers: t.numPeers, down: t.downloadSpeed, progress: t.progress } : null; };
