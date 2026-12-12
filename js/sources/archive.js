// Internet Archive: the Live Music Archive (etree), netlabels, and items the
// uploader marked Creative Commons or public domain. Items are albums/shows;
// their files come in several formats (FLAC, 24-bit FLAC, VBR MP3, Ogg...).
import { fetchJSON, parseLength, asText, naturalCompare } from '../util.js';

const ADV = 'https://archive.org/advancedsearch.php';
const META = 'https://archive.org/metadata/';
const EXCLUDE = 'librivoxaudio OR audio_bookspoetry OR oldtimeradio OR podcasts OR radioprograms OR ' +
  'audio_religion OR audio_tech OR audio_news OR sermons OR audio_foreign';

const AUDIO_FORMATS = {
  'Flac': { codec: 'FLAC', lossless: true, bits: 16, mime: 'audio/flac' },
  '24bit Flac': { codec: 'FLAC', lossless: true, bits: 24, mime: 'audio/flac' },
  'WAVE': { codec: 'WAV', lossless: true, mime: 'audio/wav' },
  'AIFF': { codec: 'AIFF', lossless: true, mime: 'audio/aiff' },
  'Apple Lossless Audio': { codec: 'ALAC', lossless: true, mime: 'audio/mp4; codecs="alac"' },
  'VBR MP3': { codec: 'MP3', vbr: true, mime: 'audio/mpeg' },
  'MP3': { codec: 'MP3', mime: 'audio/mpeg' },
  'Ogg Vorbis': { codec: 'OGG', mime: 'audio/ogg; codecs="vorbis"' },
  'Opus': { codec: 'OPUS', mime: 'audio/ogg; codecs="opus"' },
};

function formatInfo(fmt) {
  if (!fmt) return null;
  if (AUDIO_FORMATS[fmt]) return AUDIO_FORMATS[fmt];
  const m = /^(\d+)Kbps MP3$/.exec(fmt);
  if (m) return { codec: 'MP3', kbps: +m[1], mime: 'audio/mpeg' };
  return null;
}

const LOSSLESS_FORMATS = ['Flac', '24bit Flac', 'WAVE'];
const PLAYABLE_FORMATS = (f) => formatInfo(f) && !/ZIP$/.test(f);

export function licenseLabel(url, collections = []) {
  if (url) {
    const u = String(url).toLowerCase();
    if (u.includes('publicdomain/zero')) return 'CC0';
    if (u.includes('publicdomain')) return 'Public domain';
    const m = /licenses\/([a-z-]+)\/?([\d.]+)?/.exec(u);
    if (m) return `CC ${m[1].toUpperCase()}${m[2] ? ' ' + m[2] : ''}`;
  }
  if (collections.includes('etree')) return 'Live Music Archive';
  return null;
}

function escapeQuery(q) {
  return q.replace(/[+\-&|!(){}\[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function search(q, { signal } = {}) {
  const safe = escapeQuery(q);
  if (!safe) return [];
  const query = `(title:(${safe}) OR creator:(${safe}) OR subject:(${safe})) AND mediatype:(audio OR etree) ` +
    `AND (collection:(etree OR netlabels) OR licenseurl:(*creativecommons* OR *publicdomain*)) ` +
    `AND -collection:(${EXCLUDE})`;
  const p = new URLSearchParams();
  p.set('q', query);
  for (const f of ['identifier', 'title', 'creator', 'date', 'downloads', 'format', 'mediatype', 'licenseurl', 'collection']) p.append('fl[]', f);
  p.append('sort[]', 'downloads desc');
  p.set('rows', '30');
  p.set('output', 'json');
  const j = await fetchJSON(`${ADV}?${p}`, { signal });
  return (j.response?.docs || [])
    .filter((d) => (d.format || []).some(PLAYABLE_FORMATS))
    .map(mapAlbum);
}

function mapAlbum(d) {
  const formats = [...new Set((d.format || []).filter(PLAYABLE_FORMATS))];
  const collections = d.collection || [];
  return {
    kind: 'album',
    key: `archive:${d.identifier}`,
    src: 'archive',
    id: d.identifier,
    title: asText(d.title) || d.identifier,
    artist: asText(d.creator),
    date: d.date ? String(d.date).slice(0, 10) : null,
    formats,
    lossless: formats.some((f) => LOSSLESS_FORMATS.includes(f)),
    live: d.mediatype === 'etree',
    art: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    link: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
    license: licenseLabel(d.licenseurl, collections),
    origin: 'Internet Archive',
  };
}

function fileUrl(id, name) {
  return `https://archive.org/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;
}

function cleanTitle(title, fileName) {
  let s = (title || '').trim();
  if (!s) {
    s = fileName.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ');
    s = s.replace(/^\d{1,3}\s*[-.]\s*/, '');
  }
  // "Artist - Album - 16 Variatio 15" → "Variatio 15"
  const m = /^.+\s-\s\d{1,3}\.?\s+(.+)$/.exec(s);
  if (m && m[1].length > 2) s = m[1];
  return s;
}

const metaCache = new Map();

function loadMeta(id) {
  if (!metaCache.has(id)) {
    const p = fetchJSON(META + encodeURIComponent(id), { timeout: 20000 }).catch((e) => {
      metaCache.delete(id);
      throw e;
    });
    metaCache.set(id, p);
  }
  return metaCache.get(id);
}

/** Turn an item's file list into tracks, each with every available format. */
export async function expand(albumOrId) {
  const id = typeof albumOrId === 'string' ? albumOrId : albumOrId.id;
  const meta = await loadMeta(id);
  const md = meta.metadata || {};
  const files = meta.files || [];
  const byName = new Map(files.map((f) => [f.name, f]));
  const rootOf = (f) => {
    let cur = f;
    for (let i = 0; i < 6 && cur.source !== 'original' && cur.original && byName.has(cur.original); i++) {
      cur = byName.get(cur.original);
    }
    return cur;
  };

  const groups = new Map();
  for (const f of files) {
    const info = formatInfo(f.format);
    if (!info) continue;
    const root = rootOf(f);
    if (!groups.has(root.name)) groups.set(root.name, { root, items: [] });
    groups.get(root.name).items.push({ f, info });
  }

  const albumTitle = asText(md.title) || id;
  const albumArtist = asText(md.creator);
  const collections = [].concat(md.collection || []);
  const license = licenseLabel(md.licenseurl, collections);
  const art = `https://archive.org/services/img/${encodeURIComponent(id)}`;
  const link = `https://archive.org/details/${encodeURIComponent(id)}`;

  const tracks = [];
  for (const { root, items } of groups.values()) {
    const all = items.map((x) => x.f);
    const named = all.find((f) => f.source === 'original' && f.title) || all.find((f) => f.title) || root;
    const lenSrc = all.find((f) => parseLength(f.length)) || root;
    const duration = parseLength(lenSrc.length);
    const seen = new Set();
    const variants = [];
    for (const { f, info } of items) {
      const len = parseLength(f.length) || duration;
      const size = Number(f.size) || 0;
      const kbps = info.kbps || (f.bitrate ? Number(f.bitrate) : (size && len ? Math.round((size * 8) / len / 1000) : null));
      const vid = f.format.replace(/\s+/g, '-').toLowerCase();
      if (seen.has(vid)) continue;
      seen.add(vid);
      variants.push({
        id: vid,
        codec: info.codec,
        kbps,
        est: !info.kbps && !f.bitrate,
        vbr: !!info.vbr,
        lossless: !!info.lossless,
        bits: info.bits || null,
        rate: null,
        url: fileUrl(id, f.name),
        mime: info.mime,
        cors: true,
        size,
        file: f.name,
      });
    }
    if (!variants.length) continue;
    // Derivatives of a lossy original can't beat it; cap their effective quality.
    const rootV = variants.find((v) => v.file === root.name);
    for (const v of variants) {
      if (rootV && v !== rootV) {
        v.derived = true;
        if (!rootV.lossless && rootV.kbps && !v.lossless && v.kbps) v.q = Math.min(v.kbps, rootV.kbps);
      }
      delete v.file;
    }
    tracks.push({
      key: `archive:${id}/${root.name}`,
      src: 'archive',
      id,
      file: root.name,
      title: cleanTitle(named.title, root.name),
      artist: asText(named.creator) || albumArtist,
      album: albumTitle,
      duration,
      trackNo: parseInt(named.track, 10) || null,
      art,
      link,
      license,
      origin: 'Internet Archive',
      variants,
    });
  }
  tracks.sort((a, b) => {
    if (a.trackNo && b.trackNo && a.trackNo !== b.trackNo) return a.trackNo - b.trackNo;
    return naturalCompare(a.file, b.file);
  });
  return tracks.slice(0, 300);
}

export async function resolve(stub) {
  const tracks = await expand(stub.id);
  const hit = tracks.find((t) => t.file === stub.file) ||
    tracks.find((t) => t.title === stub.title);
  if (!hit) throw new Error('Track not found in item');
  return { ...hit, stub: false };
}
