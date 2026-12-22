// Faircamp builds plain websites for musicians. Every release page lists its
// tracks with duration, audio files, cover and licence, so there is nothing to guess.
import { get } from './polite.mjs';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', copy: '©' };
export const text = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, c) => (c[0] === '#' ? String.fromCodePoint(c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : Number(c.slice(1))) : ENT[c.toLowerCase()] ?? m)).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag); return m ? m[1].replace(/&amp;/g, '&') : null; };

/** Drop styles, scripts and comments: people write "<h1>" in those too. */
const bare = (html) => html.replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1>/gi, '');
const clock = (s) => (s || '').split(':').reduce((a, n) => a * 60 + Number(n), 0) || 0;
/** What the site calls itself, without the name of the tool. */
export function siteName(html, url) {
  const b = bare(html);
  for (const re of [/<h1[^>]*>([\s\S]*?)<\/h1>/i, /<title[^>]*>([\s\S]*?)<\/title>/i]) { const n = text(re.exec(b)?.[1]).replace(/\s*[-–|:]\s*Faircamp$|^Faircamp\s*[-–|:]\s*/i, ''); if (n && n.length < 80) return n; }
  return new URL(url).host.replace(/^www\./, '');
}

export const isFaircamp = (html) => /<meta\s+name="generator"\s+content="Faircamp/i.test(html);
const closed = (html) => /<meta\s+name="robots"[^>]*content="[^"]*(noindex|none)/i.test(html);

export function licence(html) {
  const m = /creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)(?:\/([\d.]+))?/i.exec(html);
  if (!m) return null;
  if (m[1].toLowerCase() === 'publicdomain') return m[2] === 'zero' ? 'CC0' : 'Public domain';
  return `CC ${m[2].toUpperCase()}${m[3] ? ` ${m[3]}` : ''}`;
}

/** Links on the home page that could be releases. */
export function releaseLinks(html, base) {
  const out = new Set(); const root = new URL('.', base);
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"#]+)"/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch { continue; }
    if (u.origin !== root.origin || !u.pathname.startsWith(root.pathname) || u.href === root.href) continue;
    const rel = u.pathname.slice(root.pathname.length);
    if (!/(\/|\/index\.html|[^/.]+)$/.test(rel) || /(^|\/)(subscribe|embed_codes|embed|homepage|downloads?|purchase|unlock|faq|support|index\.html)(\/|$)/.test(rel.replace(/\/index\.html$/, '/'))) continue;
    out.add(u.origin + u.pathname);
  }
  return [...out];
}

/** One release page → album and tracks, or null if it is something else. */
export function parseRelease(page, url) {
  const html = bare(page);
  if (!/class="[^"]*\btracks?\b/.test(html) || !/<audio\b/.test(html)) return null;
  const title = text(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]);
  if (!title) return null;
  const artist = text(/class="release_artists"[^>]*>([\s\S]*?)<\/div>/i.exec(html)?.[1]) || null;
  const img = /<img\b[^>]*\bsrc="([^"]*(?:cover|release|track|image)[^"]*_(?:320|480|640)[^"]*)"/i.exec(html)?.[1];
  const tracks = [];
  const parts = html.split(/<div class="track\b/).slice(1);
  for (const p of parts) {
    const secs = Math.round(Number(attr(`<x ${p.slice(0, 200)}`, 'data-duration')) || clock(/class="time"[^>]*>\s*([\d:]+)/i.exec(p)?.[1]));
    const name = text(/class="title"[^>]*>([\s\S]*?)<\/(?:a|span|div)>/i.exec(p)?.[1]);
    const by = text(/class="[^"]*\bartists?\b[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/i.exec(p)?.[1]) || null;
    const files = [...p.matchAll(/<source\b[^>]*>/gi)].map((m) => attr(m[0], 'src')).filter(Boolean);
    const file = files.find((f) => /\.mp3($|\?)/i.test(f)) || files.find((f) => /\.(m4a|aac|flac|ogg|oga|opus|wav)($|\?)/i.test(f));
    if (!name || !file) continue;
    tracks.push({ title: name, artist: by && by !== artist ? by : null, secs, url: new URL(file.replace(/&amp;/g, '&'), url).href });
  }
  if (!tracks.length) return null;
  return { title, artist, url, cover: img ? new URL(img.replace(/&amp;/g, '&'), url).href : null, year: /(?:©|\(c\)|copyright)\s*(\d{4})/i.exec(text(html))?.[1] || null, licence: licence(html), tracks };
}

const MAX = 40;
export async function crawl(start) {
  const home = await get(start.replace(/^http:/, 'https:'));
  if (!isFaircamp(home.text)) return null;
  if (closed(home.text)) throw new Error('noindex');
  const base = home.url;
  const albums = []; const seen = new Set();
  const self = parseRelease(home.text, base); // a site can be a single release
  if (self) albums.push(self);
  for (const u of releaseLinks(home.text, base).slice(0, MAX)) {
    try {
      const page = await get(u);
      if (closed(page.text)) continue;
      const a = parseRelease(page.text, page.url);
      const key = a && `${a.title}|${a.tracks.length}|${a.tracks[0].url}`;
      if (a && !seen.has(key)) { seen.add(key); albums.push({ ...a, licence: a.licence || licence(home.text) }); }
    } catch (e) { if (/slow down|crawl-delay/.test(e.message)) break; }
  }
  return { url: new URL('.', base).href, name: siteName(home.text, base), albums };
}
