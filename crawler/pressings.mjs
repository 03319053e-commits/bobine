// How many records came out, by year, medium and size of label.
//
//   node crawler/pressings.mjs [--dump 20261201] [--cache /somewhere/roomy]
//
// Reads the monthly Discogs dump (CC0, 11 GB) as a stream, so nothing of it is kept on
// disk except a compact table in the cache folder: 28 bytes per release. With that table
// in place the second half takes a minute, which is handy while changing what is counted.
//
// Writes data/pressings.json (the counts), data/pressings.bin (the same per country and
// per style), data/labels.json (labels with their lives) and data/hits.json (the records
// of each year that were pressed most often).
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readSync, closeSync, statSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIZES, sizeOf } from '../app/core/openly.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const DUMP = arg('dump', (() => { const d = new Date(); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}01`; })());
const CACHE = arg('cache', '/tmp/bobine-discogs'); mkdirSync(CACHE, { recursive: true });
const OUT = arg('out', join(ROOT, 'data'));
const log = (...a) => console.log(...a);

export const FROM = 1888;
const SELF = /^(not on label|self[- ]?released?)\b/i;
/** Which track a format belongs on, and the years in which it can really have been made:
    people sometimes enter the year of the recording instead of the year of the disc. */
export const MEDIA = {
  cylinder: { of: ['Cylinder'], from: 1888, to: 1932 },
  shellac: { of: ['Shellac', 'Edison Disc', 'Pathé Disc'], from: 1889, to: 1972 },
  reel: { of: ['Reel-To-Reel'], from: 1949, to: 9999 },
  lp: { of: ['Vinyl'], from: 1931, to: 9999 },
  seven: { of: ['Flexi-disc'], from: 1949, to: 9999 },
  cart: { of: ['8-Track Cartridge', '4-Track Cartridge', 'PlayTape'], from: 1962, to: 9999 },
  cassette: { of: ['Cassette', 'Microcassette', 'Elcaset', 'NT Cassette', 'DCC'], from: 1963, to: 9999 },
  cd: { of: ['CD', 'SACD', 'Hybrid', 'CDV'], from: 1982, to: 9999 },
  cdr: { of: ['CDr'], from: 1988, to: 9999 },
  file: { of: ['File', 'Memory Stick', 'Floppy Disk'], from: 1993, to: 9999 },
};
const TRACKS = Object.keys(MEDIA);
export const STYLES = { Rock: 'rock', Electronic: 'electronic', Pop: 'pop', 'Folk, World, & Country': 'folk', Jazz: 'jazz', Classical: 'classical', 'Hip Hop': 'hiphop', 'Funk / Soul': 'soul', Latin: 'latin', Reggae: 'reggae', 'Non-Music': 'spoken', 'Stage & Screen': 'screen', Blues: 'blues', "Children's": 'children', 'Brass & Military': 'brass' };
// Countries by the names Discogs uses. Those that no longer exist keep a code of their own.
const GONE = { USSR: 'SU', Yugoslavia: 'YU', Czechoslovakia: 'XC', 'German Democratic Republic (GDR)': 'DD', 'Austria-Hungary': 'AH', 'Serbia and Montenegro': 'YU', Rhodesia: 'ZW', Zaire: 'CD', 'Czech Republic': 'CZ', Serbia: 'RS', Germany: 'DE', Vietnam: 'VN', US: 'US', UK: 'GB', Turkey: 'TR', 'Bosnia & Herzegovina': 'BA', Macedonia: 'MK', 'Trinidad & Tobago': 'TT', 'Ivory Coast': 'CI', Burma: 'MM', "Democratic Republic of the Congo": 'CD', 'Congo, Democratic Republic of the': 'CD', 'Hong Kong': 'HK', Macau: 'MO', Palestine: 'PS', Reunion: 'RE', Curaçao: 'CW', 'Netherlands Antilles': 'CW', 'British Virgin Islands': 'VG', 'Sao Tome and Principe': 'ST' };
const codes = (() => { const m = new Map(Object.entries(GONE)); const names = new Intl.DisplayNames(['en'], { type: 'region' }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b); let n; try { n = names.of(c); } catch { continue; } if (new Intl.Locale(`und-${c}`).region !== c) continue; /* DD and CS are other names for DE and RS */ if (n && n !== c && !m.has(n) && !/unknown|outlying|pseudo/i.test(n)) m.set(n, c); } return m; })();
const text = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&');
export const plain = (s) => s.replace(/ \(\d+\)$/, ''); // "Vocalion (2)": Discogs numbers namesakes

// ---- first half: the dump → a table ---------------------------------------------------------

const REC = 28;
async function open(kind) {
  const local = arg(kind); if (local) return createReadStream(local, { highWaterMark: 1 << 20 }).pipe(createGunzip({ chunkSize: 1 << 20 }));
  const url = `https://data.discogs.com/?download=data%2F${DUMP.slice(0, 4)}%2Fdiscogs_${DUMP}_${kind}.xml.gz`; log('reading', url);
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}. Is there a dump for ${DUMP}?`);
  return Readable.fromWeb(r.body).pipe(createGunzip({ chunkSize: 1 << 20 }));
}
/** Hands over one record at a time as a Buffer, whatever the chunks look like. */
async function* records(stream, head, tail) {
  let rest = Buffer.alloc(0);
  for await (const chunk of stream) {
    const b = rest.length ? Buffer.concat([rest, chunk]) : chunk; let p = 0;
    for (;;) { const a = b.indexOf(head, p); if (a < 0) { p = Math.max(p, b.length - head.length); break; } const z = b.indexOf(tail, a); if (z < 0) { p = a; break; } yield b.subarray(a, z); p = z + tail.length; }
    rest = Buffer.from(b.subarray(p));
  }
}
async function scan() {
  const dict = { format: new Map(), genre: new Map(), country: new Map() }; const seen = { format: [], genre: [], country: [] };
  const look = (k, s) => { const d = dict[k]; let i = d.get(s); if (i === undefined) d.set(s, i = d.size); seen[k][i] = (seen[k][i] || 0) + 1; return i; };
  const out = createWriteStream(join(CACHE, 'releases.part')); let buf = Buffer.alloc(REC * 65536); let n = 0; let total = 0;
  const cut = (b, from, a, z) => { const i = b.indexOf(a, from); if (i < 0) return null; const s = i + a.length; const e = b.indexOf(z, s); return e < 0 ? null : { s: b.toString('utf8', s, e), e }; };
  for await (const b of records(await open('releases'), Buffer.from('<release id="'), Buffer.from('</release>'))) {
    let at = 0; const id = parseInt(b.toString('latin1', 13, 24), 10); let label = 0; let l2 = 0; let medium = 65535; let genre = 65535; let country = 65535; let year = 0; let master = 0; let main = 0; let flags = 0;
    const ls = b.indexOf('<labels>'); if (ls >= 0) { const le = b.indexOf('</labels>', ls); for (const m of b.toString('latin1', ls, le).matchAll(/ id="(\d+)"/g)) { if (!label) label = +m[1]; else if (!l2 && +m[1] !== label) l2 = +m[1]; } at = le; }
    const fs = b.indexOf('<formats>', at);
    if (fs >= 0) {
      const fe = b.indexOf('</formats>', fs); at = fe; let first = null;
      for (const f of b.toString('utf8', fs, fe).split('<format name="').slice(1)) {
        const name = f.slice(0, f.indexOf('"')); const wrap = name === 'Box Set' || name === 'All Media'; const i = look('format', name);
        if (!first || (first.wrap && !wrap)) { first = { wrap }; medium = i; flags = name === 'Vinyl' ? (f.includes('>7"<') ? 1 : f.includes('>LP<') ? 2 : f.includes('>12"<') ? 3 : f.includes('>10"<') ? 4 : 0) : 0; if (f.includes('>78 RPM<')) flags |= 8; }
      }
    }
    const g = cut(b, at, '<genre>', '<'); if (g) { genre = look('genre', g.s); at = g.e; }
    const c = cut(b, at, '<country>', '<'); if (c) { country = look('country', c.s); at = c.e; }
    const y = cut(b, at, '<released>', '<'); if (y) { year = /^\d{4}/.test(y.s) ? +y.s.slice(0, 4) : 0; at = y.e; }
    const m = cut(b, at, '<master_id', '</master_id>'); if (m) { main = m.s.startsWith(' is_main_release="true"') ? 1 : 0; master = +m.s.slice(m.s.indexOf('>') + 1); }
    const o = n * REC; buf.writeUInt32LE(id, o); buf.writeUInt32LE(label, o + 4); buf.writeUInt32LE(master, o + 8); buf.writeUInt32LE(l2, o + 12); buf.writeUInt16LE(year, o + 16); buf.writeUInt16LE(country, o + 18); buf.writeUInt16LE(medium, o + 20); buf.writeUInt16LE(genre, o + 22); buf[o + 24] = flags; buf[o + 25] = main; buf[o + 26] = buf[o + 27] = 0;
    if (++n === 65536) { if (!out.write(buf)) await new Promise((r) => out.once('drain', r)); buf = Buffer.alloc(REC * 65536); n = 0; }
    if (++total % 2e6 === 0) log(' ', total.toLocaleString('en'), 'releases');
  }
  out.write(buf.subarray(0, n * REC)); await new Promise((r) => out.end(r));
  writeFileSync(join(CACHE, 'dict.tsv'), Object.entries(dict).flatMap(([k, d]) => [...d].map(([s, i]) => `${k}\t${i}\t${seen[k][i]}\t${s}`)).join('\n'));
  renameSync(join(CACHE, 'releases.part'), join(CACHE, 'releases.bin')); log('table written:', total.toLocaleString('en'), 'releases');
}
async function names() {
  const file = join(CACHE, 'labels.tsv'); if (!existsSync(file)) {
    const rows = []; const add = (s) => { const id = /^<label><id>(\d+)<\/id>/.exec(s); const name = /<name>([^<]*)<\/name>/.exec(s); if (id && name) rows.push(`${id[1]}\t${/<parentLabel id="(\d+)"/.exec(s)?.[1] || ''}\t${text(name[1])}`); };
    let rest = ''; const dec = new TextDecoder(); // records are only told apart by where the next one starts: labels contain <label> themselves
    for await (const chunk of await open('labels')) { const parts = (rest + dec.decode(chunk, { stream: true })).split('\n<label><id>'); rest = parts.pop(); if (parts.length) { add(parts[0].startsWith('<label>') ? parts[0] : `<label><id>${parts[0].replace(/^<labels>\s*<label><id>/, '')}`); for (const p of parts.slice(1)) add(`<label><id>${p}`); } if (parts.length) rest = `<label><id>${rest}`; }
    add(rest); writeFileSync(file, rows.join('\n')); log(rows.length.toLocaleString('en'), 'label names');
  }
  const name = new Map(); for (const l of readFileSync(file, 'utf8').split('\n')) { const [id, , ...n] = l.split('\t'); name.set(+id, n.join('\t')); }
  return name;
}

// ---- second half: the table → counts -----------------------------------------------------------

function* rows() {
  const f = join(CACHE, 'releases.bin'); const size = statSync(f).size; const fd = openSync(f, 'r'); const step = REC * 500000; const b = Buffer.alloc(step);
  for (let at = 0; at < size; at += step) { const got = readSync(fd, b, 0, step, at); const v = new DataView(b.buffer, b.byteOffset, got); for (let o = 0; o < got; o += REC) yield [v, o]; }
  closeSync(fd);
}
/** Numbers with long runs of nothing: n+1 as a varint, or 0 followed by how many zeros. */
export function pack(list) {
  const out = []; const put = (n) => { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); };
  for (let i = 0; i < list.length; i++) { if (list[i]) { put(list[i] + 1); continue; } let k = 1; while (i + k < list.length && !list[i + k]) k++; put(0); put(k); i += k - 1; }
  return Buffer.from(out);
}

async function count() {
  const name = await names(); const D = { format: [], genre: [], country: [] };
  for (const l of readFileSync(join(CACHE, 'dict.tsv'), 'utf8').split('\n')) { const [k, i, , s] = l.split('\t'); if (D[k]) D[k][i] = text(s); }
  const medium = D.format.map((f) => TRACKS.findIndex((k) => MEDIA[k].of.includes(f))); const style = D.genre.map((g) => STYLES[g]); const land = D.country.map((c) => codes.get(c) || null);
  const seven = TRACKS.indexOf('seven'); const lp = TRACKS.indexOf('lp'); const shellac = TRACKS.indexOf('shellac');

  // How big is every label?
  let all = 0; let top = 0; for (const [v, o] of rows()) { all++; top = Math.max(top, v.getUint32(o + 4, true)); }
  const total = new Uint32Array(top + 1); let hi = 0; for (const [v, o] of rows()) { total[v.getUint32(o + 4, true)]++; hi = Math.max(hi, v.getUint32(o + 8, true)); }
  const cls = new Uint8Array(top + 1); const families = [0, 0, 0, 0, 0, 0]; for (let i = 1; i <= top; i++) if (total[i]) { cls[i] = SELF.test(name.get(i) || '') ? 5 : sizeOf(total[i]); families[cls[i]]++; } cls[0] = 5;

  const TO = Number(DUMP.slice(0, 4)); const Y = TO - FROM + 1; const T = TRACKS.length; const S = SIZES.length; const cube = () => new Uint32Array(T * S * Y);
  const sum = cube(); const byLand = new Map(); const byStyle = new Map(); const other = new Uint32Array(Y); let dated = 0; let odd = 0;
  const first = new Uint16Array(top + 1).fill(9999); const last = new Uint16Array(top + 1); const at = new Map(); // label*year → how many
  const versions = new Uint32Array(hi + 1); const main = new Map();
  for (const [v, o] of rows()) {
    const l = v.getUint32(o + 4, true); const y = v.getUint16(o + 16, true); const flags = v.getUint8(o + 24); let m = medium[v.getUint16(o + 20, true)] ?? -1; const master = v.getUint32(o + 8, true);
    if (m === lp && (flags & 7) === 1) m = seven; if (m === lp && (flags & 8) && y < 1960) m = shellac; // a "vinyl" 78 of the forties
    if (master) { versions[master]++; if (v.getUint8(o + 25)) main.set(master, [l, m, y]); }
    if (y < FROM || y > TO) continue; if (m < 0) { other[y - FROM]++; dated++; continue; }
    const r = MEDIA[TRACKS[m]]; if (y < r.from || y > r.to) { odd++; continue; }
    dated++; const i = (m * S + cls[l]) * Y + y - FROM; sum[i]++;
    const c = land[v.getUint16(o + 18, true)]; if (c) { let q = byLand.get(c); if (!q) byLand.set(c, q = cube()); q[i]++; }
    const g = style[v.getUint16(o + 22, true)]; if (g) { let q = byStyle.get(g); if (!q) byStyle.set(g, q = cube()); q[i]++; }
    if (cls[l] < 5) { if (y < first[l]) first[l] = y; if (y > last[l]) last[l] = y; const k = l * 256 + y - FROM; at.set(k, (at.get(k) || 0) + 1); }
  }
  log(all.toLocaleString('en'), 'releases,', dated.toLocaleString('en'), 'with a usable year,', odd, 'with an impossible one');

  // The lives of labels: how many were around each year, and how many were new.
  const active = Array.from({ length: 5 }, () => new Uint32Array(Y)); const born = Array.from({ length: 5 }, () => new Uint32Array(Y)); const best = new Map(); // year*class → top labels
  for (const [k, n] of at) { const l = Math.floor(k / 256); const y = k % 256; const c = cls[l]; active[c][y]++; const q = y * 8 + c; const b = best.get(q) || best.set(q, []).get(q); b.push([n, l]); if (b.length > 400) { b.sort((x, z) => z[0] - x[0]); b.length = 60; } }
  for (let l = 1; l <= top; l++) if (last[l]) born[cls[l]][first[l] - FROM]++;
  const keep = new Set(); for (let l = 1; l <= top; l++) if (total[l] >= 1500 && cls[l] < 5 && last[l]) keep.add(l);
  const leaders = []; for (let y = 0; y < Y; y++) leaders.push([0, 1, 2, 3, 4].map((c) => { const b = (best.get(y * 8 + c) || []).sort((x, z) => z[0] - x[0] || x[1] - z[1]).slice(0, c < 3 ? 4 : 3); for (const [, l] of b) keep.add(l); return b.map(([n, l]) => [l, n]); }));
  const extra = arg('also') && existsSync(arg('also')) ? JSON.parse(readFileSync(arg('also'), 'utf8')) : []; const byName = new Map(); // labels that can be heard here
  if (extra.length) { const want = new Set(extra.map((s) => s.toLowerCase())); for (let l = 1; l <= top; l++) if (total[l] && cls[l] < 5) { const s = plain(name.get(l) || '').toLowerCase(); if (want.has(s) && (!byName.has(s) || total[byName.get(s)] < total[l])) byName.set(s, l); } for (const l of byName.values()) keep.add(l); }
  const spans = new Map([...keep].map((l) => [l, new Uint32Array(Math.ceil(Y / 5))])); const mix = new Map([...keep].map((l) => [l, [new Uint32Array(T), new Map(), new Map()]]));
  for (const [k, n] of at) { const s = spans.get(Math.floor(k / 256)); if (s) s[Math.floor((k % 256) / 5)] += n; }
  for (const [v, o] of rows()) { const q = mix.get(v.getUint32(o + 4, true)); if (!q) continue; let m = medium[v.getUint16(o + 20, true)] ?? -1; if (m === lp && (v.getUint8(o + 24) & 7) === 1) m = seven; if (m >= 0) q[0][m]++; const c = land[v.getUint16(o + 18, true)]; if (c) q[1].set(c, (q[1].get(c) || 0) + 1); const g = style[v.getUint16(o + 22, true)]; if (g) q[2].set(g, (q[2].get(g) || 0) + 1); }
  const ids = [...keep].sort((a, b) => total[b] - total[a]); const pos = new Map(ids.map((l, i) => [l, i])); const most = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const digit = (n, max) => (n ? Math.max(1, Math.round(Math.sqrt(n / max) * 35)).toString(36) : '0');
  const labels = { made: new Date().toISOString().slice(0, 10), from: FROM, id: ids, name: ids.map((l) => plain(name.get(l) || '?')), n: ids.map((l) => total[l]), first: ids.map((l) => first[l]), last: ids.map((l) => last[l]), land: ids.map((l) => most(mix.get(l)[1])), style: ids.map((l) => most(mix.get(l)[2])), media: ids.map((l) => { const m = mix.get(l)[0]; const s = m.reduce((a, b) => a + b, 0) || 1; return [...m].map((x) => Math.round((x / s) * 35).toString(36)).join(''); }), life: ids.map((l) => { const s = spans.get(l); const max = Math.max(...s); return [...s].map((x) => digit(x, max)).join(''); }), years: leaders.map((y) => y.map((c) => c.map(([l, n]) => [pos.get(l), n]))) };

  const cubes = [['land', byLand], ['style', byStyle]].flatMap(([k, m]) => [...m].map(([id, c]) => [k, id, c, c.reduce((a, b) => a + b, 0)]).filter((x) => x[3] >= (k === 'land' ? 3000 : 1)).sort((a, b) => b[3] - a[3])); const parts = []; let off = 0;
  const index = cubes.map(([k, id, c, n]) => { const b = pack(c); parts.push(b); const e = [k, id, n, off, b.length]; off += b.length; return e; });
  const grid = (c) => TRACKS.map((_, m) => SIZES.map((__, s) => [...c.subarray((m * S + s) * Y, (m * S + s + 1) * Y)]));
  const save = (f, x) => { writeFileSync(join(OUT, f), x); log(f, (Buffer.byteLength(x) / 1024).toFixed(0), 'KB'); };
  save('pressings.json', JSON.stringify({ made: labels.made, dump: `${DUMP.slice(0, 4)}-${DUMP.slice(4, 6)}-${DUMP.slice(6)}`, all, dated, from: FROM, to: TO, media: TRACKS, sizes: SIZES, families, n: grid(sum), other: [...other], active: active.map((a) => [...a]), born: born.map((a) => [...a]), index }));
  save('pressings.bin', Buffer.concat(parts)); save('labels.json', JSON.stringify(labels));

  // The records of a year that were pressed again and again.
  const years = Array.from({ length: Y }, () => []); const rx = { id: /^<master id="(\d+)"/, year: /<year>(\d{4})<\/year>/, title: /<\/genres>[\s\S]*?<title>([^<]*)<\/title>|<title>([^<]*)<\/title>/ };
  for await (const b of records(await open('masters'), Buffer.from('<master id="'), Buffer.from('</master>'))) {
    const s = b.toString('utf8'); const id = +rx.id.exec(s)[1]; const n = versions[id] || 0; if (n < 3) continue; const y = +(rx.year.exec(s)?.[1] || 0); if (y < FROM || y > TO) continue;
    const list = years[y - FROM]; if (list.length >= 12 && n <= list[list.length - 1][0]) continue;
    const vids = s.indexOf('<videos>'); const head = vids > 0 ? s.slice(0, vids) : s; const ar = /<artists>([\s\S]*?)<\/artists>/.exec(head)?.[1] || ''; const who = [...ar.matchAll(/<artist>[\s\S]*?<name>([^<]*)<\/name>(?:<anv>[^<]*<\/anv>)?(?:<join>([^<]*)<\/join>)?/g)].slice(0, 3).map((x) => plain(text(x[1]))).join(', ');
    const t = [...head.replace(ar, '').matchAll(/<title>([^<]*)<\/title>/g)].pop(); const g = STYLES[text(/<genre>([^<]*)</.exec(head)?.[1] || '')] || '';
    const [l, m] = main.get(id) || []; list.push([n, id, text(t?.[1] || ''), who, l ? plain(name.get(l) || '') : '', m ?? -1, g]); list.sort((a, c) => c[0] - a[0]); if (list.length > 12) list.length = 12;
  }
  save('hits.json', JSON.stringify({ made: labels.made, from: FROM, media: TRACKS, years: years.map((l) => l.slice(0, 10)) }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (!existsSync(join(CACHE, 'releases.bin'))) await scan(); await count(); }
