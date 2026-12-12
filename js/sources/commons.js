// Wikimedia Commons: freely licensed and public-domain recordings. The original
// upload (often FLAC/WAV or Ogg) plus server-side MP3/Ogg transcodes.
import { fetchJSON, stripHtml } from '../util.js';

const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'Api-User-Agent': 'Bobine/1.0 (https://github.com/03319053e-commits/bobine)' };

function params(extra) {
  return new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    prop: 'imageinfo|videoinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName|ObjectName',
    viprop: 'derivatives',
    ...extra,
  });
}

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

function map(p) {
  const ii = p.imageinfo?.[0];
  if (!ii || !ii.url) return null;
  const name = p.title.replace(/^File:/, '');
  const orig = originalInfo(ii.mime || '', name);
  if (!orig) return null;
  const duration = Number(ii.duration) || null;
  if (!duration || duration < 30) return null;
  const em = ii.extmetadata || {};
  const objectName = stripHtml(em.ObjectName?.value);
  const artist = stripHtml(em.Artist?.value);
  const origKbps = ii.size ? Math.round((ii.size * 8) / duration / 1000) : null;
  const variants = [{
    id: 'original',
    codec: orig.codec,
    lossless: !!orig.lossless,
    kbps: origKbps,
    est: true,
    url: cleanUrl(ii.url),
    mime: orig.mime,
    cors: true,
    size: ii.size,
  }];
  for (const d of p.videoinfo?.[0]?.derivatives || []) {
    if (!d.src || !(d.bandwidth > 0)) continue;
    const isMp3 = /audio\/mpeg/.test(d.type);
    const isOgg = /audio\/ogg/.test(d.type);
    if (!isMp3 && !isOgg) continue;
    const kbps = Math.round(d.bandwidth / 1000);
    variants.push({
      id: d.transcodekey || (isMp3 ? 'mp3' : 'ogg'),
      codec: isMp3 ? 'MP3' : 'OGG',
      kbps,
      q: !orig.lossless && origKbps ? Math.min(kbps, origKbps) : kbps,
      derived: true,
      est: true,
      url: d.src,
      mime: isMp3 ? 'audio/mpeg' : 'audio/ogg; codecs="vorbis"',
      cors: true,
    });
  }
  return {
    key: `commons:${name}`,
    src: 'commons',
    id: name,
    title: (objectName || name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')).slice(0, 160),
    artist: artist.length > 90 ? artist.slice(0, 88) + '…' : artist,
    album: null,
    duration,
    art: null,
    link: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
    license: stripHtml(em.LicenseShortName?.value) || null,
    origin: 'Wikimedia Commons',
    variants,
  };
}

export async function search(q, { signal } = {}) {
  const p = params({
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `filetype:audio ${q} -filemime:audio/midi`,
    gsrlimit: '30',
  });
  const j = await fetchJSON(`${API}?${p}`, { signal, headers: HEADERS });
  const pages = (j.query?.pages || []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return pages.map(map).filter(Boolean);
}

export async function resolve(stub) {
  const p = params({ titles: `File:${stub.id}` });
  const j = await fetchJSON(`${API}?${p}`, { headers: HEADERS, timeout: 10000 });
  const hit = (j.query?.pages || []).map(map).find(Boolean);
  if (!hit) throw new Error('File not found');
  return { ...hit, stub: false };
}
