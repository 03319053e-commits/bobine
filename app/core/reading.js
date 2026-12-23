// Reads a day's prices the way a market column does: which moved together, and what that usually
// means. Plain rules on a dozen numbers, nothing learned and nothing predicted; the page says so.

const THERE = (v) => typeof v === 'number' && v === v;
/** moves: { SPX: per cent since yesterday, US10Y: points, … } → [{ key, v: numbers for the sentence, about: subjects of the headlines that belong to it }], the strongest first, three at most. */
export function reading(m) {
  const out = []; const add = (key, weight, about, v = {}) => out.push({ key, weight, about, v }); const s = m.SPX; const r = m.US10Y; const gold = m.XAU; const oil = THERE(m.BRENT) ? m.BRENT : m.WTI;
  const usd = [['EURUSD', -1], ['GBPUSD', -1], ['AUDUSD', -1], ['USDJPY', 1], ['USDCHF', 1], ['USDCAD', 1]].filter(([k]) => THERE(m[k])).map(([k, w]) => m[k] * w); const d = usd.length > 3 ? usd.reduce((a, b) => a + b, 0) / usd.length : NaN; const S = Math.abs(s) >= 0.35; const R = Math.abs(r) >= 0.025;
  if (S && R) add(`rd_s${s > 0 ? 'u' : 'd'}_r${r > 0 ? 'u' : 'd'}`, Math.abs(s) + Math.abs(r) * 12, ['shares', 'rates', 'prices'], { s, r }); else if (S) add(s > 0 ? 'rd_su' : 'rd_sd', Math.abs(s), ['shares', 'growth'], { s }); else if (R) add(r > 0 ? 'rd_ru' : 'rd_rd', Math.abs(r) * 14, ['rates', 'prices'], { r });
  if (THERE(d) && Math.abs(d) >= 0.2) { if (THERE(gold) && Math.abs(gold) >= 0.5 && Math.sign(gold) !== Math.sign(d)) add(d > 0 ? 'rd_du_gd' : 'rd_dd_gu', Math.abs(d) * 3 + Math.abs(gold) * 0.6, ['dollar', 'metals'], { d, g: gold }); else if (R && Math.sign(r) === Math.sign(d)) add(d > 0 ? 'rd_du_ru' : 'rd_dd_rd', Math.abs(d) * 3.4, ['dollar', 'rates'], { d, r }); else add(d > 0 ? 'rd_du' : 'rd_dd', Math.abs(d) * 2.4, ['dollar', 'trade'], { d }); }
  else if (THERE(gold) && Math.abs(gold) >= 1) add(gold > 0 ? 'rd_gu' : 'rd_gd', Math.abs(gold), ['metals', 'war'], { g: gold });
  if (THERE(oil) && Math.abs(oil) >= 1.4) add(oil > 0 ? 'rd_ou' : 'rd_od', Math.abs(oil) * 0.8, ['energy', 'war'], { o: oil });
  if (THERE(m.NDX) && THERE(s) && Math.abs(m.NDX - s) >= 0.5) add(m.NDX > s ? 'rd_tu' : 'rd_td', Math.abs(m.NDX - s) * 1.6, ['chips', 'shares'], { n: m.NDX, s });
  if (THERE(m.USDJPY) && THERE(d) && Math.abs(m.USDJPY - d) >= 0.5) add(m.USDJPY > d ? 'rd_jd' : 'rd_ju', Math.abs(m.USDJPY - d) * 1.6, ['japan'], { j: -m.USDJPY });
  if (THERE(m.HG) && Math.abs(m.HG) >= 1.5) add(m.HG > 0 ? 'rd_cu' : 'rd_cd', Math.abs(m.HG) * 0.6, ['china', 'metals', 'growth'], { c: m.HG });
  if (!out.length && THERE(s)) add('rd_calm', 0.1, ['shares', 'growth'], { s }); return out.sort((a, b) => b.weight - a.weight).slice(0, 3);
}

/** What to look for in the news about an instrument: the first subject has to be there, the others help. */
export const SUBJECTS = {
  EURUSD: ['dollar', 'europe', 'rates'], GBPUSD: ['britain', 'dollar', 'rates', 'growth', 'prices'], USDCNY: ['china', 'dollar', 'trade', 'growth'], EURCNY: ['china', 'europe', 'trade', 'dollar'], USDJPY: ['japan', 'dollar', 'rates', 'growth', 'prices'], USDKRW: ['korea', 'dollar', 'chips', 'growth'], USDINR: ['india', 'dollar', 'trade', 'growth'], EURGBP: ['britain', 'europe', 'rates', 'growth'],
  SPX: ['shares', 'america', 'rates', 'growth'], NDX: ['chips', 'shares'], N225: ['japan', 'shares', 'growth'], K200: ['korea', 'chips', 'shares'], NIFTY: ['india', 'shares'], EWT: ['chips', 'china', 'shares'], EWZ: ['shares', 'trade'],
  XAU: ['metals', 'rates', 'war'], XAG: ['metals', 'rates'], XPT: ['metals'], HG: ['metals', 'china', 'growth'], WTI: ['energy', 'war'], BRENT: ['energy', 'war'], GAS: ['energy', 'europe'],
};
const FIRMS = { NVDA: /nvidia|英伟达|輝達/i, AAPL: /\bapple\b|iphone|苹果公司|苹果/i, MSFT: /microsoft|微软/i, GOOGL: /google|alphabet|谷歌/i, AMZN: /amazon|亚马逊/i, META: /\bmeta\b|facebook|zuckerberg|脸书/i, TSLA: /tesla|musk|特斯拉|马斯克/i, TSM: /t\.?s\.?m\.?c\b|taiwan semiconductor|台积电/i, ASML: /asml|阿斯麦/i, NOK: /nokia|诺基亚/i, TENCENT: /tencent|腾讯/i, BABA: /alibaba|阿里巴巴/i, SMSN: /samsung|三星/i, SOFTBANK: /softbank|软银/i };
/** Headlines about one instrument, the most to the point first. */
export function relevant(id, group, list, lang = 'en', now = Date.now() / 1000) {
  const want = SUBJECTS[id] || { fx: ['dollar', 'rates', 'trade'], bond: ['rates', 'prices', 'growth'], share: ['shares', 'chips'], index: ['shares', 'growth'] }[group] || ['shares']; const firm = FIRMS[id];
  const rank = (x) => { const fresh = Math.max(0, 1 - (now - x.at) / 172800) * 2.5; if (firm) return firm.test(x.title) ? 9 + fresh : x.about.includes(['NVDA', 'TSM', 'ASML', 'SMSN'].includes(id) ? 'chips' : 'shares') ? 1 + fresh : 0; if (!x.about.includes(want[0])) return 0; return 2 + want.slice(1).filter((k) => x.about.includes(k)).length * 1.3 + Math.min(x.n, 8) * 0.25 + (x.top.includes(want[0]) ? 1.5 : 0) + fresh; };
  return list.map((x) => { const r = rank(x); return [r && r + (lang === 'zh' && x.l === 'zh' && (firm || (x.top.includes(want[0]) && (want.length < 2 || want.slice(1).some((k) => x.about.includes(k))))) ? 2 : 0), x]; }).filter(([r]) => r > 0).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
}
