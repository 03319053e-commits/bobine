// What can be heard on the timeline: open recordings by year, medium and size of label.
//
//   node crawler/records.mjs [--cache /tmp/bobine-records]
//
// Everything comes from the Internet Archive's search API, one page of 10,000 at a time:
// cylinders and 78s whose recordings are in the public domain, tapes of bands that allow
// taping, field recordings published by the collections that hold them, and netlabels.
// Nothing is downloaded but names and dates. Netlabel releases that don't say when they came
// out, about half, go under the year they were put on the Archive.
//
// All of it is counted; about a hundred per year are kept by name (data/records/*.json),
// so a year opens at once. The page asks the Archive for the rest when somebody wants more.
//
// Run it, then pressings.mjs --also <cache>/heard.json, then this once more: the second
// pass takes seconds and knows how big each label was.
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { trustItem } from '../app/core/trust.js';
import { MEDIA, SIZES, KINDS, SLUR, COARSE, TAPES, sizeOf, lastFree, one, many, yearOf, disc, cylinder, field, show, net } from '../app/core/openly.js';
import { FROM } from './pressings.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const CACHE = arg('cache', '/tmp/bobine-records'); mkdirSync(CACHE, { recursive: true });
const OUT = join(arg('out', join(ROOT, 'data')), 'records');
const YEAR = new Date().getFullYear(); const LAST = lastFree();

// ---- asking ------------------------------------------------------------------------------------

const BASE = 'identifier,title,creator,year,date,publisher,collection,downloads,licenseurl';
const ASK = {
  disc78: ['collection:78rpm AND mediatype:audio AND year:[1888 TO 1925]', `${BASE},language,genre,external-identifier`],
  disc26: ['collection:78rpm AND mediatype:audio AND year:1926', `${BASE},language,genre,external-identifier`],
  cyl: ['mediatype:audio AND (subject:cylinder OR subject:cylinders OR title:cylinder OR collection:cylindertransfer) AND year:[1877 TO 1935]', `${BASE},language,subject`],
  hessel: ['collection:hessel-digital-library AND mediatype:audio', `${BASE},subject`],
  dates: ['collection:hessel-digital-library AND subject:"UCSB Cylinder Audio Archive"', 'identifier,description'],
  lomaxky: ['collection:lomaxky AND mediatype:audio', `${BASE},subject`],
  flanders: ['collection:helenhartnessflanders AND mediatype:audio', `${BASE},subject`],
  other_minds: ['collection:other_minds AND mediatype:audio', `${BASE},subject`],
  bands: ['mediatype:audio AND creator:("United States Marine Band" OR "United States Air Force Band" OR "United States Army Band" OR "United States Navy Band" OR "U.S. Navy Band" OR "U.S. Army Band" OR "The United States Army Field Band") AND year:[1940 TO 2030]', `${BASE},subject`],
  net: ['collection:netlabels AND mediatype:audio', `${BASE},subject,publicdate`],
  ...Object.fromEntries([['a', 1950, 1979], ['b', 1980, 1989], ['c', 1990, 1994], ['d', 1995, 1999], ['e', 2000, 2004], ['f', 2005, 2009], ['g', 2010, 2014], ['h', 2015, 2019], ['i', 2020, YEAR + 1]].map(([k, a, b]) => [`et_${k}`, [`collection:etree AND year:[${a} TO ${b}]`, 'identifier,title,creator,year,date,downloads,num_reviews']])),
  ...Object.fromEntries(Object.entries({ reel: '(source:reel OR lineage:reel OR source:reels)', cass: '(source:cassette OR source:cass OR lineage:cassette OR source:nakamichi)', dat: '(source:dat OR lineage:dat)', md: '(source:minidisc OR lineage:minidisc)' }).map(([k, q]) => [`src_${k}`, [`collection:etree AND year:[1950 TO 2012] AND ${q}`, 'identifier']])),
};
const UA = { 'user-agent': 'bobine-crawler (+https://github.com/03319053e-commits/bobine)' };
async function get(url) { for (let k = 0; ; k++) { try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } catch (e) { if (k > 4) throw e; await new Promise((s) => setTimeout(s, 5000 * (k + 1))); } } }
async function scrape(name) {
  const file = join(CACHE, `${name}.json`); if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const [q, fields] = ASK[name]; const out = []; let cursor = '';
  do { const j = await get(`https://archive.org/services/search/v1/scrape?${new URLSearchParams({ q, fields, count: '10000', ...(cursor && { cursor }) })}`); out.push(...j.items); cursor = j.cursor; } while (cursor);
  writeFileSync(file, JSON.stringify(out)); console.log(name, out.length); return out;
}

const short = (s, n) => (s.length > n ? `${s.slice(0, n).replace(/[\s,;:.-]+\S*$/, '')}…` : s);
const band = (d) => ({ id: d.identifier, title: String(one(d.title) || ''), artist: String(one(d.creator) || '').replace(/^U\.S\./, 'United States'), label: '', m: yearOf(d) < 1989 ? 'lp' : 'cd', y: yearOf(d), day: '', kind: '', pop: Number(d.downloads) || 0, self: true });

// ---- choosing ------------------------------------------------------------------------------------------

/** Take turns among artists (or labels), the most popular first, so that nobody fills a year alone. */
function turns(list, n, by) {
  const g = new Map(); for (const x of list.sort((a, b) => b.pop - a.pop)) { const k = by(x); (g.get(k) || g.set(k, []).get(k)).push(x); } const q = [...g.values()]; const out = [];
  for (let i = 0; out.length < n && q.some((l) => l[i]); i++) for (const l of q) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}
const ROOM = { cylinder: 28, shellac: 64, reel: 20, lp: 20, seven: 20, cart: 10, cassette: 30, cd: 24, cdr: 24, file: 60, off: 46 };

const known = new Set(JSON.parse(readFileSync(join(ROOT, 'data/known.json'), 'utf8')).names || JSON.parse(readFileSync(join(ROOT, 'data/known.json'), 'utf8')));
const data = {}; for (const k of Object.keys(ASK)) data[k] = await scrape(k);
const dates = new Map(data.dates.map((d) => { const m = /Recording date: (\d{4})(?:-(\d{4}))?/.exec(String(one(d.description) || '')); return [d.identifier, m ? [+m[1], +(m[2] || m[1])] : null]; }));
const medium = new Map(); for (const k of ['md', 'dat', 'cass', 'reel']) for (const d of data[`src_${k}`]) medium.set(d.identifier, k); // the oldest medium in the chain wins
const free = (d) => trustItem(d, known, LAST + 1);

const all = new Map(); const add = (x) => { if (x && x.y && x.title && !all.has(x.id)) all.set(x.id, x); };
for (const d of data.cyl) if (yearOf(d) <= LAST + 1 && !many(d.collection).includes('autrynationalcenter') && !d.identifier.startsWith('hdl-')) add(many(d.collection).includes('78rpm') && !many(d.collection).includes('cylindertransfer') ? disc(d) : cylinder(d));
for (const d of data.hessel) if (d.identifier.startsWith('hdl-cyl')) { const span = dates.get(d.identifier); if (span && span[1] - span[0] <= 3) add(cylinder(d)); } // "1896-1908 (series production range)" is not a year
const subjects = new Map(data.hessel.map((d) => [d.identifier, d.subject]));
for (const d of [...data.disc78, ...data.disc26]) add(disc({ ...d, subject: d.subject || subjects.get(d.identifier) }));
for (const d of data.lomaxky) if (yearOf(d) > 1920 && yearOf(d) < 1950) add(field(d));
for (const d of data.flanders) if (yearOf(d) && yearOf(d) < 1970) add(field(d));
for (const d of data.other_minds) if (d.licenseurl && many(d.subject).some((s) => /music|electron|jazz|piano|orchestra/i.test(s)) && !many(d.subject).some((s) => /^interview$|lecture|poetry/i.test(s))) add({ ...field(d, 'radio'), artist: many(d.creator).slice(0, 2).join(', ') });
for (const d of data.bands) if (!/edison|sousa archives/i.test(one(d.title))) add(band(d)); // works of the US government
for (const d of data.net) if (free(d)) add(net(d));
for (const k of 'abcdefghi') for (const d of data[`et_${k}`]) add(show(d, medium.get(d.identifier) || 'live'));
console.log(all.size, 'recordings');

// How big a label is: by its releases on Discogs, or for a netlabel by what it has put on the Archive.
const releases = new Map(); const life = new Map(); for (const x of all.values()) if (x.col) { releases.set(x.col, (releases.get(x.col) || 0) + 1); const l = life.get(x.col) || life.set(x.col, [9999, 0]).get(x.col); l[0] = Math.min(l[0], x.y); l[1] = Math.max(l[1], x.y); }
const labels = existsSync(join(ROOT, 'data/labels.json')) ? JSON.parse(readFileSync(join(ROOT, 'data/labels.json'), 'utf8')) : null;
const discogs = new Map(); if (labels) labels.name.forEach((n, i) => { const k = n.toLowerCase(); if (!discogs.has(k) || labels.n[discogs.get(k)] < labels.n[i]) discogs.set(k, i); });
for (const x of all.values()) { if (x.m === 'off') { x.s = 6; continue; } if (x.self || (x.m !== 'shellac' && x.m !== 'cylinder' && !x.col)) { x.s = 5; continue; } if (x.col) { x.s = sizeOf(releases.get(x.col)); continue; } const i = discogs.get(x.label.toLowerCase()); x.d = i != null ? labels.id[i] : 0; x.s = i != null ? sizeOf(labels.n[i]) : x.label ? 4 : 7; } // 7: nobody wrote the label down

const media = MEDIA; const Y = YEAR - FROM + 1; const n = media.map(() => Array.from({ length: 8 }, () => new Array(Y).fill(0)));
const groups = new Map(); for (const x of all.values()) { if (x.y < FROM || x.y > YEAR) continue; const m = media.indexOf(x.m); n[m][x.s][x.y - FROM]++; if (SLUR.test(x.title)) continue; const k = `${x.y}|${x.m}`; (groups.get(k) || groups.set(k, []).get(k)).push(x); }
const chosen = []; for (const [k, list] of groups) {
  const m = k.split('|')[1]; const max = ROOM[m]; if (m === 'off') { const nights = new Set(); chosen.push(...turns(list.sort((a, b) => b.pop - a.pop).filter((x) => { const a = `${x.artist}|${x.day || x.id}`; return !nights.has(a) && nights.add(a); }), max, (x) => x.artist.toLowerCase())); continue; } // one tape per concert
  const parts = new Map(); for (const x of list) (parts.get(x.s) || parts.set(x.s, []).get(x.s)).push(x); const share = Math.ceil(max / parts.size); const got = []; const spare = [];
  for (const p of parts.values()) { const t = turns(p, max, (x) => (x.col || x.label || x.artist).toLowerCase()); const seen = new Set(); const uniq = t.filter((x) => { const a = `${x.artist}|${x.title}`.toLowerCase(); return !seen.has(a) && seen.add(a); }); got.push(...uniq.slice(0, share)); spare.push(...uniq.slice(share)); }
  chosen.push(...got, ...spare.sort((a, b) => b.pop - a.pop).slice(0, Math.max(0, max - got.length)));
}

// Names of the netlabels that made it.
const cols = [...new Set(chosen.map((x) => x.col).filter(Boolean))]; const nameFile = join(CACHE, 'names.json'); const title = existsSync(nameFile) ? JSON.parse(readFileSync(nameFile, 'utf8')) : {};
for (let i = 0; i < cols.length; i += 40) { const part = cols.slice(i, i + 40).filter((c) => !title[c]); if (!part.length) continue; const j = await get(`https://archive.org/advancedsearch.php?${new URLSearchParams({ q: `mediatype:collection AND identifier:(${part.map((c) => `"${c}"`).join(' OR ')})`, rows: '60', output: 'json' })}&fl[]=identifier&fl[]=title`); for (const d of j.response.docs) title[d.identifier] = String(one(d.title)).replace(/\s*[-–:|]\s*(net ?label|records archive).*$/i, '').trim(); }
writeFileSync(nameFile, JSON.stringify(title)); for (const x of chosen) if (x.col) x.label = title[x.col] || x.col;
for (let i = chosen.length - 1; i >= 0; i--) if (chosen[i].col && COARSE.test(chosen[i].label)) chosen.splice(i, 1);
writeFileSync(join(CACHE, 'heard.json'), JSON.stringify([...new Set([...all.values()].filter((x) => x.label && !x.col).map((x) => x.label))]));

// ---- writing ---------------------------------------------------------------------------------------------

const list = []; const at = new Map(); const labelNo = (x) => { if (!x.label) return -1; const k = `${x.label}|${x.col || ''}`; if (!at.has(k)) { at.set(k, list.length); list.push(x.col ? [x.label, x.s, 0, x.col, releases.get(x.col), ...life.get(x.col)] : [x.label, x.s, x.d || 0]); } return at.get(k); };
const EDGES = [FROM, 1903, 1908, 1913, 1917, 1920, 1922, 1924, 1927, 1959, 1972, 1980, 1987, 1993, 1998, 2002, 2006, 2010, 2014, 2018, 2022, YEAR + 1];
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true }); const shards = []; let bytes = 0;
for (let i = 0; i < EDGES.length - 1; i++) {
  const part = chosen.filter((x) => x.y >= EDGES[i] && x.y < EDGES[i + 1]).sort((a, b) => a.y - b.y || media.indexOf(a.m) - media.indexOf(b.m) || b.pop - a.pop); if (!part.length) continue;
  const text = JSON.stringify(part.map((x) => { const r = [x.id, short(x.title, 90), short(x.artist, 70), labelNo(x), media.indexOf(x.m), x.s, x.y, x.day.slice(5), KINDS.indexOf(x.kind)]; while (r.length > 7 && !r[r.length - 1]) r.pop(); return r; }));
  writeFileSync(join(OUT, `${EDGES[i]}.json`), text); shards.push([EDGES[i], EDGES[i + 1] - 1, part.length]); bytes += text.length;
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ made: new Date().toISOString().slice(0, 10), from: FROM, to: YEAR, media, sizes: [...SIZES, 'off', 'unknown'], kinds: KINDS, all: all.size, kept: chosen.length, n, shards, labels: list }));
console.log(chosen.length, 'kept by name,', (bytes / 1024).toFixed(0), 'KB in', shards.length, 'parts;', list.length, 'labels;', readdirSync(OUT).length, 'files');
for (const [i, m] of media.entries()) console.log(m.padEnd(9), n[i].map((s) => s.reduce((a, b) => a + b, 0)).join(' '));
