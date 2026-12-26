// The funds: names and share classes, the day in short, lines of prices, a monthly sum looking back.
// The funds and all their figures are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { classOf, feeLater, fold, read, summary, dayBefore, closed, splice, startOf, valueAt, rolling, deepest, saving, fnList, fnOne, AREAS } from '../app/core/funds.js';
import { zh, en } from '../app/i18n-funds.js';

const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, `${a} ≠ ${b}`); const DAY = 86400; const at = (y, m, d) => Date.UTC(y, m - 1, d, 12) / 1000;
const E = (id, name, cats, d1, more = {}) => ({ ISIN: id, Global_FullFundName: name, Nordea_Dynamic_Category: ['All', ...cats], PerformanceDate: '2026-12-23T00:00:00', LatestNAV: 12.34567, Performance1d: d1, PerformanceYTD: d1 * 10, Performance1Year: d1 * 12, Performance2024: 0.1, Performance2025: 0.2, Performance2026: null, Initial_subscription_minimum_value_core: '10', emtv4_07100_Financial_Instrument_Gross_Ongoing_Costs: 0.01, emtv4_04010_Risk_Tolerance_PRIIPS_Methodology: 4, ...more });
const EQ = ['Equity Funds', 'Equity Funds:Global']; const BO = ['Bond Funds'];

test('a full name falls into fund, class and what the class does', () => {
  assert.deepEqual(classOf('  Example Global  Index Fund A Acc EUR'), { name: 'Example Global Index Fund', letter: 'A', dist: false, hedged: false });
  assert.deepEqual(classOf('Example Global Index Fund B Dist EUR'), { name: 'Example Global Index Fund', letter: 'B', dist: true, hedged: false });
  assert.deepEqual(classOf('Example High Yield Bond Fund HBQE'), { name: 'Example High Yield Bond Fund', letter: 'HBQE', dist: false, hedged: true });
  assert.equal(classOf('Example Stable Equity - Hedged BP EUR').hedged, true); assert.deepEqual([classOf('Example Listed Infastructure BP EUR').name, classOf('Example Green Bond R1').letter, classOf('Example Research Fund - EUR').name], ['Example Listed Infrastructure', 'R1', 'Example Research Fund']);
  assert.deepEqual(classOf('Example Fund Five'), { name: 'Example Fund Five', letter: '', dist: false, hedged: false }); assert.equal(classOf(null).name, '');
});

test('a fee that starts later is found in the small print', () => {
  assert.deepEqual(feeLater('<p>There is no fee. A management fee of 0.19% per annum will be charged to the fund as of 1 January 2028.</p>'), { fee: 0.0019, from: 20280101 }); assert.equal(feeLater('The management fee is 0.19 %.'), null); assert.equal(feeLater(null), null);
});

test('share classes become one line, led by the one that is easiest to buy', () => {
  const r = read({ Entities: [E('I', 'Example World Fund I Acc EUR', EQ, 0.01, { Initial_subscription_minimum_value_core: '1 000 000', emtv4_07100_Financial_Instrument_Gross_Ongoing_Costs: 0.002 }), E('AD', 'Example World Fund A Dist EUR', ['Distributing shares'], 0.01), E('A', 'Example World Fund A Acc EUR', EQ, 0.01, { Global_SavingsAgreementAmount: 10 }), E('A', 'Example World Fund A Acc EUR', EQ, 0.01), E('H', 'Example World Fund HB', EQ, 0.02), E('BND', 'Example Bond Fund A Acc EUR', BO, -0.001), E('N', 'Example Nora Three', [], 0.003, { PerformanceDate: '2026-12-22T00:00:00' })] });
  assert.equal(r.day, 20261223); assert.deepEqual(r.list.map((f) => [f.id, f.name, f.kind]), [['BND', 'Example Bond Fund', 'bo'], ['N', 'Example Nora Three', 'mx'], ['A', 'Example World Fund', 'eq'], ['H', 'Example World Fund (hedged)', 'eq']]);
  const w = r.list[2]; assert.deepEqual(w.classes.map((c) => [c.id, c.dist, c.min]), [['A', false, 10], ['I', false, 1e6], ['AD', true, 10]]); assert.deepEqual([w.tags, w.save, w.cost, w.risk, w.nav], [['world'], 10, 0.01, 4, 12.3457]); assert.deepEqual(w.years, { from: 2024, v: [0.1, 0.2, 0.1] }); assert.deepEqual(r.list[0].tags, ['gov'], 'a bond fund on no particular shelf'); assert.equal('cats' in w, false);
  const shy = read({ Entities: [E('S', 'Example Shy Fund A Acc EUR', EQ, 0.01, { Global_Hide_Fund_Return_Figures: true, Global_HideNAV: true })] }).list[0]; assert.deepEqual([shy.d1, shy.ytd, shy.nav, shy.years.v], [null, null, null, []], 'what Nordea keeps back stays back'); assert.deepEqual(read({}), { list: [], day: 0 }); assert.deepEqual(fold([]), []);
});

test('the day in short: every fund once, late ones apart', () => {
  const s = summary(read({ Entities: [E('A', 'Example A1 Fund A Acc EUR', EQ, 0.012), E('B', 'Example B1 Fund A Acc EUR', ['Equity Funds', 'Equity Funds:Finland'], -0.004), E('C', 'Example C1 Fund A Acc EUR', [...EQ, 'Equity Funds:Finland'], 0.001), E('D', 'Example D1 Fund A Acc EUR', BO, 0.00001), E('L', 'Example L1 Fund A Acc EUR', EQ, 0.5, { PerformanceDate: '2026-12-21T00:00:00' })] }));
  assert.deepEqual([s.day, s.n, s.all, s.up, s.down, s.flat], [20261223, 4, 5, 2, 1, 1]); near(s.kinds[0].d1, 0.003); assert.deepEqual(s.kinds.map((k) => [k.k, k.n, k.marks.length]), [['eq', 4, 3], ['bo', 1, 1]]); assert.deepEqual(s.areas.map((a) => [a.k, a.a, a.n]), [['eq', 'world', 3], ['eq', 'fi', 2], ['bo', 'gov', 1]]); near(s.areas[1].d1, -0.0015);
  assert.deepEqual([s.best.map((f) => f.id), s.worst.map((f) => f.id)], [['A', 'C', 'D'], ['B']]); assert.equal(s.top, 0.02, 'a scale with room for the largest move'); near(s.kinds[0].ytd, (0.12 - 0.04 + 0.01 + 5) / 4, 1e-6);
});

test('the banking day before', () => {
  for (const [d, was] of [[20261228, 20261223], [20261223, 20261222], [20270104, 20261231], [20260407, 20260402], [20260622, 20260618], [20261207, 20261204], [20260515, 20260513], [20260107, 20260105], [20260504, 20260430]]) assert.equal(dayBefore(d), was, String(d));
  for (const d of [20261224, 20261226, 20270101, 20270106, 20270326, 20270329, 20270506, 20270625, 20261227]) assert.ok(closed(d), String(d)); for (const d of [20261223, 20261228, 20270105, 20270402]) assert.ok(!closed(d), String(d));
});

test('a coarse line and a finer one become one', () => {
  const a = { x: [0, 100, 200, 300], y: [100, 110, 121, 133.1] }; const b = { x: [150, 160, 300], y: [100, 101, 118] }; const l = splice(a, b); assert.deepEqual(l.x, [0, 100, 150, 160, 300]); near(l.y[4], 133.1, 1e-9); near(l.y[4] / l.y[2], 1.18); assert.deepEqual(l.y.slice(0, 2), [100, 110], 'the whole stretch still ends where it did');
  assert.equal(splice(null, b), b); assert.equal(splice(a, { x: [], y: [] }), a); assert.equal(splice(a, { x: [400], y: [1] }), a, 'nothing to join'); near(valueAt(a, 50), Math.sqrt(100 * 110)); assert.ok(Number.isNaN(valueAt(a, -1)) && Number.isNaN(valueAt(a, 301))); assert.equal(valueAt(a, 0), 100); assert.equal(valueAt(a, 300), 133.1);
});

const steady = (r, from, to, step = 7) => { const x = []; for (let t = from; t <= to; t += step * DAY) x.push(t); if (x[x.length - 1] < to) x.push(to); return { x, y: x.map((t) => 100 * (1 + r) ** ((t - from) / (365.25 * DAY))) }; };
test('twelve months rolling, and the deepest fall', () => {
  const l = steady(0.08, at(2020, 1, 1), at(2024, 1, 1)); const r = rolling(l); assert.ok(Number.isNaN(r[10])); near(r[r.length - 1], 0.08, 1e-9);
  assert.deepEqual(deepest({ x: [1, 2, 3, 4, 5, 6], y: [100, 120, 90, 100, 121, 115] }), { fall: 90 / 120 - 1, from: 2, to: 3, back: 5 }); assert.equal(deepest({ x: [1, 2, 3], y: [100, 80, 90] }).back, null); assert.equal(deepest({ x: [1, 2], y: [1, 2] }), null);
});

test('all lines count from a day they all have a price for', () => {
  const d = (...l) => ({ x: l.map((n) => n * DAY), y: l.map(() => 1) }); const a = d(0, 10, 20, 30, 40); assert.equal(startOf([a], 20.5 * DAY), 20 * DAY, 'the last price before a Saturday'); assert.equal(startOf([a], 19.75 * DAY), 20 * DAY, 'a quarter of a day early is the same day'); assert.equal(startOf([a], -5 * DAY), 0); assert.equal(startOf([a], 99 * DAY), 40 * DAY);
  assert.equal(startOf([a, d(12, 25, 30, 40)], 0), 30 * DAY, 'the first both have'); assert.equal(startOf([a, d(12, 25, 33)], 0), 20 * DAY, 'none in common: the nearest there is'); assert.equal(startOf([a, d(0, 5, 40)], 0), 0);
});

test('a monthly sum, looking back', () => {
  const l = steady(0.07, at(2015, 3, 10), at(2020, 3, 10)); const s = saving(l, { sum: 100, from: at(2016, 1, 1) }); assert.equal(s.n, 51, 'January 2016 to March 2020'); assert.equal(s.put, 5100); near(s.rate, 0.07, 1e-6); near(s.value[s.value.length - 1], s.worth, 1e-6); assert.equal(s.paid[s.paid.length - 1], 5100); assert.ok(s.worth > s.put && s.x[0] === at(2016, 1, 1) && s.x.every((x, i) => !i || x > s.x[i - 1]));
  const lost = saving(steady(-0.2, at(2018, 1, 1), at(2020, 1, 1)), { sum: 50, from: 0 }); near(lost.rate, -0.2, 1e-6); assert.ok(lost.worth < lost.put); assert.ok(Number.isNaN(saving(steady(0.1, at(2019, 6, 2), at(2020, 1, 2)), { sum: 50, from: 0 }).rate), 'less than a year has no yearly rate'); assert.equal(saving(steady(0.1, at(2020, 1, 2), at(2020, 1, 20)), { sum: 50, from: 0 }), null);
});

test('reading: one request for the list, what was kept when the next one fails', async () => {
  const was = globalThis.fetch; const asked = []; let down = false; const F = { fetched: true, Global_FullFundName: 'Example World Fund A Acc EUR', LatestNAV: [{ Value: 12.5 }], PerformanceDate: '2026-12-23T00:00:00', LaunchDate: '2012-10-09T00:00:00', IndexSeries: [{ date: '2026-12-21T00:00:00', value: 100 }, { date: '2026-12-22T00:00:00', value: null }, { date: '2026-12-23T00:00:00', value: 101 }], BenchmarkName: 'Example <b>World</b> Index', YearlyReturns: [{ Year: 2024, Value: 0.1 }, { Year: 2025, Value: null }], PeriodicReturns: [{ Date: '2026-09-30T00:00:00', Value: 0.02 }], AUM: 12.5, Basecurrency: 'USD', Securities: [{ Name: 'Small', CountryISOFC: 'FI', CurrencyISOFC: 'EUR', IndustryCodeGICS_SectorName: 'Energy', Value: 1 }, { Name: 'Large  Co', CountryISOFC: 'REU', CountryISOFC_Name: 'Europe', CurrencyISOFC: 'EUR', IndustryCodeGICS_SectorName: 'Financials', Value: 9 }], PortfolioDate: '2026-10-30T00:00:00', PriipsKIDs: [{ Value: 'https://papers.example/kid.pdf' }] };
  globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); asked.push([String(u), b]); assert.equal(o.method, 'POST'); assert.equal(o.credentials, 'omit'); if (down) return { ok: false, status: 503, headers: new Map(), text: async () => '' }; const j = /NordeaFundList/.test(u) ? { Entities: [E('A', 'Example World Fund A Acc EUR', EQ, 0.01)] } : { Fund: b.isin === 'NONE' ? { fetched: false } : F, Benchmark: { fetched: true, IndexSeries: F.IndexSeries, YearlyReturns: [{ Year: 2024, Value: 0.12 }] } }; return { ok: true, status: 200, headers: new Map(), json: async () => j, text: async () => JSON.stringify(j) }; };
  try {
    const [a, b] = await Promise.all([fnList(), fnList()]); assert.equal(asked.length, 1, 'two pages, one request'); assert.equal(a.list.length, 1); assert.equal(b.at, a.at); assert.equal((await fnList()).at, a.at); assert.equal(asked.length, 1, 'and none within two hours'); const o = await fnOne({ id: 'FI0000000001' }); await fnOne({ id: 'FI0000000001' }); assert.equal(asked.length, 2); assert.equal(asked[1][1].fields[0].value, '40 years');
    assert.deepEqual(o.line, { x: [at(2026, 12, 21), at(2026, 12, 23)], y: [100, 101] }); assert.deepEqual([o.name, o.nav, o.date, o.start, o.bench, o.size], ['Example World Fund', 12.5, 20261223, 20121009, 'Example World Index', [12.5e6, 'USD', 0]]); assert.deepEqual(o.years, [[2024, 0.1, 0.12]]); assert.deepEqual(o.held.top, [['Large Co', '@Europe', 'Financials', 9], ['Small', 'FI', 'Energy', 1]]); assert.deepEqual(o.held.lands, [['@Europe', 9], ['FI', 1]]); assert.equal(o.papers.kid, 'https://papers.example/kid.pdf');
    await assert.rejects(fnOne({ id: 'NONE' })); down = true; const old = await fnList({ fresh: true }); assert.ok(old.failed && old.old && old.list.length === 1, 'the figures from before stay, and say so');
  } finally { globalThis.fetch = was; }
});

test('words in both languages, a name for every kind and market, and none of Nordea’s figures in the site', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort()); for (const w of [zh, en]) { for (const k of Object.keys(AREAS)) { assert.ok(w[`fn_${k}`] && w[`fn_${k}F`]); for (const a of AREAS[k]) assert.ok(w[`fa_${a}`] && w[`fk_${a}`], a); } for (const v of Object.values(w)) assert.ok(v.trim() === v || v === ', ', v); } assert.ok(Object.values(zh).every((v) => !/[\u4e00-\u9fff] ?[,;:!?] /.test(v)), 'Chinese marks in Chinese');
  const files = readdirSync(new URL('../data/', import.meta.url), { recursive: true }).map(String); assert.ok(!files.some((f) => /fund|nordea/i.test(f)));
});

test('no class of these pages means something else on another one', () => {
  const js = ['funds', 'fund'].map((f) => readFileSync(new URL(`../app/ui/${f}.js`, import.meta.url), 'utf8')).join('\n'); const mine = new Set([...js.matchAll(/class: ?(`[^`]*`|'[^']*')/g)].flatMap((m) => m[1].match(/[a-z][\w-]*/gi) || [])); const shared = new Set('add air-head brief-find btn-quiet ch-row chip chips chosen desk dim figures first foot-note heads here-name here-sub here-text long markets move num page pick-name pick-off pickbtn pickd price read reads rec-foot rec-legend rec-num recorder scroll sec-tools sw sws'.split(' '));
  for (const f of readdirSync(new URL('../css/', import.meta.url)).filter((x) => x !== 'funds.css')) for (const [, sel] of readFileSync(new URL(`../css/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) for (const x of sel.split(',')) { const c = /^\s*\.([\w-]+)\s*$/.exec(x)?.[1]; if (c && !shared.has(c)) assert.ok(!mine.has(c), `.${c} in ${f}`); }
});
