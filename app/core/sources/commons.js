// Wikimedia Commons: freely licensed and public-domain recordings and films. The
// original upload plus the transcodes Commons makes of it.
import { getJSON } from '../http.js';
import { stripHtml } from '../text.js';

const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'Api-User-Agent': 'Bobine/2.0 (https://github.com/03319053e-commits/bobine)' };
const params = (extra) => new URLSearchParams({
  action: 'query', format: 'json', formatversion: '2', origin: '*', prop: 'imageinfo|videoinfo',
  iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName|ObjectName|DateTimeOriginal',
  viprop: 'derivatives', iiurlwidth: '320', ...extra,
});

function originalInfo(mime, name) {
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();
  if (/flac/.test(mime) || ext === 'flac') return { codec: 'FLAC', lossless: true, mime: 'audio/flac' };
  if (/wav/.test(mime) || ext === 'wav') return { codec: 'WAV', lossless: true, mime: 'audio/wav' };
  if (/mpeg/.test(mime) || ext === 'mp3') return { codec: 'MP3', mime: 'audio/mpeg' };
  if (ext === 'opus') return { codec: 'OPUS', mime: 'audio/ogg; codecs="opus"' };
  if (/webm/.test(mime) || ext === 'webm') return { codec: 'WEBM', mime: 'audio/webm' };
  if (/ogg/.test(mime) || ext === 'ogg' || ext === 'oga') return { codec: 'OGG', mime: 'audio/ogg' };
  return null;
}
function cleanUrl(u) {
  try {
    const url = new URL(u);
    for (const k of [...url.searchParams.keys()]) if (k.startsWith('utm_')) url.searchParams.delete(k);
    return url.toString();
  } catch { return u; }
}
const meta = (p, ii) => {
  const em = ii.extmetadata || {};
  const name = p.title.replace(/^File:/, '');
  const who = stripHtml(em.Artist?.value);
  return {
    id: name,
    title: (stripHtml(em.ObjectName?.value) || name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')).slice(0, 160),
    artist: who.length > 90 ? who.slice(0, 88) + '…' : who,
    link: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
    license: stripHtml(em.LicenseShortName?.value) || null,
    date: /\d{4}/.exec(stripHtml(em.DateTimeOriginal?.value) || '')?.[0] || null,
    origin: 'Wikimedia Commons', dl: true,
  };
};

function mapAudio(p) {
  const ii = p.imageinfo?.[0];
  if (!ii?.url) return null;
  const m = meta(p, ii);
  const orig = originalInfo(ii.mime || '', m.id);
  const duration = Number(ii.duration) || null;
  if (!orig || !duration || duration < 30) return null;
  const origKbps = ii.size ? Math.round((ii.size * 8) / duration / 1000) : null;
  const variants = [{ id: 'original', codec: orig.codec, lossless: !!orig.lossless, kbps: origKbps, est: true, url: cleanUrl(ii.url), mime: orig.mime, cors: true, size: ii.size }];
  for (const d of p.videoinfo?.[0]?.derivatives || []) {
    if (!d.src || !(d.bandwidth > 0)) continue;
    const isMp3 = /audio\/mpeg/.test(d.type);
    if (!isMp3 && !/audio\/ogg/.test(d.type)) continue;
    const kbps = Math.round(d.bandwidth / 1000);
    variants.push({ id: d.transcodekey || (isMp3 ? 'mp3' : 'ogg'), codec: isMp3 ? 'MP3' : 'OGG', kbps, derived: true, est: true,
      q: !orig.lossless && origKbps ? Math.min(kbps, origKbps) : kbps, url: d.src, mime: isMp3 ? 'audio/mpeg' : 'audio/ogg; codecs="vorbis"', cors: true });
  }
  return { kind: 'track', key: `commons:${m.id}`, src: 'commons', ...m, album: null, duration, art: null, variants };
}

function mapVideo(p) {
  const ii = p.imageinfo?.[0];
  const duration = Number(ii?.duration) || null;
  if (!ii?.url || !duration || duration < 40) return null;
  const m = meta(p, ii);
  const films = (p.videoinfo?.[0]?.derivatives || []).filter((d) => d.src && /video\//.test(d.type) && d.height)
    .sort((a, b) => a.height - b.height);
  const variants = films.slice(0, 2).map((d) => ({ id: d.transcodekey || `${d.height}p`, codec: /webm/.test(d.type) ? 'WEBM' : 'MP4', kbps: null, height: d.height,
    url: d.src, mime: d.type.split(';')[0], cors: true, film: true }));
  variants.push({ id: 'original', codec: 'WEBM', kbps: null, url: cleanUrl(ii.url), mime: ii.mime, cors: true, film: true, height: ii.height });
  return { kind: 'video', key: `commons-video:${m.id}`, src: 'commonsvideo', ...m, duration, art: ii.thumburl || null, variants,
    picture: (films.find((d) => d.height >= 360) || films[films.length - 1])?.src || cleanUrl(ii.url) };
}

async function run(extra, map, opt) {
  const j = await getJSON(`${API}?${params(extra)}`, { headers: HEADERS, retries: 1, ...opt });
  const pages = (j.query?.pages || []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return { list: pages.map(map).filter(Boolean), more: !!j.continue };
}

export default {
  id: 'commons', name: 'Wikimedia Commons', range: 0, types: ['tracks'],
  async search(q, { signal, page = 0 } = {}) {
    const { list, more } = await run({ generator: 'search', gsrnamespace: '6', gsrlimit: '40', gsroffset: String(page * 40),
      gsrsearch: `filetype:audio ${q} -filemime:audio/midi` }, mapAudio, { signal });
    return { tracks: list, more };
  },
  async resolve(stub) {
    const { list } = await run({ titles: `File:${stub.id}` }, mapAudio, { timeout: 10000 });
    if (!list[0]) throw new Error('File not found');
    return { ...list[0], stub: false };
  },
};

export const commonsVideo = {
  id: 'commonsvideo', name: 'Commons films', range: 2, types: ['videos'],
  async search(q, { signal, page = 0 } = {}) {
    const { list, more } = await run({ generator: 'search', gsrnamespace: '6', gsrlimit: '24', gsroffset: String(page * 24),
      gsrsearch: `filetype:video ${q} (music OR concert OR song OR performance OR live)` }, mapVideo, { signal });
    return { videos: list, more };
  },
  async resolve(stub) {
    const { list } = await run({ titles: `File:${stub.id}` }, mapVideo, { timeout: 10000 });
    if (!list[0]) throw new Error('File not found');
    return { ...list[0], stub: false };
  },
};
