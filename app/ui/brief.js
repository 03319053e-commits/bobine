// The news beside a chart. Today: what the prices say together, and the headlines about the thing
// on the recorder. In history: why prices moved then, clippings from the front pages of that month
// and a line for each thing that happened. Everything here can be searched.
import { h, icon, iconBtn, quiet, calm } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import { THINGS } from '../core/quotes.js';
import { reading, relevant } from '../core/reading.js';
import { points } from '../core/markets.js';
import { message, waiting } from './parts.js';
import { landName } from './world.js';
import { percent } from './records.js';
import { nearest } from './chart.js';
import { zh, loc, cur, num, signed, clockOf, dayOf, monthText } from './figures.js';

// ---- pieces that the news pages use as well ------------------------------------------------------------

/** 19291024 → "24 October", "10 月 24 日" */
export const dayText = (d, year) => { const y = Math.floor(d / 10000); const m = Math.floor(d / 100) % 100; const n = d % 100; if (zh()) return `${year ? `${y} 年 ` : ''}${m} 月${n ? ` ${n} 日` : ''}`; return new Intl.DateTimeFormat('en-GB', { ...(n ? { day: 'numeric' } : {}), month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(Date.UTC(y, m - 1, n || 1)); };
/** A piece of a scanned page, cut out by the Library of Congress's own image server. */
export function cutting(c, width, share = 0) { const [batch, lccn, reel, issue, page] = c.at.split('/'); const [x, y, w, hh] = c.box; const px = Math.round(w * 0.018); const X = Math.max(0, x - px); const Y = Math.max(0, y - px); const W = Math.min(c.page[0] - X, w + 2 * px); const H = Math.min(c.page[1] - Y, share ? Math.min(hh + px, Math.round(W * share)) : hh + 2 * px); return { src: `https://tile.loc.gov/image-services/iiif/service:ndnp:${batch.split('_')[0]}:batch_${batch}:data:${lccn}:${reel}:${issue}:${page}/${X},${Y},${W},${H}/${Math.min(width, W)},/0/default.jpg`, ratio: W / H }; }
export const wholePage = (c) => { const [, lccn, , issue] = c.at.split('/'); return `https://www.loc.gov/resource/${lccn}/${issue.slice(0, 4)}-${issue.slice(4, 6)}-${issue.slice(6, 8)}/ed-${Number(issue.slice(8)) || 1}/?sp=1`; };
/** One clipping: pressing it opens the whole article. */
export function clipping(c, { year = true, wide = 0.62 } = {}) {
  const p = cutting(c, 520, wide); const img = h('img', { alt: c.title, loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', style: { 'aspect-ratio': p.ratio.toFixed(3) } }); const el = h('button', { type: 'button', class: 'clip', title: t('readClip'), onclick: () => openClip(c, el) }, img, h('span', { class: 'clip-what' }, h('b', null, c.src), h('span', { class: 'num' }, dayText(c.d, year))));
  img.addEventListener('error', () => { el.classList.add('lost'); img.replaceWith(h('span', { class: 'clip-words' }, c.title)); }, { once: true }); img.addEventListener('load', () => img.classList.add('in'), { once: true }); img.src = p.src; return el;
}
/** The article in reading size. It grows out of the clipping that was pressed. */
export function openClip(c, from) {
  const p = cutting(c, 1100); const img = h('img', { alt: c.title, decoding: 'async', referrerPolicy: 'no-referrer', style: { 'aspect-ratio': p.ratio.toFixed(3) } }); const shut = () => dlg.close(); const dlg = h('dialog', { class: 'sheet clip-sheet', 'aria-label': c.title }, h('div', { class: 'clip-page' }, h('header', null, h('div', null, h('h2', null, c.src), h('p', { class: 'num' }, h('span', null, dayText(c.d, true)), c.town ? h('span', null, c.town) : null)), iconBtn('x', t('close'), { onclick: shut })), h('div', { class: 'clip-scroll', tabindex: '0' }, img), h('footer', null, h('p', null, c.title), h('a', { class: 'btn-quiet', href: wholePage(c), target: '_blank', rel: 'noopener' }, h('span', null, t('wholePage')), icon('out')))));
  dlg.addEventListener('close', () => { dlg.remove(); from?.focus?.({ preventScroll: true }); }); dlg.addEventListener('click', (e) => { if (e.target === dlg) shut(); }); img.src = p.src; document.body.append(dlg); dlg.showModal();
  if (from && !calm()) { const a = from.getBoundingClientRect(); const b = dlg.getBoundingClientRect(); dlg.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${(a.width / b.width).toFixed(3)})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
}
/** One line of the chronicle. */
export const happened = (x, { year = false } = {}) => h('li', { class: 'hap', dataset: { m: x.m } }, h('span', { class: 'hap-d num' }, dayText(x.d, year)), h('span', { class: 'hap-t', lang: x.l === 'zh' ? 'zh-CN' : 'en' }, x.text, x.src ? (x.url ? h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.src) : h('cite', null, x.src)) : null));
/** One headline of today. */
export const headline = (x, o = {}) => { const el = h('li', { class: 'head-row' }, h('a', { href: x.url, target: '_blank', rel: 'noopener', lang: x.l === 'zh' ? 'zh-CN' : 'en' }, x.title), h('span', { class: 'head-src' }, h('b', null, x.src), h('span', { class: 'num' }, new Date(x.at * 1000).toDateString() === new Date().toDateString() ? clockOf(x.at) : `${dayOf(x.at)} ${clockOf(x.at)}`))); el.item = x; if (o.over) { el.addEventListener('pointerenter', () => o.over(x)); el.addEventListener('pointerleave', () => o.over(null)); } return el; };

// ---- why prices moved -------------------------------------------------------------------------------------

const KIND = { s: 'stocks', b: 'bonds', m: 'money', g: 'goods' }; let occasions = null; const books = {};
const wordOf = (k) => { const [a, i] = k.split('.'); return a === 'm' ? cur(i) : a === 'g' ? t(`gd_${i}`) : t(a === 's' ? 'sharesOf' : 'yieldOf', { land: landName(i) }); }; const monthNo = (s) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1;
/** The occasions somebody can explain. near(kind, id) says whether one belongs to a line. */
export function events() {
  occasions ||= call('nwEvents').then((l) => l.map((e) => ({ ...e, title: () => e[lang()][0], near(kind, id) { const [k, i] = id.includes('.') ? id.split('.') : [kind, id]; return e.s.some(([x]) => x === `${k[0]}.${i}`) || (e.n > 2 && (k === 'stocks' || e.s.some(([x]) => x[0] === k[0]))); } }))).catch((e) => { occasions = null; throw e; });
  return occasions;
}
/** How much something moved between two months, from the site's own series. */
async function moved([k, a, b]) {
  if (!a) return null; const kind = KIND[k[0]]; const book = await (books[kind] ||= call('mkOpen', { kind }).catch((e) => { books[kind] = null; throw e; })); const s = book.list.find((x) => x.id === k.slice(2)); if (!s) return null; const p = points(s); const at = (m) => { const i = nearest(p.m, m); return Math.abs(p.m[i] - m) < 13 ? p.v[i] : NaN; }; const v = at(monthNo(a)); const w = at(monthNo(b)); if (v !== v || w !== w) return null;
  const d = kind === 'bonds' ? w - v : kind === 'money' ? v / w - 1 : w / v - 1; if (Math.abs(d) < (kind === 'bonds' ? 0.08 : 0.018)) return null; return { k, a, b, up: d > 0, text: kind === 'bonds' ? `${num(v, 1)}% → ${num(w, 1)}%` : percent(d, 0) };
}
/** An occasion in full: what happened, why prices moved, by how much, and where to check it. */
export function occasion(e, { go, open = true } = {}) {
  const [title, what, why] = e[lang()]; const nums = h('div', { class: 'occ-nums' }); Promise.all(e.s.filter((x) => x[1]).slice(0, 6).map((x) => moved(x).catch(() => null))).then((l) => { nums.replaceChildren(...l.filter(Boolean).map((x) => h('a', { class: `occ-num ${x.up ? 'up' : 'down'}`, href: `#/markets/past?k=${KIND[x.k[0]]}&i=${x.k.slice(2)}&y=${e.d.slice(0, 4)}&m=${Number(e.d.slice(5))}&r=${Number(x.a.slice(0, 4)) - 3}-${Number(x.b.slice(0, 4)) + 3}` }, h('span', null, wordOf(x.k)), h('b', { class: 'num' }, x.text), h('span', { class: 'num dim' }, x.a.slice(0, 4) === x.b.slice(0, 4) ? `${x.a.replace('-', '.')}–${Number(x.b.slice(5))}` : `${x.a.replace('-', '.')}–${x.b.replace('-', '.')}`)))); });
  return h('article', { class: 'occ' }, h('p', { class: 'occ-d num' }, dayText(Number(e.d.replace('-', '')) * 100, true)), h('h3', null, go ? h('button', { type: 'button', onclick: () => go(e.m) }, title) : title), h('p', null, what), open ? [h('p', { class: 'occ-why' }, h('b', null, t('why')), why), nums, h('p', { class: 'occ-src' }, t('readAt'), ' ', e.src.flatMap(([n, u], i) => [i ? (zh() ? '、' : ', ') : null, h('a', { href: u, target: '_blank', rel: 'noopener' }, e.src.filter((x) => x[0] === n).length > 1 ? `${n}: ${decodeURIComponent(u.split('/').pop()).replace(/[-_]/g, ' ').replace(/^./, (q) => q.toUpperCase())}` : n)]))] : null);
}

// ---- beside the recorder ---------------------------------------------------------------------------------------

/** What prices say together, each reading with the reports that belong to it. */
export function readings(q, list) {
  const m = {}; for (const k in THINGS) { const x = q(k); if (x) m[k] = THINGS[k][0] === 'bond' && k !== 'TLT' ? x[2] : x[1]; } const used = new Set(); const f = (v) => ({ s: percent((v.s || 0) / 100, 1), n: percent((v.n || 0) / 100, 1), r: signed(v.r, 2), d: percent((v.d || 0) / 100, 1), g: percent((v.g || 0) / 100, 1), o: percent((v.o || 0) / 100, 1), j: percent((v.j || 0) / 100, 1), c: percent((v.c || 0) / 100, 1) });
  return reading(m).map((r) => { const best = list.filter((x) => !used.has(x.id) && x.about.includes(r.about[0])).map((x) => [r.about.filter((k) => x.about.includes(k)).length * 2 + Math.min(x.n, 9) * 0.3 + Math.max(0, 1 - (Date.now() / 1000 - x.at) / 90000) * 2 + (x.top.includes(r.about[0]) ? (lang() === 'zh' && x.l === 'zh' ? 4.5 : 3) : 0) + (r.about[0] === 'shares' && x.about.includes('america') ? 1.5 : 0) /* the S&P is America's */, x]).sort((a, b) => b[0] - a[0])[0]?.[1]; if (best) used.add(best.id); return { key: r.key, text: t(r.key, f(r.v)), head: best }; });
}
let today = { list: [], at: 0 }; let asking = null;
/** Today's headlines, shared by everyone who shows them. */
export function headlines(on, signal) { if (today.lang === lang() && Date.now() - today.at < 240e3) on(today.list, true); else { asking = call('nwToday', { lang: lang() }, { signal, onPart: ({ list, done }) => { today = { list, at: done ? Date.now() : 0, lang: lang() }; on(list, done); } }).then((l) => { today = { list: l, at: Date.now(), lang: lang() }; on(l, true); }).catch((e) => { if (e?.name !== 'AbortError') on(today.list, true); }); } }

export function todayBrief({ price, point, pins }) {
  const E = { read: h('div', { class: 'reads', hidden: true }), list: h('ol', { class: 'heads' }, waiting(5)), rest: h('ol', { class: 'heads' }), moves: h('p', { class: 'brief-moves' }), at: h('span', { class: 'dim num' }) }; let id = null; let ac = null; let list = []; let own = []; let timer = 0; let due = 0; let shown = '';
  const el = h('aside', { class: 'brief', 'aria-label': t('todayBrief') }, h('header', { class: 'brief-top' }, h('h2', null, t('todayBrief')), E.at), h('div', { class: 'brief-body' }, E.read, h('section', null, h('h3', null, t('reports')), E.moves, E.list), h('section', null, h('h3', null, t('otherNews')), E.rest), h('a', { class: 'brief-more', href: '#/news' }, t('allNews'), icon('fwd'))));
  const over = (x) => { point(x ? x.at : null); };
  function draw() { if (!id) return; E.moves.textContent = t(`mv_${THINGS[id][0] === 'fx' ? ({ JPY: 'jpy', CNY: 'cny', AUD: 'raw', CAD: 'raw', NOK: 'raw', TRY: 'em', BRL: 'em', ZAR: 'em', MXN: 'em', INR: 'em' }[id.replace(/USD|EUR/, '')] || 'fx') : { XAU: 'gold', XAG: 'gold', XPT: 'gold', HG: 'copper', WTI: 'oil', BRENT: 'oil', GAS: 'gas' }[id] || THINGS[id][0]}`); own = relevant(id, THINGS[id][0], list, lang()).slice(0, 7); const rest = list.filter((x) => !own.includes(x) && x.n >= 3).sort((a, b) => b.n + b.at / 14400 - a.n - a.at / 14400).slice(0, 6); E.list.replaceChildren(...(own.length ? own.map((x) => headline(x, { over })) : [h('li', { class: 'dim' }, t(list.length ? 'nothingAbout' : 'noPapers'))])); E.rest.replaceChildren(...rest.map((x) => headline(x))); pins(marks()); read(true); }
  const marks = () => own.map((x) => ({ x: x.at, text: x.title, hit: true }));
  function read(now) { if (!now && Date.now() - due < (shown ? 20000 : 1200)) return; due = Date.now(); const r = readings(price, list); const key = r.map((x) => x.text + (x.head?.id || '')).join(); if (key === shown) return; shown = key; E.read.hidden = !r.length; E.read.replaceChildren(h('h3', null, t('howItReads')), ...r.map((x) => h('div', { class: 'read' }, h('p', null, x.text), x.head ? h('a', { href: x.head.url, target: '_blank', rel: 'noopener', lang: x.head.l === 'zh' ? 'zh-CN' : 'en' }, x.head.title, h('span', null, x.head.src)) : null)), h('p', { class: 'foot-note' }, t('readNote'))); }
  function ask() { ac?.abort(); ac = new AbortController(); headlines((l, done) => { list = l; E.at.textContent = done ? new Date().toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', hour12: false }) : ''; draw(); }, ac.signal); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) headlines((l) => { list = l; draw(); }, ac.signal); }, 300e3); }
  return { el, show(k) { id = k; if (list.length) draw(); ask(); }, hide() { ac?.abort(); clearInterval(timer); }, dispose() { this.hide(); }, about(k) { id = k; draw(); }, moved() { if (list.length || Date.now() - due > 4000) read(false); }, near(x) { for (const r of E.list.children) r.classList.toggle('lit', x != null && r.item && Math.abs(r.item.at - x) < 1500); }, marks };
}

// ---- beside the long chart ------------------------------------------------------------------------------------------

export function pastBrief({ turn, pins }) {
  const E = { month: h('h2', { class: 'num' }), body: h('div', { class: 'brief-body' }, waiting(5)), q: h('input', { type: 'search', autocomplete: 'off', spellcheck: false, enterkeyhint: 'search', placeholder: t('findNews'), 'aria-label': t('findNews') }) }; let m = 0; let my = 0; let hits = []; let ac = null; let q = ''; let timer = 0; let kind = 'stocks'; let id = 'US';
  const el = h('aside', { class: 'brief', 'aria-label': t('newsOfTime') }, h('header', { class: 'brief-top' }, h('div', { class: 'brief-month' }, iconBtn('back', t('monthBefore'), { onclick: () => turn(m - 1) }), E.month, iconBtn('fwd', t('monthAfter'), { onclick: () => turn(m + 1) }))), h('form', { class: 'brief-find', role: 'search', onsubmit: (e) => { e.preventDefault(); find(); } }, icon('search'), E.q), E.body);
  E.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, E.q.value.trim() ? 350 : 0); });
  async function at(k) {
    m = k; E.month.textContent = monthText(k); if (q) return; const turn2 = ++my; const y = Math.floor(k / 12); const [all, ev] = await Promise.all([call('nwYear', { y, lang: lang() }).catch(() => null), events().catch(() => [])]); if (turn2 !== my || q) return; if (!all) { E.body.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => at(k) })); return; }
    const mine = ev.filter((e) => e.near(kind, id)); const close = mine.map((e) => [Math.abs(e.m - k), e]).filter(([d]) => d < 13).sort((a, b) => a[0] - b[0] || b[1].n - a[1].n)[0]?.[1]; const clips = all.clips.filter((c) => c.m === k); const lines = all.lines.filter((x) => x.m === k); const own = lines.filter((x) => x.l === lang()); const rest = lines.filter((x) => x.l !== lang());
    const parts = []; if (close) parts.push(occasion(close, { go: close.m === k ? null : turn })); if (clips.length) parts.push(h('section', null, h('h3', null, t('papersThen')), h('div', { class: 'clips' }, pick(clips, 4).map((c) => clipping(c, { year: false }))))); if (lines.length) parts.push(h('section', null, h('h3', null, t('happenedThen')), h('ol', { class: 'haps' }, own.map((x) => happened(x))), rest.length && lang() === 'zh' ? [h('h4', null, t('inEnglish')), h('ol', { class: 'haps' }, rest.map((x) => happened(x)))] : null)); if (!parts.length) parts.push(message(t('nothingThen', { m: monthText(k) })));
    parts.push(h('a', { class: 'brief-more', href: `#/news/past?y=${y}` }, t('allOfYear', { y }), icon('fwd'))); E.body.replaceChildren(...parts); E.body.scrollTop = 0;
  }
  function find() { q = E.q.value.trim(); ac?.abort(); if (!q) { hits = []; pins(); at(m); return; } ac = new AbortController(); const s = ac.signal; E.body.replaceChildren(waiting(5)); call('nwFind', { q, lang: lang(), near: Math.floor(m / 12), most: 300 }, { signal: s, onPart: (r) => { if (!s.aborted) show(r); } }).then((r) => { if (!s.aborted) show(r, true); }).catch(() => {}); }
  function show(r, end) {
    hits = [...new Set(r.list.map((x) => x.m))]; pins(); const list = r.list.slice().sort((a, b) => Math.abs(a.m - m) - Math.abs(b.m - m)).slice(0, 60).sort((a, b) => a.d - b.d); if (!list.length) { if (end) E.body.replaceChildren(message(t('nothingFound', { q }))); return; }
    E.body.replaceChildren(h('p', { class: 'found' }, t(end ? 'foundN' : 'findingN', { n: num(r.total, 0) }), r.words?.length ? h('span', null, ` ${t('alsoEnglish', { w: r.words.join(', ') })}`) : null), h('ol', { class: 'haps' }, list.map((x) => h('li', { class: 'hap' }, h('button', { type: 'button', class: 'hap-d num', title: t('goThere'), onclick: () => turn(x.m) }, dayText(x.d, true)), x.kind === 'clip' ? h('button', { type: 'button', class: 'hap-t link-like', onclick: (e) => openClip(x, e.currentTarget) }, x.title, h('cite', null, x.src)) : x.kind === 'event' ? h('span', { class: 'hap-t' }, h('b', null, x.event[lang()][0])) : happened(x).lastChild))));
  }
  return { el, show(k) { at(k); }, at, hide() { ac?.abort(); clearTimeout(timer); }, dispose() { this.hide(); }, about(a, b) { kind = a; id = b; if (!q && m) at(m); }, hits: () => hits };
}
/** A few out of many, spread over the days. */
export function pick(l, n) { if (l.length <= n) return l; const out = []; for (let i = 0; i < n; i++) out.push(l[Math.floor(((i + 0.5) / n) * l.length)]); return out; }
