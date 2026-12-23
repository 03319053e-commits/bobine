// Where markets went, from crawler/markets.py. Months are counted as year × 12 + month - 1.
import { data } from './records.js';

export const KINDS = ['stocks', 'bonds', 'money', 'goods'];
const month = (s) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1;
const ready = new Map();
/** All series of a kind: { id, land, unit, src, a: first month, step, v }, with the yearly numbers before 1950 joined on. */
async function load(kind) {
  if (!ready.has(kind)) ready.set(kind, (async () => {
    const [j, long] = await Promise.all([data(`markets/${kind}.json`), data('markets/long.json').catch(() => ({ list: [] }))]);
    return { made: j.made, list: j.list.map((s) => { const e = long.list.find((x) => x.kind === kind && x.id === s.id); return { id: s.id, land: s.land || (kind === 'stocks' || kind === 'bonds' ? s.id : ''), unit: s.unit || '', src: e ? ['jst', ...s.src] : s.src, a: month(s.start), step: s.every || 1, v: Float64Array.from(s.v, (x) => x ?? NaN), early: e ? { a: month(e.start), step: 12, v: Float64Array.from(e.v, (x) => x ?? NaN) } : null }; }) };
  })().catch((e) => { ready.delete(kind); throw e; }));
  return ready.get(kind);
}
export const mkOpen = ({ kind }) => load(kind);

/** One long line of [month, value] pairs. */
export function points(s, from = -Infinity, to = Infinity) {
  const m = []; const v = []; for (const p of [s.early, s]) if (p) for (let i = 0; i < p.v.length; i++) { const k = p.a + i * p.step; if (k >= from && k <= to) { m.push(k); v.push(p.v[i]); } } return { m, v };
}
const read = (s, k) => { for (const p of [s, s.early]) if (p) { const i = (k - p.a) / p.step; if (Number.isInteger(i) && i >= 0 && i < p.v.length && !Number.isNaN(p.v[i])) return p.v[i]; } return null; };
/** The value at the end of a year: December, or the last month there is. */
export function yearEnd(s, y) { for (let k = y * 12 + 11; k > y * 12 - 1; k--) { const v = read(s, k); if (v != null) return v; } return null; }

const strip = (s) => { const a = month(s.start); const e = s.every || 1; const m = []; const v = []; s.v.forEach((x, i) => { if (x != null) { m.push(a + i * e); v.push(x); } }); return { m, v, every: e }; };
let macro = null;
/** What surrounds a price in one country: shares sold, what the central bank asks, inflation, the price of a year's earnings, slumps. */
export async function mkAround({ land }) {
  macro ||= Promise.all([data('markets/macro.json'), data('markets/long.json').catch(() => ({ list: [] }))]).catch((e) => { macro = null; throw e; }); const [j, long] = await macro; const trade = [];
  if (j.volume[land]) trade.push({ ...strip(j.volume[land]), unit: 'shares' }); if (j.traded[land]) trade.push({ ...strip(j.traded[land]), unit: 'usd' });
  const p = j.policy[land]; const policy = p ? { m: p.filter((_, i) => i % 2 === 0), v: p.filter((_, i) => i % 2).map((x) => x ?? NaN) } : null; if (policy) { const end = Math.max(...Object.values(j.policy).map((x) => x[x.length - 2])); if (!Number.isNaN(policy.v[policy.v.length - 1])) { policy.m.push(end); policy.v.push(policy.v[policy.v.length - 1]); } }
  const c = j.cpi[land]; let cpi = null; if (c) { cpi = strip(c); const e = long.list.find((x) => x.kind === 'cpi' && x.id === land); if (e) { const o = strip(e); cpi = { m: [...o.m, ...cpi.m], v: [...o.v, ...cpi.v], every: 12 }; } if (c.late) { const o = strip(c.late); cpi.m.push(...o.m); cpi.v.push(...o.v); } }
  return { land, trade, policy, cpi, cape: j.cape[land] ? strip(j.cape[land]) : null, slump: land === 'US' ? j.slump : [] };
}

/** What every market did in one year, and the few numbers people ask for. */
export async function mkYear({ y, kind = 'stocks' }) {
  const { list } = await load(kind); const out = []; for (const s of list) { const a = yearEnd(s, y - 1); const b = yearEnd(s, y); if (b == null) continue; out.push({ id: s.id, land: s.land, v: b, d: a == null ? null : kind === 'bonds' ? b - a : b / a - 1 }); }
  return out.sort((p, q) => (q.d ?? -9) - (p.d ?? -9));
}
export function stats(s) {
  const { m, v } = points(s); let top = 0; let topAt = 0; let worst = { fall: 0 }; for (let i = 0; i < v.length; i++) { if (Number.isNaN(v[i])) continue; if (v[i] > top) { top = v[i]; topAt = m[i]; } const f = v[i] / top - 1; if (f < worst.fall) worst = { fall: f, from: topAt, to: m[i], top }; }
  if (worst.from != null) { const back = m.findIndex((k, i) => k > worst.to && v[i] >= worst.top); worst.back = back < 0 ? null : m[back]; }
  const ys = []; for (let y = Math.floor(m[0] / 12) + 1; y <= Math.floor(m[m.length - 1] / 12); y++) { const a = yearEnd(s, y - 1); const b = yearEnd(s, y); if (a && b && (y * 12 + 11 <= m[m.length - 1])) ys.push([y, b / a - 1]); }
  ys.sort((a, b) => b[1] - a[1]); const i0 = v.findIndex((x) => !Number.isNaN(x)); const n = (m[m.length - 1] - m[i0]) / 12; return { from: m[i0], to: m[m.length - 1], growth: n > 3 ? (v[v.length - 1] / v[i0]) ** (1 / n) - 1 : null, worst, best: ys[0] || null, bad: ys[ys.length - 1] || null };
}
export async function mkStats({ kind, id }) { const s = (await load(kind)).list.find((x) => x.id === id); return s ? stats(s) : null; }
