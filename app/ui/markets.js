// The third archive. Now: a chart recorder and a board of prices as they are made. Then:
// share prices, bond yields, currencies and goods, as far back as anybody has written down.
import { h, btn, iconBtn, quiet, icon, calm } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { THINGS, GROUPS } from '../core/quotes.js';
import { points, KINDS } from '../core/markets.js';
import { pad2 } from '../core/util.js';
import { section, message, waiting, sharePage, toast } from './parts.js';
import { note, go } from './router.js';
import { chooser } from './radio.js';
import { landName } from './world.js';
import { Plot, spark } from './plot.js';
import { percent } from './records.js';
import { asYear, setYear, twins, door, doors } from './when.js';

const zh = () => lang() === 'zh'; const loc = () => (zh() ? 'zh-CN' : 'en-GB');
const modes = (on) => twins(t('markets'), [['now', '#/markets', t('mode_now')], ['then', '#/markets/past', t('mode_then')]], on);
const cur = (c) => { try { return new Intl.DisplayNames([loc()], { type: 'currency' }).of(c); } catch { return c; } };
const num = (v, d) => (v == null || v !== v ? '–' : v.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d }));
/** As many decimals as a number of that size needs. */
const tidy = (v) => { const a = Math.abs(v); return v.toLocaleString(loc(), { maximumFractionDigits: a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 4 : 7 }); };
const SHORT = { AUD: '澳元', CAD: '加元', CHF: '瑞郎', PLN: '兹罗提', BRL: '雷亚尔', MXN: '墨西哥比索', TRY: '里拉', ZAR: '兰特', SGD: '新加坡元', INR: '印度卢比' }; // what they are called in the papers
const brief = (c) => SHORT[c] || cur(c);
const nameOf = (id) => { const [g] = THINGS[id]; return g === 'fx' ? (zh() ? `${brief(id.slice(0, 3))}/${brief(id.slice(3))}` : `${id.slice(0, 3)}/${id.slice(3)}`) : t(`q_${id}`); };
const subOf = (id) => { const [g, , , , cc] = THINGS[id]; return g === 'fx' ? (zh() ? `${id.slice(0, 3)}/${id.slice(3)}` : [id.slice(0, 3), id.slice(3)].filter((c) => c !== 'USD').map(cur).join(', ')) : g === 'goods' ? t(`qu_${id}`) : landName(cc); };
const clockText = (s, day) => { const d = new Date(s * 1000); return day ? new Intl.DateTimeFormat(loc(), { month: 'short', day: 'numeric', ...(day === 2 ? { year: 'numeric' } : {}) }).format(d) : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const TIDE = { h: [600, 0], d: [4 * 3600, 0], w: [86400, 1], m: [5 * 86400, 1], y: [61 * 86400, 1], all: [365.25 * 86400, 2] };

/** The small lines of the last ten minutes, so that a reload doesn't ask for fifty of them again. */
const lines = (() => { let m = {}; try { m = JSON.parse(sessionStorage.getItem('bobine.lines')) || {}; } catch { /* blocked */ } return { get: (k) => (m[k] && Date.now() - m[k][0] < 600e3 ? m[k][1] : null), set(k, v) { m[k] = [Date.now(), v]; try { sessionStorage.setItem('bobine.lines', JSON.stringify(m)); } catch { /* full or blocked */ } } }; })();

// ---- right now -----------------------------------------------------------------------------------

export function marketsPage() {
  const el = h('div', { class: 'page markets' }); const E = {}; let id = 'EURUSD'; let span = 'd'; let visible = false; let ac = null; let plot = null; let turn = 0; const last = {}; let born = 0; let io = null; let watch = 0;
  const hash = () => `#/markets?i=${id}&t=${span}`;
  function build() {
    plot?.dispose(); io?.disconnect();
    plot = new Plot({ cls: 'pen', label: t('recorder'), pen: true, fmt: (v) => num(v, THINGS[id][3]), when: (x) => { const d = TIDE[span][1]; return d ? `${clockText(x, d)}${span === 'w' || span === 'm' ? ` ${clockText(x)}` : ''}` : clockText(x); }, xs: (a, b, w) => { const [s, d] = TIDE[span]; const step = s * Math.max(1, Math.ceil(((b - a) / s) * 46 / w)); const off = new Date(a * 1000).getTimezoneOffset() * 60; const out = []; for (let x = Math.ceil((a - off) / step) * step + off; x <= b; x += step) out.push([x, span === 'all' ? String(new Date(x * 1000).getFullYear()) : clockText(x, d)]); return out; } });
    E.name = h('h1', { class: 'here-name' }); E.sub = h('span'); E.price = h('b', { class: 'price num' }); E.move = h('span', { class: 'move num' }); E.when = h('span', { class: 'dim num' }); E.src = h('p', { class: 'foot-note' });
    E.spans = h('div', { class: 'seg spans', role: 'group', 'aria-label': t('spanName') }); E.board = h('div', { class: 'board' }); E.cells = {};
    io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); e.target.draw?.(); } }, { rootMargin: '200px' });
    for (const g of GROUPS) {
      const list = Object.keys(THINGS).filter((k) => THINGS[k][0] === g); const grid = h('div', { class: 'quotes' }, list.map((k) => {
        const c = { price: h('b', { class: 'num' }, '–'), move: h('span', { class: 'move num' }), line: h('canvas', { class: 'q-line', 'aria-hidden': 'true' }) }; E.cells[k] = c;
        c.el = h('button', { type: 'button', class: 'quote', 'aria-pressed': 'false', onclick: () => { pick(k); E.top.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); } }, h('span', { class: 'q-name' }, h('b', null, nameOf(k)), h('span', null, subOf(k))), c.line, h('span', { class: 'q-num' }, c.price, c.move));
        c.el.draw = async () => { let v = lines.get(k); if (!v) { const r = await call('candles', { id: k, span: THINGS[k][1] === 'c' ? 'm' : 'd', small: true }).catch(() => null); if (r?.v.length > 1) lines.set(k, v = Array.from(r.v, (x) => Number(x.toPrecision(6)))); } if (v) { c.y = v; spark(c.line, v, { base: v[0] }); } }; io.observe(c.el); return c.el;
      })); E.board.append(section(t(`qg_${g}`), grid, { note: t(`qg_${g}_s`) }));
    }
    E.tv = section(t('officialIndices'), h('div', { class: 'tv' }), { note: t('officialIndicesNote') }); E.tv.draw = window2; io.observe(E.tv); E.yields = h('div', { class: 'yields' }, waiting(6)); const y = section(t('tenYears'), E.yields, { tools: h('a', { class: 'btn-quiet', href: '#/markets/past?k=bonds' }, h('span', null, t('sinceWhen', { y: 1753 }))) }); y.draw = drawYields; io.observe(y);
    E.top = h('section', { class: 'recorder', 'aria-label': t('recorder') }, h('div', { class: 'rec-top' }, h('div', { class: 'here-text' }, E.name, h('p', { class: 'here-sub' }, E.sub, E.when)), h('div', { class: 'rec-num' }, E.price, E.move)), plot.el, h('div', { class: 'rec-foot' }, E.spans, E.src));
    el.replaceChildren(h('header', { class: 'air-head' }, modes('now'), h('div', { class: 'sec-tools' }, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), nameOf(id)) }))), E.top, E.board, E.tv, y, h('p', { class: 'foot-note' }, t('notAdvice'))); drawTop(); for (const k in last) tellCell(k);
  }
  function drawTop() {
    E.name.textContent = nameOf(id); E.sub.textContent = subOf(id); E.src.textContent = t(`qs_${THINGS[id][1]}`); for (const k in E.cells) { E.cells[k].el.setAttribute('aria-pressed', String(k === id)); E.cells[k].el.classList.toggle('on', k === id); }
    E.spans.replaceChildren(...['h', 'd', 'w', 'm', 'y', 'all'].filter((s) => THINGS[id][1] !== 'c' || !['h', 'd', 'w'].includes(s)).map((s) => h('button', { type: 'button', class: s === span ? 'on' : '', 'aria-pressed': String(s === span), onclick: () => { span = s; if (visible) note(hash()); drawTop(); line(); } }, t(`span_${s}`)))); tellTop();
  }
  const moveText = (q, k) => (q?.[2] != null ? `${q[2] > 0 ? '+' : q[2] < 0 ? '−' : ''}${Math.abs(q[2]).toFixed(3)}` : q?.[1] == null ? '' : still(q) ? '0.00%' : percent(q[1] / 100, 2)); const still = (q) => Math.abs(q[1]) < 0.005; const way = (q) => (!q || q[1] == null || still(q) ? '' : q[1] > 0 ? ' up' : ' down');
  function tellTop() { const q = last[id]; E.price.textContent = q ? num(q[0], THINGS[id][3]) : '–'; E.move.textContent = moveText(q); E.move.className = `move num${way(q)}`; if (q) E.when.textContent = new Date(q.at).toLocaleTimeString(loc(), { hour12: false }); }
  function tellCell(k) { const c = E.cells[k]; const q = last[k]; if (!c || !q) return; const s = num(q[0], THINGS[k][3]); if (c.price.textContent !== s) { if (c.price.textContent !== '–' && !calm() && !document.hidden) { c.price.getAnimations().forEach((a) => a.cancel()); c.price.animate([{ color: 'var(--cobalt-2)' }, { color: 'var(--ink)' }], { duration: 700 }); } c.price.textContent = s; } c.move.textContent = moveText(q); c.move.className = `move num${way(q)}`; }

  async function line() {
    const my = ++turn; plot.el.classList.add('loading'); const r = await call('candles', { id, span }).catch(() => null); if (my !== turn) return; plot.el.classList.remove('loading');
    if (!r || r.v.length < 2) { E.src.textContent = t('noLine'); plot.set({ lines: [{ id: `${id}${span}`, name: nameOf(id), x: [], y: [], tone: 0 }], from: 0, to: 1 }); return; }
    const x = Array.from(r.t); const y = Array.from(r.v); const now = Date.now() / 1000; const q = last[id]; if (q && !r.daily) { x.push(now); y.push(q[0]); } plot.last = null; plot.set({ lines: [{ id: `${id}${span}`, name: nameOf(id), x, y, tone: 0 }], from: x[0], to: x[x.length - 1] }); born = Date.now(); E.src.textContent = [t(`qs_${THINGS[id][1]}`), r.start ? t('sinceStart', { d: clockText(r.start, 2) }) : ''].join(' ');
  }
  function pick(k) { if (id === k) return; id = k; if (THINGS[id][1] === 'c' && ['h', 'd', 'w'].includes(span)) span = 'm'; if (visible) note(hash()); drawTop(); line(); }

  function listen() {
    if (ac || !visible || document.hidden) return; ac = new AbortController(); const mine = ac; clearTimeout(watch); watch = setTimeout(() => { if (mine === ac && !Object.keys(last).length) toast(t('noQuotes'), { label: t('retry'), run: () => { hush(); listen(); } }); }, 12000);
    call('quotes', {}, { signal: ac.signal, onPart: ({ q, at }) => { for (const k in q) { last[k] = q[k]; last[k].at = at; tellCell(k); } if (q[id]) { tellTop(); if (['h', 'd', 'w'].includes(span) && plot.lines[0]?.x.length && Date.now() - born > 300) plot.push(at / 1000, q[id][0]); } } }).catch(() => {});
  }
  const hush = () => { ac?.abort(); ac = null; clearTimeout(watch); };
  const onHide = () => { if (document.hidden) hush(); else listen(); };

  /** TradingView's own window, for the numbers exchanges don't let anybody else show. */
  function window2() {
    const box = E.tv.querySelector('.tv'); const night = document.documentElement.dataset.lamp === 'night'; const ink = night ? '157,183,255' : '30,63,184'; const sym = (l) => l.map(([s, d]) => ({ s, d: d.length === 2 ? landName(d) : d }));
    const tab = (title, l) => ({ title, originalTitle: title, symbols: sym(l) });
    const conf = { colorTheme: night ? 'dark' : 'light', dateRange: '12M', showChart: true, width: '100%', height: '100%', largeChartUrl: '', isTransparent: true, showSymbolLogo: false, showFloatingTooltip: true, plotLineColorGrowing: `rgba(${ink},1)`, plotLineColorFalling: `rgba(${ink},1)`, gridLineColor: `rgba(${ink},0.08)`, scaleFontColor: night ? 'rgba(169,183,220,1)' : 'rgba(86,98,127,1)', belowLineFillColorGrowing: `rgba(${ink},0.12)`, belowLineFillColorFalling: `rgba(${ink},0.12)`, belowLineFillColorGrowingBottom: `rgba(${ink},0)`, belowLineFillColorFallingBottom: `rgba(${ink},0)`, symbolActiveColor: `rgba(${ink},0.1)`,
      tabs: [tab(t('cont_EU'), [['INDEX:DEU40', 'DAX'], ['FOREXCOM:UKXGBP', 'FTSE 100'], ['EURONEXT:PX1', 'CAC 40'], ['OMXHEX:OMXH25', 'OMX Helsinki 25'], ['OMXSTO:OMXS30', 'OMX Stockholm 30'], ['SIX:SMI', 'SMI'], ['BME:IBC', 'IBEX 35']]), tab(t('cont_AS'), [['SSE:000001', t('ix_sse')], ['SZSE:399001', t('ix_szse')], ['HSI:HSI', t('ix_hsi')], ['INDEX:NKY', t('q_N225')], ['TWSE:TAIEX', t('ix_taiex')], ['BSE:SENSEX', 'SENSEX']]), tab(t('americas'), [['FOREXCOM:SPXUSD', t('q_SPX')], ['FOREXCOM:NSXUSD', t('q_NDX')], ['FOREXCOM:DJI', t('ix_dji')], ['TSX:TSX', 'S&P/TSX'], ['BMFBOVESPA:IBOV', 'Ibovespa']])] };
    box.replaceChildren(h('iframe', { title: t('officialIndices'), loading: 'lazy', sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox', src: `https://www.tradingview-widget.com/embed-widget/market-overview/?locale=${zh() ? 'zh_CN' : 'en'}#${encodeURIComponent(JSON.stringify(conf))}` }));
  }
  async function drawYields() {
    const r = await call('mkOpen', { kind: 'bonds' }).catch(() => null); if (!r) { E.yields.replaceChildren(message(t('loadFailedShort'))); return; } const now = r.list.map((s) => ({ id: s.id, a: s.a + s.v.length - 1, v: s.v[s.v.length - 1] })); const m = Math.max(...now.map((x) => x.a)); const list = now.filter((x) => m - x.a < 4).sort((a, b) => b.v - a.v); const top = list[0].v;
    E.yields.replaceChildren(...list.map((x) => h('a', { href: `#/markets/past?k=bonds&i=${x.id}` }, h('span', null, landName(x.id)), h('i', null, h('i', { style: { width: `${Math.max(0.5, (x.v / top) * 100).toFixed(1)}%` } })), h('b', { class: 'num' }, `${x.v.toFixed(2)}%`)))); E.yields.after(h('p', { class: 'foot-note' }, t('yieldsNote', { d: monthText(m) })));
  }
  const onLamp = new MutationObserver(() => { if (E.tv?.querySelector('iframe')) window2(); for (const k in E.cells) if (E.cells[k].y) spark(E.cells[k].line, E.cells[k].y, { base: E.cells[k].y[0] }); }); onLamp.observe(document.documentElement, { attributes: true, attributeFilter: ['data-lamp'] });
  document.addEventListener('visibilitychange', onHide); build();
  return {
    el, tab: 'markets', get title() { return t('markets'); },
    show(route) { visible = true; const i = route.query?.get('i'); const s = route.query?.get('t'); if (THINGS[i]) id = i; if (['h', 'd', 'w', 'm', 'y', 'all'].includes(s)) span = s; if (THINGS[id][1] === 'c' && ['h', 'd', 'w'].includes(span)) span = 'm'; drawTop(); line(); listen(); },
    hide() { visible = false; hush(); }, dispose() { this.hide(); plot.dispose(); io.disconnect(); onLamp.disconnect(); document.removeEventListener('visibilitychange', onHide); }, relabel() { build(); line(); },
  };
}

// ---- three centuries --------------------------------------------------------------------------------

const EVENTS = [['1720-09', 'southsea'], ['1825-12', 'p1825'], ['1837-05', 'p1837'], ['1857-10', 'p1857'], ['1873-09', 'p1873'], ['1907-10', 'p1907'], ['1914-08', 'ww1'], ['1929-10', 'crash'], ['1973-10', 'oil'], ['1987-10', 'monday'], ['1989-12', 'nikkei'], ['1997-07', 'asia'], ['2000-03', 'dotcom'], ['2008-09', 'lehman'], ['2020-03', 'covid']].map(([d, k]) => ({ x: Number(d.slice(0, 4)) * 12 + Number(d.slice(5)) - 1, k }));
const START = { stocks: ['US', 'GB'], bonds: ['GB', 'US'], money: ['GBP'], goods: ['gold', 'oil'] }; const FLIP = new Set(['GBP', 'EUR', 'AUD', 'NZD']); // quoted the other way round
const monthText = (m) => { const y = Math.floor(m / 12); return zh() ? `${y} 年 ${(m % 12) + 1} 月` : new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m % 12, 1)); };

export function marketsPastPage() {
  const el = h('div', { class: 'page markets past' }); const f = { k: 'stocks', i: START.stocks.slice(), y: 0, r: '' }; const E = {}; const have = {}; let plot = null; let visible = false; let turn = 0; let timer = 0; let ready = false; let view = null;
  const hash = () => `#/markets/past?k=${f.k}&i=${f.i.join(',')}&y=${f.y}${f.r ? `&r=${f.r}` : ''}`;
  const label = (id, kind = f.k) => (kind === 'money' ? cur(id) : kind === 'goods' ? t(`gd_${id}`) : landName(id));
  const series = (id) => have[f.k]?.list.find((s) => s.id === id); const PERIODS = ['', '1870', '1914', '1945', '1990', '2016'];
  function build() {
    plot?.dispose(); plot = new Plot({ cls: 'long', label: t('longChart'), fmt: (v, l, axis) => (f.k === 'bonds' ? `${axis ? tidy(v) : v.toFixed(2)}%` : tidy(v)), when: monthText, on: { pick: turnTo, view: (v) => { view = v; f.r = 'x'; drawPeriods(); } }, xs: (a, b, w) => { const ys = (b - a) / 12; const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => (ys / s) * 46 < w) || 100; const out = []; for (let y = Math.ceil(a / 12 / step) * step; y * 12 <= b; y += step) out.push([y * 12, String(y)]); return out; } });
    E.kinds = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('whatMoved') }); E.picks = h('div', { class: 'chosen' }); E.periods = h('div', { class: 'seg spans', role: 'group', 'aria-label': t('spanName') }); E.unit = h('p', { class: 'foot-note' }); E.stats = h('dl', { class: 'figures' });
    E.year = h('h2', { class: 'year-big num' }); E.event = h('p', { class: 'year-what' }); E.sum = h('p', { class: 'year-sum' }); E.moves = h('div', { class: 'moves' }, waiting(5)); E.doors = h('div'); E.all = h('div', { class: 'minis' }); E.count = h('span', { class: 'sec-count num' });
    E.add = chooser({ name: t('addLine'), any: '', value: () => '', label: () => '', on: (v) => { if (v && !f.i.includes(v)) set({ i: [...f.i, v].slice(-4) }); }, load: async () => (await open(f.k)).list.filter((s) => !f.i.includes(s.id)).map((s) => ({ v: s.id, label: label(s.id), n: Math.floor((s.early?.a ?? s.a) / 12), find: `${label(s.id)} ${s.id}`.toLowerCase() })).sort((a, b) => a.label.localeCompare(b.label, loc())) }); E.add.classList.add('add');
    el.replaceChildren(h('header', { class: 'air-head' }, modes('then'), h('div', { class: 'sec-tools' }, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('longChart')) }))), E.kinds, h('div', { class: 'air-filters' }, E.picks, E.add), h('section', { class: 'recorder', 'aria-label': t('longChart') }, plot.el, h('div', { class: 'rec-foot' }, E.periods, E.unit)), E.stats,
      h('section', { class: 'year', 'aria-label': t('yearAtNeedle') }, h('div', { class: 'year-top' }, E.year, h('div', { class: 'year-text' }, E.sum, E.event), h('div', { class: 'year-tools' }, iconBtn('back', t('yearBefore'), { onclick: () => turnTo((f.y - 1) * 12, true) }), iconBtn('fwd', t('yearAfter'), { onclick: () => turnTo((f.y + 1) * 12, true) }), btn(t('hearThis'), { onclick: hear }, 'play'))), E.moves, E.doors), section(t('everyMarket'), E.all, { note: t('everyMarketNote') }), h('p', { class: 'foot-note' }, t('longNote'), ' ', ...SOURCES.flatMap(([n, u]) => [h('a', { href: u, target: '_blank', rel: 'noopener' }, n), ' '])));
    draw();
  }
  const open = async (k) => (have[k] ||= await call('mkOpen', { kind: k }));
  function draw() {
    E.kinds.replaceChildren(...KINDS.map((k) => h('button', { type: 'button', class: `chip${f.k === k ? ' on' : ''}`, 'aria-pressed': String(f.k === k), onclick: () => { if (f.k !== k) set({ k, i: START[k].slice(), r: '' }); } }, t(`mk_${k}`))));
    E.picks.replaceChildren(...f.i.map((id, n) => h('span', { class: 'pickd' }, h('i', { class: `tone${n}` }), label(id), f.i.length > 1 ? h('button', { type: 'button', 'aria-label': t('removeLine', { name: label(id) }), title: t('remove'), onclick: () => set({ i: f.i.filter((x) => x !== id) }) }, icon('x')) : null))); E.add.hidden = f.i.length >= 4; drawPeriods();
  }
  function drawPeriods() { const first = bounds()[0] / 12; E.periods.replaceChildren(...PERIODS.filter((p) => !p || Number(p) > first + 5).map((p) => h('button', { type: 'button', class: f.r === p ? 'on' : '', 'aria-pressed': String(f.r === p), onclick: () => { view = null; f.r = p; if (visible) note(hash()); drawPeriods(); chart(); } }, p === '' ? t('allYears') : p === '2016' ? t('lastTen') : t('sinceWhen', { y: p })))); }
  function bounds() { const l = f.i.map(series).filter(Boolean); if (!l.length) return [1709 * 12, 2027 * 12]; return [Math.min(...l.map((s) => s.early?.a ?? s.a)), Math.max(...l.map((s) => s.a + (s.v.length - 1) * s.step))]; }

  /** Several lines only compare if they start from the same place: all are 100 at the needle's year. */
  function chart() {
    const list = f.i.map(series).filter(Boolean); if (!list.length) return; const [a, b] = bounds(); const many = list.length > 1 && f.k !== 'bonds'; const log = f.k !== 'bonds'; const lines = [];
    list.forEach((s, n) => {
      const p = points(s); let y = p.v; const flip = f.k === 'money' && (many || FLIP.has(s.id)); if (flip) y = y.map((v) => 1 / v); let raw = null;
      if (many) { raw = y; const at = p.m.findIndex((m, i) => m >= f.y * 12 + 11 && y[i] === y[i]); let k; if (at >= 0 && p.m[at] < f.y * 12 + 24) k = 100 / y[at]; else { const main = lines[0]; const i = y.findIndex((v) => v === v); const j = main ? main.x.findIndex((m) => m >= p.m[i]) : -1; k = (j >= 0 && main.y[j] === main.y[j] ? main.y[j] : 100) / y[i]; } y = y.map((v) => v * k); }
      lines.push({ id: s.id, name: label(s.id), x: p.m, y, raw, tone: n, gap: 25 });
    });
    const from = view ? view[0] : f.r && f.r !== 'x' ? Math.max(a, Number(f.r) * 12) : a; const to = view ? view[1] : b; plot.set({ lines, log, from, to, full: [a, b], marks: f.k === 'bonds' || f.k === 'stocks' ? EVENTS.map((e) => ({ x: e.x, text: t(`ev_${e.k}`) })) : [], zero: f.k === 'bonds' });
    const one = list[0]; E.unit.textContent = many ? t(f.k === 'money' ? 'unitMoneyMany' : 'unitMany', { y: f.y }) : f.k === 'money' ? (FLIP.has(one.id) ? t('unitFlip', { c: label(one.id) }) : t('unitMoney', { c: label(one.id) })) : f.k === 'goods' ? t('unitGoods', { u: one.unit.replace(/^\$\//, '') }) : t(`unit_${f.k === 'bonds' ? 'bonds' : one.unit === 'S&P' ? 'sp' : one.unit}`); plot.point(f.y * 12 + 11, String(f.y));
  }
  async function figures() {
    const id = f.i[0]; const s = f.k === 'stocks' ? await call('mkStats', { kind: f.k, id }).catch(() => null) : null; if (id !== f.i[0]) return; E.stats.hidden = !s; if (!s) return; const it = (k, v, x) => [h('div', null, h('dt', null, k), h('dd', null, h('b', { class: 'num' }, v), h('span', null, x)))];
    E.stats.replaceChildren(...it(t('fg_growth'), s.growth == null ? '–' : percent(s.growth), t('fg_since', { name: label(id), y: Math.floor(s.from / 12) })), ...it(t('fg_worst'), percent(s.worst.fall, 0), `${monthText(s.worst.from)}–${monthText(s.worst.to)}`), ...it(t('fg_back'), s.worst.back ? t('yearsN', { n: Math.round((s.worst.back - s.worst.from) / 12) }) : t('fg_never'), s.worst.back ? monthText(s.worst.back) : t('fg_neverNote')), ...it(t('fg_best'), s.best ? percent(s.best[1], 0) : '–', s.best ? String(s.best[0]) : ''), ...it(t('fg_bad'), s.bad ? percent(s.bad[1], 0) : '–', s.bad ? String(s.bad[0]) : ''));
  }
  function minis() {
    const l = have[f.k].list; E.all.replaceChildren(...l.slice().sort((a, b) => (a.early?.a ?? a.a) - (b.early?.a ?? b.a)).map((s) => { const c = h('canvas', { 'aria-hidden': 'true' }); const p = points(s); const a = Math.floor(p.m[0] / 12); const z = p.v[p.v.length - 1]; const flip = f.k === 'money' && FLIP.has(s.id); const el2 = h('button', { type: 'button', class: `mini-chart${f.i.includes(s.id) ? ' on' : ''}`, 'aria-pressed': String(f.i.includes(s.id)), onclick: () => { set({ i: [s.id], r: '' }); el.querySelector('.recorder').scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); } }, h('b', null, label(s.id)), h('span', { class: 'num' }, `${a}–${Math.floor(p.m[p.m.length - 1] / 12)}`), c, h('span', { class: 'num last' }, f.k === 'bonds' ? `${z.toFixed(2)}%` : tidy(flip ? 1 / z : z))); requestAnimationFrame(() => spark(c, flip ? p.v.map((v) => 1 / v) : p.v, { log: f.k !== 'bonds', width: 1.3, x: p.m, gap: 25 })); return el2; }));
  }

  function turnTo(m, done) { const y = Math.min(new Date().getFullYear(), Math.max(1709, Math.floor(m / 12))); if (y === f.y && !done) return; f.y = y; setYear(y); E.year.textContent = String(y); plot.point(y * 12 + 11, String(y)); clearTimeout(timer); timer = setTimeout(() => { if (visible) note(hash()); if (f.i.length > 1 && f.k !== 'bonds') chart(); year(); }, done ? 0 : 200); }
  async function year() {
    const my = ++turn; const y = f.y; E.year.textContent = String(y); const list = await call('mkYear', { y, kind: f.k }).catch(() => []); if (my !== turn) return; const moved = list.filter((x) => x.d != null); const ev = EVENTS.filter((e) => Math.floor(e.x / 12) === y).map((e) => t(`ev_${e.k}`)).join(zh() ? '，' : ', '); E.event.textContent = ev;
    const up = moved.filter((x) => (f.k === 'money' ? x.d < 0 : x.d > 0)).length; E.sum.textContent = moved.length ? t(`ys_${f.k}`, { n: moved.length, up, down: moved.length - up }) : t('nothingWritten', { y }); const val = (x) => (f.k === 'money' ? 1 / (1 + x.d) - 1 : x.d); const show = moved.map((x) => ({ ...x, d: val(x) })).sort((a, b) => b.d - a.d); const top = Math.max(0.0001, ...show.map((x) => Math.abs(x.d)));
    E.moves.classList.toggle('long-names', f.k === 'money'); E.moves.replaceChildren(...show.map((x) => h('button', { type: 'button', class: `mv ${x.d >= 0 ? 'up' : 'down'}${f.i.includes(x.id) ? ' on' : ''}`, onclick: () => set({ i: f.i.includes(x.id) ? f.i : [x.id, ...f.i.slice(0, 3)] }) }, h('span', null, label(x.id)), h('i', null, h('i', { style: { '--v': (Math.abs(x.d) / top).toFixed(4) } })), h('b', { class: 'num' }, f.k === 'bonds' ? `${x.d > 0 ? '+' : x.d < 0 ? '−' : ''}${Math.abs(x.d).toFixed(2)}` : percent(x.d, Math.abs(x.d) < 0.1 ? 1 : 0)))));
    E.doors.replaceChildren(doors(y >= 1888 ? door(`#/records?y=${y}`, t('yearRecords', { y }), t('doorRecords')) : null, y >= 1920 ? door(`#/radio/past?y=${y}`, t('yearOnAir', { y }), t('doorRadio')) : null));
  }
  async function hear() { player.engine.unlock(); const x = await call('tlOne', { y: f.y }).catch(() => null); if (x) player.playList([x], 0, { from: { title: String(f.y), href: `#/records?y=${f.y}` } }); else toast(f.y < 1888 ? t('beforeRecords') : t('nothingFree', { y: f.y })); }
  async function set(v) { const k = f.k; Object.assign(f, v); if (v.i || v.k) view = null; if (visible) note(hash()); draw(); try { await open(f.k); } catch { E.all.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => set({}) })); return; } f.i = f.i.filter((id) => series(id)); if (!f.i.length) f.i = START[f.k].slice(); draw(); chart(); figures(); minis(); if (k !== f.k || v.i || !ready) year(); ready = true; }
  build();
  return {
    el, tab: 'markets', get title() { return t('longChart'); },
    show(route) { visible = true; const q = route.query; const k = KINDS.includes(q?.get('k')) ? q.get('k') : f.k; const i = q?.get('i') ? q.get('i').split(',').filter((x) => /^[A-Za-z]{2,10}$/.test(x)).slice(0, 4) : k !== f.k ? START[k].slice() : f.i; f.y = asYear(q?.get('y'), 1709); setYear(f.y); const r = q?.get('r') || ''; set({ k, i, r: PERIODS.includes(r) ? r : '' }).then(year); },
    hide() { visible = false; clearTimeout(timer); }, dispose() { this.hide(); plot.dispose(); }, relabel() { build(); set({}).then(year); },
  };
}
const SOURCES = [['OECD', 'https://data-explorer.oecd.org/'], ['Bank of England', 'https://www.bankofengland.co.uk/statistics/research-datasets'], ['Robert Shiller', 'http://www.econ.yale.edu/~shiller/data.htm'], ['Yale ICF', 'https://som.yale.edu/centers/international-center-for-finance/data'], ['Jordà-Schularick-Taylor', 'https://www.macrohistory.net/database/'], ['BIS', 'https://data.bis.org/topics/XRU'], ['World Bank', 'https://www.worldbank.org/en/research/commodity-markets']];
