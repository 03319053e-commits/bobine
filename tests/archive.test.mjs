// The timeline and the markets: reading listings, packing counts, dates, statistics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MEDIA, SIZES, KINDS, sizeOf, lastFree, opensOn, disc, cylinder, show, net, field, fromListing, labelOf, SLUR, pickOne } from '../app/core/openly.js';
import { unpack } from '../app/core/records.js';
import { pack, MEDIA as TRACKS } from '../crawler/pressings.mjs';
import { points, yearEnd, stats } from '../app/core/markets.js';
import { THINGS, GROUPS } from '../app/core/quotes.js';
import { ticks } from '../app/ui/chart.js';
import { packsForTest as words } from '../app/i18n.js';

const json = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));

test('one more year of records is free every New Year', () => {
  assert.equal(lastFree(new Date(2026, 11, 31)), 1925); assert.equal(lastFree(new Date(2027, 0, 1)), 1926);
  assert.equal(opensOn(1925, new Date(2026, 11, 23)), null); assert.equal(opensOn(1926, new Date(2026, 11, 23)), '2027-01-01'); assert.equal(opensOn(1926, new Date(2027, 0, 1)), null);
  assert.equal(opensOn(1946), '2047-01-01'); assert.equal(opensOn(1950), '2061-01-01'); assert.equal(opensOn(1965), '2067-02-15'); assert.equal(opensOn(1980), null);
});

test('a disc from a listing', () => {
  const d = { identifier: '78_x', title: 'HOLY NIGHT, PEACEFUL NIGHT', creator: ['STRAND MALE QUARTETTE', 'Franz Gruber'], year: 1923, publisher: 'pathe freres', collection: ['georgeblood', '78rpm'] };
  assert.deepEqual([disc(d).title, disc(d).artist, disc(d).label, disc(d).m, disc(d).y], ['Holy Night, Peaceful Night', 'Strand Male Quartette', 'Pathé', 'shellac', 1923]);
  assert.equal(disc({ ...d, collection: ['78rpm'], publisher: '' }), null, 'a private upload from the twenties without a label is not trusted');
  assert.ok(disc({ ...d, collection: ['78rpm'], publisher: '', year: 1910 })); assert.equal(disc({ ...d, title: 'Budget label recordings 1925-1935' }), null);
  const loc = disc({ identifier: 'loc-jukebox-1', title: 'La fatal pietra', creator: 'caruso, enrico ; gadski, johanna ; verdi, giuseppe', year: 1909, subject: ['victor', 'opera'], publisher: 'Library of Congress National Jukebox', collection: ['78rpm'] });
  assert.deepEqual([loc.artist, loc.label], ['Enrico Caruso, Johanna Gadski', 'Victor']); assert.equal(labelOf('HMV(Fr.)'), "His Master's Voice"); assert.equal(labelOf('None legible'), ''); assert.equal(labelOf('someone@example.com'), '');
  const c = cylinder({ identifier: 'hdl-cyl-1868', title: 'Edison Amberol: 485.. Ada Jones and chorus. (UCSB Cylinder 1868)', year: 1908 }); assert.deepEqual([c.title, c.artist, c.label, c.m], ['Edison Amberol 485', 'Ada Jones and chorus', 'Edison Records', 'cylinder']);
});

test('concerts, field recordings and netlabels', () => {
  const s = show({ identifier: 'gd77', title: 'Grateful Dead Live at Barton Hall, Cornell University on 1977-05-08', creator: 'Grateful Dead', year: '1977', date: '1977-05-08T00:00:00Z', downloads: 5, num_reviews: 2 }, 'reel');
  assert.deepEqual([s.title, s.artist, s.day, s.kind, s.m, s.pop], ['Barton Hall, Cornell University', 'Grateful Dead', '1977-05-08', 'reel', 'off', 605]);
  assert.equal(field({ identifier: 'x', title: 'The Rising Sun Blues', creator: 'Turner,Georgia', year: 1937 }).artist, 'Georgia Turner');
  const n = (o) => net({ identifier: 'x', title: '[LABEL001] Somebody - An Album', year: 2009, collection: ['netlabels', 'kahvi'], ...o });
  assert.deepEqual([n({}).title, n({}).artist, n({}).m, n({}).col], ['An Album', 'Somebody', 'file', 'kahvi']); assert.equal(n({ subject: ['cassette', 'noise'] }).m, 'cassette'); assert.equal(n({ year: 1984, collection: ['zh27'] }).m, 'cassette'); assert.equal(n({ year: 1984 }), null, 'there were no files to release yet'); assert.equal(n({ collection: ['discography-archive'] }), null);
  assert.deepEqual([n({ year: undefined, publicdate: '2004-12-19T13:38:57Z', subject: ['tape'] }).y, n({ year: undefined, publicdate: '2004-12-19T13:38:57Z', subject: ['cassette'] }).m], [2004, 'file'], 'without a year it counts as a file of the year it went online'); assert.equal(n({ creator: 'Pornographic Noise' }), null); assert.equal(n({ title: 'Небу и хлебу', creator: 'Учеба' }).title, 'Небу и хлебу'); assert.equal(n({ collection: ['netlabels', 'kahvi', 'deemphasize'] }), null);
  assert.equal(fromListing({ identifier: 'a', title: 'x', collection: ['etree'], year: 1999 }).m, 'off'); assert.equal(fromListing({ identifier: 'a', title: 'x', collection: ['audio'] }), null); assert.ok(SLUR.test('A Coon Band Contest')); assert.ok(!SLUR.test('Raccoon Rag'));
});

test('which song of a concert stands for it', () => {
  const list = [{ title: 'Tuning', duration: 200 }, { title: 'Crowd', duration: 100 }, { title: '01 Intro', duration: 130 }, { title: 'Scarlet Begonias', duration: 600 }, { title: 'Encore', duration: 20 }];
  assert.equal(pickOne(list, { id: 'a' }).title, 'Scarlet Begonias'); assert.equal(pickOne(list.slice(0, 1), { id: 'a' }).title, 'Tuning'); const many = Array.from({ length: 9 }, (_, i) => ({ title: `Song ${i}`, duration: 300 })); assert.equal(pickOne(many, { id: 'b' }), pickOne(many, { id: 'b' }));
});

test('counts survive packing', () => {
  const a = Uint32Array.from({ length: 5000 }, (_, i) => (i % 7 ? 0 : i * 13)); a[4999] = 300000; assert.deepEqual([...unpack(new Uint8Array(pack(a)), a.length)], [...a]); assert.deepEqual([...unpack(new Uint8Array(pack(new Uint32Array(40))), 40)], Array(40).fill(0));
});

test('the numbers on the tape add up', () => {
  const p = json('pressings.json'); const sum = (a) => a.reduce((x, y) => x + y, 0); assert.deepEqual(p.media, MEDIA.slice(0, 10)); assert.deepEqual(p.media, Object.keys(TRACKS)); assert.deepEqual(p.sizes, SIZES); assert.equal(sum(p.n.flat().map(sum)) + sum(p.other), p.dated); assert.ok(p.dated < p.all);
  const e = p.index.find((x) => x[0] === 'land' && x[1] === 'FI'); const b = readFileSync(new URL('../data/pressings.bin', import.meta.url)); assert.equal(sum([...unpack(new Uint8Array(b.buffer, b.byteOffset + e[3], e[4]), 10 * 6 * (p.to - p.from + 1))]), e[2]); assert.ok(p.index.some((x) => x[1] === 'DE') && p.index.find((x) => x[1] === 'DD')[2] < 60000, 'Germany is not East Germany');
  const cd = p.media.indexOf('cd'); assert.ok(p.n[cd].every((s) => sum(s.slice(0, 1982 - p.from)) === 0), 'no CDs before there were any');
  const l = json('labels.json'); assert.equal(l.name[l.years[1959 - l.from][0][0][0]], 'Columbia'); assert.equal(sizeOf(l.n[0]), 0); const h = json('hits.json'); assert.equal(h.years[1959 - h.from][0][2], 'Kind Of Blue');
});

test('every year file matches the index', () => {
  const r = json('records/index.json'); assert.deepEqual(r.media, MEDIA); assert.deepEqual(r.kinds, KINDS); const files = readdirSync(new URL('../data/records/', import.meta.url)).filter((f) => f !== 'index.json'); assert.equal(files.length, r.shards.length); let n = 0;
  for (const [a, b, k] of r.shards) { const list = json(`records/${a}.json`); assert.equal(list.length, k); n += k; assert.ok(list.every((x) => x[6] >= a && x[6] <= b && x[1] && !SLUR.test(x[1]) && x[3] < r.labels.length)); } assert.equal(n, r.kept);
  const old = r.shards.filter(([a]) => a < 1930).flatMap(([a]) => json(`records/${a}.json`)); assert.ok(old.filter((x) => MEDIA[x[4]] === 'shellac').every((x) => x[6] <= new Date(`${r.made}T00:00:00`).getFullYear() - 100), 'nothing further ahead than the next year to open');
});

test('three centuries of prices', () => {
  const at = (s) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5)) - 1; const S = json('markets/stocks.json').list.map((s) => ({ ...s, a: at(s.start), step: s.every || 1, v: s.v.map((x) => x ?? NaN), early: null })); const us = S.find((s) => s.id === 'US'); const gb = S.find((s) => s.id === 'GB');
  assert.equal(us.start, '1815-01'); assert.equal(gb.start, '1709-04'); const k = stats(us); assert.equal(Math.round(k.worst.fall * 100), -85); assert.deepEqual([k.worst.from, k.worst.to], [at('1929-09'), at('1932-06')]); assert.equal(k.worst.back, at('1954-09')); assert.equal(k.bad[0], 1931); assert.ok(yearEnd(gb, 1720) < Math.max(...points(gb, at('1720-01'), at('1720-12')).v) / 2, 'the bubble burst');
  const made = { id: 'x', a: 1950 * 12, step: 1, v: Array.from({ length: 36 }, (_, i) => 100 + i), early: { a: 1947 * 12 + 11, step: 12, v: [80, 90, 95] } }; const p = points(made); assert.equal(p.m.length, 39); assert.equal(p.m[0], 1947 * 12 + 11); assert.equal(yearEnd(made, 1948), 90); assert.equal(yearEnd(made, 1951), 123); assert.equal(yearEnd(made, 1900), null);
});

test('everything on the board has a name in both languages', () => {
  for (const [id, [g, src]] of Object.entries(THINGS)) { assert.ok(GROUPS.includes(g)); assert.ok('khc'.includes(src)); if (g === 'fx') continue; for (const l of ['zh', 'en']) { assert.ok(words[l][`q_${id}`], `${l} q_${id}`); if (g === 'goods') assert.ok(words[l][`qu_${id}`]); } }
  for (const l of ['zh', 'en']) { for (const m of MEDIA) assert.ok(words[l][`md_${m}`] && words[l][`md_${m}_s`]); for (const s of SIZES) assert.ok(words[l][`sz_${s}_s`]); for (const x of json('markets/goods.json').list) assert.ok(words[l][`gd_${x.id}`], x.id); }
});

test('round numbers on a scale', () => {
  assert.deepEqual(ticks(0, 10, 5, false), [0, 2, 4, 6, 8, 10]); assert.deepEqual(ticks(2, 40000, 6, true), [10, 100, 1000, 10000]); assert.deepEqual(ticks(-0.5, 1, 3, false), [-0.5, 0, 0.5, 1]);
});
