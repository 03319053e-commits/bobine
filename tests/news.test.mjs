// The news, what stands beside the charts, and the colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { sma, ema, macd, boll, rsi, drawdown } from '../app/core/ta.js';
import { plain, sources, dayPage, monthPage, yearPage, zhPage } from '../app/core/chronicle.js';
import { feedItems, asked, stories, FEEDS } from '../app/core/news.js';
import { reading, relevant, SUBJECTS } from '../app/core/reading.js';
import { mkAround, mkOpen, points } from '../app/core/markets.js';
import { recolour, contrast } from '../app/core/ink.js';
import { place, nearest } from '../app/ui/chart.js';
import { packsForTest as words } from '../app/i18n.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'); const json = (f) => JSON.parse(read(`data/${f}`)); const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
/** The modules read their files over the net; here the net is the folder. */
async function fromDisk(run) { const real = globalThis.fetch; globalThis.fetch = async (u) => new Response(readFileSync(new URL(u))); try { await run(); } finally { globalThis.fetch = real; } }
const at = (s, y, m) => { const p = s.m ? s : points(s); return p.v[nearest(p.m, y * 12 + m - 1)]; };

test('the arithmetic under the chart', () => {
  assert.deepEqual([...sma([1, 2, 3, 4, 5], 3)], [NaN, NaN, 2, 3, 4]); const e = ema([1, 2, 3, 4, 5], 3); near(e[2], 2); near(e[3], 3); near(e[4], 4); near(ema([2, 2, 2, 8], 3)[3], 5);
  const flat = macd(Array(60).fill(7)); near(flat.dif[59], 0); near(flat.hist[59], 0); assert.ok(Number.isNaN(flat.dif[24]) && Number.isNaN(flat.dea[32])); const up = macd(Array.from({ length: 80 }, (_, i) => i)); near(up.dif[79], 7); near(up.dea[79], 7, 1e-6);
  const b = boll([...Array(19).fill(10), 30], 20); near(b.mid[19], 11); near(b.hi[19] - b.mid[19], 2 * Math.sqrt((19 * 1 + 19 * 19) / 20)); near(b.mid[19] - b.lo[19], b.hi[19] - b.mid[19]);
  near(rsi(Array.from({ length: 30 }, (_, i) => i))[29], 100); near(rsi(Array(30).fill(4))[29], 50); near(rsi([1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1])[14], 50); assert.deepEqual([...drawdown([1, 2, 1, NaN, 3])], [0, 0, -0.5, NaN, 0]);
  const hole = ema([1, 2, 3, NaN, 4], 3); near(hole[3], 2); near(hole[4], 3); assert.deepEqual([place([1, 3, 5], 3), place([1, 3, 5], 4), nearest([1, 3, 5], 3.9), nearest([1, 3, 5], 4.2), nearest([1, 3, 5], 99)], [1, 2, 1, 2, 2]);
});

test('Wikipedia’s days in plain words, with who reported them', () => {
  assert.equal(plain("The '''[[Bank of England|Bank]]''' raises [[Bank rate]] to 15%.<ref>{{cite news|url=x}}</ref> {{convert|3|km|mi}}"), 'The Bank raises Bank rate to 15%. 3 km');
  assert.deepEqual(sources('Text. [https://www.reuters.com/a (Reuters)] [https://example.org/b (Some Paper)]'), [['Reuters', 'https://www.reuters.com/a'], ['Some Paper', 'https://example.org/b']]);
  const day = dayPage("{{Current events|year=2008|month=09|day=15|content=\n'''Business and economy'''\n*[[2008 financial crisis]]:\n**[[Lehman Brothers]] files for bankruptcy protection, the largest in the history of the United States. [https://www.nytimes.com/x (The New York Times)]\n<!-- All news items above this line -->|}}");
  assert.equal(day.length, 1); assert.equal(day[0].topic, '2008 financial crisis'); assert.match(day[0].text, /^Lehman Brothers files/); assert.equal(day[0].src[0][0], 'The New York Times'); assert.equal(day[0].cat, 'Business and economy');
  const mo = monthPage("==[[October 24]], 1929 (Thursday)==\n*Shares fall sharply on the [[New York Stock Exchange]] and thirteen million change hands.\n*'''Born:''' Somebody, a painter who is not news here.\n"); assert.deepEqual([mo.length, mo[0].d], [1, 24]);
  const y = yearPage('==Events==\n===August===\n* [[August 15]] – [[Richard Nixon]] ends the exchange of dollars for gold.\n==Births==\n* [[August 16]] – Somebody else entirely.\n'); assert.deepEqual([y.length, y[0].m, y[0].d], [1, 8, 15]); assert.match(y[0].text, /^Richard Nixon ends/);
  const zh = zhPage('== 大事记 ==\n=== 8月 ===\n* [[8月15日]]——[[美国总统]]尼克松宣布美元停止兑换黄金。\n== 出生 ==\n* 8月16日——某人出生了，不该出现。\n'); assert.deepEqual([zh.length, zh[0].m, zh[0].d], [1, 8, 15]); assert.match(zh[0].text, /尼克松/);
});

const rss = (items) => `<?xml version="1.0"?><rss><channel>${items.map(([t, u, d, x = '']) => `<item><title><![CDATA[${t}]]></title><link>${u}?utm=1</link><pubDate>${d}</pubDate><description>${x}</description></item>`).join('')}</channel></rss>`;
test('headlines: what they are about, and one story from several papers', () => {
  const now = Date.parse('2026-12-23T12:00:00Z') / 1000; const at = 'Wed, 23 Dec 2026 10:00:00 GMT';
  const a = feedItems(rss([['Fed cuts interest rates by a quarter point as inflation cools', 'https://a.example/1', at], ['Oil falls 3% as OPEC lifts output &amp; exports rise', 'https://a.example/2', at], ['', 'https://a.example/3', at], ['A headline without a day', 'https://a.example/4', 'soon']]), ['Paper A', 'en']);
  assert.equal(a.length, 2); assert.equal(a[0].url, 'https://a.example/1'); assert.ok(a[0].about.includes('rates') && a[0].about.includes('prices')); assert.ok(a[1].about.includes('energy')); assert.equal(a[1].title, 'Oil falls 3% as OPEC lifts output & exports rise');
  const b = feedItems(rss([['Federal Reserve cuts interest rates a quarter point', 'https://b.example/1', at]]), ['Paper B', 'en']); const z = feedItems(rss([['美联储降息25个基点，通胀继续降温', 'https://c.example/1', at]]), ['报纸 C', 'zh']); assert.ok(z[0].about.includes('rates')); const sum = (t, l) => feedItems(rss([[t, 'https://d.example/1', at]]), ['D', l])[0].about.includes('dollar'); assert.deepEqual([sum('两家日企在华被罚款5亿元人民币', 'zh'), sum('人民币兑美元升至三年高位', 'zh'), sum('公司获30亿美元投资', 'zh'), sum('Firm fined 5 billion yuan', 'en'), sum('Yuan climbs to a three-year high', 'en')], [false, true, false, false, true], 'a sum of money is not news about the money');
  const s = stories([...a, ...b, ...z], 'en', now); const fed = s.find((x) => x.papers.length === 2); assert.ok(fed, 'the two reports on the Fed are one story'); assert.equal(s[0], fed); assert.equal(stories([...a, ...z], 'zh', now)[0].lead.l, 'zh', 'a Chinese reader gets the Chinese report first');
  assert.equal(relevant('XAU', 'metal', [...a, ...z], 'en', now).length, 0); assert.equal(relevant('US10Y', 'bond', [...a, ...z], 'zh', now)[0].l, 'zh'); assert.equal(relevant('BRENT', 'oil', a, 'en', now)[0].url, 'https://a.example/2');
  assert.ok(FEEDS.every(([n, l, u]) => n && ['en', 'zh'].includes(l) && u.startsWith('https://')));
});

test('a question in Chinese also finds the English papers', () => {
  const a = asked('石油 禁运'); assert.ok(a.zh('阿拉伯国家对美国实行石油禁运')); assert.ok(!a.zh('石油涨价')); assert.ok(a.words.includes('oil')); assert.ok(a.en('Arab oil embargo begins')); assert.ok(!a.en('He toiled away'), 'only at the beginning of a word');
  const b = asked('gold standard'); assert.ok(b.en('Britain leaves the GOLD STANDARD')); assert.ok(!b.en('Gold rises')); assert.deepEqual(b.words, []); assert.ok(!b.en('Standard & Poor’s cut the rating in August, shares fell steeply and people everywhere bought gold'), 'the words stand far apart'); const c = asked('某个没人写过的词'); assert.ok(!c.en('anything at all')); assert.deepEqual(asked(' , ').marks, []);
});

test('what prices say together', () => {
  const keys = (m) => reading(m).map((x) => x.key); assert.deepEqual(keys({ SPX: -1.8, US10Y: 0.09 }), ['rd_sd_ru']); assert.deepEqual(keys({ SPX: 0.05, US10Y: 0.002 }), ['rd_calm']); assert.deepEqual(keys({}), []);
  const d = { EURUSD: -0.7, GBPUSD: -0.6, AUDUSD: -0.9, USDJPY: 0.6, USDCHF: 0.7, USDCAD: 0.5 }; assert.deepEqual(keys({ ...d, XAU: -1.4 }), ['rd_du_gd']); assert.ok(keys({ ...d, XAU: -1.4, BRENT: 4 }).includes('rd_ou')); assert.ok(reading({ ...d, SPX: 2, NDX: 4, US10Y: 0.1, BRENT: 5, HG: 4, XAU: -2 }).length <= 3);
  const all = [{ SPX: 1, US10Y: 0.1 }, { SPX: 1, US10Y: -0.1 }, { SPX: -1, US10Y: 0.1 }, { SPX: -1, US10Y: -0.1 }, { SPX: 1 }, { SPX: -1 }, { US10Y: 0.1 }, { US10Y: -0.1 }, { XAU: 2 }, { XAU: -2 }, { BRENT: 3 }, { BRENT: -3 }, { SPX: 0.1, NDX: 2 }, { SPX: 0.1, NDX: -2 }, { HG: 3 }, { HG: -3 }, { SPX: 0 }, d, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, -v])), { ...d, US10Y: 0.1 }, { ...d, XAU: -2 }].flatMap(keys); for (const l of ['zh', 'en']) for (const k of all) assert.ok(words[l][k], `${k} has words in ${l}`);
  assert.ok(Object.values(SUBJECTS).every((l) => l.length));
});

test('every occasion is in both languages, has its sources, and says what the numbers say', () => fromDisk(async () => {
  const ev = json('news/events.json'); const kinds = { s: 'stocks', b: 'bonds', m: 'money', g: 'goods' }; const book = {}; for (const k in kinds) book[k] = (await mkOpen({ kind: kinds[k] })).list; assert.equal(ev.length, 100); assert.deepEqual(ev.map((e) => e.d), ev.map((e) => e.d).sort()); let moved = 0;
  for (const e of ev) {
    assert.match(e.d, /^(17|18|19|20)\d\d-(0[1-9]|1[0-2])$/); assert.ok(e.zh.length === 3 && e.en.length === 3 && [...e.zh, ...e.en].every((x) => x.length > 3), e.d); assert.ok(e.src.length && e.src.every(([n, u]) => n && /^https:\/\//.test(u)), `${e.d} has sources`); assert.ok(e.n >= 1 && e.n <= 3);
    for (const [k, a, b] of e.s) { const [c, i] = k.split('.'); const s = book[c].find((x) => x.id === i); assert.ok(s || !a, `${e.d}: there is a line for ${k}`); if (!a) continue; assert.ok(a < b, `${e.d} ${k}`); const v = at(s, +a.slice(0, 4), +a.slice(5, 7)); const w = at(s, +b.slice(0, 4), +b.slice(5, 7)); assert.ok(v > 0 || c === 'b', `${e.d} ${k}`); if (Math.abs(w - v) > Math.abs(v) * 0.02) moved++; }
  }
  assert.ok(moved > 120, `${moved} moves can be read off`); const us = book.s.find((x) => x.id === 'US'); assert.ok(at(us, 1932, 6) / at(us, 1929, 9) < 0.2, 'the crash of 1929 is in the numbers'); assert.ok(at(us, 2009, 3) / at(us, 2007, 10) < 0.6);
}));

test('the news files are what the index says', () => {
  const i = json('news/index.json'); const files = readdirSync(new URL('../data/news/', import.meta.url)).filter((f) => !['index.json', 'events.json'].includes(f)); const said = Object.entries(i.shards).flatMap(([k, l]) => l.map(([a]) => `${k}-${a}.json`)); assert.deepEqual(files.sort(), said.sort());
  for (const k of ['en', 'zh']) for (const [a, b, n] of i.shards[k]) { const l = json(`news/${k}-${a}.json`); if (n) assert.equal(l.length, n); let last = 0; for (const x of l) { const y = Math.floor(x[0] / 10000); assert.ok(y >= a && y <= b && x[0] >= last, `${k}-${a}: ${x[0]}`); last = x[0]; assert.ok(x[1].length > 5 && !/\{\{|\[\[|<ref|\]\]/.test(x[1]), x[1]); if (x[3]) assert.match(x[3], /^https?:\/\//); } }
  let seen = 0; for (const [a, b, n] of i.shards.papers) { const { papers, list } = json(`news/papers-${a}.json`); if (n) assert.equal(list.length, n); seen += list.length; for (const [d, title, , p, at, [x, y, w, h], [pw, ph]] of list) { const yr = Math.floor(d / 10000); assert.ok(yr >= a && yr <= b && yr >= 1870 && yr <= 1963); assert.ok(title.length > 3 && /^[^|]{3,}(\|[A-Z][^|]+)?$/.test(papers[p]), papers[p]); assert.match(at, /^[\w-]+\/[\w]+\/\w+\/\d+\/\w+$/); assert.ok(x >= 0 && y >= 0 && w > 50 && h > 30 && x + w <= pw + 2 && y + h <= ph + 2, `${d} ${title}`); } } assert.ok(seen > 14000);
});

test('what lies around a country’s prices', () => fromDisk(async () => {
  const us = await mkAround({ land: 'US' }); assert.ok(us.slump.some(([a, b]) => a <= 1930 * 12 && b >= 1932 * 12), 'the Depression is a recession'); near(at(us.cape, 1929, 9), 32.6, 0.3); near(at(us.cpi, 1980, 6), 13.5, 1.5);
  assert.deepEqual(us.trade.map((x) => x.unit), ['shares', 'usd']); near(at(us.trade[0], 1929, 10), 141.7, 1); assert.ok(at(us.policy, 1981, 5) > 15 && at(us.policy, 2021, 1) < 0.5); const none = await mkAround({ land: 'XX' }); assert.deepEqual([none.trade.length, none.policy, none.cpi, none.slump.length], [0, null, null, 0]);
}));

test('any accent leaves a set that can be read', () => {
  const css = read('css/ink.css'); const grab = (s) => Object.fromEntries([...s.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])); const i = css.indexOf(':root[data-lamp=night]'); const day = grab(css.slice(0, i)); const night = { ...day, ...grab(css.slice(i)) };
  assert.deepEqual(Object.keys(grab(css.slice(i))).filter((k) => !(k in day)), [], 'the lamp has no colour that daylight lacks'); const pairs = [['--ink', '--paper', 7], ['--slate', '--mist', 4.5], ['--slate-2', '--paper', 4.5], ['--cobalt', '--paper', 4.5], ['--on-cobalt', '--cobalt', 4.5], ['--on-plate', '--plate', 4.5], ['--scale', '--face', 4.5], ['--tone2', '--dial-paper', 3], ['--on-hinge', '--hinge', 7], ['--hinge-line', '--hinge', 4.5], ['--on-hinge-key', '--hinge-key', 4.5]];
  for (const [name, set] of [['day', day], ['night', night]]) for (const accent of ['', '#ffff00', '#00ffff', '#ff00ff', '#000000', '#ffffff', '#808080', '#b0213a', '#0e6b52', '#ff69b4', '#123456']) { const o = accent ? recolour(set, accent, name === 'night') : set; for (const [a, b, n] of pairs) assert.ok(contrast(o[a], o[b]) >= n - 0.02, `${name} ${accent} ${a} on ${b}: ${contrast(o[a], o[b]).toFixed(2)}`); assert.deepEqual(Object.keys(o).sort(), Object.keys(set).sort(), `${name} ${accent}: no colour gets lost`); }
  const used = new Set(); for (const f of ['app', 'deck', 'radio', 'archive', 'news', 'motion']) for (const m of read(`css/${f}.css`).matchAll(/var\((--[\w-]+)\)/g)) used.add(m[1]); const set = new Set(readdirSync(new URL('../app/ui/', import.meta.url)).flatMap((f) => [...read(`app/ui/${f}`).matchAll(/'(--[\w-]+)'/g)].map((m) => m[1]))); const own = new Set(['app', 'deck', 'radio', 'archive', 'news', 'motion'].flatMap((f) => [...read(`css/${f}.css`).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))); assert.deepEqual([...used].filter((k) => !(k in day) && !own.has(k) && !set.has(k)), [], 'every colour that is used exists');
});
