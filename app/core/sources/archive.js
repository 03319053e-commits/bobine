// Internet Archive. Four corners of it are open music: the Live Music Archive
// (concerts shared with the bands' blessing), netlabels, items their uploader put
// under Creative Commons or in the public domain, and 78s old enough to be out of
// copyright. An item is an album or show; its files come in several formats.
import { getJSON } from '../http.js';
import { asText, naturalCompare, parseLength } from '../util.js';
import { norm, stripHtml, matchScore } from '../text.js';
import { artist, albumKey, licenseFromUrl } from '../model.js';
import { pickOne } from '../openly.js';
import { knownArtists, trustItem, isRip, namesKnown, titledKnown } from '../trust.js';

const ADV = 'https://archive.org/advancedsearch.php';
const META = 'https://archive.org/metadata/';
const DOWN = 'https://archive.org/download/';
const SPOKEN = 'librivoxaudio OR audio_bookspoetry OR oldtimeradio OR podcasts OR radioprograms OR ' +
  'audio_religion OR audio_tech OR audio_news OR sermons OR audio_foreign';
const FREE = '(licenseurl:(*creativecommons* OR *publicdomain*) AND -collection:(hifidelity OR the-vinyl-box OR folksoundomy OR roiocollection OR cratediggers))';
const believe = async (docs) => { const known = await knownArtists(); return docs.filter((d) => trustItem(d, known, lastFreeYear())); };

/** US sound recordings leave copyright 100 years after the year of publication. */
export const lastFreeYear = (now = new Date()) => now.getFullYear() - 101;
const old78 = () => `(collection:78rpm AND date:[1890-01-01 TO ${lastFreeYear()}-12-31])`;

const FORMATS = {
  Flac: { codec: 'FLAC', lossless: true, bits: 16, mime: 'audio/flac' },
  '24bit Flac': { codec: 'FLAC', lossless: true, bits: 24, mime: 'audio/flac' },
  WAVE: { codec: 'WAV', lossless: true, mime: 'audio/wav' },
  AIFF: { codec: 'AIFF', lossless: true, mime: 'audio/aiff' },
  'Apple Lossless Audio': { codec: 'ALAC', lossless: true, mime: 'audio/mp4; codecs="alac"' },
  'VBR MP3': { codec: 'MP3', vbr: true, mime: 'audio/mpeg' },
  MP3: { codec: 'MP3', mime: 'audio/mpeg' },
  'Ogg Vorbis': { codec: 'OGG', mime: 'audio/ogg; codecs="vorbis"' },
  Opus: { codec: 'OPUS', mime: 'audio/ogg; codecs="opus"' },
};
function formatInfo(fmt) {
  if (!fmt) return null;
  if (FORMATS[fmt]) return FORMATS[fmt];
  const m = /^(\d+)Kbps MP3$/.exec(fmt);
  return m ? { codec: 'MP3', kbps: +m[1], mime: 'audio/mpeg' } : null;
}
const LOSSLESS = ['Flac', '24bit Flac', 'WAVE'];

const enc = encodeURIComponent;
const fileUrl = (id, name) => `${DOWN}${enc(id)}/${name.split('/').map(enc).join('/')}`;
export const thumb = (id) => `https://archive.org/services/img/${enc(id)}`;
const escapeQuery = (q) => q.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim();

const FIELDS = ['identifier', 'title', 'creator', 'date', 'downloads', 'format', 'mediatype', 'licenseurl', 'collection', 'venue', 'coverage'];
async function query(q, { rows = 30, page = 1, sort = 'downloads desc', fields = FIELDS, signal, timeout } = {}) {
  const p = new URLSearchParams({ q });
  for (const f of fields) p.append('fl[]', f);
  if (sort) p.append('sort[]', sort);
  p.set('rows', rows); p.set('page', page); p.set('output', 'json');
  const j = await getJSON(`${ADV}?${p}`, { signal, timeout });
  if (!j.response) throw new Error('Archive search failed');
  return { docs: j.response.docs || [], total: j.response.numFound || 0 };
}

const SHARED = new Set(['etree', 'stream_only', 'audio', 'netlabels', 'audio_music', 'opensource_audio', 'community', 'georgeblood', '78rpm']);
const bandOf = (cols) => [].concat(cols || []).find((c) => !SHARED.has(c) && !/^fav-|^deemphasize|_archive$|^78rpm_/.test(c)) || null;

function refFor(d) {
  const etree = d.mediatype === 'etree' || [].concat(d.collection || []).includes('etree');
  if (etree) { const c = bandOf(d.collection); if (c) return { src: 'archive', id: `c:${c}` }; }
  const who = [].concat(d.creator || [])[0];
  return who ? { src: 'archive', id: `n:${who}` } : null;
}

export function mapItem(d) {
  const formats = [...new Set([].concat(d.format || []).filter((f) => formatInfo(f)))];
  const cols = [].concat(d.collection || []);
  const show = d.mediatype === 'etree';
  const old = cols.includes('78rpm');
  const place = asText(d.venue);
  return {
    kind: 'album', key: albumKey('archive', d.identifier), src: 'archive', id: d.identifier,
    title: show && place ? place : (asText(d.title) || d.identifier),
    fullTitle: asText(d.title) || d.identifier,
    artist: [].concat(d.creator || []).slice(0, 2).join(', '),
    artistRef: refFor(d),
    date: d.date ? String(d.date).slice(0, 10) : null,
    place: place || null, city: asText(d.coverage) || null,
    formats, lossless: formats.some((f) => LOSSLESS.includes(f)), hires: formats.includes('24bit Flac'),
    sub: show ? 'show' : old ? '78' : 'release',
    art: thumb(d.identifier),
    link: `https://archive.org/details/${enc(d.identifier)}`,
    license: licenseFromUrl(d.licenseurl) || (old ? 'Public domain' : show ? 'Live Music Archive' : null),
    origin: 'Internet Archive', plays: d.downloads || 0,
  };
}
const audible = (d) => [].concat(d.format || []).some((f) => formatInfo(f));

function cleanTitle(title, fileName) {
  let s = asText(title).trim();
  if (!s) {
    s = fileName.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ').replace(/^\d{1,3}\s*[-.]\s*/, '');
  }
  const m = /^.+\s-\s\d{1,3}\.?\s+(.+)$/.exec(s); // "Artist - Album - 16 Variatio 15"
  return m && m[1].length > 2 ? m[1] : s;
}

/** "Schoeps mk4 > Nagra IV-S @ 7.5ips > DAT > CDR" → its steps. */
export function lineageOf(md) {
  let best = null;
  for (const key of ['lineage', 'source', 'notes', 'description']) {
    const text = stripHtml(asText(md[key]), { lines: true });
    for (const line of text.split(/\n+|;\s*(?=[A-Z])/)) {
      const parts = line.split(/\s*(?:-{0,2}>|→|»)\s*/).map((x) => x.replace(/^(source|lineage|transfer|recording info|mics?)\s*[:=-]+\s*/i, '').trim()).filter(Boolean);
      if (parts.length < 2 || parts.length > 16 || parts.some((p) => p.length > 130)) continue;
      const gear = parts.filter((p) => /nagra|sony|dat\b|cass|reel|schoeps|akg|neumann|sbd|soundboard|flac|wav|shn|eac|preamp|apogee|sound ?forge|adat|minidisc|mk\d|km\d|tascam|zoom|ips|audacity|cd|master|dbx|dolby|pcm/i.test(p)).length;
      const score = parts.length + gear * 3 + (key === 'lineage' ? 3 : key === 'source' ? 2 : 0) - (key === 'description' ? 3 : 0);
      if (gear >= 2 && (!best || score > best.score)) best = { score, steps: parts };
    }
    if (best && key !== 'notes') break;
  }
  return best?.steps || null;
}

const loadMeta = (id, signal) => getJSON(META + enc(id), { signal, timeout: 20000, retries: 1 });

/** An item's file list, folded into tracks that each list every format on offer. */
/** The address of a file on the machine that holds it, good for as long as the item stays there. */
const directTo = (meta) => { const m = meta.workable_servers?.[0] || meta.d1 || meta.server || ''; const ok = /^[\w-]+(\.[\w-]+)*\.archive\.org$/.test(m) && /^\/\d+\/items\/[\w.-]+$/.test(meta.dir || ''); return (name) => (ok ? `https://${m}${meta.dir}/${name.split('/').map(enc).join('/')}` : undefined); };
export function tracksOf(id, meta) {
  const md = meta.metadata || {}; const direct = directTo(meta);
  const files = meta.files || [];
  const byName = new Map(files.map((f) => [f.name, f]));
  const rootOf = (f) => {
    let cur = f;
    for (let i = 0; i < 6 && cur.source !== 'original' && cur.original && byName.has(cur.original); i++) cur = byName.get(cur.original);
    return cur;
  };
  const groups = new Map();
  const waves = new Map();
  for (const f of files) {
    if (f.format === 'PNG' && f.original && !/spectrogram/i.test(f.name)) waves.set(rootOf(f).name, f.name);
    const info = formatInfo(f.format);
    if (!info || f.private === 'true') continue;
    const root = rootOf(f);
    if (!groups.has(root.name)) groups.set(root.name, { root, items: [] });
    groups.get(root.name).items.push({ f, info });
  }
  const cols = [].concat(md.collection || []);
  const show = md.mediatype === 'etree' || cols.includes('etree');
  const base = mapItem({ ...md, identifier: id });
  const album = asText(md.title) || id;
  const locked = md['access-restricted-item'] === 'true' || cols.includes('stream_only');
  const out = [];
  for (const { root, items } of groups.values()) {
    const all = items.map((x) => x.f);
    const named = all.find((f) => f.source === 'original' && f.title) || all.find((f) => f.title) || root;
    const duration = parseLength((all.find((f) => parseLength(f.length)) || root).length);
    const seen = new Set();
    const variants = [];
    for (const { f, info } of items) {
      const len = parseLength(f.length) || duration;
      const size = Number(f.size) || 0;
      const kbps = info.kbps || (f.bitrate ? Math.round(Number(f.bitrate)) : (size && len ? Math.round((size * 8) / len / 1000) : null));
      const vid = f.format.replace(/\s+/g, '-').toLowerCase();
      if (seen.has(vid)) continue;
      seen.add(vid);
      variants.push({ id: vid, codec: info.codec, kbps, est: !info.kbps && !f.bitrate, vbr: !!info.vbr, lossless: !!info.lossless,
        bits: info.bits || null, rate: null, url: fileUrl(id, f.name), direct: direct(f.name), mime: info.mime, cors: true, size, root: f.name === root.name });
    }
    if (!variants.length) continue;
    // Derivatives of a lossy original can't beat it; cap their effective quality.
    const rootV = variants.find((v) => v.root);
    for (const v of variants) {
      if (rootV && v !== rootV) {
        v.derived = true;
        if (!rootV.lossless && rootV.kbps && !v.lossless && v.kbps) v.q = Math.min(v.kbps, rootV.kbps);
      }
      delete v.root;
    }
    out.push({
      kind: 'track', key: `archive:${id}/${root.name}`, src: 'archive', id, file: root.name,
      title: cleanTitle(named.title, root.name),
      artist: asText(named.creator || named.artist) || base.artist, artistRef: base.artistRef,
      album, albumRef: { src: 'archive', id },
      duration, trackNo: parseInt(named.track, 10) || null,
      art: base.art, link: base.link, license: base.license, origin: 'Internet Archive', date: base.date,
      wave: waves.has(root.name) ? { type: 'png', url: fileUrl(id, waves.get(root.name)) } : null,
      genre: show ? 'live' : null, dl: !locked, variants,
    });
  }
  out.sort((a, b) => {
    const na = a.trackNo && b.trackNo && !/d\d+t\d+/i.test(a.file) ? a.trackNo - b.trackNo : 0;
    return na || naturalCompare(a.file, b.file);
  });
  return out.slice(0, 400);
}

async function searchBands(q, { signal }) {
  const { docs } = await query(`mediatype:collection AND collection:(etree OR netlabels) AND title:(${q})`, {
    rows: 12, signal, fields: ['identifier', 'title', 'downloads', 'collection'] });
  return docs.map((d) => artist('archive', `c:${d.identifier}`, asText(d.title), {
    art: thumb(d.identifier), followers: 0, plays: d.downloads || 0, origin: 'Internet Archive',
    role: [].concat(d.collection || []).includes('netlabels') ? 'label' : 'band',
    link: `https://archive.org/details/${enc(d.identifier)}` }));
}

function creatorsIn(items, q) {
  const by = new Map();
  for (const it of items) {
    if (!it.artist || !it.artistRef || /^c:/.test(it.artistRef.id)) continue;
    const e = by.get(it.artistRef.id) || { n: 0, plays: 0, it };
    e.n++; e.plays += it.plays; by.set(it.artistRef.id, e);
  }
  const out = [];
  for (const [id, e] of by) {
    const name = id.slice(2);
    if (matchScore(q, name) >= 0.6) out.push(artist('archive', id, name, { art: e.it.art, count: e.n, plays: e.plays, origin: 'Internet Archive' }));
  }
  return out;
}

export default {
  id: 'archive', name: 'Internet Archive', range: 0,
  types: ['albums', 'artists'],

  async search(q, { signal, page = 0, range = 0 } = {}) {
    const safe = escapeQuery(q);
    if (!safe) return {};
    const free = `(collection:(etree OR netlabels) OR ${FREE}${range >= 1 ? ` OR ${old78()}` : ''})`;
    const items = query(`(title:(${safe}) OR creator:(${safe}) OR subject:(${safe})) AND mediatype:(audio OR etree) AND ${free} AND -collection:(${SPOKEN})`,
      { rows: 50, page: page + 1, signal, timeout: 15000 });
    const bands = page === 0 ? searchBands(safe, { signal }).catch(() => []) : [];
    const [{ docs, total }, artists] = await Promise.all([items, bands]);
    const albums = (await believe(docs.filter(audible))).map(mapItem);
    return { albums, artists: [...artists, ...creatorsIn(albums, q)], total: { albums: total }, more: (page + 1) * 50 < total };
  },

  async artist(id, { signal } = {}) {
    const isCol = id.startsWith('c:');
    const name = id.slice(2);
    const scope = isCol ? `collection:${name} AND mediatype:(etree OR audio)`
      : `creator:"${name.replace(/"/g, '')}" AND mediatype:(audio OR etree) AND (collection:(etree OR netlabels) OR ${FREE} OR ${old78()})`;
    const [top, first, last, info] = await Promise.all([
      query(scope, { rows: 60, signal }),
      isCol ? query(scope, { rows: 1, sort: 'date asc', fields: ['date'], signal }).catch(() => null) : null,
      isCol ? query(scope, { rows: 1, sort: 'date desc', fields: ['date'], signal }).catch(() => null) : null,
      isCol ? getJSON(`${META}${enc(name)}/metadata`, { signal }).catch(() => null) : null,
    ]);
    const y = (r) => Number(String(r?.docs?.[0]?.date || '').slice(0, 4)) || null;
    const a = y(first); const b = y(last);
    const md = info?.result || {};
    const albums = (await believe(top.docs.filter(audible))).map(mapItem);
    const label = [].concat(md.collection || []).includes('netlabels');
    return {
      artist: artist('archive', id, asText(md.title) || name, { art: isCol ? thumb(name) : albums[0]?.art, count: top.total, origin: 'Internet Archive',
        role: label ? 'label' : isCol ? 'band' : null, link: isCol ? `https://archive.org/details/${enc(name)}` : `https://archive.org/search?query=${enc(`creator:"${name}"`)}` }),
      albums, total: top.total,
      years: a && b && b >= a && b - a < 90 && !label && top.total > 60 ? { from: a, to: b } : null,
      tracks: [],
    };
  },

  async year(id, year, { signal } = {}) {
    const { docs } = await query(`collection:${id.slice(2)} AND mediatype:(etree OR audio) AND date:[${year}-01-01 TO ${year}-12-31]`, { rows: 1500, sort: 'date asc', signal, timeout: 25000 });
    return docs.filter(audible).map(mapItem);
  },

  async album(id, { signal } = {}) {
    const meta = await loadMeta(id, signal);
    if (!meta.metadata) throw new Error('Not found');
    const md = meta.metadata;
    const tracks = tracksOf(id, meta);
    const locked = md['access-restricted-item'] === 'true';
    const torrent = !locked && (meta.files || []).find((f) => f.format === 'Archive BitTorrent');
    const base = mapItem({ ...md, identifier: id, format: (meta.files || []).map((f) => f.format) });
    const stars = (meta.reviews || []).map((r) => Number(r.stars)).filter((n) => n > 0);
    return {
      album: { ...base, count: tracks.length },
      tracks,
      lineage: lineageOf(md),
      facts: {
        taper: asText(md.taper) || null, transferer: asText(md.transferer) || null, source: stripHtml(asText(md.source)).slice(0, 400) || null,
        rating: stars.length ? { avg: stars.reduce((s, n) => s + n, 0) / stars.length, n: stars.length } : null,
      },
      notes: stripHtml(asText(md.description), { lines: true }).slice(0, 4000) || null,
      moreNotes: stripHtml(asText(md.notes), { lines: true }).slice(0, 3000) || null,
      torrent: torrent ? fileUrl(id, torrent.name) : null,
    };
  },

  /** Other tapes of the same night. */
  async versions(al, { signal } = {}) {
    const c = al.artistRef?.id;
    if (!c?.startsWith('c:') || !al.date || al.date.length < 10) return [];
    const { docs } = await query(`collection:${c.slice(2)} AND date:${al.date}`, { rows: 25, signal });
    return docs.filter((d) => audible(d) && d.identifier !== al.id).map(mapItem);
  },

  async onThisDay(mmdd, { signal } = {}) {
    const years = [];
    for (let y = 1962; y <= new Date().getFullYear(); y++) years.push(`${y}-${mmdd}`);
    const { docs } = await query(`collection:etree AND date:(${years.join(' OR ')})`, { rows: 60, signal, timeout: 20000 });
    return docs.filter(audible).map(mapItem);
  },

  async nagra({ signal } = {}) {
    const { docs } = await query('collection:etree AND (source:nagra OR lineage:nagra OR notes:nagra)', { rows: 90, signal, timeout: 20000 });
    const seen = new Set();
    return docs.filter((d) => {
      const k = `${norm(asText(d.creator))}|${String(d.date).slice(0, 10)}`;
      return audible(d) && !seen.has(k) && seen.add(k);
    }).map(mapItem);
  },

  async old78s({ page = 1, signal } = {}) {
    const { docs } = await query(`collection:georgeblood AND date:[1900-01-01 TO ${lastFreeYear()}-12-31]`, { rows: 24, page, signal, timeout: 20000 });
    return docs.filter(audible).map(mapItem);
  },

  async netlabels({ page = 1, signal } = {}) {
    const { docs } = await query('collection:netlabels AND mediatype:audio AND downloads:[300 TO 99999999]', { rows: 24, page, sort: 'publicdate desc', signal, timeout: 20000 });
    return docs.filter(audible).map(mapItem);
  },

  async similar(t, { signal } = {}) {
    // More from the same band (or the same shelf), one good track from each.
    const ref = t.artistRef?.id;
    const scope = ref?.startsWith('c:') ? `collection:${ref.slice(2)} AND mediatype:etree` : ref ? `creator:"${ref.slice(2).replace(/"/g, '')}" AND mediatype:audio` : 'collection:netlabels AND mediatype:audio';
    const { docs } = await query(scope, { rows: 40, signal });
    const pick = (await believe(docs.filter((d) => audible(d) && d.identifier !== t.id))).sort(() => Math.random() - 0.5)[0];
    return pick ? tracksOf(pick.identifier, await loadMeta(pick.identifier, signal)) : [];
  },

  async resolve(stub) {
    const tracks = tracksOf(stub.id, await loadMeta(stub.id));
    if (stub.tl && !stub.file) { // a row of the timeline stands for a whole item
      const x = pickOne(tracks, stub); if (!x) throw new Error('Track not found in item'); const whole = tracks.length > 1;
      return { ...x, key: stub.key, tl: stub.tl, title: whole ? x.title : stub.title, artist: stub.artist || x.artist, artistRef: whole ? x.artistRef : null, album: whole ? stub.title : null, albumRef: whole ? { src: 'archive', id: stub.id } : null, date: stub.date || x.date, art: x.art || stub.art, license: stub.license || x.license, stub: false };
    }
    const copy = stub.file && `/${stub.file.split('/').map(encodeURIComponent).join('/')}`; // the file named may be one of a track's several copies
    const hit = tracks.find((t) => t.file === stub.file) || tracks.find((t) => copy && t.variants.some((v) => v.url?.endsWith(copy))) || tracks.find((t) => t.title === stub.title) || (stub.file ? null : pickOne(tracks, stub)); // a shared row of the timeline names the item only
    if (!hit) throw new Error('Track not found in item');
    if (stub.past) return { ...hit, ...stub, duration: hit.duration, variants: hit.variants, wave: hit.wave, dl: hit.dl, stub: false }; // a broadcast keeps the name it was listed under
    return { ...hit, stub: false };
  },
};

// ---- concert films ---------------------------------------------------------

const ADULT = '(title:(nsfw OR erotic OR nude) OR subject:(nsfw OR erotic OR nude OR sex OR adult))';
const ADULT_TITLE = /\b(nsfw|porn|xxx|erotic|nude|naked|sex(y|ual)?|fetish|fuck\w*|orgy)\b/i;
const VIDEO_FORMATS = ['h.264', 'h.264 IA', '512Kb MPEG4', 'MPEG4', 'Ogg Video', 'WebM'];

export const archiveVideo = {
  id: 'archivevideo', name: 'Internet Archive films', range: 2, types: ['videos'],
  async search(q, { signal, page = 0 } = {}) {
    const safe = escapeQuery(q);
    if (!safe) return {};
    const { docs, total } = await query(`mediatype:movies AND collection:(etree OR netlabels OR artsandmusicvideos) AND (title:(${safe}) OR creator:(${safe}) OR subject:(${safe})) AND (collection:(etree OR netlabels) OR licenseurl:(*creativecommons* OR *publicdomain*)) AND NOT ${ADULT} AND NOT identifier:youtube*`,
      { rows: 24, page: page + 1, signal });
    const known = await knownArtists();
    const curated = (d) => [].concat(d.collection || []).some((c) => c === 'etree' || c === 'netlabels');
    return {
      videos: docs.filter((d) => curated(d) || !(isRip(asText(d.title)) || namesKnown(asText(d.creator), known) || titledKnown(asText(d.title), known) || /official (music )?video/i.test(asText(d.title)))).filter((d) => !ADULT_TITLE.test(asText(d.title)) && [].concat(d.format || []).some((f) => VIDEO_FORMATS.includes(f))).map((d) => ({
        kind: 'video', key: `archive-video:${d.identifier}`, src: 'archivevideo', id: d.identifier, stub: true,
        title: asText(d.title) || d.identifier, artist: asText(d.creator), duration: null, art: thumb(d.identifier),
        link: `https://archive.org/details/${enc(d.identifier)}`, license: licenseFromUrl(d.licenseurl), origin: 'Internet Archive',
        date: d.date ? String(d.date).slice(0, 10) : null, plays: d.downloads || 0, variants: [],
      })),
      more: (page + 1) * 24 < total,
    };
  },
  async resolve(stub) {
    const meta = await loadMeta(stub.id); const direct = directTo(meta);
    const all = (meta.files || []).filter((f) => VIDEO_FORMATS.includes(f.format));
    // Browsers have dropped Theora, so Ogg video is a last resort.
    const modern = all.filter((f) => !/ogg/i.test(f.format));
    const files = modern.length ? modern : all;
    // A multi-part item: take the longest file and its derivatives.
    const len = (f) => parseLength(f.length) || 0;
    const main = files.slice().sort((a, b) => len(b) - len(a))[0];
    if (!main) throw new Error('No playable film');
    const root = main.original || main.name;
    const set = files.filter((f) => f.name === main.name || f.name === root || f.original === root).sort((a, b) => Number(a.size) - Number(b.size));
    const d = len(main);
    const variants = set.map((f) => ({ id: f.format.toLowerCase().replace(/\W+/g, '-'), codec: /ogg/i.test(f.format) ? 'OGV' : 'MP4', kbps: null,
      est: true, url: fileUrl(stub.id, f.name), direct: direct(f.name), mime: /ogg/i.test(f.format) ? 'video/ogg' : 'video/mp4', cors: true, height: Number(f.height) || null, film: true }));
    return { ...stub, stub: false, duration: d || null, variants: variants.slice(0, 3), picture: variants[Math.min(1, variants.length - 1)]?.url };
  },
};
