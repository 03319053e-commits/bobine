// Builds data/known.json: the artists people listen to most, from ListenBrainz's
// open statistics (CC0), plus known-extra.txt. When an anonymous upload claims to be
// by one of them, the licence on it is almost certainly not theirs to give, so the
// search leaves it out. See app/core/trust.js.
//   node crawler/known.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { norm } from '../app/core/text.js';
import { COMPOSERS } from '../app/core/composers.js';
import { AGENT } from './polite.mjs';

const RANGES = ['all_time', 'year', 'half_yearly', 'quarter', 'month', 'this_year'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// They really do publish music under free licences.
const FREE = ['Nine Inch Nails', 'Kevin MacLeod', 'Chris Zabriskie', 'Jonathan Coulton', 'RAC'].map(norm);

async function page(range, offset) {
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(`https://api.listenbrainz.org/1/stats/sitewide/artists?count=100&offset=${offset}&range=${range}`, { headers: { 'user-agent': AGENT } });
      if (r.status === 204) return [];
      return (await r.json()).payload.artists;
    } catch { await sleep(1500 * (i + 1)); }
  }
  return null;
}
const names = new Set();
for (const range of RANGES) {
  let n = 0;
  for (let o = 0; o < 1000; o += 100) { const l = await page(range, o); if (!l?.length) break; for (const a of l) { names.add(norm(a.artist_name)); n++; } await sleep(700); }
  console.log(range, n, names.size);
}
for (const line of (await readFile(new URL('known-extra.txt', import.meta.url), 'utf8')).split('\n')) if (line && !line.startsWith('#')) for (const n of line.split(/[,，、]/)) names.add(norm(n));
for (const f of FREE) names.delete(f);
for (const c of COMPOSERS) for (const n of c.typed) names.delete(norm(n)); // nobody has Bach under contract
names.delete('');
const list = [...names].filter((n) => n.length > 1 && !['various artists', 'unknown artist', 'unknown', 'traditional'].includes(n)).sort();
await writeFile(new URL('../data/known.json', import.meta.url), JSON.stringify({ source: 'ListenBrainz sitewide statistics (CC0) and crawler/known-extra.txt', names: list }));
console.log(list.length, 'names');
