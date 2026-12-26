// The picture paper. Its upper half is today's news, told in pictures:
//
//   the papers     stories with the photograph the paper itself sends along in its feed, shown as it
//                  comes, with the photographer's name and a link to the report; never kept
//   Wikipedia      what its editors have put in the news, with the free picture of the article
//   the files      for a story without a picture of its own: a place or a thing from data/plates/files.json
//
// Everything is read by the reader's own browser, so the page is as new as the papers are. Earlier
// days come out of Wikipedia's chronicle. The lower half is in core/draw.js and data/plates.
import { getJSON, getText } from './http.js';
import { data } from './records.js';
import { entity, dayPage, trim, weigh } from './chronicle.js';
import { ofYear } from './news.js';
import { subjects, fromFiles } from './morgue.js';
import { pathOf, photo } from './plates.js';
import { hashStr } from './util.js';

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const kept = new Map(); const book = (name) => { if (!kept.has(name)) kept.set(name, data(`plates/${name}.json`).catch((e) => { kept.delete(name); throw e; })); return kept.get(name); };

// ---- what is kept here ---------------------------------------------------------------------------------------

/** The entries of the lower half in one language, and everything that has a picture in the files. */
export async function mzIdeas({ lang = 'en' }) { const [l, words] = await Promise.all([book('ideas'), book(lang)]); return l.map(([id, f, en, zh, see, path, w, h, by, lic, at]) => { const [title, text, line, cap] = words[id]; return { id, f, wiki: lang === 'zh' && zh ? ['zh', zh] : ['en', en], see, path, w, h, by, lic, at, title, text, line, cap }; }); }
const filed = async (lang) => (await book('files').catch(() => [])).map(([id, zh, en, path, w, h, by, lic, at, of]) => ({ id, kind: 'file', path, w, h, by, lic, at, of, cap: lang === 'zh' ? zh : en }));

/** The beginning of an article, for those who want to know more. */
export async function mzWiki({ lang, title }, _e, signal) { const j = await getJSON(`https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&exintro=1&explaintext=1&redirects=1&converttitles=1${lang === 'zh' ? '&variant=zh-cn' : ''}&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(title)}`, { signal, timeout: 12000, patient: true }); const p = j.query?.pages?.[0]; if (!p || p.missing || !p.extract) return null; return { title: p.title, text: p.extract.replace(/\s*\((?:[^()]*;\s*)?(?:pronounced|listen|\/[^()]*\/)[^()]*\)/g, '').replace(/[（(]\s*[)）]/g, '').split(/\n+/).map((s) => s.trim()).filter((s) => s.length > 20), url: p.fullurl }; }

// ---- the papers ------------------------------------------------------------------------------------------------

const nyt = (s) => `https://rss.nytimes.com/services/xml/rss/nyt/${s}.xml`; const dw = (s) => `https://rss.dw.com/xml/rss-${s}`;
/** [paper, language, address, what its first story counts, how much less each further one does] */
export const PRESS = [
  ['The New York Times', 'en', nyt('HomePage'), 10, 0.35], ['The New York Times', 'en', nyt('World'), 7.4, 0.2], ['The New York Times', 'en', nyt('Science'), 5.4, 0.5], ['The New York Times', 'en', nyt('Arts'), 4.4, 0.6], ['Deutsche Welle', 'en', dw('en-top'), 7.6, 0.25],
  ['德国之声', 'zh', dw('chi-top'), 10, 0.3], ['德国之声', 'zh', dw('chi-all'), 5.6, 0.1], ['纽约时报中文网', 'zh', 'https://cn.nytimes.com/rss/', 9, 0.25],
];
const bare = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'); const say = (s) => entity(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); const field = (x, k) => new RegExp(`<${k}\\b[^>]*>([\\s\\S]*?)</${k}>`, 'i').exec(x)?.[1] || '';
/** Opinion, puzzles and round-ups are not what happened today. */
const ASIDE = /\/(opinion|crosswords|wirecutter|cooking|interactive\/20\d\d\/.*(?:quiz|crossword)|briefing|podcasts|athletic|realestate|real-estate|fashion|style)\//i; const TALK = /观点|评论|专栏|漫画|opinion|comment/i; const ROUND = /^(德语媒体|国际媒体|墙外文摘|媒体看中国|长平观察|简报|早报|晚间|一周|专访|访谈|客座评论|DW ?问答|Corrections\b|What to Know|Your \w+ (?:Briefing|Evening)|The (?:Morning|Evening))/i;
/** Worth reading, but not what the day will be remembered for. */
const SOFT = /图片中的|精选|旅游目的地|旅行版|最佳|盘点|回顾|测验|食谱|美食|穿搭|如何|怎样|为什么你|^Photos?:|in pictures|\bquiz\b|\bbest (?:of|books|movies|tv|albums)\b|how to |things to |recipes?|\breview:|your (?:next|own|best)\b|we asked/i;
/** News is about states, money, disasters and discoveries; a line that has none of it can wait. */
const hard = (s, zh) => { const [m, g] = weigh(s, zh); return Math.min(1.5, (m + g) * 0.5) + (/地震|洪水|台风|爆炸|遇难|死亡|袭击|停火|疫情|首次|发现|earthquake|flood|explosion|killed|dead|attack|cease-?fire|outbreak|first time|discover/i.test(s) ? 0.9 : 0) - (m + g ? 0 : 0.8); };
/** One feed → [{ id, url, title, text, at, src, l, n, pic }] */
export function paperItems(xml, [src, l, , top, step], now = Date.now() / 1000) {
  return xml.split(/<item\b/i).slice(1).map((x, i) => {
    const title = say(entity(bare(field(x, 'title')))); const url = say(bare(field(x, 'link'))).split('?')[0] || say(bare(field(x, 'guid'))); const at = Date.parse(say(bare(field(x, 'pubDate') || field(x, 'dc:date')))) / 1000; const d = field(x, 'description'); const body = /<!\[CDATA\[/.test(d) ? bare(d) : entity(d); const text = say(body.split(/<(?:p|img|br|div)\b/i)[0]) || say(body);
    const m = [...x.matchAll(/<media:content\b[^>]*>/gi)].map((q) => q[0]).find((q) => /\burl=/.test(q) && !/medium="(?!image)/.test(q)) || ''; const a = (k) => new RegExp(`\\b${k}="([^"]*)"`).exec(m)?.[1] || ''; let pic = null;
    if (a('url')) pic = { u: entity(a('url')), w: Number(a('width')) || 1500, h: Number(a('height')) || 1000, by: say(entity(bare(field(x, 'media:credit')))), cap: say(entity(bare(field(x, 'media:description')))) };
    else { const g = /<img\b[^>]*?\bsrc=(["'])(.*?)\1[^>]*>/i.exec(body); if (g) { const notes = [...body.slice(g.index).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((q) => say(q[1])).filter(Boolean); pic = { u: entity(g[2]), w: 768, h: 512, by: notes[0] || say(/\balt=(["'])(.*?)\1/i.exec(g[0])?.[2] || ''), cap: notes[1] || '' }; } }
    if (pic) { pic.kind = 'press'; if (!/^https:/.test(pic.u)) pic = null; } const kind = say(entity(bare(field(x, 'category')))); const off = ASIDE.test(url) || TALK.test(kind) || ROUND.test(title); return { id: url, url, title, text: trim(text, l === 'zh' ? 120 : 220), at, src, l, pic, n: top - i * step - Math.max(0, now - at) / 36000 + (pic ? 1.6 : 0) - (off ? 6 : 0) - (SOFT.test(title) ? 4.5 : 0) + hard(`${title} ${text}`, l === 'zh'), off };
  }).filter((x) => x.title && /^https?:/.test(x.url) && x.at > 0);
}

// ---- Wikipedia ----------------------------------------------------------------------------------------------------

const wiki = (l, q) => `https://${l}.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&${q}`; const names = (l) => l.map(encodeURIComponent).join('|'); const numOf = (iso) => Number(iso.replace(/-/g, ''));
const link = (l, title) => `https://${l}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`;
/** How large an event is, as far as a line of text can tell. */
export function gravity(text, cat = '', zh = false) {
  const [m, s, o] = weigh(text, zh); const t = zh ? /(\d[\d,.]*)\s*(万)?(?:余|多)?人?(?:以上)?(?:死亡|遇难|丧生|罹难|身亡)|(?:造成|导致|致)[^。，]{0,12}?(\d[\d,]*)\s*(万)?人/.exec(text) : /(\d[\d,]*)\s+(?:\w+\s+){0,4}(?:killed|dead|die[sd]?|deaths)|kill(?:s|ed|ing)?\s+(?:at least|more than|over|about|around|some)?\s*(\d[\d,]*)/i.exec(text); const dead = t ? Number((t[1] || t[3] || t[2] || '0').replace(/[,.]/g, '')) || 0 : 0;
  const c = /politic|election|government/i.test(cat) ? 1.2 : /international|diplom/i.test(cat) ? 1 : /conflict|attack/i.test(cat) ? 0.4 : /disaster|accident/i.test(cat) ? 0.6 : /science|technolog|health|environment/i.test(cat) ? 0.9 : /sport/i.test(cat) ? -2.5 : /art|culture/i.test(cat) ? -0.5 : /law|crime/i.test(cat) ? -0.4 : 0; return 2.6 + Math.min(s, 3) + Math.min(m, 2) * 0.5 - Math.min(o, 2) * (dead ? 0 : 0.8) + Math.min(3.4, Math.log10(dead + 1) * 1.5) + c;
}
/** A Chinese month as Wikipedia shows it: [{ d, text, links, bold }] */
export function zhDays(html, m) {
  const s = html.replace(/<(style|script|sup|table)\b[\s\S]*?<\/\1>/gi, ''); const out = []; const parts = s.split(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i); for (let i = 1; i < parts.length; i += 2) { const q = /(\d{1,2})月(\d{1,2})日/.exec(say(parts[i])); if (!q || (m && Number(q[1]) !== m)) continue; for (const li of parts[i + 1].split(/<li\b[^>]*>/i).slice(1)) { const own = li.split(/<\/?(?:ul|ol|dl)\b/i)[0]; const text = say(own).replace(/\s+(?=[\u3000-\u9fff，。；：、）])/g, '').replace(/(?<=[\u3000-\u9fff，。；：、（])\s+/g, ''); if (text.length < 12) continue; out.push({ d: Number(q[2]), text, links: anchors(own) }); } } return out;
}
const anchors = (html) => [...new Set([...html.matchAll(/<a\b[^>]*\bhref="(?:\.|\/wiki|https?:\/\/\w+\.wikipedia\.org\/wiki)\/([^"#?]+)"/gi)].map((q) => { try { return decodeURIComponent(q[1]).replace(/_/g, ' '); } catch { return ''; } }))].filter((x) => x && !/^(File|Special|Wikipedia|Portal|Template|Category|Help|文件|特殊|维基百科|維基百科|模板|分类|分類|帮助|幫助)[:：]/i.test(x));
/** The box on the front page, English from the feed, Chinese from the template: [{ text, main: [titles], links }] */
export const boxed = (list) => list.map((html) => { const h = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(style|script|sup)\b[\s\S]*?<\/\1>/gi, ''); const text = say(h.replace(/<small\b[\s\S]*?<\/small>/gi, '')).replace(/\s*\([^()]*\b(?:pictured|depicted)\b[^()]*\)|（[^（）]*[图圖][^（）]*）|\([图圖]\)/gi, '').replace(/\s+([,.;:，。；：、）])/g, '$1').replace(/(?<=[\u3000-\u9fff，。；：、（])\s+(?=[\u3000-\u9fff])/g, '').trim(); return { text, main: [...h.matchAll(/<b\b[^>]*>([\s\S]*?)<\/b>/gi)].flatMap((b) => anchors(b[1])).concat([...h.matchAll(/<a\b[^>]*>\s*<b\b/gi)].flatMap((a) => anchors(`${a[0]}</a>`))), links: anchors(h) }; }).filter((x) => x.text.length > 12);
async function box(l, iso, signal) {
  if (l === 'zh') { const j = await getJSON(wiki('zh', `action=parse&prop=text&variant=zh-cn&page=${encodeURIComponent('Template:Itn')}`), { signal, timeout: 12000, patient: true }); const part = (j.parse?.text || '').split(/column-feature-more/)[0]; return boxed(part.split(/<li\b[^>]*>/i).slice(1).map((x) => x.split(/<\/li>/i)[0])); }
  const j = await getJSON(`https://en.wikipedia.org/api/rest_v1/feed/featured/${iso.replace(/-/g, '/')}`, { signal, timeout: 12000, patient: true }); return boxed((j.news || []).map((x) => x.story || ''));
}
/** What the chronicle has for some days: [{ iso, text, cat, topic, links, src, url }] */
async function lines(l, days, signal) {
  if (l === 'zh') { const by = [...new Set(days.map((d) => d.slice(0, 7)))]; const got = await Promise.all(by.map(async (ym) => { const [y, m] = ym.split('-').map(Number); const j = await getJSON(wiki('zh', `action=parse&prop=text&variant=zh-cn&page=${encodeURIComponent(`${y}年${m}月`)}`), { signal, timeout: 15000, patient: true }); return zhDays(j.parse?.text || '', m).map((x) => ({ ...x, iso: `${ym}-${String(x.d).padStart(2, '0')}`, cat: '', topic: '', src: [] })); })); return got.flat().filter((x) => days.includes(x.iso)); }
  const at = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `Portal:Current events/${y} ${MONTHS[m - 1]} ${d}`; }; const j = await getJSON(wiki('en', `action=query&prop=revisions&rvprop=content&rvslots=main&titles=${names(days.map(at))}`), { signal, timeout: 15000, patient: true }); return (j.query?.pages || []).flatMap((p) => { const iso = days.find((d) => at(d) === p.title); return iso && p.revisions ? dayPage(p.revisions[0].slots.main.content).map((x) => ({ ...x, iso })) : []; });
}
/** The free picture of the first article that has a photograph, with its maker, for every story in `want`. */
async function illustrate(l, want, signal) {
  const titles = [...new Set(want.flatMap((x) => x.links.slice(0, 5)))].slice(0, 50); if (!titles.length) return; const j = await getJSON(wiki(l, `action=query&prop=pageimages|info&inprop=varianttitles&piprop=original&pilicense=free&pilimit=50&redirects=1&titles=${names(titles)}`), { signal, timeout: 12000, patient: true }); const to = Object.fromEntries([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map((r) => [r.from, r.to])); const real = (x) => { for (let i = 0; i < 3 && to[x]; i++) x = to[x]; return x; }; const page = new Map((j.query?.pages || []).map((p) => [p.title, p]));
  for (const x of want) { if (l === 'zh' && x.name) { const t = page.get(real(x.name))?.varianttitles?.['zh-cn']; if (t) x.title = calling(t); } for (const q of x.links.slice(0, 5)) { const o = page.get(real(q))?.original; const path = pathOf(o?.source); if (path && photo(path, o.width, o.height)) { x.pic = { kind: 'wiki', path, w: o.width, h: o.height, by: '', lic: '', cap: '' }; break; } } }
  const have = want.filter((x) => x.pic?.path); if (!have.length) return; const c = await getJSON(`https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=Artist|LicenseShortName|DateTimeOriginal&titles=${names([...new Set(have.map((x) => `File:${x.pic.path.split('/').pop().replace(/_/g, ' ')}`))])}`, { signal, timeout: 12000, patient: true }).catch(() => null);
  const info = new Map((c?.query?.pages || []).map((p) => [p.title.replace(/^File:/, ''), p.imageinfo?.[0]?.extmetadata || {}])); for (const x of have) { const m = info.get(x.pic.path.split('/').pop().replace(/_/g, ' ')); if (!m?.LicenseShortName) { x.pic = null; continue; } x.pic.by = say(m.Artist?.value || '').slice(0, 60); x.pic.lic = say(m.LicenseShortName.value); const y = /\b(1[89]\d\d|20\d\d)\b/.exec(say(m.DateTimeOriginal?.value || '')); x.pic.y = y ? Number(y[1]) : 0; }
}

// ---- making up the page ----------------------------------------------------------------------------------------------

const DULL = new Set('about after again against also amid been before being could does down during ever first from have here into just last latest like make more most much near news next only other over says should since some still such than that their them then there these they this those through today under until very want were what when where which while will with would year years your'.split(' '));
const gist = (x) => new Set(x.l === 'zh' ? [...x.title.replace(/[^\u4e00-\u9fff]/g, '')].map((c, i, a) => c + (a[i + 1] || '')).filter((w) => w.length > 1) : (x.title.toLowerCase().match(/[a-z][a-z'’-]{3,}|\d{2,}/g) || []).map((w) => w.replace(/['’]s$|s$/, '')).filter((w) => !DULL.has(w)));
/** Do two headlines tell the same story? */
export const same = (a, b) => { if (a.l !== b.l) return false; const x = gist(a); const y = gist(b); let s = 0; for (const w of x) if (y.has(w)) s++; return s / Math.max(3, Math.min(x.size, y.size)) >= (a.l === 'zh' ? 0.42 : 0.5); };
/** Candidates → { front: the stories with pictures, the leading one first, brief: the rest }. A subject comes twice at most, a paper no more than `most` times. */
export function makeUp(list, files, { front = 9, brief = 10, seed = '', most = 5 } = {}) {
  const l = list.slice().sort((a, b) => b.n - a.n); const got = []; const rest = []; const used = new Set(); const many = {}; const papers = {};
  for (const x of l) {
    const twin = [...got, ...rest].find((y) => same(x, y)); if (twin) { if (twin.src !== x.src && !/^(Wikipedia|维基百科)$/.test(x.src) && !twin.also.some((q) => q.src === x.src)) twin.also.push({ src: x.src, url: x.url }); if (x.pic && !x.off && (!twin.pic || twin.pic.kind === 'file')) { if (twin.src !== x.src) twin.also = [{ src: twin.src, url: twin.url }, ...twin.also.filter((q) => q.src !== x.src)]; Object.assign(twin, { id: x.id, url: x.url, title: x.title, text: x.text, src: x.src, at: x.at, pic: x.pic }); } continue; } const s = { ...x, also: [], about: subjects(x.title, x.text) }; const key = s.about[0] || s.id;
    if (got.length < front && !x.off && (many[key] || 0) < 2 && (papers[x.src] || 0) < most) { const pic = x.pic || fromFiles(s.about, files, used, seed); if (pic) { if (pic.id) used.add(pic.id); many[key] = (many[key] || 0) + 1; papers[x.src] = (papers[x.src] || 0) + 1; got.push({ ...s, pic }); continue; } } if (rest.length < brief * 4 && x.n > 0 && !x.off) rest.push(s);
  }
  // It opens with a photograph of the day, if there is one that matters nearly as much as the first story; failing that, with the picture of the event.
  const top = got[0]?.n || 0; const lead = (kind, by) => got.findIndex((x) => x.pic.kind === kind && x.pic.w >= 640 && x.n > top - by); const i = Math.max(lead('press', 5) + 1 || lead('wiki', 2.5) + 1, 1) - 1; if (i > 0) got.unshift(...got.splice(i, 1));
  const own = {}; const some = rest.filter((x) => (own[x.src] = (own[x.src] || 0) + 1) <= Math.ceil(brief * 0.6)); for (const x of rest) if (some.length < brief && !some.includes(x)) some.push(x); return { front: got, brief: some.slice(0, brief) };
}
const isoBack = (iso, k) => new Date(Date.parse(`${iso}T00:00:00Z`) - k * 864e5).toISOString().slice(0, 10); const noon = (iso) => Date.parse(`${iso}T12:00:00Z`) / 1000;
/** What an event is called, without its years: "Yemeni civil war (2014–present)" → "Yemeni civil war" */
const calling = (name) => name.split(/[,，、]/)[0].replace(/\s*[（(][^（）()]*[）)]\s*$/, '').trim();
/** A long line in two, a headline and what comes after it: at the end of a sentence if one fits, or
    at a pause, or where the room ends. Nothing is said twice; "…" shows that the sentence goes on. */
function inTwo(text, zh, long) {
  const cut = (re, least) => { let at = 0; for (const m of text.matchAll(re)) { if (m.index > long) break; const s = text.slice(0, m.index); if (m.index >= least && !/(?:称|表示|指出|认为|说|宣布|报道)$/.test(s) && (s.match(/[（(“「『]/g) || []).length === (s.match(/[）)”」』]/g) || []).length) at = m.index; } return at; };
  const end = cut(zh ? /[。；]/g : /(?<!\b(?:[A-Z]|Mr|Mrs|Dr|St|Gen|Lt|Col|Sen|Rep|No|vs))[.;] (?=[A-Z“"])/g, zh ? 10 : 30); if (end) return [text.slice(0, end), text.slice(end + 1).trim()];
  const at = cut(zh ? /，(?=[^，。；]{6})/g : /, (?!(?:says?|said|ha[sd]|have|is|are|was|were|will|would|announces?|warns?|agrees?|to)\b)(?=[^,.;]{24})/g, zh ? 10 : 40); // not in the middle of an enumeration
  if (at) return [text.slice(0, at), `…${text.slice(at + 1).trim()}`];
  const to = zh ? long - 2 : text.lastIndexOf(' ', long - 2); return [`${text.slice(0, to).trim()}…`, `…${text.slice(to).trim()}`];
}
/** A line of the chronicle as a story. Its headline is the name of what it belongs to, or else the line itself. */
function told(x, l, n) {
  const zh = l === 'zh'; const long = zh ? 40 : 105; const name = calling(x.name || x.topic || ''); const [src, url] = x.src?.find((s) => s[1]) || []; const page = link(l, zh ? `${x.iso.slice(0, 4)}年${Number(x.iso.slice(5, 7))}月` : `Portal:Current events/${x.iso.slice(0, 4)} ${MONTHS[Number(x.iso.slice(5, 7)) - 1]} ${Number(x.iso.slice(8))}`);
  const story = { id: `${l}:${x.iso}:${hashStr(x.text)}`, l, title: '', name: x.name || '', text: trim(x.text, zh ? 130 : 240), at: noon(x.iso), day: x.iso, src: src || (zh ? '维基百科' : 'Wikipedia'), url: url || page, wiki: src ? page : '', links: x.links, n, pic: null };
  if (name.length > (zh ? 3 : 7) && name.length < long) story.title = name; else if (x.text.length <= long * 1.18) { story.title = x.text.replace(/[。.]$/, ''); story.text = ''; } else { [story.title, story.text] = inTwo(x.text, zh, long); story.text = trim(story.text, zh ? 130 : 240); } return story;
}

async function fromWiki(l, iso, { signal, live }) {
  const days = live ? [iso, isoBack(iso, 1), isoBack(iso, 2)] : [iso]; const [ls, bx] = await Promise.all([lines(l, days, signal).catch(() => []), live ? box(l, iso, signal).catch(() => []) : []]); const out = [];
  const inBox = (x) => bx.find((b) => b.main.some((q) => x.links.includes(q)) || (b.main.length && x.links.length && same({ l, title: b.text }, { l, title: x.text }))); const seen = new Set();
  for (const x of ls) { const b = inBox(x); if (b && seen.has(b)) continue; if (b) seen.add(b); const age = (noon(iso) - noon(x.iso)) / 86400; const g = gravity(`${x.topic} ${x.text}`, x.cat, l === 'zh'); out.push(told(b ? { ...x, name: b.main[0], text: b.text.length > 16 ? b.text : x.text, links: [...new Set([...b.main, ...x.links])] } : x, l, (b ? 4 : 0) + g - age * 1.3)); }
  const best = out.sort((a, b) => b.n - a.n).slice(0, live ? 14 : 24); await illustrate(l, best, signal).catch(() => {}); return best;
}
/** Today's upper half. `iso` is the day in the reader's own calendar. The papers don't wait long for Wikipedia: if it is slow, the page goes out without it and comes again when everything is there. */
export async function mzToday({ lang = 'en', iso }, emit, signal) {
  const now = Date.now() / 1000; const files = filed(lang); const all = new Map();
  const press = Promise.all(PRESS.filter((f) => f[1] === lang).map((f) => getText(f[2], { signal, timeout: 9000, fresh: true, noStore: true }).then((x) => paperItems(x, f, now)).catch(() => []))).then((l) => { for (const x of l.flat()) { if (x.at < now - 62 * 3600 || x.at > now + 3600) continue; const o = all.get(x.id); if (!o || x.n > o.n) all.set(x.id, o?.pic && !x.pic ? { ...x, pic: o.pic } : x); } });
  const wiki = fromWiki(lang, iso, { signal, live: true }).catch(() => []); const page = async (more) => ({ iso, lang, at: Date.now(), ...makeUp([...all.values(), ...more], await files, { seed: iso, most: 5 }) }); await press;
  const quick = await Promise.race([wiki, new Promise((ok) => setTimeout(() => ok(null), all.size ? 1500 : 12000))]); if (quick) return page(quick); if (all.size) emit?.(await page([])); return page(await Promise.race([wiki, new Promise((ok) => setTimeout(() => ok([]), 14000))]));
}
/** What this site has kept itself about a day and the week before it, for when Wikipedia can't be reached. */
async function shelf(l, iso) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((k) => isoBack(iso, k)); const on = new Map(days.map((d, k) => [numOf(d), k])); const all = (await Promise.all([...new Set(days.map((d) => Number(d.slice(0, 4))))].map((y) => ofYear(l, y)))).flat();
  return all.filter((x) => on.has(x.d)).map((x) => { const q = l === 'en' && /^(.{8,60}?): (?=[A-Z“"])([\s\S]+)$/.exec(x.text); const k = on.get(x.d); return told({ iso: days[k], text: q ? q[2] : x.text, topic: q ? q[1] : '', src: [[x.src, x.url]], links: [] }, l, gravity(x.text, '', l === 'zh') - k * 0.9); });
}
/** An earlier day, out of the chronicle. A Chinese page is filled up from the English one when it is short. */
export async function mzDay({ lang = 'en', iso }, _e, signal) {
  const [own, more, files] = await Promise.all([fromWiki(lang, iso, { signal }), lang === 'zh' ? fromWiki('en', iso, { signal }).catch(() => []) : [], filed(lang)]); let list = own.length >= 7 ? own : [...own, ...more.map((x) => ({ ...x, n: x.n - 6 }))]; let kept = false;
  if (!list.length) { const [a, b] = await Promise.all([lang, lang === 'zh' ? 'en' : ''].map((l) => (l ? shelf(l, iso).catch(() => []) : []))); list = [...a, ...b.map((x) => ({ ...x, n: x.n - 6 }))]; kept = !!list.length; }
  const page = makeUp(list, files, { seed: iso, most: 99, front: 9, brief: 12 }); return { iso, lang, at: Date.now(), past: true, kept, ...page };
}
