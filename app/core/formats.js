// Small parsers for the files people hand to a player: playlists, feeds, cue
// sheets, tracklists and .torrent files. No DOM, so they also run in the worker.
import { parseLength } from './util.js';
import { decodeEntities, stripHtml } from './text.js';

// ---- tracklists ------------------------------------------------------------

/** Chapters from a cue sheet or a "12:34 Artist - Title" list inside a description. */
export function chaptersFrom(text, duration) {
  if (!text) return null;
  let out = /^\s*TRACK\s+\d+/m.test(text) ? cueChapters(text) : [];
  if (out.length < 2) {
    out = [];
    for (const line of text.split('\n')) {
      const m = /^\W*(?:\d{1,3}[.)]\s+)?[[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?\s*[-–—|:.]*\s*(.{2,140})$/.exec(line.trim())
        || /^\s*(.{2,120}?)\s+[[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?$/.exec(line.trim());
      if (!m) continue;
      const first = /^\d/.test(m[1]) && m[1].includes(':');
      const at = parseLength(first ? m[1] : m[2]);
      const title = (first ? m[2] : m[1]).replace(/^[-–—•*\d.)\s]+(?=\D)/, '').trim();
      if (at != null && title) out.push({ at, title });
    }
  }
  out = out.filter((c, i) => (i === 0 || c.at > out[i - 1].at) && (!duration || c.at < duration));
  return out.length >= 3 ? out.slice(0, 200) : null;
}

function cueChapters(text) {
  const out = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (/^TRACK\s+\d+/i.test(line)) { cur = { title: '', who: '', at: null }; out.push(cur); continue; }
    if (!cur) continue;
    const q = /^(TITLE|PERFORMER)\s+"?([^"]*)"?/i.exec(line);
    if (q) { if (q[1].toUpperCase() === 'TITLE') cur.title = q[2]; else cur.who = q[2]; continue; }
    const ix = /^INDEX\s+01\s+(\d+):(\d+):(\d+)/i.exec(line);
    if (ix) cur.at = Number(ix[1]) * 60 + Number(ix[2]) + Number(ix[3]) / 75;
  }
  return out.filter((c) => c.at != null).map((c) => ({ at: c.at, title: [c.who, c.title].filter(Boolean).join(' - ') || '—' }));
}

// ---- playlists -------------------------------------------------------------

const abs = (u, base) => { try { return new URL(u, base).toString(); } catch { return null; } };

/** M3U/M3U8 → [{url, title, artist, duration}]. Returns null for an HLS stream manifest. */
export function parseM3U(text, base) {
  if (/#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA)/.test(text)) return null;
  const out = [];
  let info = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^#EXTINF:\s*(-?[\d.]+)[^,]*,(.*)$/.exec(line);
    if (m) {
      const label = m[2].trim();
      const parts = label.split(' - ');
      info = { duration: Number(m[1]) > 0 ? Number(m[1]) : null, title: parts.length > 1 ? parts.slice(1).join(' - ') : label, artist: parts.length > 1 ? parts[0] : '' };
    } else if (/^#BOBINE:/.test(line)) { try { info.stub = JSON.parse(line.slice(8)); } catch { /* ignore */ } } else if (!line.startsWith('#')) {
      const url = abs(line, base);
      if (url || info.stub) out.push({ url, ...info });
      info = {};
    }
  }
  return out;
}

export function parsePLS(text) {
  const by = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^(File|Title|Length)(\d+)=(.*)$/i.exec(line.trim());
    if (m) (by[m[2]] ??= {})[m[1].toLowerCase()] = m[3].trim();
  }
  return Object.values(by).filter((x) => x.file).map((x) => ({ url: x.file, title: x.title || '', artist: '', duration: Number(x.length) > 0 ? Number(x.length) : null }));
}

const tag = (xml, name) => { const m = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'i').exec(xml); return m ? decodeEntities(m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')).trim() : ''; };
const attr = (xml, name, a) => { const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*?\\b${a}\\s*=\\s*["']([^"']*)["']`, 'i').exec(xml); return m ? decodeEntities(m[1]) : ''; };

export function parseXSPF(xml) {
  return [...xml.matchAll(/<track>([\s\S]*?)<\/track>/gi)].map((m) => ({
    url: tag(m[1], 'location'), title: tag(m[1], 'title'), artist: tag(m[1], 'creator'), album: tag(m[1], 'album'),
    duration: Number(tag(m[1], 'duration')) / 1000 || null })).filter((t) => t.url);
}

/** RSS or Atom with audio enclosures → { title, author, art, link, items }. */
export function parseFeed(xml, base) {
  if (!/<(rss|feed|rdf:RDF)\b/i.test(xml)) return null;
  const items = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  const head = xml.split(/<(?:item|entry)\b/i)[0];
  return {
    title: stripHtml(tag(head, 'title')), author: stripHtml(tag(head, 'author')) || stripHtml(tag(head, 'name')),
    art: attr(head, 'image', 'href') || tag(tag(head, 'image'), 'url') || null, link: tag(head, 'link') || attr(head, 'link', 'href') || base,
    items: items.map((x) => {
      const enc = [...x.matchAll(/<(?:enclosure|media:content|link)\b[^>]*>/gi)].map((e) => e[0])
        .find((e) => /audio\//i.test(e) || /\.(mp3|m4a|ogg|opus|flac|wav|aac)(\?|["'])/i.test(e));
      const url = enc && decodeEntities(/(?:url|href)\s*=\s*["']([^"']+)["']/i.exec(enc)?.[1] || '');
      const desc = stripHtml(tag(x, 'encoded') || tag(x, 'description') || tag(x, 'summary'), { lines: true });
      return { url: url ? abs(url, base) : null, title: stripHtml(tag(x, 'title')), artist: stripHtml(tag(x, 'author')), duration: parseLength(tag(x, 'duration')),
        mime: enc ? /type\s*=\s*["']([^"']+)/i.exec(enc)?.[1] : null, date: tag(x, 'pubDate') || tag(x, 'published') || tag(x, 'updated'), link: tag(x, 'link') || attr(x, 'link', 'href'),
        art: attr(x, 'image', 'href') || null, desc };
    }).filter((i) => i.url),
  };
}

// ---- .torrent --------------------------------------------------------------

const ascii = (b) => new TextDecoder().decode(b);

/** Bencode → JS values. Strings stay as bytes; `info` keeps its raw slice for hashing. */
export function bdecode(b) {
  let i = 0;
  let info = null;
  const read = (depth) => {
    const c = b[i];
    if (c === 0x69) { const e = b.indexOf(0x65, i); const n = Number(ascii(b.subarray(i + 1, e))); i = e + 1; return n; }
    if (c === 0x6c) { i++; const l = []; while (b[i] !== 0x65) l.push(read(depth + 1)); i++; return l; }
    if (c === 0x64) {
      i++; const o = {};
      while (b[i] !== 0x65) {
        const k = ascii(read(depth + 1)); const start = i; o[k] = read(depth + 1);
        if (depth === 0 && k === 'info') info = b.subarray(start, i);
      }
      i++; return o;
    }
    if (c >= 0x30 && c <= 0x39) {
      const e = b.indexOf(0x3a, i); const n = Number(ascii(b.subarray(i, e))); const s = b.subarray(e + 1, e + 1 + n);
      if (!Number.isFinite(n) || s.length !== n) throw new Error('Damaged torrent file');
      i = e + 1 + n; return s;
    }
    throw new Error('Not a torrent file');
  };
  return { value: read(0), info };
}

export const AUDIO_EXT = /\.(mp3|flac|ogg|oga|opus|m4a|aac|wav|aif|aiff|mp4|webm|weba)$/i;
export const MIME_BY_EXT = { mp3: 'audio/mpeg', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg; codecs="opus"', m4a: 'audio/mp4', aac: 'audio/aac',
  wav: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', mp4: 'video/mp4', webm: 'audio/webm', weba: 'audio/webm' };
export const extOf = (name) => (/\.([a-z0-9]{2,5})$/i.exec(String(name).replace(/[?#].*$/, ''))?.[1] || '').toLowerCase();

export async function parseTorrent(bytes) {
  const { value: t, info } = bdecode(bytes);
  if (!t.info) throw new Error('Not a torrent file');
  const S = (x) => (x == null ? '' : ascii(x));
  const name = S(t.info['name.utf-8'] || t.info.name);
  const multi = Array.isArray(t.info.files);
  const files = multi
    ? t.info.files.map((f) => ({ path: (f['path.utf-8'] || f.path).map(S), length: f.length }))
    : [{ path: [name], length: t.info.length }];
  const seeds = [].concat(t['url-list'] || []).map(S).filter(Boolean);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', info))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const trackers = [...new Set([S(t.announce), ...(t['announce-list'] || []).flat().map(S)].filter(Boolean))];
  return { name, multi, files, seeds, hash, trackers, comment: S(t.comment) };
}

/** Where a web seed keeps one file (BEP 19). */
export function seedUrl(seed, torrent, file) {
  const path = file.path.map(encodeURIComponent).join('/');
  const root = encodeURIComponent(torrent.name);
  if (torrent.multi) return `${seed.replace(/\/?$/, '/')}${root}/${path}`;
  return seed.endsWith('/') ? seed + root : seed;
}

export function parseMagnet(uri) {
  const q = new URLSearchParams(uri.replace(/^magnet:\?/i, ''));
  const hash = /urn:btih:([a-z0-9]+)/i.exec(q.getAll('xt').join(' '))?.[1];
  if (!hash) return null;
  return { hash: hash.toLowerCase(), name: q.get('dn') || '', seeds: [...q.getAll('ws'), ...q.getAll('as')], trackers: q.getAll('tr'), uri };
}
