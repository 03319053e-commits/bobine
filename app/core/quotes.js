// What things cost right now. Only services that let a web page read them, without a key:
//
//   Kraken        real currency trades, around the clock (WebSocket). Its yen pairs trade too
//                 thinly to be right, so the yen comes from the next one
//   Hyperliquid   contracts that follow indices, bonds, metals, oil and shares. They trade
//                 day and night, so they are close to the official number but aren't it
//   Coinbase      reference rates for the currencies Kraken doesn't trade, once a minute
//   Frankfurter   the European Central Bank's daily fixings since 1999, for long charts
//
// The page keeps one call open, quotes(), and gets at most four small updates a second.
import { getJSON } from './http.js';

const K = 'k'; const H = 'h'; const C = 'c';
/** id: [group, source, symbol there, digits, country or two] */
export const THINGS = {
  EURUSD: ['fx', K, 'EUR/USD', 4], GBPUSD: ['fx', K, 'GBP/USD', 4], USDCNY: ['fx', C, 'CNY', 4], EURCNY: ['fx', C, 'CNY', 4], USDJPY: ['fx', H, 'xyz:JPY', 2], USDCHF: ['fx', K, 'USD/CHF', 4], USDCAD: ['fx', K, 'USD/CAD', 4], AUDUSD: ['fx', K, 'AUD/USD', 4], EURGBP: ['fx', K, 'EUR/GBP', 4], EURCHF: ['fx', K, 'EUR/CHF', 4],
  USDSEK: ['fx', C, 'SEK', 3], USDNOK: ['fx', C, 'NOK', 3], USDDKK: ['fx', C, 'DKK', 3], USDPLN: ['fx', C, 'PLN', 3], USDINR: ['fx', C, 'INR', 2], USDKRW: ['fx', C, 'KRW', 1], USDHKD: ['fx', C, 'HKD', 4], USDSGD: ['fx', C, 'SGD', 4], USDTWD: ['fx', C, 'TWD', 2], USDTHB: ['fx', C, 'THB', 2], USDBRL: ['fx', C, 'BRL', 3], USDMXN: ['fx', C, 'MXN', 2], USDTRY: ['fx', C, 'TRY', 2], USDZAR: ['fx', C, 'ZAR', 2],
  SPX: ['index', H, 'xyz:SP500', 1, 'US'], NDX: ['index', H, 'xyz:XYZ100', 0, 'US'], N225: ['index', H, 'xyz:JP225', 0, 'JP'], K200: ['index', H, 'xyz:KR200', 2, 'KR'], NIFTY: ['index', H, 'xyz:NIFTY', 0, 'IN'], EWT: ['index', H, 'xyz:EWT', 2, 'TW'], EWZ: ['index', H, 'xyz:EWZ', 2, 'BR'],
  US2Y: ['bond', H, 'para:2Y', 3, 'US'], US10Y: ['bond', H, 'para:10Y', 3, 'US'], US30Y: ['bond', H, 'para:30Y', 3, 'US'], TLT: ['bond', H, 'xyz:TLT', 2, 'US'],
  XAU: ['goods', H, 'xyz:GOLD', 1], XAG: ['goods', H, 'xyz:SILVER', 2], XPT: ['goods', H, 'xyz:PLATINUM', 1], HG: ['goods', H, 'xyz:COPPER', 3], WTI: ['goods', H, 'xyz:CL', 2], BRENT: ['goods', H, 'xyz:BRENTOIL', 2], GAS: ['goods', H, 'xyz:NATGAS', 3],
  NVDA: ['share', H, 'xyz:NVDA', 2, 'US'], AAPL: ['share', H, 'xyz:AAPL', 2, 'US'], MSFT: ['share', H, 'xyz:MSFT', 2, 'US'], GOOGL: ['share', H, 'xyz:GOOGL', 2, 'US'], AMZN: ['share', H, 'xyz:AMZN', 2, 'US'], META: ['share', H, 'xyz:META', 2, 'US'], TSLA: ['share', H, 'xyz:TSLA', 2, 'US'], TSM: ['share', H, 'xyz:TSM', 2, 'TW'], ASML: ['share', H, 'xyz:ASML', 1, 'NL'], NOK: ['share', H, 'xyz:NOK', 3, 'FI'], TENCENT: ['share', H, 'xyz:TENCENT', 2, 'CN'], BABA: ['share', H, 'xyz:BABA', 2, 'CN'], SMSN: ['share', H, 'xyz:SMSN', 2, 'KR'], SOFTBANK: ['share', H, 'xyz:SOFTBANK', 2, 'JP'],
};
export const GROUPS = ['fx', 'index', 'bond', 'goods', 'share'];
const byS = (s) => Object.entries(THINGS).filter(([, v]) => v[1] === s);
const HL = 'https://api.hyperliquid.xyz/info'; const KR = 'https://api.kraken.com/0/public'; const live = { fresh: true, noStore: true, timeout: 15000 };
const lanes = [[], []]; let going = false; let hold = 0;
/** Hyperliquid counts requests, so they queue up: eight a second at most, what somebody is waiting for before the small
    lines, and a pause for all of them when it says so. */
async function pump() { if (going) return; going = true; for (;;) { while (hold > Date.now()) await wait(hold - Date.now()); const next = lanes[0].shift() || lanes[1].shift(); if (!next) break; if (next()) await wait(125); } going = false; }
async function post(body, signal, soon = true) {
  for (let k = 0; ; k++) {
    await new Promise((go) => { lanes[soon ? 0 : 1].push(() => { go(); return !signal?.aborted; }); pump(); }); if (signal?.aborted) throw signal.reason ?? new DOMException('Cancelled', 'AbortError');
    try { return await getJSON(HL, { ...live, signal, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } }); } catch (e) { if (e?.name === 'AbortError' || k > 3) throw e; hold = Math.max(hold, Date.now() + 3000 * (k + 1)); }
  }
}
const wait = (ms, signal) => new Promise((r) => { const end = () => { clearTimeout(t); signal?.removeEventListener('abort', end); r(); }; const t = setTimeout(end, ms); signal?.addEventListener('abort', end, { once: true }); });

/** A socket that comes back by itself. `ask` is sent on opening, `hear` gets every message. */
function socket(url, ask, hear, signal, down) {
  let ws = null; let tries = 0; let beat = 0;
  const open = () => {
    if (signal.aborted) return; try { ws = new WebSocket(url); } catch { down?.(); return; } let got = false;
    ws.onopen = () => { for (const m of ask) ws.send(JSON.stringify(m)); clearInterval(beat); beat = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ method: 'ping' })); }, 30000); };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (!got) { got = true; tries = 0; } hear(m); };
    ws.onclose = () => { clearInterval(beat); if (signal.aborted) return; if (!got) down?.(); setTimeout(open, Math.min(30000, 1500 * 2 ** tries++)); };
  };
  open(); signal.addEventListener('abort', () => { clearInterval(beat); try { ws?.close(); } catch { /* never opened */ } }, { once: true });
}

/** Streams [price, percent since yesterday] per id until it is cancelled. */
export async function quotes(_a, emit, signal) {
  const now = {}; const before = {}; let dirty = {}; let last = 0; let timer = 0; const base = {}; const state = { k: 0, h: 0, c: 0 };
  const send = () => { timer = 0; last = Date.now(); const q = dirty; dirty = {}; emit({ q, at: last, state }); };
  const put = (id, p, src) => {
    if (!(p > 0)) return; state[src] = Date.now(); const b = before[id]; if (now[id] === p && base[id] === b) return; // yesterday's price may arrive after today's
    now[id] = p; base[id] = b; dirty[id] = [p, b ? (p / b - 1) * 100 : null, THINGS[id][0] === 'bond' && id !== 'TLT' && b ? p - b : null];
    if (!timer) timer = setTimeout(send, Math.max(0, 250 - (Date.now() - last)));
  };

  const kr = new Map(byS(K).map(([id, v]) => [v[2], id])); const hl = new Map(byS(H).map(([id, v]) => [v[2], id]));
  const ticker = async () => { const j = await getJSON(`${KR}/Ticker?pair=${[...kr.keys()].map((s) => s.replace('/', '')).join(',')}`, { ...live, signal }); for (const [k, v] of Object.entries(j.result || {})) { const s = k.replace(/^Z([A-Z]{3})Z([A-Z]{3})$/, '$1$2'); const id = THINGS[s] ? s : null; if (!id) continue; before[id] = Number(v.o) || before[id]; put(id, (Number(v.a[0]) + Number(v.b[0])) / 2, K); } };
  const mids = async () => { for (const dex of ['xyz', 'para']) { const [meta, ctx] = await post({ type: 'metaAndAssetCtxs', dex }, signal); meta.universe.forEach((u, i) => { const id = hl.get(u.name); if (!id) return; before[id] = Number(ctx[i].prevDayPx) || before[id]; put(id, Number(ctx[i].midPx || ctx[i].markPx), H); }); } };
  const rates = async () => { const [j, y] = await Promise.all([getJSON('https://api.coinbase.com/v2/exchange-rates?currency=USD', { ...live, signal }), Object.keys(before).some((k) => THINGS[k][1] === C) ? null : fix(signal)]); const of = (r, id) => { const a = id.slice(0, 3); return Number(r[id.slice(3)]) / (a === 'USD' ? 1 : Number(r[a])); }; if (y) for (const [id] of byS(C)) before[id] = of(y, id); for (const [id] of byS(C)) put(id, of(j.data.rates, id), C); };
  const every = async (ms, job) => { while (!signal.aborted) { await job().catch(() => {}); await wait(ms, signal); } };

  ticker().catch(() => {}); mids().catch(() => {}); every(60000, rates); let krDown = false; let hlDown = false;
  socket('wss://ws.kraken.com/v2', [{ method: 'subscribe', params: { channel: 'ticker', symbol: [...kr.keys()], event_trigger: 'bbo' } }], (m) => { if (m.channel === 'ticker') { krDown = false; for (const d of m.data || []) { const id = kr.get(d.symbol); if (id) put(id, (d.bid + d.ask) / 2 || d.last, K); } } }, signal, () => { krDown = true; });
  socket('wss://api.hyperliquid.xyz/ws', ['xyz', 'para'].map((dex) => ({ method: 'subscribe', subscription: { type: 'allMids', dex } })), (m) => { if (m.channel === 'allMids') { hlDown = false; for (const [k, v] of Object.entries(m.data?.mids || {})) { const id = hl.get(k); if (id) put(id, Number(v), H); } } }, signal, () => { hlDown = true; });
  // Yesterday's prices move on too, and where sockets are blocked this keeps the numbers coming.
  every(15000, async () => { if (krDown) await ticker(); if (hlDown) await mids(); }); every(300000, async () => { await wait(300000, signal); if (!signal.aborted) { await ticker(); await mids(); } });
  await new Promise((r) => signal.addEventListener('abort', r, { once: true })); clearTimeout(timer); return null;
}
/** The central bank's fixing before the latest one, per dollar. */
async function fix(signal) { const d = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10); const j = await getJSON(`https://api.frankfurter.dev/v1/${d}..?base=USD`, { signal, timeout: 15000 }).catch(() => null); const days = Object.keys(j?.rates || {}).sort(); return days.length ? j.rates[days[Math.max(0, days.length - 2)]] : null; }

/** How far back each view looks, and the seconds in one of its candles. */
export const SPANS = { h: [3600e3, 60], d: [864e5, 900], w: [7 * 864e5, 3600], m: [30 * 864e5, 14400], y: [365 * 864e5, 86400], all: [0, 86400] };
const WARM = 60; // candles before the view, so that the means and MACD have something to start from
const cache = new Map(); const NAMES = { 60: '1m', 900: '15m', 1800: '30m', 3600: '1h', 14400: '4h', 86400: '1d' };
/** A line for a chart: { t: when each candle opens, o, h, l, c, v, step, from: where the view begins, unit: what the volume is
    counted in }. The European Central Bank only gives one number a day: then there is just t and c. `small` is a day in half hours. */
export async function candles({ id, span = 'd', small = false }, _e, signal) {
  const key = `${id}|${span}|${small}`; const kept = cache.get(key); if (kept && Date.now() - kept.at < (span === 'h' ? 20e3 : small ? 600e3 : 60e3)) return kept.value;
  const [group, src, sym] = THINGS[id]; const now = Date.now(); const [back, fine] = SPANS[span]; const step = small && span === 'd' ? 1800 : fine; const from = back ? now - back : 0; let rows = []; let unit = null;
  const daily = async () => { const inv = /USD$/.test(id); const [a, b] = inv ? [id.slice(0, 3), 'USD'] : [id.slice(0, 3), id.slice(3)]; const first = new Date(from ? from - (small ? 5 : 100) * 864e5 : Date.UTC(1999, 0, 4)).toISOString().slice(0, 10); const j = await getJSON(`https://api.frankfurter.dev/v1/${first}..?base=${a}&symbols=${b}`, { signal, timeout: 25000 }); return Object.entries(j.rates || {}).map(([d, r]) => [Date.parse(d) / 1000, r[b]]); };
  if (src === K && span !== 'all') { const j = await getJSON(`${KR}/OHLC?pair=${sym.replace('/', '')}&interval=${step / 60}`, { ...live, signal }); rows = (Object.values(j.result || {}).find(Array.isArray) || []).map((r) => [r[0], +r[1], +r[2], +r[3], +r[4], +r[6]]); unit = id.slice(0, 3); }
  else if (src === H) { const list = await post({ type: 'candleSnapshot', req: { coin: sym, interval: NAMES[step], startTime: Math.max(0, (from || now - 3 * 365 * 864e5) - (small ? 0 : WARM * step * 1000)), endTime: now } }, signal, !small); const money = group !== 'bond' || id === 'TLT'; rows = (list || []).map((r) => [Math.round(r.t / 1000), +r.o, +r.h, +r.l, +r.c, money ? r.v * r.c : +r.v]); unit = money ? 'USD' : ''; }
  else rows = await daily();
  const whole = rows[0]?.length === 6; rows = rows.filter((r) => r[whole ? 4 : 1] > 0); const first = rows.length ? rows[0][0] * 1000 : now; const col = (k) => Float64Array.from(rows, (r) => r[k]);
  const value = { t: col(0), ...(whole ? { o: col(1), h: col(2), l: col(3), c: col(4), v: col(5) } : { c: col(1) }), step: whole ? step : 86400, from: Math.max(from, first) / 1000, unit, start: from && first > from + back * 0.12 ? first / 1000 : null /* it hasn't been around that long */, daily: !whole };
  cache.set(key, { at: now, value }); return value;
}
