// Builds data/index.json, the small index behind "musicians' own websites".
//   node crawler/crawl.mjs                 everything in seeds.txt
//   node crawler/crawl.mjs --only host     just that site, merged into the existing index
// Node 20 or newer, no dependencies.
import { readFile, writeFile } from 'node:fs/promises';
import { get, pool, AGENT } from './polite.mjs';
import * as faircamp from './faircamp.mjs';
import { incompetech, feed } from './others.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
const here = new URL('.', import.meta.url);
const outFile = arg('out') || new URL('../data/index.json', here);
const only = arg('only');
const log = (...a) => console.log(...a);

/** seeds.txt: "kind url" per line. "links" pages are only read for addresses to try. */
async function seeds() {
  const jobs = []; const tried = new Set();
  const add = (kind, url) => { const k = `${kind} ${url.replace(/^http:/, 'https:').replace(/\/(index\.html)?$/, '')}`; if (!tried.has(k)) { tried.add(k); jobs.push({ kind, url }); } };
  for (const line of (await readFile(new URL('seeds.txt', here), 'utf8')).split('\n')) {
    const [kind, url] = line.replace(/\s+#.*$/, '').trim().split(/\s+/);
    if (!url || kind.startsWith('#')) continue;
    if (kind !== 'links') { add(kind, url); continue; }
    try {
      const page = await get(url); const own = new URL(url).host;
      for (const m of page.text.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"#]+)"/gi)) {
        const u = new URL(m[1].replace(/&amp;/g, '&'));
        if (u.host !== own && !/(^|\.)(github|gitlab|codeberg|sr\.ht|wikipedia|youtube|youtu|mastodon|bandcamp|soundcloud|ko-fi|patreon|liberapay|creativecommons|nlnet|faircamp|docs|fediverse)\b/.test(u.host)) add('faircamp', u.href);
      }
    } catch (e) { log('links', url, e.message); }
  }
  return only ? jobs.filter((j) => j.url.includes(only)) : jobs;
}

const KINDS = { faircamp: (u) => faircamp.crawl(u), incompetech, feed };

/** Can a browser play from this host, and may it read the samples (for the meters)? */
async function probe(url) {
  const res = await get(url, { head: true, headers: { origin: 'https://03319053e-commits.github.io', range: 'bytes=0-1' } });
  const type = res.headers.get('content-type') || '';
  if (/html/.test(type)) throw new Error(`audio served as ${type}`);
  const cors = res.headers.get('access-control-allow-origin');
  return cors === '*' || (cors || '').includes('03319053e-commits.github.io');
}

const rel = (url, root) => (url?.startsWith(root) ? url.slice(root.length) : url);

export function pack(sites) {
  const out = { v: 1, built: new Date().toISOString().slice(0, 10), agent: AGENT, sites: [], albums: [], tracks: [] };
  for (const s of sites.sort((a, b) => a.url.localeCompare(b.url))) {
    const si = out.sites.push({ u: s.url, n: s.name, ...(s.cors ? { k: 1 } : {}) }) - 1;
    for (const a of s.albums) {
      const paths = a.tracks.map((t) => rel(t.url, s.url));
      // Share the folder all files sit in.
      let base = paths[0].replace(/[^/]*$/, ''); while (base && !paths.every((p) => p.startsWith(base))) base = base.replace(/[^/]*\/$/, '');
      const ai = out.albums.push({ s: si, p: rel(a.url, s.url) || undefined, b: base || undefined, x: a.tag || undefined, t: a.title, a: a.artist && a.artist !== s.name ? a.artist : undefined, c: rel(a.cover, s.url) || undefined, y: a.year || undefined, l: a.licence || undefined, n: a.tracks.length }) - 1;
      a.tracks.forEach((t, i) => { const row = [ai, t.title, t.artist || 0, t.secs, paths[i].slice(base.length)]; if (t.genre) row.push(t.genre); out.tracks.push(row); });
    }
  }
  return out;
}

/** The other way round: the index as a list of sites again. */
export function unpack(ix) {
  const abs = (s, p) => new URL(p || '', s.u).href;
  const sites = ix.sites.map((s) => ({ url: s.u, name: s.n, cors: !!s.k, albums: [] }));
  const albums = ix.albums.map((a) => { const s = ix.sites[a.s]; const out = { title: a.t, artist: a.a || null, url: abs(s, a.p), tag: a.x, cover: a.c ? abs(s, a.c) : null, year: a.y || null, licence: a.l || null, tracks: [] }; sites[a.s].albums.push(out); return out; });
  for (const [ai, title, artist, secs, file, genre] of ix.tracks) { const a = ix.albums[ai]; albums[ai].tracks.push({ title, artist: artist || null, secs, url: abs(ix.sites[a.s], (a.b || '') + file), genre }); }
  return sites;
}

/** Some addresses are pages inside another site on the list. Keep each recording once. */
export function dedupe(sites) {
  const seen = new Set(); const out = [];
  for (const s of sites.slice().sort((a, b) => a.url.length - b.url.length)) {
    const albums = s.albums.filter((a) => a.tracks.some((t) => !seen.has(t.url)));
    for (const a of albums) for (const t of a.tracks) seen.add(t.url);
    if (albums.length) out.push({ ...s, albums });
  }
  return out;
}

async function main() {
  const jobs = await seeds();
  log(`${jobs.length} addresses to try`);
  const roots = new Set(); let done = 0;
  const got = await pool(jobs, 10, async ({ kind, url }) => {
    try {
      const site = await KINDS[kind](url);
      if (!site?.albums.length) return null;
      if (roots.has(site.url) && kind !== 'feed') return null;
      roots.add(site.url);
      site.cors = await probe(site.albums[0].tracks[0].url);
      log(`${String(++done).padStart(3)} ${site.url} ${site.albums.length} releases, ${site.albums.reduce((n, a) => n + a.tracks.length, 0)} tracks${site.cors ? '' : ', no CORS'}`);
      return site;
    } catch (e) { log('  -', url, e.message); return null; }
  });
  const merged = new Map(); // feeds from one host share a site entry
  for (const s of got) if (s?.albums) { const m = merged.get(`${s.url}|${s.name}`); if (m) m.albums.push(...s.albums); else merged.set(`${s.url}|${s.name}`, s); }
  let all = [...merged.values()];
  if (only) { const old = await readFile(outFile, 'utf8').then((s) => unpack(JSON.parse(s))).catch(() => []); const fresh = new Set(all.map((s) => s.url)); all = [...old.filter((s) => !fresh.has(s.url)), ...all]; }
  const ix = pack(dedupe(all));
  await writeFile(outFile, JSON.stringify(ix));
  log(`\n${ix.sites.length} sites, ${ix.albums.length} releases, ${ix.tracks.length} tracks`);
}
if (process.argv[1]?.endsWith('crawl.mjs')) await main();
