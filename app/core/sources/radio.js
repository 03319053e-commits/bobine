// Radio Browser: a community directory of internet radio. Only HTTPS streams that
// passed the directory's last check are kept.
import { getJSON, isAbort } from '../http.js';
import { httpsOnly } from '../util.js';
import { turnsAway } from '../stations.js';

const HOSTS = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://all.api.radio-browser.info'];
let preferred = 0;
export const directory = (path, o) => api(path, o);
async function api(path, { signal } = {}) {
  let last;
  for (let i = 0; i < HOSTS.length; i++) {
    const k = (preferred + i) % HOSTS.length;
    try { const j = await getJSON(HOSTS[k] + path, { signal, timeout: 9000 }); preferred = k; return j; } catch (e) { if (isAbort(e)) throw e; last = e; }
  }
  throw last;
}

function codecOf(c) {
  const s = String(c || '').toUpperCase();
  if (s.startsWith('AAC')) return 'AAC';
  if (s.includes('MP3') || s === 'MPEG') return 'MP3';
  if (s.includes('OPUS')) return 'OPUS';
  if (s.includes('FLAC')) return 'FLAC';
  if (s.includes('OGG') || s.includes('VORBIS')) return 'OGG';
  return null;
}
const MIME = { AAC: 'audio/aac', MP3: 'audio/mpeg', OGG: 'audio/ogg', OPUS: 'audio/ogg; codecs="opus"', FLAC: 'audio/ogg; codecs="flac"' };

export function radioVariants(url, codec, kbps, hls = /\.m3u8(\?|$)/i.test(url || '')) {
  const u = httpsOnly(url);
  if (!u) return [];
  const c = codecOf(codec);
  return [{ id: 'live', codec: c || 'STREAM', kbps: kbps || null, lossless: c === 'FLAC', url: u, mime: hls || !c ? '' : MIME[c], cors: false, ...(hls ? { hls: true } : {}), live: true }];
}

function map(s) {
  const variants = radioVariants(s.url_resolved || s.url, s.codec, s.bitrate, !!s.hls);
  if (!variants.length) return null;
  const tags = String(s.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
  return {
    kind: 'station', key: `radio:${s.stationuuid}`, src: 'radio', id: s.stationuuid,
    title: (s.name || '').replace(/\s+/g, ' ').trim() || 'Radio',
    artist: [s.country || s.countrycode, ...tags.slice(0, 3)].filter(Boolean).join(', '),
    tags, cc: s.countrycode || null, album: null, duration: null, live: true,
    art: httpsOnly(s.favicon), link: s.homepage || null, license: null, origin: 'Radio Browser',
    plays: s.clickcount || 0, variants,
  };
}
const usable = (s) => s && s.lastcheckok === 1 && /^https:\/\//.test(s.url_resolved || '') && !turnsAway(s.url_resolved);
const COMMON = 'hidebroken=true&is_https=true&order=clickcount&reverse=true';

function collect(lists, max) {
  const seen = new Set();
  const out = [];
  for (const s of lists.flat()) {
    if (!usable(s)) continue;
    const k = s.url_resolved.replace(/[?#].*$/, '');
    if (seen.has(s.stationuuid) || seen.has(k)) continue;
    seen.add(s.stationuuid); seen.add(k);
    const m = map(s);
    if (m) out.push(m);
  }
  return out.sort((a, b) => b.plays - a.plays).slice(0, max);
}

export default {
  id: 'radio', name: 'Radio Browser', range: 0, types: ['stations'],
  async search(q, { signal, page = 0 } = {}) {
    const enc = encodeURIComponent(q);
    const off = `limit=60&offset=${page * 60}`;
    const res = await Promise.allSettled([
      api(`/json/stations/search?name=${enc}&${off}&${COMMON}`, { signal }),
      api(`/json/stations/search?tag=${enc}&${off}&${COMMON}`, { signal }),
    ]);
    if (res.every((r) => r.status === 'rejected')) throw res[0].reason;
    const lists = res.map((r) => (r.status === 'fulfilled' ? r.value : []));
    return { stations: collect(lists, 80), more: lists.some((l) => l.length >= 60) };
  },
  async byTag(tag, { signal } = {}) {
    const q = tag ? `tag=${encodeURIComponent(tag)}&tagExact=true&` : '';
    return collect([await api(`/json/stations/search?${q}limit=80&${COMMON}`, { signal })], 48);
  },
  /** Tell the directory a station was played; that is how its ranking works. */
  countClick(id) { if (id) fetch(`${HOSTS[preferred]}/json/url/${encodeURIComponent(id)}`, { credentials: 'omit' }).catch(() => {}); },
  async resolve(stub) {
    const [url, codec, kbps] = stub.extra || [];
    return { ...stub, kind: 'station', live: true, duration: null, origin: 'Radio Browser', variants: radioVariants(url, codec, kbps), stub: false };
  },
};
