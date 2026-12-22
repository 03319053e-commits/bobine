// Sources with a published catalogue: Incompetech, and album feeds by musicians.
import { get } from './polite.mjs';
import { parseFeed } from '../app/core/formats.js';
import { licence, text } from './faircamp.mjs';

const secs = (s) => String(s || '').split(':').reduce((a, n) => a * 60 + Number(n), 0) || 0;

/** Kevin MacLeod's whole catalogue, CC BY 4.0, grouped by the year he published it. */
export async function incompetech(url) {
  const list = JSON.parse((await get(url)).text);
  const root = 'https://incompetech.com/'; const years = new Map();
  for (const p of list) {
    if (!p.filename || !p.title) continue;
    const y = (p.uploaded || '').slice(0, 4) || '—';
    if (!years.has(y)) years.set(y, []);
    years.get(y).push({ title: p.title, artist: null, secs: secs(p.length), url: `${root}music/royalty-free/mp3-royaltyfree/${encodeURIComponent(p.filename)}`, genre: [p.feel, p.instruments].filter(Boolean).join(', ').slice(0, 90) });
  }
  return { url: root, name: 'Kevin MacLeod', albums: [...years].sort((a, b) => b[0].localeCompare(a[0])).map(([y, tracks]) => ({ title: `Incompetech ${y}`, artist: null, url: `${root}music/royalty-free/music.html`, tag: y, cover: null, year: y, licence: 'CC BY 4.0', tracks })) };
}

/** An album published as a podcast feed (podcast:medium "music"). */
export async function feed(url) {
  const page = await get(url);
  const f = parseFeed(page.text, url);
  if (!f?.items.length) return null;
  const tracks = f.items.filter((i) => /^https:/.test(i.url)).map((i) => ({ title: text(i.title), artist: i.artist && i.artist !== f.author ? i.artist : null, secs: Math.round(i.duration || 0), url: i.url }));
  const home = f.link && /^https:/.test(f.link) ? f.link : url;
  return { url: new URL('/', home).href, name: f.author || f.title, albums: [{ title: f.title, artist: f.author || null, url: home, tag: f.title, cover: f.art, year: null, licence: licence(page.text), tracks }] };
}
