// Draws the land of the radio dial: Natural Earth (public domain) cut into horizontal
// engraving lines, evenly spaced on a Mercator sheet.
//
//   node crawler/land.mjs                         fetches the outline (world-atlas, 50 m)
//   node crawler/land.mjs --from land-50m.json    uses a copy already on disk
//
// data/land.bin is a list of unsigned LEB128 numbers. For every line, from the top down: how many
// stretches of land it crosses, then where each begins and ends, in hundredths of a degree
// east of 180° W, each number counted from the one before it. app/ui/dial.js reads it.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
const SOURCE = 'https://cdn.jsdelivr.net/npm/world-atlas@2/land-50m.json';
const TOP = 137; const BOTTOM = -74; const STEP = 0.25; // Mercator degrees: about 79.5° N to 58° S

const from = arg('from');
const topo = from ? JSON.parse(await readFile(from, 'utf8')) : await fetch(SOURCE).then((r) => { if (!r.ok) throw new Error(`${r.status} ${SOURCE}`); return r.json(); });

// TopoJSON: every outline is a chain of shared arcs, each stored as small steps.
const { scale: [kx, ky], translate: [tx, ty] } = topo.transform;
const arcs = topo.arcs.map((arc) => { let x = 0; let y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * kx + tx, y * ky + ty]; }); });
const ring = (ids) => ids.flatMap((id, i) => { const arc = id < 0 ? arcs[~id].slice().reverse() : arcs[id]; return i ? arc.slice(1) : arc; });
const rings = topo.objects.land.geometries.flatMap((g) => (g.type === 'Polygon' ? [g.arcs] : g.arcs)).flatMap((p) => p.map(ring));

const RAD = Math.PI / 180;
const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * RAD) / 2)) / RAD;

const lines = Math.round((TOP - BOTTOM) / STEP);
const crossing = Array.from({ length: lines + 1 }, () => []);
for (const r of rings) {
  for (let i = 0; i + 1 < r.length; i++) {
    let [x1, a1] = r[i]; let [x2, a2] = r[i + 1];
    // An edge that jumps across the sheet lies on the date line, written once as 180 and once as -180.
    if (Math.abs(x2 - x1) > 180) { if (Math.abs(x1) > 179.99) x1 = -x1; else if (Math.abs(x2) > 179.99) x2 = -x2; }
    a1 = mercator(a1); a2 = mercator(a2); if (a1 === a2) continue;
    const edge = a1 < a2 ? [a1, a2, x1, x2] : [a2, a1, x2, x1];
    const first = Math.max(0, Math.ceil((TOP - edge[1]) / STEP - 0.5)); const last = Math.min(lines, Math.floor((TOP - edge[0]) / STEP - 0.5));
    for (let k = first; k <= last; k++) crossing[k].push(edge);
  }
}

const numbers = []; let stretches = 0;
for (let k = 0; k < lines; k++) {
  const y = TOP - (k + 0.5) * STEP;
  const xs = crossing[k].filter(([y1, y2]) => y >= y1 && y < y2).map(([y1, y2, x1, x2]) => x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)).sort((a, b) => a - b);
  if (xs.length % 2) console.warn(`line ${k} crosses an open outline`);
  const row = [];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const [a, b] = [xs[i], xs[i + 1]]; if (b - a < 0.08) continue; // too short to engrave
    if (row.length && a - row[row.length - 1] < 0.12) row[row.length - 1] = b; else row.push(a, b); // a gap too narrow to see
  }
  numbers.push(row.length / 2); stretches += row.length / 2; let last = 0;
  for (const x of row) { const v = Math.round(((x + 180) / 360) * 36000); numbers.push(v - last); last = v; }
}

const bytes = [];
for (let v of numbers) { do { bytes.push((v & 127) | (v > 127 ? 128 : 0)); v >>>= 7; } while (v); }
const buf = Buffer.from(bytes);
await writeFile(new URL('../data/land.bin', import.meta.url), buf);
console.log(`wrote ${lines} lines, ${stretches} stretches: ${buf.length} bytes, ${gzipSync(buf, { level: 9 }).length} compressed`);
