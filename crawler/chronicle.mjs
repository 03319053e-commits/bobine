// What happened, month by month, in English and in Chinese: the part of it that has to do with
// money and with the affairs of states.
//
//   python3 crawler/wikidump.py 20261201 /tmp/bobine-news
//   node crawler/chronicle.mjs [--pages /tmp/bobine-news] [--out data]
//
// Reads the pages wikidump.py took out of Wikipedia's dump (text under CC BY-SA 4.0) and
// writes data/news/{en,zh}-YEAR.json, five or more years to a file, and data/news/index.json.
// An entry is [19291024, text, who reported it, address]. Nothing is written by hand and
// nothing is reworded, only cut to length; app/core/chronicle.js says how entries are weighed.
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { monthPage, dayPage, yearPage, zhPage, score, trim, house } from '../app/core/chronicle.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const PAGES = arg('pages', '/tmp/bobine-news'); const OUT = join(arg('out', join(dirname(fileURLToPath(import.meta.url)), '..', 'data')), 'news'); mkdirSync(OUT, { recursive: true });
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
export const EDGES = [1700, 1800, 1850, 1870, 1890, 1900, 1905, ...Array.from({ length: 24 }, (_, i) => 1910 + i * 5), 2030];

async function pages(lang) { const out = []; for await (const l of createInterface({ input: createReadStream(join(PAGES, `pages_${lang}.jsonl`)) })) out.push(JSON.parse(l)); return out; }
const words = (s, zh) => new Set(zh ? [...s.replace(/[^\u4e00-\u9fff]/g, '')].map((c, i, a) => c + (a[i + 1] || '')) : (s.toLowerCase().match(/[a-zà-ÿ]{4,}|\d{2,}/g) || []));
const alike = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(4, Math.min(a.size, b.size)); };

/** Of a month's entries the ones that weigh most, none of them twice, and not all from one day. */
function choose(list, most, least, zh) {
  for (const x of list) { x.n = score(x, zh); x.w = words(x.text, zh); }
  for (const x of list) if (x.major) for (const y of list) if (!y.major && Math.abs(y.d - x.d) < 2 && alike(x.w, y.w) > 0.3) y.n += 3; // also on the page of the whole year
  const out = []; const days = new Map(); list.sort((a, b) => b.n - a.n);
  for (const x of list) { if (out.length >= most) break; const n = x.n - (days.get(x.d) || 0) * 0.7; if (n < least) continue; if (out.some((y) => Math.abs(y.d - x.d) < 3 && alike(x.w, y.w) > 0.42)) continue; out.push(x); days.set(x.d, (days.get(x.d) || 0) + 1); }
  return out.sort((a, b) => a.d - b.d);
}
const link = (src) => { const s = src.find((x) => x[1] && house(x[1])) || src.find((x) => x[1]) || src[0]; if (!s) return []; const u = s[1].replace(/([?&])(?:utm_[^&]*|csp=[^&]*|ref=[^&]*|smid=[^&]*|partner=[^&]*|cmp=[^&]*)(?=&|$)/gi, '$1').replace(/[?&]+$/, ''); return u.length > 220 ? [s[0]] : [s[0], u].filter(Boolean); };
/** People's private lives are nobody's economics. */
const PRIVATE = /\b(extramarital|love affair|sexual\w*|sex\b|rape[ds]?|raping|porn\w*|molest\w*|p(?:a)?edophil\w*|nude|suicide|incest|prostitut\w*)\b|婚外情|性侵|性骚扰|性醜聞|性丑闻|强奸|猥亵|自杀|卖淫|嫖|裸照|出轨/i;
/** Names as they are written on the mainland, like the rest of the Chinese pages here. */
const NAMES = Object.entries({ 川普: '特朗普', 普丁: '普京', 欧巴马: '奥巴马', 小布希: '小布什', 老布希: '老布什', '乔治·布希': '乔治·布什', 布希总统: '布什总统', 柯林顿: '克林顿', 雷根: '里根', 柴契尔: '撒切尔', 佘契尔: '撒切尔', 戴卓尔: '撒切尔', 甘乃迪: '肯尼迪', 尼克森: '尼克松', 戈巴契夫: '戈尔巴乔夫', 季辛吉: '基辛格', 梅克尔: '默克尔', 马克宏: '马克龙', 联准会: '美联储', 纽西兰: '新西兰', 沙乌地阿拉伯: '沙特阿拉伯', 义大利: '意大利', 北韩: '朝鲜', 南韩: '韩国', 飞弹: '导弹', 寮国: '老挝', 奈及利亚: '尼日利亚', 肯亚: '肯尼亚', 辛巴威: '津巴布韦', 坦尚尼亚: '坦桑尼亚', 克罗埃西亚: '克罗地亚', 斯洛维尼亚: '斯洛文尼亚', 波士尼亚: '波斯尼亚', 赛普勒斯: '塞浦路斯', 亚塞拜然: '阿塞拜疆', 日圆: '日元', 日圓: '日元', 网路: '网络', 布列敦森林: '布雷顿森林', 加萨: '加沙', 蒲隆地: '布隆迪', 衣索比亚: '埃塞俄比亚', 索马利亚: '索马里', 模里西斯: '毛里求斯', 雪梨: '悉尼', 阿拉伯联合大公国: '阿拉伯联合酋长国', 赖比瑞亚: '利比里亚', 莫三比克: '莫桑比克', 尚比亚: '赞比亚', 迦纳: '加纳', 泽伦斯基: '泽连斯基' }); const mainland = (s) => { for (const [a, b] of NAMES) if (s.includes(a)) s = s.split(a).join(b); return s.replace(/「/g, '“').replace(/」/g, '”').replace(/『/g, '‘').replace(/』/g, '’'); };
const clean = (s, zh) => trim(s.replace(/\s*\((?:[^()]*via [^()]*|[A-Z][\w. ]{1,24})\)\.?$/, (m) => (m.trim().endsWith('.') ? '.' : '')).replace(/\s+([.,])/g, '$1'), zh ? 130 : 240);

const index = { made: new Date().toISOString().slice(0, 10), licence: 'CC BY-SA 4.0', by: 'Wikipedia', shards: {} };
for (const lang of ['en', 'zh']) {
  const zh = lang === 'zh'; const by = new Map(); const add = (y, m, x) => { if (m < 1 || m > 12 || x.d < 1 || x.d > 31 || /[{}|]|\[\[|\]\]/.test(x.text) || PRIVATE.test(x.text)) return; const k = y * 100 + m; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }; const full = new Set(); const later = [];
  for (const { t, x } of await pages(lang)) {
    let m; if (!zh && (m = /^([A-Z][a-z]+) (\d{4})$/.exec(t))) { const mo = MONTHS.indexOf(m[1]) + 1; const l = monthPage(x); if (l.length > 20) full.add(Number(m[2]) * 100 + mo); for (const e of l) add(Number(m[2]), mo, e); } else if (!zh && (m = /^Portal:Current events\/(\d{4}) ([A-Z][a-z]+) (\d+)$/.exec(t))) { const mo = MONTHS.indexOf(m[2]) + 1; full.add(Number(m[1]) * 100 + mo); for (const e of dayPage(x)) add(Number(m[1]), mo, { ...e, d: Number(m[3]) }); } else later.push([t, x]);
  }
  for (const [t, x] of later) { const y = Number(/^\d{4}/.exec(t)?.[0]); if (!y) continue; const mm = zh ? Number(/年(\d{1,2})月/.exec(t)?.[1]) || 0 : 0; const own = zh ? mm > 0 || t.length < 6 : t.length === 4; for (const e of zh ? zhPage(x, mm) : yearPage(x)) if (own || !full.has(y * 100 + e.m)) add(y, e.m, { ...e, major: own && !mm }); }
  for (const f of readdirSync(OUT)) if (f.startsWith(`${lang}-`)) rmSync(join(OUT, f));
  const all = []; for (const k of [...by.keys()].sort((a, b) => a - b)) { const y = Math.floor(k / 100); const list = choose(by.get(k), zh ? 12 : y >= 2003 ? 16 : full.has(k) ? 13 : 12, zh ? 1 : full.has(k) ? 2.4 : 1, zh); for (const x of list) all.push([k * 100 + x.d, clean(zh ? mainland(x.text) : x.topic && x.topic.length < 50 && alike(words(x.topic), x.w) < 0.4 ? `${x.topic}: ${x.text}` : x.text, zh), ...link(x.src)]); }
  const shards = []; let size = 0; for (let i = 0; i + 1 < EDGES.length; i++) { const part = all.filter((x) => x[0] >= EDGES[i] * 10000 && x[0] < EDGES[i + 1] * 10000); if (!part.length) continue; const text = JSON.stringify(part); writeFileSync(join(OUT, `${lang}-${EDGES[i]}.json`), text); shards.push([EDGES[i], EDGES[i + 1] - 1, part.length]); size += text.length; }
  index.shards[lang] = shards; console.log(lang, all.length, 'entries', (size / 1024).toFixed(0), 'KB,', all.filter((x) => x[3]).length, 'with an address,', all.filter((x) => x[2] && !x[3]).length, 'with a name; per decade', [...all.reduce((m, x) => m.set(Math.floor(x[0] / 100000) * 10, (m.get(Math.floor(x[0] / 100000) * 10) || 0) + 1), new Map())].map(([d, n]) => `${d}:${n}`).join(' '));
}
const at = join(OUT, 'index.json'); const old = existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : {}; writeFileSync(at, JSON.stringify({ ...old, ...index, shards: { ...old.shards, ...index.shards } }));
