// The timeline of records: how many came out (Discogs), and which can be heard here (open
// recordings at the Internet Archive). Runs in the worker; the page only gets what it draws.
import { getJSON } from './http.js';
import { licenseFromUrl } from './model.js';
import { MEDIA, SIZES, KINDS, SLUR, sizeOf, lastFree, opensOn, fromListing } from './openly.js';
import { pastFind } from './air.js';

// The two files the front page cannot do without are spelled out: that is how sw.js finds what to keep for offline.
const FRONT = { 'pressings.json': new URL('../../data/pressings.json', import.meta.url), 'records/index.json': new URL('../../data/records/index.json', import.meta.url) };
const at = (name) => FRONT[name] || new URL(`../../data/${name}`, import.meta.url);
const memo = new Map();
/** One of the site's own data files, fetched once. */
export function data(name, as = 'json') {
  if (!memo.has(name)) memo.set(name, fetch(at(name)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return as === 'json' ? r.json() : r.arrayBuffer(); }).catch((e) => { memo.delete(name); throw e; }));
  return memo.get(name);
}
const ARCHIVE = 'https://archive.org'; const enc = encodeURIComponent; const OFF = MEDIA.indexOf('off');
const index = () => data('records/index.json');

/** Numbers with long runs of nothing, as crawler/pressings.mjs packs them. */
export function unpack(bytes, n) {
  const out = new Uint32Array(n); let i = 0; let o = 0; const next = () => { let v = 0; let s = 1; let b; do { b = bytes[i++]; v += (b & 127) * s; s *= 128; } while (b & 128); return v; };
  while (i < bytes.length && o < n) { const v = next(); if (v) out[o++] = v - 1; else o += next(); }
  return out;
}

/** Everything the first drawing needs: n[medium][size] = numbers by year. */
export async function tlOpen() {
  const [p, r] = await Promise.all([data('pressings.json'), index()]); const Y = r.to - r.from + 1; const pad = (a) => { const x = new Uint32Array(Y); x.set(a.slice(0, Y)); return x; };
  const n = p.n.map((m) => m.map(pad)); n.push(SIZES.map((_, s) => (s === 5 ? pad(r.n[OFF][6]) : new Uint32Array(Y)))); // tapes outside the trade: nobody's label
  const play = MEDIA.map((_, m) => { const a = new Uint32Array(Y); for (const s of r.n[m]) s.forEach((v, i) => { a[i] += v; }); return a; });
  const free = lastFree(); for (let y = free + 1; y <= 1946; y++) { play[0][y - r.from] = 0; play[1][y - r.from] = 0; }
  return { from: r.from, to: r.to, dump: p.dump, all: p.all, dated: p.dated, families: p.families, n, play, other: pad(p.other), active: p.active.map(pad), born: p.born.map(pad), openly: r.all, free, lands: p.index.filter((e) => e[0] === 'land').map((e) => [e[1], e[2]]), styles: p.index.filter((e) => e[0] === 'style').map((e) => [e[1], e[2]]) };
}
/** The same grid for one country or one style. */
export async function tlSlice({ kind, id }) {
  const [p, b, r] = await Promise.all([data('pressings.json'), data('pressings.bin', 'bytes'), index()]); const e = p.index.find((x) => x[0] === kind && x[1] === id); if (!e) throw new Error('Not found');
  const Y = p.to - p.from + 1; const T = p.media.length; const S = p.sizes.length; const all = unpack(new Uint8Array(b, e[3], e[4]), T * S * Y); const wide = r.to - r.from + 1;
  const n = Array.from({ length: T }, (_, m) => Array.from({ length: S }, (__, s) => { const a = new Uint32Array(wide); a.set(all.subarray((m * S + s) * Y, (m * S + s + 1) * Y).subarray(0, wide)); return a; })); n.push(Array.from({ length: S }, () => new Uint32Array(wide)));
  return { n, total: e[2] };
}

// ---- things to hear ----------------------------------------------------------------------------

const lic = (m, d) => licenseFromUrl(d?.licenseurl) || (m === 'off' ? 'Live Music Archive' : m === 'shellac' || m === 'cylinder' ? 'Public domain' : null);
/** A row of the list. Which file of the item it stands for is settled when it is played (sources/archive.js). */
function track(x) {
  const show = x.m === 'off' && x.kind !== 'field'; const whole = show || !['shellac', 'cylinder', 'off'].includes(x.m);
  return {
    kind: 'track', key: `archive:${x.id}`, src: 'archive', id: x.id, title: x.title, artist: x.artist, artistRef: null, album: null, albumRef: whole ? { src: 'archive', id: x.id } : null, duration: null, stub: true,
    date: x.day ? `${x.y}-${x.day.slice(-5)}` : String(x.y), art: `${ARCHIVE}/services/img/${enc(x.id)}`, link: `${ARCHIVE}/details/${enc(x.id)}`, license: x.lic || lic(x.m), origin: 'Internet Archive', dl: true, variants: [],
    tl: { y: x.y, m: x.m, s: x.s, label: x.label || '', lab: x.lab || '', k: x.kind || '' },
  };
}
const part = async (r, k) => { const [a] = r.shards[k]; const list = await data(`records/${a}.json`); if (!list.ready) { list.ready = list.map((e) => { const l = r.labels[e[3]]; return { id: e[0], title: e[1], artist: e[2], label: l?.[0] || '', lab: l ? (l[3] ? `a:${l[3]}` : l[2] ? `d:${l[2]}` : '') : '', m: MEDIA[e[4]], s: e[5], y: e[6], day: e[7] || '', kind: KINDS[e[8] || 0] }; }); } return list.ready; };
const shut = (x) => (x.m === 'shellac' || x.m === 'cylinder') && x.y > lastFree();
async function ofYear(y) { const r = await index(); const k = r.shards.findIndex(([a, b]) => y >= a && y <= b); return k < 0 ? [] : (await part(r, k)).filter((x) => x.y === y && !shut(x)); }
const fits = (m, s) => (x) => (!m || x.m === m) && (s == null || x.s === s);
/** Several media in one list, each spread over it evenly, and so are records nobody noted the label of. */
const mix = (list) => { const g = {}; for (const x of list) (g[x.m + (x.s === 7 ? '?' : '')] ||= []).push(x); return Object.values(g).flatMap((l) => l.map((x, i) => [(i + 0.5) / l.length, x])).sort((a, b) => a[0] - b[0]).map((p) => p[1]); };
/** Broadcasts of the year, for the decades when nothing else is free. */
async function onAir(y, n = 40) { const r = await pastFind({ g: { from: y }, n: 400 }).catch(() => ({ list: [], total: 0 })); const music = r.list.filter((x) => x.past === 'music'); return { total: r.total, list: [...music, ...r.list.filter((x) => x.past !== 'music')].slice(0, n) }; }

export async function tlYear({ y, m = '', s = null }) {
  const r = await index(); const i = y - r.from; const mine = (await ofYear(y)).filter(fits(m, s)); let list = mix(mine).map(track); let total = 0;
  MEDIA.forEach((k, j) => { if (m && k !== m) return; if ((k === 'shellac' || k === 'cylinder') && y > lastFree()) return; r.n[j].forEach((c, q) => { if (s == null || q === s) total += c[i] || 0; }); });
  const air = (!m || m === 'off') && s == null ? await onAir(y, list.length ? 6 : 40) : { total: 0, list: [] }; if (list.length < 30 || m === 'off') { list = list.length ? [...list, ...air.list] : air.list; total += air.total; }
  return { list, total, air: air.total, opens: opensOn(y), more: total > list.length && mine.length > 0 };
}

/** Labels at work in a year, and the records of that year that were pressed again and again. */
export async function tlFacts({ y }) {
  const [l, h] = await Promise.all([data('labels.json'), data('hits.json')]); const i = y - l.from;
  return { labels: (l.years[i] || []).map((c) => c.map(([k, n]) => ({ id: `d:${l.id[k]}`, name: l.name[k], n, total: l.n[k], land: l.land[k] }))), hits: (h.years[i] || []).map(([n, id, title, artist, label, m, style]) => ({ n, id, title, artist, label, m: h.media[m] || '', style })) };
}

const WHERE = { cylinder: 'collection:cylindertransfer', shellac: 'collection:78rpm', off: '(collection:etree OR collection:lomaxky)', cassette: 'collection:netlabels AND subject:(cassette OR tape)', file: 'collection:netlabels', cdr: 'collection:netlabels AND subject:(cdr OR "cd-r")' };
const FIELDS = ['identifier', 'title', 'creator', 'year', 'date', 'publisher', 'collection', 'downloads', 'licenseurl', 'subject', 'num_reviews', 'publicdate'];
async function ask(q, { page = 1, rows = 60, sort = 'downloads desc', signal }) {
  const p = new URLSearchParams({ q, rows: String(rows), page: String(page), output: 'json' }); for (const f of FIELDS) p.append('fl[]', f); if (sort) p.append('sort[]', sort);
  const j = await getJSON(`${ARCHIVE}/advancedsearch.php?${p}`, { signal, timeout: 25000 }); const { labels } = await index(); const size = new Map(labels.filter((l) => !l[3]).map((l) => [l[0].toLowerCase(), l])); const nets = new Map(labels.filter((l) => l[3]).map((l) => [l[3], l]));
  const docs = j.response?.docs || []; const list = docs.map(fromListing).filter((x) => x && x.y && x.title && !SLUR.test(x.title) && !shut(x)); const known = await data('labels.json').catch(() => null);
  for (const x of list) {
    if (x.m === 'off') { x.s = 6; continue; } if (x.col) { const l = nets.get(x.col); x.label = l ? l[0] : x.col; x.s = l ? l[1] : 4; x.lab = `a:${x.col}`; continue; }
    const l = size.get(x.label.toLowerCase()); const k = !known || !x.label ? -1 : l?.[2] ? known.id.indexOf(l[2]) : known.name.indexOf(x.label); x.s = l ? l[1] : k >= 0 ? sizeOf(known.n[k]) : x.label ? 4 : 7; x.lab = k >= 0 ? `d:${known.id[k]}` : '';
  }
  return { list, total: j.response?.numFound || 0, more: page * rows < Math.min(9000, j.response?.numFound || 0) };
}
/** The rest of a year, asked of the Archive itself. */
export async function tlMore({ y, m = '', s = null, page = 1 }, _e, signal) {
  const kinds = m ? [m] : y <= lastFree() ? ['shellac', 'cylinder'] : y < 1995 ? ['off'] : ['off', 'file']; const when = (k) => (k === 'file' ? `(year:${y} OR (publicdate:[${y}-01-01 TO ${y}-12-31] AND NOT year:[1800 TO 2100]))` : `year:${y}`); const q = kinds.map((k) => `(${WHERE[k] || WHERE.file} AND ${when(k)})`).join(' OR ');
  const r = await ask(q, { page, signal }); return { ...r, list: r.list.filter(fits(m, s)).map(track) };
}

const lucky = (list, rand = Math.random) => { const w = list.map((_, i) => 1 / (1 + i * 0.06)); let t = rand() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) { t -= w[i]; if (t <= 0) return list[i]; } return list[list.length - 1]; };
/** One recording of a year, the better known the likelier. */
export async function tlOne({ y, m = '', s = null, not = '' }) {
  const list = (await ofYear(y)).filter(fits(m, s)).filter((x) => x.id !== not); if (list.length) { const g = [...new Set(list.map((x) => x.m))]; const k = g[Math.floor(Math.random() * g.length)]; return track(lucky(list.filter((x) => x.m === k))); }
  if (s != null || (m && m !== 'off')) return null; const a = (await onAir(y, 60)).list; return a.length ? a[Math.floor(Math.random() * a.length)] : null;
}
/** One recording from every year: a hundred and thirty years in an evening. */
export async function tlThrough({ from, to, m = '', s = null }) {
  const r = await index(); const end = Math.min(to || r.to, r.to); const out = []; await Promise.all(r.shards.map(([, b], k) => (b >= from ? part(r, k).catch(() => null) : null))); // all the lists at once, not one after another
  for (let y = from; y <= end; y++) { const x = await tlOne({ y, m, s }).catch(() => null); if (x) out.push(x); }
  return out;
}

// ---- labels ---------------------------------------------------------------------------------------

// A label is addressed by its number at Discogs, or by its collection at the Archive, so a link to it outlives the next edition of the lists.
const house = (l, k) => ({ id: `d:${l.id[k]}`, no: l.id[k], name: l.name[k], n: l.n[k], s: sizeOf(l.n[k]), first: l.first[k], last: l.last[k], land: l.land[k], style: l.style[k], media: l.media[k], life: l.life[k] });
const netlabel = (e) => ({ id: `a:${e[3]}`, no: 0, name: e[0], n: e[4], s: e[1], first: e[5], last: e[6], land: '', style: '', media: '', life: '', net: true });
let folk = null;
async function houses() { if (!folk) { const [l, r] = await Promise.all([data('labels.json'), index()]); const a = l.id.map((_, k) => house(l, k)); const b = r.labels.filter((e) => e[3]).map(netlabel); folk = { from: l.from, list: [...a, ...b] }; for (const x of folk.list) x.flat = x.name.toLowerCase(); } return folk; }
export async function labFind({ q = '', s = null, y = 0, sort = 'size', from = 0, n = 60 }) {
  const { list, from: f } = await houses(); const w = q.toLowerCase().trim(); const hit = list.filter((x) => (s == null || x.s === s) && (!y || (x.first <= y && x.last >= y)) && (!w || x.flat.includes(w)));
  const by = { size: (a, b) => b.n - a.n, first: (a, b) => a.first - b.first || b.n - a.n, long: (a, b) => b.last - b.first - (a.last - a.first) || b.n - a.n, name: (a, b) => a.name.localeCompare(b.name) }[sort]; hit.sort(w ? (a, b) => Number(b.flat.startsWith(w)) - Number(a.flat.startsWith(w)) || b.n - a.n : by);
  return { total: hit.length, all: list.length, from: f, list: hit.slice(from, from + n) };
}
/** One label, with what of it can be heard. */
export async function labOne({ id }, _e, signal) { const { list, from } = await houses(); return { ...(list.find((l) => l.id === id) || await stranger(id, signal)), from }; }
/** A netlabel that isn't on the list, looked up at the Archive: its name, how much it put there, and when. */
async function stranger(id, signal) {
  const col = id.slice(2); if (!/^a:[\w.-]{2,100}$/.test(id)) throw new Error('Not found'); const its = `collection:${col} AND mediatype:audio`;
  const look = async (q, field, sort) => (await getJSON(`${ARCHIVE}/advancedsearch.php?${new URLSearchParams([['q', q], ['rows', '1'], ['output', 'json'], ['fl[]', field], ...(sort ? [['sort[]', sort]] : [])])}`, { signal, timeout: 25000 })).response;
  const [name, a, b] = await Promise.all([look(`identifier:${col}`, 'title'), look(its, 'publicdate', 'publicdate asc'), look(its, 'publicdate', 'publicdate desc')]); const on = (r) => Number(String(r.docs[0]?.publicdate).slice(0, 4)) || new Date().getFullYear(); const n = b?.numFound; if (!n) throw new Error('Not found');
  return netlabel([String(name?.docs?.[0]?.title || col), sizeOf(n), 0, col, n, on(a), on(b)]);
}
export async function labMore({ id, page = 1 }, _e, signal) {
  if (id.startsWith('a:')) { const r = await ask(`collection:${id.slice(2)} AND mediatype:audio`, { page, signal, rows: 40 }); return { ...r, list: r.list.map(track) }; }
  const x = await labOne({ id }); if (x.first > lastFree()) return { list: [], total: 0, more: false }; const name = x.name.replace(/"/g, ''); const short = name.replace(/ Records?$/, ''); const words = [...new Set([name, short])].map((n) => `"${n}"`).join(' OR ');
  const r = await ask(`collection:78rpm AND year:[1888 TO ${lastFree()}] AND (publisher:(${words}) OR (collection:hessel-digital-library AND subject:"${short.toLowerCase()}"))`, { page, signal, rows: 40 }); return { ...r, list: r.list.map(track) };
}
