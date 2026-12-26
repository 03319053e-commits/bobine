// What is being traded right now: one instrument under the recorder, a board with all of them,
// and the day's news beside it. The history is in longrun.js.
import { h, iconBtn, calm } from './dom.js';
import { t } from '../i18n.js';
import { call } from '../client.js';
import { settings, saveSettings } from '../store.js';
import { THINGS, GROUPS } from '../core/quotes.js';
import { sma, macd, boll, rsi } from '../core/ta.js';
import { section, message, waiting, sharePage, toast } from './parts.js';
import { note } from './router.js';
import { landName } from './world.js';
import { Chart, spark, nearest } from './chart.js';
import { percent } from './records.js';
import { twins } from './when.js';
import { todayBrief } from './brief.js';
import { zh, loc, num, short, signed, nameOf, subOf, clockOf, dayOf, monthText, timeTicks, switches, layers, choice, csv } from './figures.js';

export const marketModes = (on) => twins(t('markets'), [['now', '#/markets', t('tab_now')], ['then', '#/markets/past', t('tab_past')], ['funds', '#/markets/funds', [t('tab_funds').split(' ')[0], h('span', { class: 'fn-word' }, ` ${t('tab_funds').split(' ').slice(1).join(' ')}`)]]], on);
const DAY = 86400; const VIEWS = ['h', 'd', 'w', 'm', 'y', 'all']; const USUAL = ['ma', 'vol', 'macd'];

/** The small lines of the last ten minutes, so that a reload doesn't ask for fifty of them again. */
const kept = (() => { let m = {}; try { m = JSON.parse(sessionStorage.getItem('bobine.lines')) || {}; } catch { /* blocked */ } return { get: (k) => (m[k] && Date.now() - m[k][0] < 600e3 ? m[k][1] : null), set(k, v) { m[k] = [Date.now(), v]; try { sessionStorage.setItem('bobine.lines', JSON.stringify(m)); } catch { /* full or blocked */ } } }; })();

export function marketsPage() {
  const el = h('div', { class: 'page markets' }); const E = {}; let id = 'EURUSD'; let span = 'd'; let visible = false; let ac = null; let chart = null; let side = null; let turn = 0; const last = {}; let io = null; let watch = 0; let again = 0; let S = null; // S: the candles on show
  const hash = () => `#/markets?i=${id}&t=${span}`; const digits = () => THINGS[id][3]; const slow = (k) => THINGS[k][1] === 'c';
  const when = (x) => { if (!S?.t.length) return ''; const at = S.t[nearest(S.x, x)]; return S.step >= DAY ? dayOf(at, true) : `${dayOf(at)} ${clockOf(at)}`; };

  function build() {
    chart?.dispose(); io?.disconnect(); side?.dispose();
    chart = new Chart({ cls: 'live', label: t('recorder'), when, xs: timeTicks, tall: 0.44, on: { hover: (x) => side?.near(x == null ? null : x - (S?.step || 0) / 2) } });
    E.name = h('h1', { class: 'here-name' }); E.sub = h('span'); E.price = h('b', { class: 'price num' }); E.move = h('span', { class: 'move num' }); E.when = h('span', { class: 'dim num' }); E.src = h('p', { class: 'foot-note' });
    E.spans = h('div', { class: 'ch-row' }); E.sw = h('div', { class: 'sws', role: 'group', 'aria-label': t('layers') }); E.board = h('div', { class: 'board' }); E.cells = {}; side = todayBrief({ price: (k) => last[k], point: (x) => { if (x == null || !S) chart.leave(); else chart.hover(chart.px(x), null); }, pins: (list) => { if (chart.m) { chart.m.pins = list; chart.paint(); } } });
    io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); e.target.draw?.(); } }, { rootMargin: '200px' });
    for (const g of GROUPS) {
      const list = Object.keys(THINGS).filter((k) => THINGS[k][0] === g); const grid = h('div', { class: 'quotes' }, list.map((k) => {
        const c = { price: h('b', { class: 'num' }, '–'), move: h('span', { class: 'move num' }), line: h('canvas', { class: 'q-line', 'aria-hidden': 'true' }) }; E.cells[k] = c;
        c.el = h('button', { type: 'button', class: 'quote', 'aria-pressed': 'false', onclick: () => { pick(k); E.top.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); } }, h('span', { class: 'q-name' }, h('b', null, nameOf(k)), h('span', null, subOf(k))), c.line, h('span', { class: 'q-num' }, c.price, c.move));
        c.el.draw = async () => { let v = kept.get(k); if (!v) { const r = await call('candles', { id: k, span: slow(k) ? 'm' : 'd', small: true }).catch(() => null); if (r?.c.length > 1) kept.set(k, v = Array.from(r.c, (x) => Number(x.toPrecision(6)))); } if (v) { c.y = v; spark(c.line, v, { base: v[0] }); } }; io.observe(c.el); return c.el;
      })); E.board.append(section(t(`qg_${g}`), grid, { note: t(`qg_${g}_s`) }));
    }
    E.tv = section(t('officialIndices'), h('div', { class: 'tv' }), { note: t('officialIndicesNote') }); E.tv.draw = window2; io.observe(E.tv); E.yields = h('div', { class: 'yields' }, waiting(6)); const y = section(t('tenYears'), E.yields, { tools: h('a', { class: 'btn-quiet', href: '#/markets/past?k=bonds' }, h('span', null, t('sinceWhen', { y: 1753 }))) }); y.draw = drawYields; io.observe(y);
    E.top = h('section', { class: 'recorder', 'aria-label': t('recorder') }, h('div', { class: 'rec-top' }, h('div', { class: 'here-text' }, E.name, h('p', { class: 'here-sub' }, E.sub, E.when)), h('div', { class: 'rec-num' }, E.price, E.move)), chart.el, h('div', { class: 'rec-foot' }, E.spans, E.sw, E.src));
    el.replaceChildren(h('header', { class: 'air-head' }, marketModes('now'), h('div', { class: 'sec-tools' }, iconBtn('save', t('saveCsv'), { onclick: save }), iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), nameOf(id)) }))), h('div', { class: 'desk' }, E.top, side.el), E.board, E.tv, y, h('p', { class: 'foot-note' }, t('notAdvice'))); drawTop(); for (const k in last) tellCell(k);
  }
  function drawTop() {
    E.name.textContent = nameOf(id); E.sub.textContent = subOf(id); for (const k in E.cells) { E.cells[k].el.setAttribute('aria-pressed', String(k === id)); E.cells[k].el.classList.toggle('on', k === id); }
    const views = VIEWS.filter((s) => !slow(id) || !['h', 'd', 'w'].includes(s)); E.spans.replaceChildren(choice(t('spanName'), views.map((s) => [s, t(`span_${s}`)]), span, (s) => { span = s; if (visible) note(hash()); drawTop(); line(); })); drawSwitches(); tellTop();
  }
  function drawSwitches() {
    const whole = !S || !S.daily; E.sw.replaceChildren(...(whole ? [h('button', { type: 'button', class: `sw${settings.candles !== false ? ' on' : ''}`, 'aria-pressed': String(settings.candles !== false), onclick: () => { saveSettings({ candles: settings.candles === false }); drawSwitches(); draw(); } }, h('i', { 'aria-hidden': 'true' }), t('la_candles'))] : []), ...switches('now', USUAL, [['ma', t('la_ma'), t('la_ma_s')], ['bb', t('la_bb'), t('la_bb_s')], ...(whole ? [['vol', t('la_vol'), t('la_vol_s')]] : []), ['macd', 'MACD', t('la_macd_s')], ['rsi', 'RSI', t('la_rsi_s')]], draw));
  }
  const still = (q) => Math.abs(q[1]) < 0.005; const way = (q) => (!q || q[1] == null || still(q) ? '' : q[1] > 0 ? ' up' : ' down'); const moveText = (q) => (q?.[2] != null ? signed(q[2], 3) : q?.[1] == null ? '' : still(q) ? '0.00%' : percent(q[1] / 100, 2));
  function tellTop() { const q = last[id]; E.price.textContent = q ? num(q[0], digits()) : '–'; E.move.textContent = moveText(q); E.move.className = `move num${way(q)}`; if (q) E.when.textContent = new Date(q.at).toLocaleTimeString(loc(), { hour12: false }); }
  function tellCell(k) { const c = E.cells[k]; const q = last[k]; if (!c || !q) return; const s = num(q[0], THINGS[k][3]); if (c.price.textContent !== s) { if (c.price.textContent !== '–' && !calm() && !document.hidden) { c.price.getAnimations().forEach((a) => a.cancel()); c.price.animate([{ color: 'var(--cobalt-2)' }, { color: 'var(--ink)' }], { duration: 700 }); } c.price.textContent = s; } c.move.textContent = moveText(q); c.move.className = `move num${way(q)}`; }

  // ---- the chart -------------------------------------------------------------------------------

  /** The panes for what is in S, with the indicators worked out anew. */
  function panes() {
    const on = layers('now', USUAL); const { x, o, h: hi, l, c, v, step } = S; const d = digits(); const yields = THINGS[id][0] === 'bond' && id !== 'TLT'; const at = (u) => nearest(x, u); const f = (a, i, n = d) => num(a[i], n); const candle = !S.daily && settings.candles !== false; const marks = []; const says = [];
    if (on.has('bb')) { const b = boll(c); marks.push({ k: 'band', x, lo: b.lo, hi: b.hi }); says.push((i) => [3, t('la_bb'), `${f(b.lo, i)}–${f(b.hi, i)}`]); }
    marks.push(candle ? { k: 'candles', x, o, h: hi, l, c, wide: step, tail: true } : { k: 'line', id, name: '', x, y: c, ink: 0, w: 2, fill: true, tail: true, gap: step * 40 });
    if (on.has('ma')) for (const [n, ink] of [[20, 2], [60, 3]]) { const m = sma(c, n); marks.push({ k: 'line', x, y: m, ink, w: 1.4 }); says.push((i) => [ink, `MA${n}`, f(m, i)]); }
    const list = [{ key: 'price', much: 350 + says.length * 96, fmt: (q) => num(q, d), marks, read: (u) => { const i = at(u); const day = !i ? '' : yields ? signed(c[i] - c[i - 1], 3) : percent(c[i] / c[i - 1] - 1, 2); return [[S.daily || !candle ? 0 : null, t('o_c'), f(c, i)], [null, '', day], ...(S.daily ? [] : [[null, t('o_o'), f(o, i)], [null, t('o_h'), f(hi, i)], [null, t('o_l'), f(l, i)]]), ...says.map((s) => s(i))]; } }];
    if (on.has('vol') && v) list.push({ key: 'vol', name: t('la_vol'), size: 74, zero: true, fmt: (q) => (q ? short(q) : ''), marks: [{ k: 'bars', x, y: v, wide: step, ink: (i) => (c[i] >= o[i] ? 0 : 3) }], read: (u) => [[null, '', `${short(v[at(u)])}${S.unit ? ` ${S.unit}` : ''}`]] });
    if (on.has('macd')) { const m = macd(c); const n = Math.min(d + 1, 5); list.push({ key: 'macd', name: 'MACD', size: 92, even: true, fmt: (q) => num(q, n), guides: [0], marks: [{ k: 'bars', x, y: m.hist, wide: step, ink: (i) => (m.hist[i] >= 0 ? 0 : 3), alpha: 0.55 }, { k: 'line', x, y: m.dif, ink: 0, w: 1.6 }, { k: 'line', x, y: m.dea, ink: 1, w: 1.2 }], read: (u) => { const i = at(u); return [[0, t('m_dif'), signed(m.dif[i], n)], [1, t('m_dea'), signed(m.dea[i], n)], [null, t('m_hist'), signed(m.hist[i], n)]]; } }); }
    if (on.has('rsi')) { const r = rsi(c); list.push({ key: 'rsi', name: 'RSI', size: 80, box: [8, 92], guides: [30, 50, 70], fmt: (q) => num(q, 0), marks: [{ k: 'line', x, y: r, ink: 0, w: 1.6 }], read: (u) => [[0, '', num(r[at(u)], 1)]] }); }
    return list;
  }
  /** Closing times: the candle that is still open ends now on a line, and where it will end among candles. */
  function clocks() { const n = S.t.length; const open = !S.daily && settings.candles !== false; S.x = S.t.map((s) => s + (S.daily ? 0 : S.step)); if (!S.daily && !open) S.x[n - 1] = Math.min(S.x[n - 1], Math.max(S.now, S.t[n - 1] + 1)); return S.x[n - 1]; }
  const edges = () => { const end = clocks(); const from = Math.max(S.from, S.t[0]); return [from, end + (end - from) * 0.012]; };
  function draw() {
    if (!S || S.c.length < 2) return; const [from, to] = edges(); chart.least = S.step * 12;
    chart.set({ key: `${id}${span}`, from, to, full: [Math.min(from, S.t[0]), to], snap: (u) => S.x[nearest(S.x, u)], next: (u, d) => S.x[Math.max(0, Math.min(S.x.length - 1, nearest(S.x, u) + d))], panes: panes(), pins: side.marks() }); chart.moved = false;
  }
  async function line(quiet = false) {
    const my = ++turn; clearTimeout(again); if (!quiet) chart.el.classList.add('loading'); const slow = quiet ? 0 : setTimeout(() => { if (my === turn) E.src.textContent = t('slowLine'); }, 7000); const r = await call('candles', { id, span }).catch(() => null); clearTimeout(slow); if (my !== turn) return; chart.el.classList.remove('loading'); again = setTimeout(() => { if (visible && !document.hidden) line(true); }, 90000);
    if (!r || r.c.length < 2) { if (!quiet) { S = null; E.src.textContent = t('noLine'); chart.el.classList.add('empty'); } return; } chart.el.classList.remove('empty');
    S = { ...r, now: Date.now() / 1000 }; for (const k of ['t', 'o', 'h', 'l', 'c', 'v']) if (S[k]) S[k] = Array.from(S[k]); if (last[id]) tick(last[id][0], last[id].at / 1000);
    if (quiet) { const [a, b] = edges(); chart.swap(panes(), a, b); } else { drawSwitches(); draw(); }
    E.src.textContent = [t(`qs_${THINGS[id][1]}`), r.unit != null ? t(`qv_${THINGS[id][1]}`) : '', r.start ? t('sinceStart', { d: dayOf(r.start, true) }) : ''].filter(Boolean).join(zh() ? '' : ' ');
  }
  /** One more price goes into the last candle, or opens a new one. */
  function tick(p, at) { const n = S.t.length - 1; S.now = at; if (S.daily) return; if (at >= S.t[n] + S.step) { const open = Math.floor(at / S.step) * S.step; S.t.push(open); S.o.push(p); S.h.push(p); S.l.push(p); S.c.push(p); S.v.push(0); if (S.from > S.t[0]) S.from += open - S.t[n]; } else { S.c[n] = p; if (p > S.h[n]) S.h[n] = p; if (p < S.l[n]) S.l[n] = p; } }
  function pick(k) { if (id === k) return; id = k; if (slow(id) && ['h', 'd', 'w'].includes(span)) span = 'm'; if (visible) note(hash()); drawTop(); line(); side.about(id); }
  function save() { if (!S) return; const on = panes(); const cols = S.daily ? [['close', S.c]] : [['open', S.o], ['high', S.h], ['low', S.l], ['close', S.c], ['volume', S.v]]; for (const p of on) for (const k of p.marks) if (k.k === 'line' && !k.id) cols.push([`${p.key}${k.ink}`, k.y]); csv(`${id}-${span}.csv`, ['time', ...cols.map((c) => c[0])], S.t.map((s, i) => [new Date(s * 1000).toISOString(), ...cols.map((c) => c[1][i])])); }

  // ---- prices as they come ---------------------------------------------------------------------

  let due = 0;
  function listen() {
    if (ac || !visible || document.hidden) return; ac = new AbortController(); const mine = ac; clearTimeout(watch); watch = setTimeout(() => { if (mine === ac && !Object.keys(last).length) toast(t('noQuotes'), { label: t('retry'), run: () => { hush(); listen(); } }); }, 12000);
    call('quotes', {}, { signal: ac.signal, onPart: ({ q, at }) => { for (const k in q) { last[k] = q[k]; last[k].at = at; tellCell(k); } side.moved(); if (!q[id]) return; tellTop(); if (!S || S.daily) return; tick(q[id][0], at / 1000); if (at - due < 450) return; due = at; const [a, b] = edges(); chart.swap(panes(), a, b); } }).catch(() => {});
  }
  const hush = () => { ac?.abort(); ac = null; clearTimeout(watch); clearTimeout(again); };
  const onHide = () => { if (document.hidden) hush(); else { listen(); if (visible && S) line(true); } };

  /** TradingView's own window, for the numbers exchanges don't let anybody else show. */
  function window2() {
    const box = E.tv.querySelector('.tv'); const css = getComputedStyle(document.documentElement); const night = document.documentElement.dataset.lamp === 'night'; const rgb = (k) => { const m = /^#(..)(..)(..)$/.exec(css.getPropertyValue(k).trim()); return m ? m.slice(1).map((x) => parseInt(x, 16)).join(',') : '120,120,120'; }; const ink = rgb('--tone0'); const text = rgb('--slate'); const sym = (l) => l.map(([s, d]) => ({ s, d: d.length === 2 ? landName(d) : d }));
    const tab = (title, l) => ({ title, originalTitle: title, symbols: sym(l) });
    const conf = { colorTheme: night ? 'dark' : 'light', dateRange: '12M', showChart: true, width: '100%', height: '100%', largeChartUrl: '', isTransparent: true, showSymbolLogo: false, showFloatingTooltip: true, plotLineColorGrowing: `rgba(${ink},1)`, plotLineColorFalling: `rgba(${ink},1)`, gridLineColor: `rgba(${ink},0.08)`, scaleFontColor: `rgba(${text},1)`, belowLineFillColorGrowing: `rgba(${ink},0.12)`, belowLineFillColorFalling: `rgba(${ink},0.12)`, belowLineFillColorGrowingBottom: `rgba(${ink},0)`, belowLineFillColorFallingBottom: `rgba(${ink},0)`, symbolActiveColor: `rgba(${ink},0.1)`,
      tabs: [tab(t('cont_EU'), [['INDEX:DEU40', 'DAX'], ['FOREXCOM:UKXGBP', 'FTSE 100'], ['EURONEXT:PX1', 'CAC 40'], ['OMXHEX:OMXH25', 'OMX Helsinki 25'], ['OMXSTO:OMXS30', 'OMX Stockholm 30'], ['SIX:SMI', 'SMI'], ['BME:IBC', 'IBEX 35']]), tab(t('cont_AS'), [['SSE:000001', t('ix_sse')], ['SZSE:399001', t('ix_szse')], ['HSI:HSI', t('ix_hsi')], ['INDEX:NKY', t('q_N225')], ['TWSE:TAIEX', t('ix_taiex')], ['BSE:SENSEX', 'SENSEX']]), tab(t('americas'), [['FOREXCOM:SPXUSD', t('q_SPX')], ['FOREXCOM:NSXUSD', t('q_NDX')], ['FOREXCOM:DJI', t('ix_dji')], ['TSX:TSX', 'S&P/TSX'], ['BMFBOVESPA:IBOV', 'Ibovespa']])] };
    box.replaceChildren(h('iframe', { title: t('officialIndices'), loading: 'lazy', sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox', src: `https://www.tradingview-widget.com/embed-widget/market-overview/?locale=${zh() ? 'zh_CN' : 'en'}#${encodeURIComponent(JSON.stringify(conf))}` }));
  }
  async function drawYields() {
    const r = await call('mkOpen', { kind: 'bonds' }).catch(() => null); if (!r) { E.yields.replaceChildren(message(t('loadFailedShort'))); return; } const now = r.list.map((s) => ({ id: s.id, a: s.a + s.v.length - 1, v: s.v[s.v.length - 1] })); const m = Math.max(...now.map((x) => x.a)); const list = now.filter((x) => m - x.a < 4).sort((a, b) => b.v - a.v); const top = list[0].v;
    E.yields.replaceChildren(...list.map((x) => h('a', { href: `#/markets/past?k=bonds&i=${x.id}` }, h('span', null, landName(x.id)), h('i', null, h('i', { style: { width: `${Math.max(0.5, (x.v / top) * 100).toFixed(1)}%` } })), h('b', { class: 'num' }, `${x.v.toFixed(2)}%`)))); E.yields.after(h('p', { class: 'foot-note' }, t('yieldsNote', { d: monthText(m) })));
  }
  const onInk = () => { if (E.tv?.querySelector('iframe')) window2(); for (const k in E.cells) if (E.cells[k].y) spark(E.cells[k].line, E.cells[k].y, { base: E.cells[k].y[0] }); }; addEventListener('inkchange', onInk);
  document.addEventListener('visibilitychange', onHide); build();
  return {
    el, tab: 'markets', wide: true, get title() { return t('markets'); },
    show(route) { visible = true; const i = route.query?.get('i'); const s = route.query?.get('t'); if (THINGS[i]) id = i; if (VIEWS.includes(s)) span = s; if (slow(id) && ['h', 'd', 'w'].includes(span)) span = 'm'; drawTop(); line(); listen(); side.show(id); },
    hide() { visible = false; hush(); side.hide(); }, dispose() { this.hide(); chart.dispose(); side.dispose(); io.disconnect(); removeEventListener('inkchange', onInk); document.removeEventListener('visibilitychange', onHide); }, relabel() { build(); if (visible) { line(); side.show(id); } },
  };
}
