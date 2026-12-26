// One fund: its line beside its benchmark's on one scale, as far back as there are prices; what
// each year brought, what a monthly sum would have come to, what it holds and what it costs.
import { h, put, again, iconBtn, icon } from './dom.js';
import { t } from '../i18n.js';
import { call } from '../client.js';
import { SPANS, splice, valueAt, rolling, deepest, saving, pageOf } from '../core/funds.js';
import { drawdown } from '../core/ta.js';
import { section, message, waiting, sharePage } from './parts.js';
import { note, named } from './router.js';
import { chooser } from './radio.js';
import { landName } from './world.js';
import { Chart, nearest } from './chart.js';
import { events, dayText } from './brief.js';
import { marketModes } from './markets.js';
import { pc, way, euro, shortName, sortOf, lamps } from './funds.js';
import { zh, num, cur, short, tidy, monthText, timeTicks, switches, layers, choice, csv } from './figures.js';

const YEAR = 365.25 * 86400; const RANGES = ['1y', '3y', '5y', '10y', 'all']; const USUAL = ['fall', 'ahead']; const THERE = (v) => typeof v === 'number' && v === v; const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
/** The mean of each point and the two either side of it. */
const steady = (y) => y.map((_, i) => { const l = y.slice(Math.max(0, i - 2), i + 3).filter(THERE); return l.length ? l.reduce((a, v) => a + v, 0) / l.length : NaN; });
const dayOf = (s) => Number(new Date(s * 1000).toISOString().slice(0, 10).replace(/-/g, '')); const dateOf = (s) => dayText(dayOf(s), true); const monthOf = (s) => { const d = new Date(s * 1000); return monthText(d.getUTCFullYear() * 12 + d.getUTCMonth()); };
/** The words the service uses for industries and kinds of paper → ours. */
const WORDS = [[/^information tech/i, 'gs_it'], [/^financ/i, 'gs_fin'], [/^industr/i, 'gs_ind'], [/^health/i, 'gs_health'], [/discretionary/i, 'gs_disc'], [/staples/i, 'gs_stap'], [/^communic|^telecom/i, 'gs_comm'], [/^materials/i, 'gs_mat'], [/^energy/i, 'gs_en'], [/^utilit/i, 'gs_util'], [/^real est/i, 'gs_re'], [/^gover/i, 'gs_gov'], [/^equit|^share/i, 'gs_eq'], [/^bond/i, 'gs_bond'], [/^cash/i, 'gs_cash'], [/^alternat/i, 'fn_al'], [/^fund/i, 'gs_fund'], [/deriv|future|option|swap/i, 'gs_deriv'], [/money/i, 'gs_mm'], [/^< ?1/, 'ag_0'], [/^1-3/, 'ag_1'], [/^3-5/, 'ag_3'], [/^5-7/, 'ag_5'], [/^> ?7/, 'ag_7']];
const navOf = (v) => euro(v, v < 10 ? 4 : 2); const word = (s) => { const w = WORDS.find(([r]) => r.test(s)); return w ? t(w[1]) : s || t('fd_rest'); }; const ages = (s) => (/^</.test(s) ? 0 : /^>/.test(s) ? 99 : Number.parseInt(s, 10)); const PARTS = { Europe: 'eu', Global: 'world', 'Emerging Markets': 'em', 'North America': 'us', Nordic: 'nordic', Asia: 'asia' }; const land = (c) => (!c ? t('fd_rest') : c[0] !== '@' ? landName(c) : PARTS[c.slice(1)] ? t(`fa_${PARTS[c.slice(1)]}`) : c.slice(1));

export function fundPage(route) {
  const id = ISIN.test(route.args[1]) ? route.args[1] : ''; const el = h('div', { class: 'page markets fund' }); const f = { w: [], t: 'all', sum: 100, from: 0 }; const E = {}; const files = {}; let all = null; let one = null; let me = null; let visible = false; let chart = null; let bars = null; let tape = null; let lines = []; let base = 0; let EV = []; let my = 0; let whole = false;
  const hash = () => { const q = [f.t !== 'all' ? `t=${f.t}` : '', f.w.length ? `w=${f.w.join(',')}` : ''].filter(Boolean).join('&'); return `#/markets/funds/${id}${q ? `?${q}` : ''}`; }; const inList = (k) => all?.list.find((x) => x.classes.some((c) => c.id === k)); const nameOf = (k) => shortName(inList(k)?.name || files[k]?.name || k); const title = () => inList(id)?.name || one?.name || t('tab_funds');

  // ---- reading -------------------------------------------------------------------------------------------------

  /** The whole life of a fund first, coarse; then the stretch somebody looks at, finer. */
  async function need(k, span) {
    const x = (files[k] ||= { raw: {} }); const get = async (s) => { if (!x.raw[s]) x.raw[s] = await call('fnOne', { id: k, span: s }); return x.raw[s]; }; const whole = await get('all'); if (span !== 'all' && whole.line.x.length) await get(span).catch(() => {});
    const order = ['all', '10y', '5y', '3y', '1y'].filter((s) => x.raw[s]); x.line = order.reduce((l, s) => splice(l, x.raw[s].line), null) || { x: [], y: [] }; x.bline = order.reduce((l, s) => splice(l, x.raw[s].bline), null) || { x: [], y: [] }; x.one = whole; return x;
  }
  async function load() {
    const turn = ++my; chart?.el.classList.add('loading'); const first = !one;
    try { const [x] = await Promise.all([need(id, f.t), ...f.w.map((k) => need(k, f.t).catch(() => { f.w = f.w.filter((q) => q !== k); }))]); if (turn !== my) return; one = x.one; me = x; } catch { if (turn !== my) return; if (!one) { put(E.body, message(t(id ? 'fd_lost' : 'fd_unknown'), id ? { label: t('retry'), run: () => { build(); load(); } } : null)); return; } }
    if (first) body(); chart.el.classList.remove('loading'); draw(); plot(!first && !!chart.view);
  }

  // ---- what stands where -----------------------------------------------------------------------------------------

  function build() {
    E.name = h('h1', { class: 'here-name' }); E.sub = h('p', { class: 'here-sub fn-sub' }); E.price = h('b', { class: 'price num' }); E.move = h('span', { class: 'move num' }); E.when = h('span', { class: 'dim num' }); E.body = h('div', { class: 'fd-body' }, h('p', { class: 'fn-wait' }, t('fd_loading')), waiting(7));
    el.replaceChildren(h('header', { class: 'air-head' }, marketModes('funds'), h('div', { class: 'sec-tools' }, iconBtn('save', t('saveCsv'), { onclick: save }), iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), title()) }))), h('a', { class: 'btn-quiet fd-back', href: '#/markets/funds' }, icon('back'), h('span', null, t('fd_all'))), h('div', { class: 'fd-head' }, h('div', { class: 'here-text' }, E.name, E.sub), h('div', { class: 'fd-price' }, h('div', { class: 'rec-num' }, E.price, E.move), E.when)), E.body, h('div', { class: 'foot-note fn-notes' }, h('p', null, t('fn_note')), h('p', null, t('fn_own'), zh() ? '' : ' ', t('fn_advice')))); if (one) { body(); draw(); plot(); } else tell();
  }
  function tell() {
    const x = inList(id); const c = x?.classes.find((q) => q.id === id); E.name.textContent = x || one ? title() : id; named(el); put(E.sub, ...(x ? sortOf(x).map((s) => h('span', null, s)) : []), c?.letter ? h('span', null, t('fd_class', { l: c.letter })) : null, c ? h('span', { title: t(c.dist ? 'fd_distS' : 'fd_accS') }, t(c.dist ? 'fd_dist' : 'fd_acc')) : null, h('span', { class: 'num' }, id)); const nav = one?.nav ?? (x?.id === id ? x.nav : null); const d1 = one ? one.is.d1 : x?.id === id ? x.d1 : null; E.price.textContent = nav == null ? '' : navOf(nav); E.move.textContent = THERE(d1) ? pc(d1) : ''; E.move.className = `move num${way(d1)}`; E.when.textContent = one?.date ? t('fd_priced', { d: dayText(one.date, true) }) : '';
  }
  function body() {
    chart?.dispose(); bars?.dispose(); tape?.dispose(); tell(); whole = !!all; const drawn = me.line.x.length > 1;
    chart = new Chart({ cls: 'long fd-chart', label: t('fd_line'), when: dateOf, xs: timeTicks, tall: 0.46, on: { hover: near } }); chart.least = 25 * 86400; E.picks = h('div', { class: 'chosen' }); E.spans = h('div', { class: 'ch-row' }); E.sw = h('div', { class: 'sws', role: 'group', 'aria-label': t('layers') }); E.unit = h('p', { class: 'foot-note' }); E.event = h('p', { class: 'fd-event' });
    E.add = chooser({ name: t('addLine'), any: '', value: () => '', label: () => '', on: (v) => { if (v && !f.w.includes(v)) { f.w = [...f.w, v].slice(-3); if (visible) note(hash()); load(); } }, load: async () => { all ||= await call('fnList'); return all.list.filter((x) => x.id !== id && !f.w.includes(x.id)).map((x) => ({ v: x.id, label: shortName(x.name), n: null, find: `${x.name} ${x.id} ${sortOf(x).join(' ')}`.toLowerCase() })).sort((a, b) => a.label.localeCompare(b.label)); } }); E.add.classList.add('add');
    put(E.body, h('div', { class: 'desk fd-desk' }, h('section', { class: 'recorder', 'aria-label': t('fd_line') }, h('div', { class: 'rec-legend' }, E.picks, E.add), chart.el, E.event, h('div', { class: 'rec-foot' }, E.spans, E.sw, E.unit)), facts()), over(), one.years.length ? years() : null, drawn && monthly() ? look() : null, held(), classes(), papers());
  }

  // ---- the chart -------------------------------------------------------------------------------------------------

  function draw() {
    const many = f.w.length > 0; again(E.picks, h('span', { class: 'pickd first' }, h('span', { class: 'pick-name' }, h('i', { class: 'ink0' }), nameOf(id))), ...f.w.map((k, n) => h('span', { class: 'pickd' }, h('a', { class: 'pick-name', href: `#/markets/funds/${k}` }, h('i', { class: `ink${n + 1}` }), nameOf(k)), h('button', { type: 'button', class: 'pick-off', 'aria-label': t('removeLine', { name: nameOf(k) }), title: t('remove'), onclick: () => { f.w = f.w.filter((x) => x !== k); if (visible) note(hash()); draw(); plot(); } }, icon('x')))), !many && one.bench ? h('span', { class: 'pickd', title: one.bench }, h('span', { class: 'pick-name' }, h('i', { class: 'ink3' }), h('span', { class: 'fd-bench' }, one.bench))) : null); E.add.hidden = f.w.length > 2;
    const life = me.line.x.length ? (me.line.x[me.line.x.length - 1] - me.line.x[0]) / YEAR : 0; const some = RANGES.filter((r) => r === 'all' || SPANS[r][1] < life - 0.05); E.spans.hidden = some.length < 2; again(E.spans, some.length > 1 ? choice(t('spanName'), some.map((r) => [r, t(`fr_${r}`)]), some.includes(f.t) ? f.t : 'all', (r) => { f.t = r; if (visible) note(hash()); draw(); load(); }) : null);
    const b = me.bline.x.length > 1; put(E.sw, ...switches('fund', USUAL, [['fall', t('fl_fall'), t('fl_fallS')], ...(b ? [['ahead', t('fl_ahead'), t('fl_aheadS')]] : []), ...(life > 1.3 ? [['roll', t('fl_roll'), t('fl_rollS')]] : []), ...(one.quarters.length > 2 ? [['quarter', t('fl_quarter'), t('fl_quarterS')]] : [])], () => plot(true)));
  }
  /** Every line is 100 on the same day, the first of the stretch that was asked for. Moving about leaves that alone. */
  function plot(keep) {
    if (!me?.line.x.length) { chart.el.classList.add('empty'); E.unit.textContent = t('noLine'); return; } const main = me.line; const end = main.x[main.x.length - 1]; const want = f.t === 'all' ? main.x[0] : end - SPANS[f.t][1] * YEAR; const others = f.w.map((k) => files[k]).filter((x) => x?.line?.x.length > 1);
    lines = [{ id, name: nameOf(id), ...main, ink: 0 }, ...f.w.map((k, n) => ({ id: k, name: nameOf(k), ...(files[k]?.line || { x: [], y: [] }), ink: n + 1 })).filter((l) => l.x.length > 1), ...(!others.length && me.bline.x.length > 1 ? [{ id: 'bench', name: t('fd_bench'), ...me.bline, ink: 3 }] : [])];
    base = Math.max(want, ...lines.map((l) => l.x[0])); base = main.x[nearest(main.x, base)]; for (const l of lines) l.by = 100 / (THERE(valueAt(l, base)) && valueAt(l, base) > 0 ? valueAt(l, base) : l.y[0]); const from = base; const to = end + (end - from) * 0.012; const full = [Math.min(...lines.map((l) => l.x[0])), to]; const stay = keep && chart.view && chart.moved;
    chart.set({ key: `f${lines.length > 2}`, from, to, full, snap: (u) => main.x[nearest(main.x, u)], next: (u, d) => main.x[Math.max(0, Math.min(main.x.length - 1, nearest(main.x, u) + d))], panes: panes(), pins: pins(), base: { x: base, v: 100 } }); if (stay) chart.look(...(chart.goal || chart.view), false); else chart.moved = false;
    const step = (end - from) / Math.max(1, main.x.length - nearest(main.x, from)); put(E.unit, lines.length > 2 || others.length ? t('fd_unitMany', { d: dateOf(base) }) : t('fd_unit', { d: dateOf(base) }), !others.length && one.bench ? `${zh() ? '' : ' '}${one.bench.length < 60 ? t('fd_against', { b: one.bench }) : t('fd_againstLong')}` : '', step > 3.6 * 86400 ? `${zh() ? '' : ' '}${t('fd_coarse', { n: Math.round(step / 86400) })}` : ''); near(null);
  }
  function panes() {
    const on = layers('fund', USUAL); const main = lines[0]; const b = me.bline.x.length > 1 ? me.bline : null; const at = (l, x) => { const v = valueAt(l, x); return THERE(v) ? v : l.x.length && Math.abs(l.x[nearest(l.x, x)] - x) < 6 * 86400 ? l.y[nearest(l.x, x)] : NaN; }; const lastOf = main.y[main.y.length - 1]; const keeps = inList(id)?.classes.find((c) => c.id === id)?.dist === false; // only then the price and the line are the same thing
    const list = [{ key: 'price', log: true, much: 150 + lines.length * 165, fmt: (v) => tidy(v), marks: lines.map((l) => ({ k: 'line', id: l.id, name: l.name, x: l.x, y: l.y, by: l.by, ink: l.ink, w: l.ink ? 1.6 : 2.2, over: !l.ink && lines.length > 1, fill: lines.length === 1 })), read: (u) => { const x = main.x[nearest(main.x, u)]; return [[null, '', dateOf(x)], ...lines.map((l) => { const v = at(l, x) * l.by; return [l.ink, l.ink ? l.name : lines.length > 2 ? l.name : t('fd_fund'), THERE(v) ? `${num(v, 1)}${zh() ? '（' : ' ('}${pc(v / 100 - 1, 1)}${zh() ? '）' : ')'}` : '–']; }), ...(one.nav && keeps && lines.length < 3 ? [[null, t('fd_nav'), navOf((at(main, x) / lastOf) * one.nav)]] : [])]; } }];
    if (on.has('fall')) { const d = drawdown(main.y); const e = b && drawdown(b.y); list.push({ key: 'fall', name: t('fl_fall'), size: 82, zero: true, fmt: (v) => pc(v, 0), marks: [{ k: 'line', x: main.x, y: d, ink: 0, w: 1.5, fill: false }, ...(b && !f.w.length ? [{ k: 'line', x: b.x, y: e, ink: 3, w: 1.1 }] : [])], read: (x) => [[0, '', pc(d[nearest(main.x, x)], 1)], ...(b && !f.w.length ? [[3, t('fd_bench'), pc(e[nearest(b.x, x)], 1)]] : [])] }); }
    if (on.has('ahead') && b) { const from = Math.max(b.x[0], main.x[0]); const k0 = at(main, base) / at(b, base); const x = main.x.filter((u) => u >= from); const y = steady(x.map((u) => at(main, u) / at(b, u) / k0 - 1)); list.push({ key: 'ahead', name: t('fl_ahead'), size: 82, zero: true, fmt: (v) => pc(v, Math.abs(v) < 0.1 ? 1 : 0), marks: [{ k: 'line', x, y, ink: 0, w: 1.5 }], read: (u) => [[0, '', pc(y[nearest(x, u)], 1)]] }); }
    if (on.has('roll')) { const r = rolling(main); const q = b && rolling(b); list.push({ key: 'roll', name: t('fl_roll'), size: 86, zero: true, fmt: (v) => pc(v, 0), marks: [{ k: 'line', x: main.x, y: r, ink: 0, w: 1.5 }, ...(b && !f.w.length ? [{ k: 'line', x: b.x, y: q, ink: 3, w: 1.1 }] : [])], read: (x) => [[0, '', pc(r[nearest(main.x, x)], 1)], ...(b && !f.w.length ? [[3, t('fd_bench'), pc(q[nearest(b.x, x)], 1)]] : [])] }); }
    if (on.has('quarter')) { const x = one.quarters.map((q) => q[0]); const y = one.quarters.map((q) => q[1]); const of = (u) => { let i = x.findIndex((v) => v >= u - 43200); if (i < 0) i = x.length - 1; return i; }; list.push({ key: 'quarter', name: t('fl_quarter'), size: 84, zero: true, fmt: (v) => pc(v, 0), marks: [{ k: 'bars', x, y, wide: YEAR / 4, ink: (i) => (y[i] >= 0 ? 0 : 3) }], read: (u) => { const i = of(u); return u > x[x.length - 1] + 86400 ? [] : [[null, '', `${dateQ(x[i])} ${pc(y[i], 1)}`]]; } }); }
    return list;
  }
  const dateQ = (s) => { const d = new Date(s * 1000); const q = Math.floor(d.getUTCMonth() / 3) + 1; return zh() ? `${d.getUTCFullYear()} 年第 ${q} 季` : `Q${q} ${d.getUTCFullYear()}`; };
  const about = () => { const k = inList(id)?.kind; return EV.filter((e) => (k === 'bo' ? e.near('bonds', 'US') || e.near('bonds', 'DE') : e.near('stocks', 'US'))); }; const middle = (e) => Date.UTC(Math.floor(e.m / 12), e.m % 12, 15) / 1000; const pins = () => about().map((e) => ({ x: middle(e) }));
  /** The occasion next to the hair-line: what happened, and the way to that month in the long history. */
  function near(x) {
    const l = x == null || !chart?.view ? [] : about().map((e) => [Math.abs(middle(e) - x), e]).filter(([d]) => d < Math.max(20 * 86400, (chart.view[1] - chart.view[0]) / 90)).sort((a, b) => a[0] - b[0]); if (!l.length) { E.event.hidden = !about().some((e) => middle(e) > lines[0]?.x[0]); if (!E.event.firstChild) put(E.event, h('span', { class: 'dim' }, t('fd_pins'))); return; } const e = l[0][1]; if (E.event.item === e) return; E.event.item = e; put(E.event, h('b', { class: 'num' }, monthText(e.m)), h('span', null, e.title()), h('a', { href: `#/markets/past?k=${inList(id)?.kind === 'bo' ? 'bonds' : 'stocks'}&y=${Math.floor(e.m / 12)}&m=${(e.m % 12) + 1}` }, t('fd_toYear')));
  }

  // ---- facts -----------------------------------------------------------------------------------------------------

  const sizeOf = ([v, c]) => { const s = short(v).replace(/(\d)(?=\p{Script=Han})/u, '$1 '); return c === 'EUR' ? (zh() ? `${s} €` : `€${s}`) : `${s} ${zh() ? cur(c) : c}`; };
  function facts() {
    const it = (name, v, x, cls = '') => h('div', { class: cls }, h('dt', null, name), h('dd', null, h('b', { class: 'num' }, v), x ? h('span', null, x) : null)); const deep = me.line.x.length > 20 ? deepest(me.line) : null; const stretch = (a, b) => { const [p, q] = [monthOf(a), monthOf(b)]; return p === q ? p : `${p}${zh() ? '至 ' : ' to '}${zh() && p.slice(0, 4) === q.slice(0, 4) ? q.slice(7) : q}`; }; const x0 = me.line.x; const thin = (u) => { const i = nearest(x0, u); return (x0[Math.min(x0.length - 1, i + 1)] - x0[Math.max(0, i - 1)]) / 2 > 2.6 * 86400; }; const months = (a, b) => Math.max(1, Math.round((b - a) / 86400 / 30.4)); const list = [];
    if (one.risk) list.push(it(t('fx_risk'), [lamps(one.risk), ` ${one.risk}/7`], t('fx_riskS'))); if (one.cost != null) list.push(it(t('fx_cost'), `${(one.cost * 100).toFixed(2)}%`, `${one.cost ? t('fx_costS', { x: num(one.cost * 1000, 2).replace(/[.,]?0+$/, '') }) : t('fx_free')}${one.trade ? `${zh() ? '' : ' '}${t('fx_tradeS', { x: `${(one.trade * 100).toFixed(2)}%` })}` : ''}`)); if (one.later) list.push(h('p', { class: 'fd-later' }, t('fx_later', { d: dayText(one.later.from, true), x: `${(one.later.fee * 100).toFixed(2)}%` })));
    if (one.min) list.push(it(t('fx_min'), euro(one.min), one.save ? t('fx_minSave', { x: euro(one.save) }) : t('fx_minS'))); if (deep) list.push(it(t('fx_deep'), thin(deep.to) ? t('fx_about', { x: pc(deep.fall, 0) }) : pc(deep.fall, 0), `${stretch(deep.from, deep.to)}${zh() ? '，' : ', '}${deep.back ? t('fx_deepBack', { n: months(deep.from, deep.back) }) : t('fx_deepNot')}${zh() ? '。' : '. '}${thin(deep.to) ? t('fx_deepS') : ''}`)); if (one.is.sd3) list.push(it(t('fx_wave'), `${num(one.is.sd3 * 100, 1)}%`, t('fx_waveS')));
    if (one.bond?.rate && inList(id)?.kind === 'bo') { list.push(it(t('fx_rate'), `${num(one.bond.rate * 100, 1)}%`, t('fx_rateS'))); if (one.bond.years) list.push(it(t('fx_duration'), t('fx_yearsN', { n: num(one.bond.years, 1) }), t('fx_durationS', { x: num(one.bond.years, 1) }))); if (one.bond.rating) list.push(it(t('fx_rating'), one.bond.rating)); }
    if (one.size) list.push(it(t('fx_size'), sizeOf(one.size), one.size[2] ? dayText(one.size[2], true) : '')); if (one.start) list.push(it(t('fx_start'), dayText(one.start, true))); list.push(it(t('fx_bench'), one.bench || t('fx_noBench'), '', `fd-long${one.bench.length > 80 ? ' fd-small' : ''}`)); if (one.by) list.push(it(t('fx_by'), one.by, '', 'fd-long')); if (one.house) list.push(it(t('fx_house'), one.house, '', 'fd-long'));
    return h('aside', { class: 'fd-facts', 'aria-label': t('fx_facts') }, h('h2', null, t('fx_facts')), h('dl', null, list));
  }
  /** The same stretches of time for the fund and its benchmark. Up to a year they are whole, from three years on a year each. */
  function over() {
    const cols = ['d1', 'm1', 'm3', 'ytd', 'y1', 'a3', 'a5', 'a10'].filter((k) => THERE(one.is[k])); if (!cols.length) return null; const rows = [['fd_fund', one.is], ...(one.was && cols.some((k) => THERE(one.was[k])) ? [['fd_bench', one.was]] : [])];
    return section(t('fd_over'), h('div', { class: 'fd-scroll', tabindex: '0', role: 'region', 'aria-label': t('fd_over') }, h('table', { class: 'fd-over' }, h('thead', null, h('tr', null, h('td'), cols.map((k) => h('th', { scope: 'col' }, t(`p_${k}`))))), h('tbody', null, rows.map(([n, v]) => h('tr', null, h('th', { scope: 'row' }, t(n)), cols.map((k) => h('td', { class: `num${way(v[k], k === 'd1' ? 2 : 1)}` }, pc(v[k], k === 'd1' ? 2 : 1)))))))));
  }
  /** What each calendar year brought, the running one included. */
  function years() {
    const l = one.years.slice(); const now = Math.floor(one.date / 10000); if (THERE(one.is.ytd) && !l.some(([y]) => y === now)) l.push([now, one.is.ytd, one.was?.ytd ?? null]); const x = l.map((r) => r[0]); const b = l.some((r) => THERE(r[2])); const at = (u) => Math.max(0, Math.min(l.length - 1, Math.floor(u) - x[0])); const said = (y) => (y === now ? t('fd_soFar', { y }) : String(y));
    bars = new Chart({ cls: 'fd-years', label: t('fd_years'), when: (u) => said(Math.floor(u)), xs: (a, c, w) => { const step = [1, 2, 5].find((s) => ((c - a) / s) * 44 < w) || 5; const out = []; for (let y = Math.ceil(a / step) * step; y < c; y += step) out.push([y + 0.5, String(y)]); return out; }, tall: 0.26 }); bars.least = 4;
    const from = x[0]; const to = x[x.length - 1] + 1; bars.set({ key: 'years', from, to, full: [from, to], snap: (u) => x[at(u)] + 0.5, next: (u, d) => x[at(u + d)] + 0.5, panes: [{ key: 'years', zero: true, fmt: (v) => pc(v, 0), marks: [{ k: 'bars', x: l.map((r) => r[0] + (b ? 0.51 : 0.8)), y: l.map((r) => r[1]), wide: b ? 0.4 : 0.6, ink: () => 0, alpha: 1 }, ...(b ? [{ k: 'bars', x: l.map((r) => r[0] + 0.9), y: l.map((r) => r[2] ?? NaN), wide: 0.38, ink: () => 3, alpha: 0.8 }] : [])], read: (u) => { const r = l[at(u)]; return [[null, '', said(r[0])], [0, t('fd_fund'), pc(r[1], 1)], ...(b ? [[3, t('fd_bench'), pc(r[2], 1)]] : [])]; } }] });
    return section(t('fd_years'), h('div', { class: 'recorder fd-paper' }, bars.el), { note: t(b ? 'fd_yearsNote' : 'fd_yearsAlone') });
  }
  /** Only for a fund that takes small sums and is priced often enough to buy on the first of a month. */
  const monthly = () => { const x = me.line.x; const long = x[x.length - 1] - x[0]; return long > YEAR && long / x.length < 35 * 86400 && (one.save || !one.min || one.min <= 500); };
  /** The same sum every month, put into this fund's own past. */
  function look() {
    const l = me.line; const first = new Date(l.x[0] * 1000).getUTCFullYear(); const last = new Date(l.x[l.x.length - 1] * 1000).getUTCFullYear(); if (!f.from || f.from < first) f.from = Math.max(first, last - 10); const sums = h('div'); const out = h('dl', { class: 'figures' }); const said = h('b', { class: 'num' }); tape = new Chart({ cls: 'fd-tape', label: t('fs_line'), when: dateOf, xs: timeTicks, tall: 0.3 }); tape.least = 90 * 86400;
    const slide = h('input', { type: 'range', min: String(first), max: String(last - 1), step: '1', value: String(Math.min(f.from, last - 1)), 'aria-label': t('fs_from'), oninput: () => { f.from = Number(slide.value); work(); } }); const box = (name) => { const b = h('b', { class: 'num' }); const x = h('span'); return { el: h('div', null, h('dt', null, name), h('dd', null, b, x)), say: (v, w) => { b.textContent = v; x.textContent = w; } }; }; const [put1, worth, rate] = [box(t('fs_put')), box(t('fs_worth')), box(t('fs_rate'))]; put(out, put1.el, worth.el, rate.el);
    const amounts = () => again(sums, choice(t('fs_sum'), [10, 50, 100, 200, 500].map((v) => [v, euro(v)]), f.sum, (v) => { f.sum = v; amounts(); work(); }));
    function work() {
      const s = saving(l, { sum: f.sum, from: Date.UTC(f.from, 0, 1, 12) / 1000 }); said.textContent = String(f.from); slide.setAttribute('aria-valuetext', String(f.from)); if (!s) return; put1.say(euro(s.put), t('fs_times', { n: s.n })); worth.say(euro(s.worth), t('fs_gain', { x: pc(s.worth / s.put - 1, 1) })); rate.say(THERE(s.rate) ? pc(s.rate, 1) : '–', t('fs_rateS'));
      const to = s.x[s.x.length - 1]; const at = (u) => nearest(s.x, u); tape.set({ key: 'tape', from: s.x[0], to, full: [s.x[0], to], snap: (u) => s.x[at(u)], next: (u, d) => s.x[Math.max(0, Math.min(s.x.length - 1, at(u) + d))], panes: [{ key: 'tape', zero: true, much: 330, fmt: (v, axis) => (axis ? tidy(v) : euro(v)), marks: [{ k: 'line', id: 'worth', x: s.x, y: s.value, ink: 0, w: 2.1, fill: true, over: true }, { k: 'line', id: 'put', x: s.x, y: s.paid, ink: 3, w: 1.5, step: true }], read: (u) => { const i = at(u); return [[null, '', dateOf(s.x[i])], [0, t('fs_worth'), euro(s.value[i])], [3, t('fs_put'), euro(s.paid[i])]]; } }] });
    }
    amounts(); work(); return section(t('fs_title'), h('div', { class: 'fd-look' }, h('div', { class: 'fd-set' }, h('div', null, h('span', null, t('fs_sum')), sums), h('label', null, h('span', null, t('fs_from')), slide, said)), out, h('div', { class: 'recorder fd-paper' }, tape.el), h('p', { class: 'foot-note' }, t('fs_note'))));
  }
  function held() {
    const x = one.held; if (!x.n) return null; const list = (name, l, say) => (l.length ? h('div', null, h('h3', null, name), h('ol', { class: 'fd-bars' }, l.map(([k, v]) => h('li', null, h('span', null, say(k)), h('i', null, h('i', { style: { width: `${Math.min(100, (v / Math.max(1, ...l.map((q) => q[1]))) * 100).toFixed(1)}%` } })), h('b', { class: 'num' }, `${num(v, 1)}%`))))) : null); const own = x.trades.filter(([k]) => k); const kinds = x.kinds.filter(([, v]) => v >= 0.5);
    return section(t('fd_held'), h('div', { class: 'fd-held' }, h('div', { class: 'fd-top' }, h('h3', null, t('fd_top')), h('ol', { class: 'fd-bars' }, x.top.map(([n, c, s, v]) => h('li', null, h('span', null, h('b', null, /^net cash$/i.test(n) ? t('fd_cash') : n), /^net cash$/i.test(n) ? null : h('em', null, [c ? land(c) : '', s ? word(s) : ''].filter(Boolean).map((q) => h('span', null, q)))), h('i', null, h('i', { style: { width: `${Math.min(100, (v / x.top[0][3]) * 100).toFixed(1)}%` } })), h('b', { class: 'num' }, `${num(v, 1)}%`))))), own.length > 1 ? list(t('fd_trades'), x.trades, word) : x.ages.length > 2 ? list(t('fd_ages'), x.ages.filter(([k]) => k).sort((a, b) => ages(a[0]) - ages(b[0])), word) : null, x.lands.length > 1 ? list(t('fd_lands'), x.lands, land) : null, x.money.length > 1 ? list(t('fd_money'), x.money, (k) => (k ? cur(k) : t('fd_rest'))) : null, kinds.length > 1 ? list(t('fd_kinds'), kinds, word) : null), { note: t('fd_heldNote', { d: dayText(x.date, true), n: num(x.n, 0) }) });
  }
  function classes() {
    const l = inList(id)?.classes || []; if (l.length < 2) return null;
    return section(t('fd_classes'), h('div', { class: 'fd-scroll', tabindex: '0', role: 'region', 'aria-label': t('fd_classes') }, h('table', { class: 'fd-classes' }, h('thead', null, h('tr', null, [t('fd_classes'), t('fd_way'), t('fx_min'), t('fx_cost'), 'ISIN'].map((s) => h('th', { scope: 'col' }, s)))), h('tbody', null, l.map((c) => h('tr', { class: c.id === id ? 'on' : '' }, h('th', { scope: 'row' }, c.id === id ? c.letter || '–' : h('a', { href: `#/markets/funds/${c.id}` }, c.letter || c.id), c.id === id ? h('span', null, t('fd_here')) : null), h('td', { title: t(c.dist ? 'fd_distS' : 'fd_accS') }, t(c.dist ? 'fd_dist' : 'fd_acc')), h('td', { class: 'num' }, c.min ? euro(c.min) : '–'), h('td', { class: 'num' }, c.cost == null ? '–' : `${(c.cost * 100).toFixed(2)}%`), h('td', { class: 'num' }, c.id)))))), { note: t('fd_classesNote') });
  }
  function papers() { const p = one.papers; return section(t('fd_papers'), h('div', { class: 'fd-papers' }, [['fp_kid', p.kid], ['fp_prospectus', p.prospectus], ['fp_rules', p.rules], ['fp_year', p.year], ['fp_half', p.half], ['fd_atNordea', pageOf(id)]].filter(([, u]) => u).map(([k, u]) => h('a', { class: 'btn-quiet', href: u, target: '_blank', rel: 'noopener' }, h('span', null, t(k)), icon('out'))))); }
  function save() { if (!lines.length) return; const x = [...new Set(lines.flatMap((l) => l.x))].sort((a, b) => a - b); csv(`${id}-${f.t}.csv`, ['date', ...lines.map((l) => (l.id === 'bench' ? one.bench : l.id))], x.map((u) => [new Date(u * 1000).toISOString().slice(0, 10), ...lines.map((l) => { const i = nearest(l.x, u); return l.x[i] === u ? Number((l.y[i] * l.by).toPrecision(7)) : ''; })])); }

  build();
  return {
    el, tab: 'markets', wide: true, get title() { return title(); },
    async show(r) {
      visible = true; const q = r.query; const w = (q?.get('w') || '').split(',').filter((k) => ISIN.test(k) && k !== id).slice(0, 3); const s = RANGES.includes(q?.get('t')) ? q.get('t') : 'all'; const same = one && s === f.t && w.join() === f.w.join(); f.w = w; f.t = s; if (!id) { el.querySelector('.fd-head').hidden = true; put(E.body, message(t('fd_unknown'), null)); return; } if (same) return;
      events().then((l) => { EV = l; if (chart?.m) { chart.m.pins = pins(); chart.paint(); near(null); } }).catch(() => {}); const names = call('fnList', {}, { onPart: (x) => { if (x.list) all = x; } }).then((x) => { all = x; }).catch(() => {}); await Promise.race([names, new Promise((go) => setTimeout(go, 200))]); tell(); load(); names.then(() => { if (!all) return; tell(); if (one && !whole) { body(); draw(); plot(); } });
    },
    hide() { visible = false; }, dispose() { my++; chart?.dispose(); bars?.dispose(); tape?.dispose(); }, relabel() { build(); if (!one && id) load(); },
  };
}
