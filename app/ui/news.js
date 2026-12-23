// The fourth archive. Today: the papers' headlines with what prices make of them. The past:
// clippings, a chronicle and the occasions somebody can explain, by year and by search.
import { h, btn, iconBtn, quiet, icon } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { THINGS } from '../core/quotes.js';
import { points } from '../core/markets.js';
import { stories } from '../core/news.js';
import { clamp } from '../core/util.js';
import { section, message, waiting, sharePage, toast } from './parts.js';
import { go, note, scroller } from './router.js';
import { landName } from './world.js';
import { Chart, nearest } from './chart.js';
import { percent } from './records.js';
import { asYear, setYear, theYear, twins, door, doors, drums } from './when.js';
import { clipping, happened, headline, occasion, readings, headlines, events, dayText, pick } from './brief.js';
import { zh, loc, num, tidy, signed, nameOf, monthText, yearTicks } from './figures.js';

const modes = (on) => twins(t('news'), [['now', '#/news', t('tab_today')], ['past', '#/news/past', t('tab_past')]], on);
const searchBox = (value, run) => { const q = h('input', { type: 'search', class: 'news-q', autocomplete: 'off', spellcheck: false, enterkeyhint: 'search', placeholder: t('findNewsLong'), 'aria-label': t('findNewsLong'), value }); const f = h('form', { class: 'news-find', role: 'search', onsubmit: (e) => { e.preventDefault(); run(q.value.trim()); } }, icon('search'), q, btn(t('search'), { type: 'submit' })); f.q = q; return f; };

// ---- today ----------------------------------------------------------------------------------------

const DESK = ['SPX', 'NDX', 'US10Y', 'EURUSD', 'USDJPY', 'USDCNY', 'XAU', 'BRENT'];
const THEMES = { all: [], money: ['rates', 'prices', 'jobs', 'growth'], shares: ['shares', 'chips'], trade: ['trade'], stuff: ['energy', 'metals'], world: ['war'], china: ['china'] };

export function newsPage() {
  const el = h('div', { class: 'page news' }); const E = {}; let list = []; let theme = 'all'; let ac = null; let visible = false; const last = {}; let due = 0; let shown = ''; let more = 14;
  function build() {
    E.desk = h('nav', { class: 'news-desk', 'aria-label': t('pricesNow') }, DESK.map((k) => { const p = h('b', { class: 'num' }, '–'); const m = h('span', { class: 'move num' }); const a = h('a', { href: `#/markets?i=${k}` }, h('span', null, nameOf(k)), p, m); a.k = k; a.tell = (q) => { p.textContent = num(q[0], THINGS[k][3]); const d = THINGS[k][0] === 'bond' ? q[2] : q[1]; m.textContent = d == null ? '' : THINGS[k][0] === 'bond' ? signed(d, 3) : percent(d / 100, 2); m.className = `move num${!d || Math.abs(d) < 0.005 ? '' : d > 0 ? ' up' : ' down'}`; }; return a; }));
    E.themes = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('themes') }); E.lead = h('div', { class: 'stories' }, waiting(4)); E.rows = h('ol', { class: 'heads two' }); E.more = h('p'); E.reads = h('div', { class: 'reads' }); E.reads.hidden = true; E.days = h('ol', { class: 'haps' }, waiting(6)); E.at = h('span', { class: 'sec-count' });
    el.replaceChildren(h('header', { class: 'air-head' }, modes('now'), h('div', { class: 'sec-tools' }, iconBtn('share', t('shareLink'), { onclick: () => sharePage('#/news', t('news')) }))), E.desk, searchBox('', (q) => { if (q) go(`#/news/past?q=${encodeURIComponent(q)}`); }),
      h('div', { class: 'news-cols' }, h('div', { class: 'news-main' }, E.themes, E.lead, E.rows, E.more, h('p', { class: 'foot-note' }, t('feedsNote'))), h('div', { class: 'news-side' }, E.reads, h('section', null, h('h2', { class: 'side-h' }, t('lastDays')), E.days, h('p', { class: 'foot-note' }, t('wikiNote'))))));
    draw(); for (const a of E.desk.children) if (last[a.k]) a.tell(last[a.k]);
  }
  const fits = (x) => theme === 'all' || THEMES[theme].some((k) => x.about.includes(k));
  function draw(done) {
    E.themes.replaceChildren(...Object.keys(THEMES).map((k) => h('button', { type: 'button', class: `chip${theme === k ? ' on' : ''}`, 'aria-pressed': String(theme === k), onclick: () => { theme = k; more = 14; draw(true); } }, t(`th_${k}`)))); if (!list.length) { if (done) { E.lead.replaceChildren(message(t('noPapers'), { label: t('retry'), run: ask })); E.rows.replaceChildren(); E.more.replaceChildren(); } return; }
    const st = stories(list.filter(fits), lang()); const top = st.filter((s) => s.papers.length > 1 || s.more.length > 1).slice(0, 3); if (top.length < 3) top.push(...st.filter((s) => !top.includes(s)).slice(0, 3 - top.length)); const used = new Set(top.flatMap((s) => [s.lead.id, ...s.more.map((x) => x.id)]));
    E.lead.replaceChildren(...top.map((s, i) => h('article', { class: `story${i ? '' : ' first'}` }, h('h2', null, h('a', { href: s.lead.url, target: '_blank', rel: 'noopener', lang: s.lead.l === 'zh' ? 'zh-CN' : 'en' }, s.lead.title)), h('p', { class: 'story-src' }, h('b', null, s.lead.src), h('span', { class: 'num' }, ago(s.lead.at))), s.more.length ? h('ul', null, s.more.slice(0, i ? 1 : 3).map((x) => h('li', null, h('a', { href: x.url, target: '_blank', rel: 'noopener', lang: x.l === 'zh' ? 'zh-CN' : 'en' }, x.title), h('span', null, x.src)))) : null)));
    const rest = list.filter((x) => fits(x) && !used.has(x.id) && (theme !== 'all' || x.n >= 2.5)); E.rows.replaceChildren(...rest.slice(0, more).map((x) => headline(x))); E.more.replaceChildren(rest.length > more ? quiet(t('moreHeads', { n: rest.length - more }), { onclick: () => { more += 24; draw(true); } }, 'down') : ''); read(true);
  }
  const ago = (s) => { const m = Math.max(1, Math.round((Date.now() / 1000 - s) / 60)); const [n, u] = m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day']; const w = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' }).format(-n, u); return zh() ? w.replace(/(\d)(?=\p{Script=Han})/u, '$1 ') : w; };
  function read(now) { if (!now && Date.now() - due < (shown ? 15000 : 1200)) return; due = Date.now(); const r = readings((k) => last[k], list); const key = r.map((x) => x.text + (x.head?.id || '')).join(); if (key === shown) return; shown = key; E.reads.hidden = !r.length; E.reads.replaceChildren(h('h3', null, t('howItReads')), ...r.map((x) => h('div', { class: 'read' }, h('p', null, x.text), x.head ? h('a', { href: x.head.url, target: '_blank', rel: 'noopener', lang: x.head.l === 'zh' ? 'zh-CN' : 'en' }, x.head.title, h('span', null, x.head.src)) : null)), h('p', { class: 'foot-note' }, t('readNote'))); }
  function ask() { ac?.abort(); const mine = ac = new AbortController(); headlines((l, done) => { if (mine.signal.aborted) return; list = l; draw(done); }, mine.signal); call('quotes', {}, { signal: mine.signal, onPart: ({ q }) => { for (const k in q) last[k] = q[k]; for (const a of E.desk.children) if (q[a.k]) a.tell(q[a.k]); read(false); } }).catch(() => {}); call('nwDays', { lang: lang() }, { signal: mine.signal }).then((l) => { E.days.replaceChildren(...(l.length ? l.slice(0, 24).map((x) => happened(x)) : [h('li', { class: 'dim' }, t('noWiki'))])); }).catch(() => {}); }
  const onHide = () => { if (document.hidden) ac?.abort(); else if (visible) ask(); }; document.addEventListener('visibilitychange', onHide); build();
  return { el, tab: 'news', wide: true, get title() { return t('news'); }, show() { visible = true; ask(); }, hide() { visible = false; ac?.abort(); }, dispose() { this.hide(); document.removeEventListener('visibilitychange', onHide); }, relabel() { shown = ''; list = []; build(); if (visible) ask(); } };
}

// ---- the past ----------------------------------------------------------------------------------------

const LAST = new Date().getFullYear() * 12 + new Date().getMonth();
export function newsPastPage() {
  const el = h('div', { class: 'page news past' }); const E = {}; const f = { y: 0, m: 0, q: '' }; let chart = null; let turn = 0; let timer = 0; let visible = false; let ac = null; let all = null; let found = null; let EV = []; let us = null; let clipsN = 12; let slow = 0;
  const hash = () => `#/news/past?y=${f.y}${f.m ? `&m=${f.m}` : ''}${f.q ? `&q=${encodeURIComponent(f.q)}` : ''}`;
  function build() {
    chart?.dispose(); chart = new Chart({ cls: 'long news-line', label: t('newsLine'), when: (x) => String(Math.floor(x / 12)), xs: yearTicks, tall: 0.16, on: { pick: (x, done) => to(Math.floor(x / 12), 0, done), step: (d) => to(f.y + Math.sign(d) * (Math.abs(d) > 1 ? 10 : 1), 0, true) } }); chart.least = 60;
    E.find = searchBox(f.q, (q) => { f.q = q; if (visible) note(hash()); if (q) seek(); else { found = null; plot(); year(); } }); E.year = drums('h2'); E.sum = h('p', { class: 'year-sum' }); E.what = h('p', { class: 'year-what' }); E.months = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('whichMonth') }); E.body = h('div', { class: 'news-body' }, waiting(6)); E.doors = h('div');
    E.yearBar = h('section', { class: 'year', 'aria-label': t('yearAtNeedle') }, h('div', { class: 'year-top' }, E.year, h('div', { class: 'year-text' }, E.sum, E.what), h('div', { class: 'year-tools' }, iconBtn('back', t('yearBefore'), { onclick: () => to(f.y - 1, 0, true) }), iconBtn('fwd', t('yearAfter'), { onclick: () => to(f.y + 1, 0, true) }), btn(t('hearThis'), { onclick: hear }, 'play'))));
    el.replaceChildren(h('header', { class: 'air-head' }, modes('past'), h('div', { class: 'sec-tools' }, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), `${t('news')} ${f.y}`) }))), E.find, h('section', { class: 'recorder', 'aria-label': t('newsLine') }, chart.el), E.yearBar, E.months, E.body, E.doors, h('p', { class: 'foot-note' }, t('newsSources'), ' ', h('a', { href: 'https://www.loc.gov/collections/chronicling-america/', target: '_blank', rel: 'noopener' }, 'Chronicling America, Library of Congress'), ' ', h('a', { href: 'https://huggingface.co/datasets/dell-research-harvard/AmericanStories', target: '_blank', rel: 'noopener' }, 'American Stories (CC BY 4.0)'), ' ', h('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/', target: '_blank', rel: 'noopener' }, 'Wikipedia (CC BY-SA 4.0)')));
  }
  /** Share prices in the background, because that is what the news is here to explain; the hits of a search stand under them. */
  function plot() {
    if (!us) return; const lines = us.map((s, n) => { const p = points(s); const i = nearest(p.m, 1815 * 12); return { k: 'line', id: s.id, name: t('sharesOf', { land: landName(s.id) }), x: p.m, y: p.v, by: 100 / p.v[i], ink: n ? 3 : 0, w: n ? 1.1 : 1.6, gap: 25 }; }); const panes = [{ key: 'price', log: true, names: true, fmt: tidy, guides: [100, 1000, 10000, 100000], marks: lines, read: (x) => { const e = EV.filter((q) => Math.floor(q.m / 12) === Math.floor(x / 12)); return [[null, '', String(Math.floor(x / 12))], ...e.slice(0, 2).map((q) => [null, '', q.title()])]; } }];
    if (found) { const ys = Object.keys(found.years).map(Number).sort((a, b) => a - b); panes.push({ key: 'hits', name: t('hitsOf', { q: f.q }), size: 74, zero: true, fmt: (v) => (v % 1 ? '' : num(v, 0)), marks: [{ k: 'bars', x: ys.map((y) => y * 12 + 12), y: ys.map((y) => found.years[y]), wide: 12, ink: () => 0 }], read: (x) => [[null, '', t('hitsN', { n: num(found.years[Math.floor(x / 12)] || 0, 0) })]] }); }
    chart.set({ key: 'news', from: 1700 * 12, to: LAST + 1, snap: (x) => Math.floor(x / 12) * 12 + 6, panes, pins: EV.map((e) => ({ x: e.m, on: (at) => Math.floor(at / 12) === Math.floor(e.m / 12) })), base: null }); chart.el.setAttribute('aria-valuemin', String(1700 * 12)); chart.el.setAttribute('aria-valuemax', String(LAST)); chart.point(f.y * 12 + 6, String(f.y)); chart.el.setAttribute('aria-valuetext', String(f.y));
  }
  function to(y, m = 0, done = false) { y = clamp(y, 1700, new Date().getFullYear()); const same = y === f.y && m === f.m; f.y = y; f.m = m; setYear(y); E.year.turn(y); chart.point(y * 12 + 6, String(y)); chart.el.setAttribute('aria-valuetext', String(y)); if (same && !done) return; clearTimeout(timer); timer = setTimeout(() => { if (visible) note(hash()); if (f.q) results(); else { clipsN = 12; year(); } }, done ? 0 : 180); }

  // ---- a year --------------------------------------------------------------------------------------------

  async function year() {
    const my = ++turn; const y = f.y; E.year.turn(y); E.doors.replaceChildren(doors(door(`#/markets/past?y=${y}`, t('yearMarkets', { y }), t('marketsPast')), y >= 1888 ? door(`#/records?y=${y}`, t('yearRecords', { y }), t('doorRecords')) : null, y >= 1920 ? door(`#/radio/past?y=${y}`, t('yearOnAir', { y }), t('doorRadio')) : null));
    if (all?.y !== y || all.lang !== lang()) { const r = await call('nwYear', { y, lang: lang() }).catch(() => null); if (my !== turn) return; if (!r) { E.body.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: year })); return; } all = { ...r, lang: lang() }; } drawYear();
  }
  function drawYear() {
    const { y, clips, lines } = all; const inM = (x) => !f.m || x.m === y * 12 + f.m - 1; const ev = EV.filter((e) => Math.floor(e.m / 12) === y && (!f.m || e.m === y * 12 + f.m - 1)).sort((a, b) => b.n - a.n || a.m - b.m); E.sum.replaceChildren(...[clips.length ? h('span', null, t('clipsN', { n: clips.length })) : null, h('span', null, t('linesN', { n: lines.length }))].filter(Boolean)); E.what.textContent = EV.filter((e) => Math.floor(e.m / 12) === y).slice(0, 4).map((e) => e.title()).join(zh() ? '，' : ', ');
    const months = new Set([...clips, ...lines].map((x) => (x.m % 12) + 1)); E.months.replaceChildren(...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => !m || months.has(m)).map((m) => h('button', { type: 'button', class: `chip${f.m === m ? ' on' : ''}`, 'aria-pressed': String(f.m === m), onclick: () => { f.m = m; clipsN = 12; if (visible) note(hash()); drawYear(); } }, m ? (zh() ? `${m} 月` : new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(Date.UTC(2000, m - 1, 1))) : t('wholeYear')))); E.months.hidden = months.size < 2;
    const cs = clips.filter(inM); const ls = lines.filter(inM); const own = ls.filter((x) => x.l === lang()); const rest = ls.filter((x) => x.l !== lang()); const out = [];
    if (ev.length) out.push(h('div', { class: 'occs' }, ev.slice(0, 4).map((e) => occasion(e)))); if (cs.length) { const show = f.m ? cs : pick(cs, clipsN); out.push(section(t('papersThen'), h('div', { class: 'clips wide' }, show.map((c) => clipping(c, { year: false, wide: 0.72 }))), { note: t('papersNote'), tools: show.length < cs.length ? quiet(t('moreClips'), { onclick: () => { clipsN += 24; drawYear(); } }, 'down') : null })); }
    const block = (l, name) => section(name, h('div', { class: 'haps-by' }, [...new Set(l.map((x) => x.m))].sort((a, b) => a - b).map((m) => h('div', { class: 'haps-m' }, f.m ? null : h('h3', null, monthText(m)), h('ol', { class: 'haps' }, l.filter((x) => x.m === m).map((x) => happened(x))))))); if (!out.length && !ls.length) out.push(message(t('nothingThen', { m: f.m ? monthText(y * 12 + f.m - 1) : String(y) }))); E.body.replaceChildren(...out); E.months.after(E.body);
    const last = () => E.body.append(...[own.length ? block(own, t('happenedThen')) : null, rest.length ? block(rest, t('inEnglish')) : null].filter(Boolean)); clearTimeout(slow); if (f.m || !out.length || scroller().scrollTop > 300) last(); else slow = setTimeout(last, 260); // somebody who leafs from year to year doesn't wait for three hundred lines each time
  }

  // ---- a search ---------------------------------------------------------------------------------------------

  function seek() {
    ac?.abort(); clearTimeout(slow); ac = new AbortController(); const s = ac.signal; found = { list: [], years: {}, total: 0 }; E.months.hidden = true; E.doors.replaceChildren(); E.sum.replaceChildren(); E.what.textContent = ''; E.body.replaceChildren(waiting(6)); plot(); const mine = f.q; const say = (r, end) => { if (s.aborted || mine !== f.q) return; found = { ...r, end }; plot(); results(); }; call('nwFind', { q: f.q, lang: lang(), near: f.y, most: 500 }, { signal: s, onPart: (r) => say(r, false) }).then((r) => say(r, true)).catch((e) => { if (e?.name !== 'AbortError') E.body.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: seek })); });
  }
  function results() {
    if (!found) return; const near = found.list.slice().sort((a, b) => Math.abs(a.d - f.y * 10000 - 600) - Math.abs(b.d - f.y * 10000 - 600)); const ev = near.filter((x) => x.kind === 'event').slice(0, 2); const cs = near.filter((x) => x.kind === 'clip').slice(0, 8).sort((a, b) => a.d - b.d); const ls = near.filter((x) => x.kind === 'line').slice(0, 50).sort((a, b) => a.d - b.d); const n = found.years[f.y] || 0;
    E.sum.replaceChildren(h('span', null, t(found.end ? 'foundN' : 'findingN', { n: num(found.total, 0) })), h('span', null, t('hitsIn', { y: f.y, n: num(n, 0) }))); E.what.textContent = found.words?.length ? t('alsoEnglish', { w: found.words.join(', ') }) : ''; if (!found.list.length) { if (found.end) E.body.replaceChildren(message(t('nothingFound', { q: f.q }))); return; }
    const out = [h('p', { class: 'found' }, t('aroundYear', { y: f.y }), ' ', quiet(t('clearSearch'), { onclick: () => { f.q = ''; E.find.q.value = ''; found = null; if (visible) note(hash()); plot(); year(); } }, 'x'))]; if (ev.length) out.push(h('div', { class: 'occs' }, ev.map((x) => occasion(x.event)))); if (cs.length) out.push(section(t('papersThen'), h('div', { class: 'clips wide' }, cs.map((c) => clipping(c, { wide: 0.72 }))))); if (ls.length) out.push(section(t('happenedThen'), h('ol', { class: 'haps' }, ls.map((x) => h('li', { class: 'hap long' }, h('button', { type: 'button', class: 'hap-d num', title: t('goThere'), onclick: () => to(Math.floor(x.d / 10000), 0, true) }, dayText(x.d, true)), happened(x).lastChild))))); E.body.replaceChildren(...out);
  }
  async function hear() { player.engine.unlock(); const y = f.y; const x = await call('tlOne', { y }).catch(() => null); if (x) player.playList([x], 0, { from: { title: String(y), href: `#/records?y=${y}` } }); else toast(y < 1888 ? t('beforeRecords') : t('nothingFree', { y })); }
  async function show(route) {
    visible = true; const q = route.query; const y = asYear(q?.get('y'), 1700); f.y = y; f.m = clamp(Math.round(Number(q?.get('m'))) || 0, 0, 12); f.q = (q?.get('q') || '').slice(0, 80); E.find.q.value = f.q; setYear(y); E.year.turn(y); const [ev, st] = await Promise.all([events().catch(() => []), us ? null : call('mkOpen', { kind: 'stocks' }).catch(() => null)]); EV = ev; if (st) us = ['US', 'GB'].map((i) => st.list.find((s) => s.id === i)); plot(); if (f.q) seek(); else { found = null; year(); }
  }
  build();
  return { el, tab: 'news', wide: true, get title() { return `${t('news')} ${f.y || theYear()}`; }, show, hide() { visible = false; clearTimeout(timer); ac?.abort(); }, dispose() { this.hide(); clearTimeout(slow); chart.dispose(); }, relabel() { build(); all = null; if (visible) show({ query: new URLSearchParams(hash().split('?')[1]) }); } };
}
