// The fourth archive: what was in the papers. Three things, all read only when asked for:
//
//   today      headlines from papers whose feeds a web page may read, and the last days of
//              Wikipedia's chronicle, which links every line to a report
//   the past   data/news: clippings from front pages 1870-1963 (pictures stay at the Library of
//              Congress), a chronicle in English and Chinese since 1700, and events.json, the
//              hundred occasions on which prices moved and somebody can say why
//   search     goes through the same files from the year at hand outwards
import { getJSON, getText } from './http.js';
import { data } from './records.js';
import { dayPage, zhPage, weigh, score, trim, entity } from './chronicle.js';

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const kept = new Map(); const file = (name) => { if (!kept.has(name)) kept.set(name, data(`news/${name}.json`).catch((e) => { kept.delete(name); throw e; })); return kept.get(name); };
const index = () => file('index'); const monthOf = (d) => Math.floor(d / 10000) * 12 + (Math.floor(d / 100) % 100) - 1;

// ---- what is on file ---------------------------------------------------------------------------------

const line = (x, l) => ({ kind: 'line', d: x[0], m: monthOf(x[0]), text: x[1], src: x[2] || '', url: x[3] || '', l });
const clip = (x, papers) => { const [src, town = ''] = papers[x[3]].split('|'); return { kind: 'clip', d: x[0], m: monthOf(x[0]), title: x[1], text: x[2], src, town, at: x[4], box: x[5], page: x[6], l: 'en' }; };
/** One file of a kind, unpacked: 'en' and 'zh' are the chronicle, 'papers' the clippings. */
async function shard(kind, first) { const key = `${kind}!${first}`; if (!kept.has(key)) kept.set(key, file(`${kind}-${first}`).then((j) => (kind === 'papers' ? j.list.map((x) => clip(x, j.papers)) : j.map((x) => line(x, kind)))).catch((e) => { kept.delete(key); throw e; })); return kept.get(key); }
export async function ofYear(kind, y) { const s = ((await index()).shards[kind] || []).find(([a, b]) => a <= y && y <= b); return s ? (await shard(kind, s[0])).filter((x) => Math.floor(x.d / 10000) === y) : []; }

/** Everything about one year. The months since the files were made are asked for live. */
export async function nwYear({ y, lang = 'en' }) {
  const other = lang === 'zh' ? 'en' : 'zh'; const part = (k) => ofYear(k, y).catch(() => []); const [clips, own, more, i] = await Promise.all([part('papers'), part(lang), part(other), index()]); let lines = [...own, ...(lang === 'zh' ? more : [])]; const made = Number(i.made.slice(0, 4)) * 12 + Number(i.made.slice(5, 7)) - 1; const now = new Date(); const last = now.getUTCFullYear() * 12 + now.getUTCMonth();
  for (let m = Math.max(made, y * 12); m <= Math.min(last, y * 12 + 11); m++) { const fresh = await month(m, lang).catch(() => []); if (fresh.length) lines = [...lines.filter((x) => x.m !== m || !fresh.some((f) => f.l === x.l)), ...fresh]; } return { y, clips, lines: lines.sort((a, b) => a.d - b.d) };
}
/** The occasions with an explanation, oldest first. */
export async function nwEvents() { return (await file('events')).map((e) => ({ ...e, m: Number(e.d.slice(0, 4)) * 12 + Number(e.d.slice(5, 7)) - 1 })); }
/** How much there is of each year, for the strip that shows it. */
export async function nwIndex() { return index(); }

// ---- the last days, live ---------------------------------------------------------------------------------

const API = 'https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&origin=*&titles='; const pageOf = (d) => `Portal:Current events/${d.getUTCFullYear()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
const entry = (x, d, l) => ({ kind: 'line', d, m: monthOf(d), text: trim(x.topic && x.topic.length < 50 ? `${x.topic}: ${x.text}` : x.text, 240), src: x.src[0]?.[0] || '', url: x.src.find((s) => s[1])?.[1] || '', l, n: score(x, l === 'zh') });
async function pages(days, signal) { const j = await getJSON(API + encodeURIComponent(days.map(pageOf).join('|')), { signal, timeout: 15000 }); return (j.query?.pages || []).flatMap((p) => { const m = /(\d{4}) (\w+) (\d+)$/.exec(p.title); const d = m && Number(m[1]) * 10000 + (MONTHS.indexOf(m[2]) + 1) * 100 + Number(m[3]); return d && p.revisions ? dayPage(p.revisions[0].slots.main.content).map((x) => entry(x, d, 'en')) : []; }); }
/** A month of the Chinese chronicle as Wikipedia shows it, in simplified characters. */
async function zhMonth(m, signal) { const y = Math.floor(m / 12); const j = await getJSON(`https://zh.wikipedia.org/w/api.php?action=parse&prop=text&variant=zh-cn&format=json&formatversion=2&origin=*&page=${encodeURIComponent(`${y}年${(m % 12) + 1}月`)}`, { signal, timeout: 15000 }); const html = (j.parse?.text || '').replace(/<(style|script|sup|table)\b[\s\S]*?<\/\1>/gi, ''); const text = html.replace(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/gi, (_, t) => `\n== ${t.replace(/<[^>]+>/g, '')} ==\n`).replace(/<li\b[^>]*>/gi, '\n* ').replace(/<\/(ul|ol|p|div)>/gi, '\n').replace(/<[^>]+>/g, ''); return zhPage(text, (m % 12) + 1).filter((x) => x.m === (m % 12) + 1).map((x) => entry(x, (y * 100 + x.m) * 100 + x.d, 'zh')); }
async function month(m, lang, signal) { const y = Math.floor(m / 12); const n = new Date(Date.UTC(y, (m % 12) + 1, 0)).getUTCDate(); const today = Date.now(); const days = Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m % 12, i + 1))).filter((d) => d.getTime() <= today); const [en, zh] = await Promise.all([pages(days, signal).catch(() => []), lang === 'zh' ? zhMonth(m, signal).catch(() => []) : []]); const best = (l, k, least) => l.filter((x) => x.n >= least).sort((a, b) => b.n - a.n).slice(0, k); return [...best(en, 40, 2), ...best(zh, 30, 1)]; }
/** What the chronicle has about the last three days. Where Wikipedia can't be reached: the last lines on file. */
export async function nwDays({ lang = 'en' }, _e, signal) { const now = new Date(); const days = [0, 1, 2].map((k) => new Date(now.getTime() - k * 864e5)); const m = now.getUTCFullYear() * 12 + now.getUTCMonth(); const [en, zh] = await Promise.all([pages(days, signal).catch(() => []), lang === 'zh' ? zhMonth(m, signal).catch(() => []) : []]); const from = Number(new Date(now.getTime() - 4 * 864e5).toISOString().slice(0, 10).replace(/-/g, '')); const live = [...zh.filter((x) => x.d >= from && x.n >= 1), ...en.filter((x) => x.n >= 1.5)].sort((a, b) => b.d - a.d || b.n - a.n).slice(0, 40); if (live.length || signal?.aborted) return live; const y = now.getUTCFullYear(); return (await Promise.all([y, y - 1].map((k) => ofYear(lang, k).catch(() => [])))).flat().sort((a, b) => b.d - a.d).slice(0, 14); }

// ---- today's headlines --------------------------------------------------------------------------------------

const nyt = (s) => `https://rss.nytimes.com/services/xml/rss/nyt/${s}.xml`; const dj = (s) => `https://feeds.content.dowjones.io/public/rss/${s}`; const dw = (s) => `https://rss.dw.com/xml/rss-${s}`;
export const FEEDS = [
  ['The New York Times', 'en', nyt('Business')], ['The New York Times', 'en', nyt('Economy')], ['The New York Times', 'en', nyt('World')], ['The New York Times', 'en', nyt('Politics')], ['The New York Times', 'en', nyt('EnergyEnvironment')],
  ['The Wall Street Journal', 'en', dj('RSSMarketsMain')], ['The Wall Street Journal', 'en', dj('socialeconomyfeed')], ['The Wall Street Journal', 'en', dj('RSSWorldNews')], ['The Wall Street Journal', 'en', dj('WSJcomUSBusiness')], ['MarketWatch', 'en', dj('mw_topstories')], ['MarketWatch', 'en', dj('mw_bulletins')],
  ['Deutsche Welle', 'en', dw('en-bus')], ['Deutsche Welle', 'en', dw('en-world')], ['德国之声', 'zh', dw('chi-eco')], ['德国之声', 'zh', dw('chi-all')], ['纽约时报中文网', 'zh', 'https://cn.nytimes.com/rss/'],
];
/** What a headline can be evidence for: subjects, by the words in it. */
const ABOUT = {
  rates: /\bfed(eral reserve)?\b|interest rates?|rate (?:cut|hike|rise)|central banks?|\bE\.?C\.?B\.?\b|bank of (?:japan|england|canada)|treasur(?:y|ies)|bond|yields?|mortgage|monetary|warsh|powell|lagarde|美联储|利率|加息|降息|央行|国债|收益率|债市|货币政策/i,
  prices: /inflation|consumer prices|\bc\.?p\.?i\b|cost of living|price (?:rises|increases)|affordab|tariffs? (?:push|raise)|通胀|通货膨胀|物价|涨价|生活成本/i,
  jobs: /\bjobs?\b|unemploy|payrolls?|layoffs?|hiring|labou?r market|jobless|wages?|strike\b|就业|失业|裁员|工资|罢工/i,
  growth: /econom(?:y|ic|ies)|\bg\.?d\.?p\b|recession|growth|consumer (?:spending|confidence)|retail sales|factor(?:y|ies)|manufactur|stimulus|debt|deficit|budget|经济|衰退|增长|消费|制造业|财政|预算|债务|刺激/i,
  trade: /tariffs?|trade (?:war|deal|talks|deficit)|exports?|imports?|sanctions?|export controls?|supply chain|关税|贸易|出口|进口|制裁|供应链/i,
  energy: /\boil\b|crude|opec|gasoline|natural gas|\bl\.?n\.?g\b|\benergy\b|petrol|diesel|hormuz|pipeline|refiner|石油|原油|油价|欧佩克|天然气|能源|霍尔木兹|汽油/i,
  metals: /\bgold\b(?! medal)|silver\b|bullion|copper|platinum|precious metal|黄金|金价|白银|铜价|贵金属/i,
  shares: /\bstocks?\b|\bshares\b|wall street|s&p|nasdaq|\bdow\b|equit(?:y|ies)|investors?|earnings|\bi\.?p\.?o\b|market(?:s)? (?:rally|slump|sell)|nikkei|股市|股票|美股|股价|投资者|财报|上市|指数/i,
  dollar: /\bdollar(?: index)?\b(?!s)|currenc(?:y|ies)|(?<!(?:illion|\d) )\b(?:yen|yuan|euro|pound)\b|renminbi|sterling|exchange rate|汇率|(?<![元亿万千百\d] ?)(?:美元|日元|欧元(?!区)|人民币|英镑)/i, // the money, not a sum of it
  chips: /nvidia|chips?\b|semiconductor|\ba\.?i\.?\b|artificial intelligence|openai|anthropic|data cent(?:er|re)|t\.?s\.?m\.?c|英伟达|芯片|人工智能|半导体|台积电|数据中心/i,
  war: /\bwars?\b|cease-?fire|missile|strikes? (?:on|in|against)|troops|invasion|attack|houthi|iran|ukrain|gaza|taiwan strait|战争|停火|导弹|袭击|伊朗|乌克兰|冲突|军事/i,
  china: /china|chinese|beijing|xi jinping|hong kong|中国|北京|习近平|香港|人民银行/i, japan: /japan|tokyo|takaichi|日本|东京/i, europe: /europe|\be\.?u\.?\b|germany|france|brussels|eurozone|欧洲|欧盟|德国|法国|欧元区/i, britain: /britain|british|\bu\.?k\.?\b|london|starmer|england|英国|伦敦/i, korea: /korea|seoul|samsung|韩国|三星/i, india: /\bindia\b|modi|rupee|印度/i, america: /\bu\.?s\.?\b|america|trump|congress|white house|美国|特朗普|白宫|国会/i,
};
const tag = (s) => Object.keys(ABOUT).filter((k) => ABOUT[k].test(s));
const text = (s) => entity(entity((s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); const field = (x, k) => new RegExp(`<${k}\\b[^>]*>([\\s\\S]*?)</${k}>`, 'i').exec(x)?.[1] || '';
export function feedItems(xml, [src, l]) {
  return xml.split(/<item\b/i).slice(1).map((x) => { const title = text(field(x, 'title')); const url = text(field(x, 'link')).split('?')[0] || text(field(x, 'guid')); const at = Date.parse(text(field(x, 'pubDate') || field(x, 'dc:date'))) / 1000; const said = `${title} ${text(field(x, 'description')).slice(0, 300)}`; const about = tag(said); const [m, s, o] = weigh(said, l === 'zh'); return { kind: 'head', id: url, title, url, at, src, l, about, top: tag(title), n: m * 2 + s - o * 2 + about.length * 0.5 + (tag(title).length ? 1 : 0) }; }).filter((x) => x.title && /^https?:/.test(x.url) && x.at > 0);
}
let news = null; const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** Headlines of the last two days, newest first. They come in as the papers answer. */
export async function nwToday({ lang = 'en' }, emit, signal) {
  if (news && news.lang === lang && Date.now() - news.at < 240e3) { emit?.({ list: news.list, done: true }); return news.list; } const got = new Map(); const want = FEEDS.filter(([, l]) => l === lang || l === 'en'); let left = want.length; const titles = new Set(); const now = Date.now() / 1000; const sorted = () => [...got.values()].sort((a, b) => b.at - a.at);
  await Promise.all(want.map(async (f) => { try { const xml = await getText(f[2], { signal, timeout: 12000, fresh: true, noStore: true }); for (const x of feedItems(xml, f)) { const b = bare(x.title); if (x.at < now - 50 * 3600 || x.at > now + 3600 || got.has(x.id) || titles.has(b) || (x.n < 1 && !x.about.length)) continue; titles.add(b); got.set(x.id, x); } } catch { /* one paper less */ } left--; if (got.size && !signal?.aborted) emit?.({ list: sorted(), done: !left }); }));
  const list = sorted(); if (list.length) news = { lang, at: Date.now(), list }; return list;
}
/** Headlines of one day, from the papers that write about money. Their feeds reach back a week or so; what is
    written about a trading day comes until the next morning. d: 20261223 */
export async function nwOn({ d, lang = 'en' }, _e, signal) {
  const from = Date.UTC(Math.floor(d / 10000), (Math.floor(d / 100) % 100) - 1, d % 100, 5) / 1000; const seen = new Set(); const all = await Promise.all(FEEDS.filter(([, l, u]) => (l === lang || l === 'en') && /Business|Economy|Markets|economy|\/mw_|-bus|-eco|cn\.nytimes/.test(u)).map((f) => getText(f[2], { signal, timeout: 12000 }).then((x) => feedItems(x, f)).catch(() => [])));
  return all.flat().filter((x) => { const b = bare(x.title); if (!(x.at >= from && x.at < from + 27 * 3600) || seen.has(x.id) || seen.has(b) || (x.n < 1 && !x.about.length)) return false; seen.add(x.id).add(b); return true; }).sort((a, b) => b.n - a.n || b.at - a.at);
}

// ---- search ----------------------------------------------------------------------------------------------------

/** Words the papers of the time used, for those who ask in Chinese. */
const ENGLISH = { 黄金: 'gold', 金本位: 'gold standard', 白银: 'silver', 石油: 'oil', 原油: 'oil', 油价: 'oil', 天然气: 'gas', 煤: 'coal', 钢铁: 'steel', 棉花: 'cotton', 小麦: 'wheat', 粮食: 'grain', 铁路: 'railroad', 股市: 'stock', 股票: 'stock', 华尔街: 'wall street', 交易所: 'exchange', 银行: 'bank', 央行: 'central bank', 美联储: 'federal reserve', 利率: 'interest', 加息: 'interest', 降息: 'interest', 通胀: 'inflation', 通货膨胀: 'inflation', 物价: 'prices', 恐慌: 'panic', 危机: 'crisis', 大萧条: 'depression', 萧条: 'depression', 衰退: 'recession', 破产: 'bankrupt', 债务: 'debt', 国债: 'bonds', 债券: 'bonds', 公债: 'bonds', 贷款: 'loan', 税: 'tax', 税收: 'tax', 关税: 'tariff', 贸易: 'trade', 出口: 'export', 进口: 'import', 禁运: 'embargo', 制裁: 'sanctions', 预算: 'budget', 财政部: 'treasury', 货币: 'currency', 美元: 'dollar', 英镑: 'pound', 日元: 'yen', 欧元: 'euro', 人民币: 'yuan', 马克: 'mark', 法郎: 'franc', 卢布: 'ruble', 贬值: 'devalu', 失业: 'unemploy', 罢工: 'strike', 工资: 'wages', 工会: 'union', 垄断: 'trust', 战争: 'war', 世界大战: 'world war', 停战: 'armistice', 停火: 'cease', 和平: 'peace', 条约: 'treaty', 革命: 'revolution', 独立: 'independence', 选举: 'election', 总统: 'president', 首相: 'prime minister', 国会: 'congress', 议会: 'parliament', 参议院: 'senate', 国王: 'king', 苏联: 'soviet', 俄国: 'russia', 俄罗斯: 'russia', 德国: 'german', 英国: 'brit', 法国: 'french', 日本: 'japan', 中国: 'chin', 美国: 'american', 印度: 'india', 朝鲜: 'korea', 韩国: 'korea', 越南: 'vietnam', 古巴: 'cuba', 苏伊士: 'suez', 伊朗: 'iran', 罗斯福: 'roosevelt', 胡佛: 'hoover', 威尔逊: 'wilson', 林肯: 'lincoln', 摩根: 'morgan', 洛克菲勒: 'rockefeller', 肯尼迪: 'kennedy', 尼克松: 'nixon', 希特勒: 'hitler', 斯大林: 'stalin', 丘吉尔: 'churchill', 汽车: 'automobile', 配给: 'ration', 芯片: 'semiconductor', 英伟达: 'nvidia', 疫情: 'covid', 泡沫: 'bubble', 崩盘: 'crash', 暴跌: 'plunge', 救市: 'bailout', 国有化: 'nationaliz' };
/** Several words have to stand near each other: "gold standard" is not Standard & Poor's in a line about gold. */
function together(s, words) {
  const all = words.flatMap((r, i) => [...s.matchAll(new RegExp(r.source, 'gi'))].map((m) => [m.index, i])).sort((a, b) => a[0] - b[0]); const n = words.map(() => 0); let have = 0; let j = 0;
  for (const [x, i] of all) { if (!n[i]++) have++; while (have === n.length) { if (x - all[j][0] <= 60) return true; if (!--n[all[j][1]]) have--; j++; } } return false;
}
/** A question → tests for Chinese and for English text, and the English words that were tried. */
export function asked(q) {
  const parts = q.toLowerCase().split(/[\s,，、。"“”]+/).filter(Boolean); const han = (s) => /[\u3400-\u9fff]/.test(s); const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const en = []; let lost = false;
  for (const p of parts) { if (!han(p)) { en.push(p); continue; } let rest = p; const found = []; for (const k of Object.keys(ENGLISH).sort((a, b) => b.length - a.length)) if (rest.includes(k)) { found.push(ENGLISH[k]); rest = rest.replace(k, ' '); } if (!found.length) lost = true; en.push(...found); }
  const re = lost ? null : en.map((w) => new RegExp(`(?<![a-z0-9])${esc(w)}`, 'i')); return { zh: (s) => parts.every((p) => s.includes(p) || (!han(p) && s.toLowerCase().includes(p))), en: re?.length ? (s) => re.every((r) => r.test(s)) && (re.length < 2 || together(s, re)) : () => false, words: parts.some(han) && !lost ? en : [], marks: [...parts, ...en] };
}
/** Goes through the files from `near` outwards. Streams { list, years: { year: how many }, done, of }. */
export async function nwFind({ q, lang = 'en', near = 1950, most = 400 }, emit, signal) {
  const a = asked(q); if (!a.marks.length) return { list: [], years: {} }; const { shards } = await index(); const jobs = []; for (const k of ['papers', 'en', 'zh']) for (const s of shards[k] || []) if (k !== 'zh' || lang === 'zh' || /[\u3400-\u9fff]/.test(q)) jobs.push([k, s[0], s[1]]); const far = ([, x, y]) => (near < x ? x - near : near > y ? near - y : 0); jobs.sort((x, y) => far(x) - far(y));
  const ev = (await nwEvents().catch(() => [])).filter((e) => { const own = `${e.zh.join(' ')} ${e.k || ''}`; const w = [...e.en, e.k || ''].join(' '.repeat(70)); return a.zh(own) || a.en(w); }).map((e) => ({ kind: 'event', d: Number(e.d.replace('-', '')) * 100, m: e.m, event: e }));
  const list = ev.slice(); const years = {}; const count = (x) => { const y = Math.floor(x.d / 10000); years[y] = (years[y] || 0) + 1; }; ev.forEach(count); let done = 0; let due = 0; const say = (end) => { const now = Date.now(); if (!end && now - due < 160) return; due = now; emit?.({ list: list.slice(0, most), years: { ...years }, total: Object.values(years).reduce((s, n) => s + n, 0), done, of: jobs.length, words: a.words }); }; const queue = jobs.slice();
  const work = async () => { for (;;) { const j = queue.shift(); if (!j || signal?.aborted) return; const l = await shard(j[0], j[1]).catch(() => []); for (const x of l) { const s = x.kind === 'clip' ? `${x.title} ${x.text}` : x.text; if (x.l === 'zh' ? a.zh(s) : a.en(s) || a.zh(s.toLowerCase())) { count(x); list.push(x); } } done++; say(); } };
  await Promise.all([1, 2, 3, 4, 5, 6].map(work)); say(true); return { list: list.slice(0, most), years, total: Object.values(years).reduce((s, n) => s + n, 0), done, of: jobs.length, words: a.words };
}

// ---- the same story in several papers ------------------------------------------------------------------------------

const DULL = new Set('about after again against also amid another back been before being between could does down during ever first from gets have here into just last latest like long made make more most much must near need news next only other over says seen should show since some still such take than that their them then there these they this those through today under until very want week were what when where which while will with without work world would year years your opinion live updates here’s what’s watch'.split(' '));
const gist = (x) => new Set(x.l === 'zh' ? [...x.title.replace(/[^\u4e00-\u9fff]/g, '')].map((c, i, a) => c + (a[i + 1] || '')) : (x.title.toLowerCase().match(/[a-z][a-z'’-]{2,}|\d{2,}/g) || []).map((w) => w.replace(/['’]s$|s$/, '')).filter((w) => w.length > 3 && !DULL.has(w)));
/** Headlines about one story, put together: [{ lead, more: the others, papers }], the most widely told first. */
export function stories(list, lang = 'en', now = Date.now() / 1000) {
  const l = list.filter((x) => now - x.at < 130000 && x.n >= 3).slice(0, 220).map((x) => ({ x, w: gist(x) })); const seen = new Map(); for (const { w } of l) for (const k of w) seen.set(k, (seen.get(k) || 0) + 1); const like = (a, b) => { let s = 0; for (const k of a.w) if (b.w.has(k)) s += 1 / Math.log2(1.6 + seen.get(k)); return s / Math.sqrt(Math.min(a.w.size, b.w.size) || 1); }; const groups = [];
  for (const it of l) { let best = null; let top = 0.62; for (const g of groups) { if (g[0].x.l !== it.x.l) continue; const s = Math.max(...g.slice(0, 5).map((o) => like(it, o))); if (s > top) { top = s; best = g; } } if (best) best.push(it); else groups.push([it]); }
  return groups.map((g) => { const s = g.map((o) => o.x).sort((a, b) => b.n + b.at / 20000 - a.n - a.at / 20000); const papers = [...new Set(s.map((x) => x.src))]; return { lead: s[0], more: s.slice(1), papers, weight: papers.length * 3 + Math.min(g.length, 5) + s[0].n * 0.3 - (now - s[0].at) / 28800 + (lang === 'zh' && s[0].l === 'zh' ? 5 : 0) }; }).sort((a, b) => b.weight - a.weight);
}
