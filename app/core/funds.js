// Funds that Nordea sells to savers in Finland, read from the service behind its own "Funds Now"
// pages. The answers go straight from there to the reader's browser; nothing of it is kept on this
// site. The list stays in that browser for two hours, so that a second look costs nothing.
//
// All figures are in euro, with payouts put back in and the fund's running costs taken off already.
import { getJSON } from './http.js';
import { candles } from './quotes.js';
import { nwOn } from './news.js';

const HOME = 'https://fundsnow.os.fundconnect.com/api/v1/public/solutions-controller/default/instruments/';
const SHELF = { query: '', language: 'en-GB', currency: 'EUR', filters: {}, isins: [], isin: null, orderingColumnName: null, orderingDirection: null, fundUniverses: [], clientID: 'FIIF', shelves: 'FIIF' };
const ask = (name, more, signal, tell) => getJSON(`${HOME}${name}/fetch`, { signal, tell, timeout: 90000, retries: 1, fresh: true, noStore: true, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...SHELF, ...more }) } });
/** The page about one fund on Nordea's own service. */
export const pageOf = (id) => `https://fundsnow.os.fundconnect.com/solutions/default/fundinfo?language=en-GB&currency=EUR&clientID=FIIF&shelves=FIIF&isin=${id}`;
const THERE = (v) => typeof v === 'number' && v === v; const round = (v, d = 6) => (THERE(v) ? Number(v.toFixed(d)) : null);
const dayNo = (s) => Number((s || '').slice(0, 10).replace(/-/g, '')) || 0;

// ---- the list --------------------------------------------------------------------------------------------

/** Nordea's own shelves → where a fund belongs. A fund can stand on several. */
const SHELVES = { 'Equity Funds:Global': 'world', 'Equity Funds:North America': 'us', 'Equity Funds:Europe': 'eu', 'Equity Funds:Nordic': 'nordic', 'Equity Funds:Finland': 'fi', 'Equity Funds:Asia': 'asia', 'Equity Funds:Emerging Markets': 'em', 'Thematic Funds': 'theme', 'Thematic funds': 'theme', 'Bond Funds:Corporate': 'corp', 'Bond Funds:High Yield': 'hy', 'Bond Funds:Short Duration': 'short', 'Bond Funds:Emerging Markets': 'bem', 'Index and Enhanced Funds:Passive Funds': 'index', 'Index and Enhanced Funds:Enhanced': 'plus', 'Nordea Sustainable Selection': 'green', 'External Funds': 'other', 'External funds': 'other' };
const KINDS = [['Equity Funds', 'eq'], ['Bond Funds', 'bo'], ['Balanced Funds', 'mx'], ['Alternative Funds', 'al']];
/** What the day is told by: kinds of fund, and the parts of each. */
export const AREAS = { eq: ['world', 'us', 'eu', 'nordic', 'fi', 'asia', 'em', 'theme'], bo: ['gov', 'corp', 'hy', 'short', 'bem'], mx: [], al: [] };
const PERF = { d1: 'Performance1d', w1: 'Performance1w', m1: 'Performance1m', m3: 'Performance3m', m6: 'Performance6m', ytd: 'PerformanceYTD', y1: 'Performance1Year', a3: 'Areturn3y', a5: 'Areturn5y', a10: 'Areturn10y', sd: 'StdDev3y' };
const CLASS = /^(.*?)[ -](H?[AB][PQ]?E?|A[123]|R\d|[CDEIKPSY])(?: (Acc|Dist|Inc))?(?: (EUR|USD|JPY))?$/;

/** "Nordea Global High Yield Sustainable Stars Bond Fund HBQE" → its name, its class, and what the class does. */
export function classOf(full) {
  const s = (full || '').replace(/\s+/g, ' ').trim().replace('Infastructure', 'Infrastructure'); const m = CLASS.exec(s); const name = (m ? m[1] : s).replace(/ - (EUR|USD)$/, ''); return { name, letter: m ? m[2] : '', dist: !!m && /Dist|Inc/.test(m[3] || ''), hedged: /^H/.test(m?.[2] || '') || /hedged/i.test(name) };
}
/** A fee that starts later is only mentioned in the small print: { fee: 0.0019, from: 20280101 }. */
export function feeLater(text) {
  const m = /management fee of ([\d.]+)\s*% per annum will be charged[^.]*? as of (\d{1,2} [A-Z][a-z]+ \d{4})/.exec((text || '').replace(/<[^>]*>/g, ' ')); const at = m && new Date(`${m[2]} UTC`); return at && at.getTime() === at.getTime() ? { fee: Number(m[1]) / 100, from: Number(at.toISOString().slice(0, 10).replace(/-/g, '')) } : null;
}
const amount = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return n > 0 ? n : null; };
function unpack(e) {
  const c = classOf(e.Global_FullFundName || e.MediumName); const cats = e.Nordea_Dynamic_Category || []; const hide = e.Global_Hide_Fund_Return_Figures; const at = dayNo(e.PerformanceDate); const now = Math.floor(at / 10000);
  const years = Object.keys(e).map((k) => /^Performance(\d{4})$/.exec(k)?.[1]).filter((y) => y && Number(y) < now).map(Number).sort(); const x = { id: e.ISIN, ...c, dist: c.dist || cats.includes('Distributing shares') || e.Global_DividendInfoText === 'Yes', cats, min: amount(e.Initial_subscription_minimum_value_core), save: amount(e.Global_SavingsAgreementAmount), cost: round(e.emtv4_07100_Financial_Instrument_Gross_Ongoing_Costs ?? null), trade: round(e.emtv4_07130_Financial_Instrument_Transaction_Costs_Ex_Ante ?? null), later: feeLater(e.Global_FeeExplanationFund_LS), risk: Number(e.emtv4_04010_Risk_Tolerance_PRIIPS_Methodology || e.ept_01090_SRI) || null, star: e.Global_MorningstarRating || null, nav: e.Global_HideNAV ? null : round(e.LatestNAV, 4), date: at, by: e.PortfolioManager || '', house: e.CompanyName || '' };
  for (const k in PERF) x[k] = hide ? null : round(e[PERF[k]]); x.years = hide || !years.length ? { from: now, v: [] } : { from: years[0], v: [...years.map((y) => round(e[`Performance${y}`], 4)), round(e.PerformanceYTD, 4)] }; return x;
}
/** Share classes of one fund become one line. In front stands the one that is easiest to buy: it keeps
    its payouts, asks for the least money and costs the least. Hedged classes move differently and stay apart. */
export function fold(list) {
  const by = new Map(); for (const x of list) { const k = `${x.name}|${x.hedged ? 1 : 0}`; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
  return [...by.values()].map((l) => {
    l.sort((a, b) => a.dist - b.dist || (a.min || 10) - (b.min || 10) || (a.cost ?? 1) - (b.cost ?? 1)); const cats = new Set(l.flatMap((x) => x.cats)); const kind = KINDS.find(([c]) => cats.has(c))?.[1] || 'mx'; const tags = [...new Set([...cats].map((c) => SHELVES[c]).filter(Boolean))]; if (kind === 'bo' && !tags.some((k) => AREAS.bo.includes(k))) tags.push('gov');
    const { cats: _, ...x } = l[0]; return { ...x, name: x.hedged && !/hedged/i.test(x.name) ? `${x.name} (hedged)` : x.name, kind, tags, classes: l.map((c) => ({ id: c.id, letter: c.letter, dist: c.dist, min: c.min, save: c.save, cost: c.cost })) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export function read(j) { const seen = new Set(); const list = fold((j.Entities || []).filter((e) => e.ISIN && !seen.has(e.ISIN) && seen.add(e.ISIN)).map(unpack)); const days = new Map(); for (const f of list) days.set(f.date, (days.get(f.date) || 0) + 1); return { list, day: [...days].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] || 0 }; }

const KEEP = 2 * 3600e3; const VERSION = 1; let held = null; let going = null; let part = 0; const hearing = new Set(); const shelf = () => { try { return globalThis.caches?.open('bobine-funds') || null; } catch { return null; } }; const SLOT = () => new URL('/bobine-funds-list', globalThis.location?.href || 'http://localhost/').href;
async function stored() { try { const c = await shelf(); const j = await (await c?.match(SLOT()))?.json(); return j?.version === VERSION ? j : null; } catch { return null; } }
async function store(v) { try { await (await shelf())?.put(SLOT(), new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })); } catch { /* no room, or not allowed */ } }
/** Every fund, one line each: { list, day: when most of them were priced, at: when this was read }. What the
    browser still has comes first; where that is older than two hours, newer figures follow. The answer is
    long, so until there is something to show, { part } says how much of it has arrived. */
export async function fnList({ fresh = false } = {}, emit) {
  held ||= await stored(); if (held && !fresh && Date.now() - held.at < KEEP) return held; if (held) emit?.({ ...held, old: true });
  going ||= ask('NordeaFundList', { customFilters: { Global_NordeaShelfMaintenance: 'FIIF' } }, null, (n, of) => { part = Math.min(1, n / (of || 4.7e6)); for (const f of hearing) f({ part }); }).then((j) => { const r = read(j); if (!r.list.length) throw new Error('empty'); held = { version: VERSION, at: Date.now(), ...r }; store(held); return held; }).finally(() => { going = null; }); const hear = emit && !held && ((x) => { if (Date.now() - said > 120) { said = Date.now(); emit(x); } }); let said = 0; if (hear) hearing.add(hear);
  try { return await going; } catch (e) { if (held) return { ...held, old: true, failed: true }; throw e; } finally { hearing.delete(hear); }
}

// ---- the day in short ----------------------------------------------------------------------------------------

const mean = (l, k) => { let s = 0; let n = 0; for (const x of l) if (THERE(x[k])) { s += x[k]; n++; } return n ? s / n : NaN; };
const OVER = ['d1', 'w1', 'm1', 'ytd', 'y1'];
/** What the latest prices say together. Every fund counts once, however many classes it has; the funds that
    were priced on another day stay out of the day's own numbers. */
export function summary({ list, day }) {
  const on = list.filter((f) => f.date === day && THERE(f.d1)); const flat = (v) => Math.abs(v) < 0.00005; const over = (l) => Object.fromEntries(OVER.map((k) => [k, mean(k === 'd1' ? l.filter((f) => f.date === day) : l, k)]));
  const kinds = Object.keys(AREAS).map((k) => { const l = list.filter((f) => f.kind === k); return { k, n: l.length, ...over(l), marks: l.filter((f) => f.date === day && THERE(f.d1)).map((f) => f.d1).sort((a, b) => a - b) }; }).filter((x) => x.n);
  const areas = Object.entries(AREAS).flatMap(([k, l]) => (l.length ? l.map((a) => ({ k, a, l: list.filter((f) => f.kind === k && f.tags.includes(a)) })) : [{ k, a: '', l: list.filter((f) => f.kind === k) }])).filter((x) => x.l.length).map(({ k, a, l }) => ({ k, a, n: l.length, ...over(l) }));
  const order = on.slice().sort((a, b) => b.d1 - a.d1); const size = on.map((f) => Math.abs(f.d1)).sort((a, b) => a - b); const most = size[Math.floor(size.length * 0.92)] || 0;
  return { day, n: on.length, all: list.length, up: on.filter((f) => !flat(f.d1) && f.d1 > 0).length, down: on.filter((f) => !flat(f.d1) && f.d1 < 0).length, flat: on.filter((f) => flat(f.d1)).length, kinds, areas, best: order.slice(0, 5).filter((f) => f.d1 > 0), worst: order.slice(-5).reverse().filter((f) => f.d1 < 0), top: [0.0025, 0.005, 0.01, 0.02, 0.03, 0.05, 0.1].find((v) => v >= most) || 0.2 };
}

/** Easter Sunday, by the usual reckoning. */
function easter(y) { const a = y % 19; const b = Math.floor(y / 100); const c = y % 100; const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30; const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451); const n = h + l - 7 * m + 114; return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1); }
const DAY = 864e5; const utc = (d) => Date.UTC(Math.floor(d / 10000), (Math.floor(d / 100) % 100) - 1, d % 100); const number = (t) => Number(new Date(t).toISOString().slice(0, 10).replace(/-/g, ''));
/** Whether banks in Finland are closed on a day, and funds therefore not priced: 20261224 → true. */
export function closed(d) { const t = utc(d); const w = new Date(t).getUTCDay(); const k = d % 10000; const e = Math.round((t - easter(Math.floor(d / 10000))) / DAY); return !w || w > 5 || [101, 106, 501, 1206, 1224, 1225, 1226].includes(k) || [-2, 1, 39].includes(e) || (w === 5 && k >= 619 && k <= 625); }
/** The banking day before this one: 20261228 → 20261223. */
export function dayBefore(d) { let t = utc(d); do t -= DAY; while (closed(number(t))); return number(t); }
const TOLD = ['SPX', 'NDX', 'US10Y', 'EURUSD', 'XAU', 'BRENT', 'GBPUSD', 'AUDUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'HG']; const spent = new Map();
/** What else happened on the day of the prices: { q: { id: [price, per cent, difference] }, heads: the day's headlines }. */
export async function fnDay({ d, lang = 'en' }, emit, signal) {
  const key = `${d}|${lang}`; if (spent.has(key)) return spent.get(key); const was = dayBefore(d); const out = { q: {}, heads: [] }; const close = (r, day) => { for (let i = r.t.length - 1; i >= 0; i--) { const k = Number(new Date(r.t[i] * 1000).toISOString().slice(0, 10).replace(/-/g, '')); if (k === day) return r.c[i]; if (k < day) return i < r.t.length - 1 || k > day - 5 ? r.c[i] : NaN; } return NaN; };
  const slow = setTimeout(() => emit?.({ q: { ...out.q }, heads: out.heads }), 5000); // said once, unless something takes its time
  await Promise.all([...TOLD.map(async (id) => { const r = await candles({ id, span: 'y' }, null, signal).catch(() => null); const a = r && close(r, was); const b = r && close(r, d); if (a > 0 && b > 0) out.q[id] = [b, (b / a - 1) * 100, b - a]; }), nwOn({ d, lang }, null, signal).then((l) => { out.heads = l; }).catch(() => {})]).finally(() => clearTimeout(slow));
  if (Object.keys(out.q).length > 3 && out.heads.length) spent.set(key, out); return out;
}

// ---- one fund ----------------------------------------------------------------------------------------------------

export const SPANS = { '1y': ['1 year', 1], '3y': ['3 years', 3], '5y': ['5 years', 5], '10y': ['10 years', 10], all: ['40 years', 0] };
const FACTS = { d1: 'Performance1d', m1: 'Performance1m', m3: 'Performance3m', ytd: 'PerformanceYTD', y1: 'Performance1y', y3: 'Performance3y', y5: 'Performance5y', y10: 'Performance10y', a3: 'Areturn3y', a5: 'Areturn5y', a10: 'Areturn10y', sd1: 'StdDev1y', sd3: 'StdDev3y', sd5: 'StdDev5y', sd10: 'StdDev10y', sh1: 'Sharpe1yFI', sh3: 'Sharpe3yFI', sh5: 'Sharpe5yFI', sh10: 'Sharpe10yFI' };
/** Noon, so that a day is the same day in every time zone. */
const noon = (s) => Date.parse(`${s.slice(0, 10)}T12:00:00Z`) / 1000;
const lineOf = (l) => { const x = []; const y = []; for (const p of l || []) if (THERE(p.value) && p.value > 0) { x.push(noon(p.date)); y.push(p.value); } return { x, y }; };
const facts = (F) => Object.fromEntries(Object.entries(FACTS).map(([k, n]) => [k, round(F[n])]));
/** Shares of a portfolio by something its papers have in common, largest first. */
function shares(list, key, n = 6) { const m = new Map(); for (const s of list) { const k = s[key]; if (k && THERE(s.Value)) m.set(k, (m.get(k) || 0) + s.Value); } const l = [...m].filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]); const rest = l.slice(n).reduce((s, [, v]) => s + v, 0); return [...l.slice(0, n), ...(rest >= 0.05 ? [['', rest]] : [])].map(([k, v]) => [k, round(v, 2)]); }
const given = (l, n = 6) => shares((l || []).map((x) => ({ k: x.Key, Value: x.Value })), 'k', n);

/** 'FI', or '@Europe' where the service only knows a part of the world. */
const landOf = (s) => { const c = (s.CountryISOFC || '').trim(); const n = (s.CountryISOFC_Name || '').trim(); return c.length === 2 ? c : n ? `@${n}` : ''; };
const files = new Map();
/** One fund in full: its line and its benchmark's over a stretch of time, both counting from 100, what
    it holds, what it costs and the papers that come with it. */
export async function fnOne({ id, span = 'all' }, _e, signal) {
  const key = `${id}|${span}`; const kept = files.get(key); if (kept && Date.now() - kept.at < 30 * 60e3) return kept.value;
  const j = await ask('NordeaWEB-FundFactSheet', { isin: id, includeBenchmarkNulls: true, CompareToOwnBenchmark: true, fields: [{ field: 'IndexSeries', attribute: 'EvaluationPeriod', value: SPANS[span][0], hide: false }, { field: 'IndexSeries', attribute: 'AlignStartDates', value: true }, { field: 'IndexSeries', attribute: 'AlignUltimoDates', value: true }, ...['Prospectus', 'PriipsKIDs', 'FundRules', 'AnnualReport', 'SemiAnnualReport'].map((field) => ({ field, attribute: 'Culture', value: 'en-GB, en-GB' }))] }, signal);
  const F = j.Fund; if (!F?.fetched && !F?.IndexSeries?.length) throw new Error('unknown fund'); const B = F.Global_HideBenchmark_PerformanceChart ? {} : j.Benchmark || {}; const S = (F.Global_HideListOfSecurities ? [] : F.Securities || []).filter((s) => THERE(s.Value)).map((s) => ({ ...s, land: landOf(s) })).sort((a, b) => b.Value - a.Value); const doc = (l) => l?.[0]?.Value || ''; const text = (s) => (s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); const bench = text(F.BenchmarkName || F.wb_Benchmark || B.MediumName); const none = /no benchmark|ei vertailuindeksi/i.test(bench); const bline = none ? { x: [], y: [] } : lineOf(B.IndexSeries); const by = new Map(none ? [] : (B.YearlyReturns || []).map((r) => [r.Year, r.Value]));
  const value = { id, span, name: classOf(F.Global_FullFundName).name, min: amount(F.Initial_subscription_minimum_value_core), save: amount(F.Global_SavingsAgreementAmount), line: lineOf(F.IndexSeries), bench: none || !bline.x.length ? '' : bench, bline, is: facts(F), was: none ? null : facts(B), nav: F.Global_HideNAV ? null : F.LatestNAV?.[0]?.Value ?? null, date: dayNo(F.PerformanceDate || F.LatestNAVDate), start: dayNo(F.LaunchDate), size: F.AUM ? [F.AUM * 1e6, F.Basecurrency || F.Global_Fund_Base_Currency || 'EUR', dayNo(F.Global_AumDate)] : null, by: F.PortfolioManager || F.FundManager || '', house: F.CompanyName || F.FundCompany || '', risk: Number(F.emtv4_04010_Risk_Tolerance_PRIIPS_Methodology || F.ept_01090_SRI) || null, cost: round(F.emtv4_07100_Financial_Instrument_Gross_Ongoing_Costs ?? null), fee: round(F.emtv4_07110_Financial_Instrument_Management_fee ?? null), trade: round(F.emtv4_07130_Financial_Instrument_Transaction_Costs_Ex_Ante ?? null), later: feeLater(F.Global_FeeExplanationFund_LS), bond: F.EffectiveRate || F.Duration ? { rate: round(F.EffectiveRate / 100), years: round(F.Duration ?? F.ModifiedDuration, 2), rating: text(F.FixedIncomeRating) } : null,
    years: (F.YearlyReturns || []).filter((r) => THERE(r.Value)).map((r) => [r.Year, round(r.Value), round(by.get(r.Year))]), quarters: (F.PeriodicReturns || []).filter((r) => THERE(r.Value)).map((r) => [noon(r.Date), round(r.Value)]),
    held: { date: dayNo(F.PortfolioDate), n: S.length, top: S.slice(0, 10).map((s) => [text(s.Name), s.land, s.IndustryCodeGICS_SectorName || s.SecurityTypeFC_Name || '', round(s.Value, 2)]), kinds: given(F.AllocationBySecurityTypeFC_Name), lands: shares(S, 'land'), money: shares(S, 'CurrencyISOFC'), trades: shares(S, 'IndustryCodeGICS_SectorName', 7), ages: given(F.AllocationByTermToMaturityFC_Name) },
    papers: { kid: doc(F.PriipsKIDs), rules: doc(F.FundRules), prospectus: doc(F.Prospectus), year: doc(F.AnnualReport), half: doc(F.SemiAnnualReport) } };
  files.set(key, { at: Date.now(), value }); if (files.size > 60) files.delete(files.keys().next().value); return value;
}

// ---- lines ------------------------------------------------------------------------------------------------------------

const first = (a, v) => { let lo = 0; let hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
/** The value of a line at any moment between two of its points; NaN outside. */
export function valueAt({ x, y }, at) { const i = first(x, at); if (i >= x.length) return NaN; if (x[i] === at) return y[i]; if (!i) return NaN; const k = (at - x[i - 1]) / (x[i] - x[i - 1]); return y[i - 1] * (y[i] / y[i - 1]) ** k; }
/** The service gives about four hundred points, however long the time. A line over thirty years and a finer one
    over the last few become one: coarse at first, then finer. They are brought to one height on the last day,
    where both have a real price; where the finer one begins, the coarse one would only have a guess. */
export function splice(a, b) {
  if (!b?.x.length) return a; if (!a?.x.length || b.x[0] <= a.x[0]) return b.x.length >= (a?.x.length || 0) || !a?.x.length ? b : a; const i = first(a.x, b.x[0]); if (i >= a.x.length) return a; const end = Math.min(a.x[a.x.length - 1], b.x[b.x.length - 1]); const k = valueAt(a, end) / valueAt(b, end); return { x: [...a.x.slice(0, i), ...b.x], y: [...a.y.slice(0, i), ...b.y.map((v) => v * k)] };
}
/** The day from which all lines count: the last price on or before the one asked for, and one that every
    line really has. Between two coarse points there would only be a guess, up to two per cent off. */
export function startOf(lines, want) {
  const main = lines[0].x; const all = (u) => lines.every(({ x }) => x[first(x, u)] === u); const last = main[main.length - 1]; const from = Math.max(main[Math.max(0, first(main, Math.min(want + 0.8 * 86400, last) + 1) - 1)], ...lines.map(({ x }) => x[0]));
  return all(from) ? from : main.find((u) => u >= from && u < from + 75 * 86400 && all(u)) ?? main[Math.min(main.length - 1, first(main, from))];
}
/** The return over the twelve months before each point. */
export const rolling = (l) => Float64Array.from(l.x, (t, i) => l.y[i] / valueAt(l, t - 365.25 * 86400) - 1);
/** The deepest fall: { fall, from, to, back: when the old height was reached again, or null }. */
export function deepest({ x, y }) { let top = 0; let best = null; for (let i = 1; i < y.length; i++) { if (y[i] > y[top]) top = i; else if (!best || y[i] / y[top] - 1 < best.fall) best = { fall: y[i] / y[top] - 1, from: top, to: i }; } if (!best) return null; const k = y.findIndex((v, i) => i > best.to && v >= y[best.from]); return { fall: best.fall, from: x[best.from], to: x[best.to], back: k < 0 ? null : x[k] }; }

/** The same sum put in on the first of every month since `from`: what it came to. A look back, nothing more:
    { put, worth, rate: the yearly return on every euro for as long as it was in, x, paid, value }. */
export function saving(line, { sum, from }) {
  const end = line.x[line.x.length - 1]; const last = line.y[line.y.length - 1]; const start = Math.max(from, line.x[0]); const d = new Date(start * 1000); const days = []; if (d.getUTCDate() === 1) days.push(start); for (let m = 1; ; m++) { const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1, 12) / 1000; if (t >= end) break; days.push(t); } if (!days.length) return null;
  let units = 0; let k = 0; const x = []; const paid = []; const value = []; const points = [...days, ...line.x.filter((t) => t > days[0])].sort((a, b) => a - b); let prev = 0; for (const t of points) { if (t === prev) continue; prev = t; if (k < days.length && days[k] === t) { units += sum / valueAt(line, t); k++; } x.push(t); paid.push(k * sum); value.push(units * valueAt(line, t)); }
  const put = days.length * sum; const worth = units * last; const YEAR = 365.25 * 86400; const sumAt = (r) => days.reduce((s, t) => s + sum * (1 + r) ** ((end - t) / YEAR), 0); let lo = -0.95; let hi = 3; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (sumAt(m) < worth) lo = m; else hi = m; } return { put, worth, n: days.length, rate: end - days[0] > YEAR ? (lo + hi) / 2 : NaN, x, paid, value };
}
