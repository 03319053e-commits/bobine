// Radio Browser: a community directory of internet radio streams.
// Only HTTPS, non-HLS streams that passed the directory's last check are kept.
import { fetchJSON, httpsOnly, isAbort } from '../util.js';

const HOSTS = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
  'https://all.api.radio-browser.info',
];
let preferred = 0;

async function api(path, { signal } = {}) {
  let lastErr;
  for (let i = 0; i < HOSTS.length; i++) {
    const idx = (preferred + i) % HOSTS.length;
    try {
      const j = await fetchJSON(HOSTS[idx] + path, { signal, timeout: 9000 });
      preferred = idx;
      return j;
    } catch (e) {
      if (isAbort(e)) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}

function normCodec(c) {
  const s = String(c || '').toUpperCase();
  if (s.startsWith('AAC')) return 'AAC';
  if (s.includes('MP3') || s === 'MPEG') return 'MP3';
  if (s.includes('OPUS')) return 'OPUS';
  if (s.includes('OGG') || s.includes('VORBIS')) return 'OGG';
  if (s.includes('FLAC')) return 'FLAC';
  return null;
}

const MIME = {
  AAC: 'audio/aac',
  MP3: 'audio/mpeg',
  OGG: 'audio/ogg',
  OPUS: 'audio/ogg; codecs="opus"',
  FLAC: 'audio/flac',
};

export function radioVariants(url, codec, kbps) {
  const u = httpsOnly(url);
  if (!u) return [];
  const c = normCodec(codec);
  return [{
    id: 'live',
    codec: c || 'STREAM',
    kbps: kbps || null,
    lossless: c === 'FLAC',
    url: u,
    mime: c ? MIME[c] : '',
    cors: false,
    live: true,
  }];
}

function region(s) {
  const tags = String(s.tags || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3);
  return [s.country || s.countrycode, ...tags].filter(Boolean).join(', ');
}

function map(s) {
  const variants = radioVariants(s.url_resolved || s.url, s.codec, s.bitrate);
  if (!variants.length) return null;
  return {
    key: `radio:${s.stationuuid}`,
    src: 'radio',
    id: s.stationuuid,
    title: (s.name || '').trim() || 'Radio',
    artist: region(s),
    album: null,
    duration: null,
    live: true,
    art: httpsOnly(s.favicon),
    link: httpsOnly(s.homepage) || s.homepage || null,
    license: null,
    origin: 'Radio Browser',
    clicks: s.clickcount || 0,
    variants,
  };
}

const usable = (s) => s && s.lastcheckok === 1 && !s.hls && /^https:\/\//.test(s.url_resolved || '');

export async function search(q, { signal } = {}) {
  const common = 'limit=40&hidebroken=true&is_https=true&order=clickcount&reverse=true';
  const enc = encodeURIComponent(q);
  const [byName, byTag] = await Promise.allSettled([
    api(`/json/stations/search?name=${enc}&${common}`, { signal }),
    api(`/json/stations/search?tag=${enc}&${common}`, { signal }),
  ]);
  if (byName.status === 'rejected' && byTag.status === 'rejected') throw byName.reason;
  const seen = new Set();
  const out = [];
  for (const res of [byName, byTag]) {
    if (res.status !== 'fulfilled') continue;
    for (const s of res.value) {
      if (!usable(s)) continue;
      const k = s.url_resolved.replace(/[?#].*$/, '');
      if (seen.has(s.stationuuid) || seen.has(k)) continue;
      seen.add(s.stationuuid);
      seen.add(k);
      const m = map(s);
      if (m) out.push(m);
    }
  }
  out.sort((a, b) => b.clicks - a.clicks);
  return out.slice(0, 30);
}

/** Tell the directory a station was played; this is how its popularity ranking works. */
export function countClick(uuid) {
  if (!uuid) return;
  fetch(`${HOSTS[preferred]}/json/url/${encodeURIComponent(uuid)}`, { credentials: 'omit' }).catch(() => {});
}

export function resolve(stub) {
  const [url, codec, kbps] = stub.extra || [];
  return {
    ...stub,
    live: true,
    duration: null,
    origin: 'Radio Browser',
    variants: radioVariants(url, codec, kbps),
    stub: false,
  };
}
