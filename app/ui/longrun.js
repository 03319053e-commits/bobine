// Three centuries of prices: share prices, bond yields, currencies and goods, as far back as
// anybody has written them down. All lines share one scale that stays where it is while the
// needle moves; it only changes when somebody asks for another stretch or another starting point.
import { h, btn, iconBtn, icon, calm } from './dom.js';
import { t } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { points, KINDS } from '../core/markets.js';
import { macd, drawdown } from '../core/ta.js';
import { clamp } from '../core/util.js';
import { section, message, waiting, sharePage, toast } from './parts.js';
import { note } from './router.js';
import { chooser } from './radio.js';
import { landName } from './world.js';
import { Chart, Strip, spark, nearest, place } from './chart.js';
import { percent } from './records.js';
import { asYear, setYear, door, doors, drums } from './when.js';
import { marketModes } from './markets.js';
import { pastBrief, events } from './brief.js';
import { zh, loc, cur, tidy, short, signed, num, monthText, yearTicks, switches, layers, choice, csv } from './figures.js';

const START = { stocks: ['US', 'GB'], bonds: ['GB', 'US'], money: ['GBP'], goods: ['gold', 'oil'] }; const PERIODS = ['', '1870', '1914', '1945', '1990', '2016']; const USUAL = ['vol', 'macd'];
const FLIP = new Set(['GBP', 'EUR', 'AUD', 'NZD']); // quoted the other way round
const SOURCES = [['OECD', 'https://data-explorer.oecd.org/'], ['Bank of England', 'https://www.bankofengland.co.uk/statistics/research-datasets'], ['Robert Shiller', 'http://www.econ.yale.edu/~shiller/data.htm'], ['Yale ICF', 'https://som.yale.edu/centers/international-center-for-finance/data'], ['Jordà-Schularick-Taylor', 'https://www.macrohistory.net/database/'], ['BIS', 'https://data.bis.org/'], ['World Bank', 'https://data.worldbank.org/'], ['NBER', 'https://www.nber.org/research/data/us-business-cycle-expansions-and-contractions']];
const LAST = new Date().getFullYear() * 12 + new Date().getMonth();

export function marketsPastPage() {
  const el = h('div', { class: 'page markets past' }); const f = { k: 'stocks', i: START.stocks.slice(), m: 0, r: '', b: 0 }; const E = {}; const have = {}; const near = {}; let chart = null; let strip = null; let side = null; let visible = false; let turn = 0; let timer = 0; let ready = false; let lines = []; let base = 0; let EV = [];
  const year = () => Math.floor(f.m / 12); const hash = () => `#/markets/past?k=${f.k}&i=${f.i.join(',')}&y=${year()}&m=${(f.m % 12) + 1}${f.r ? `&r=${f.r}` : ''}${f.b ? `&b=${f.b}` : f.r.includes('-') && base ? `&b=${base}` : ''}`;
  const kindOf = (id) => (id.includes('.') ? id.split('.') : [f.k, id]); const label = (id, kind) => { const [k, i] = kind ? [kind, id] : kindOf(id); return k === 'money' ? cur(i) : k === 'goods' ? t(`gd_${i}`) : landName(i); };
  const series = (id) => { const [k, i] = kindOf(id); return have[k]?.list.find((s) => s.id === i); }; const open = async (k) => (have[k] ||= await call('mkOpen', { kind: k }));
  /** The country whose trade, rates and inflation go under the first line. Goods are priced in dollars, so they get America's. */
  const landOf = (id) => { const [k, i] = kindOf(id); return k === 'goods' ? 'US' : k === 'money' ? { XM: 'EA' }[series(id)?.land] || series(id)?.land : i; };

  function build() {
    chart?.dispose(); strip?.dispose(); side?.dispose();
    chart = new Chart({ cls: 'long', label: t('longChart'), when: monthText, xs: yearTicks, tall: 0.46, on: { pick: turnTo, step: (d) => turnTo(f.m + d, true), view: ([a, b]) => { strip.see([a, b]); f.r = `${(a / 12).toFixed(1)}-${(b / 12).toFixed(1)}`; drawPeriods(); later(); }, hover: () => {} } }); chart.least = 24; strip = new Strip({ label: t('stripName'), least: 24, on: ([a, b]) => { chart.look(a, b, false); chart.moved = true; f.r = `${(a / 12).toFixed(1)}-${(b / 12).toFixed(1)}`; drawPeriods(); later(); } });
    side = pastBrief({ turn: (m) => turnTo(m, true), pins: () => { if (chart.m) { chart.m.pins = pins(); chart.paint(); } }, chart: () => chart });
    E.kinds = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('whatMoved') }); E.picks = h('div', { class: 'chosen' }); E.periods = h('div', { class: 'ch-row' }); E.sw = h('div', { class: 'sws', role: 'group', 'aria-label': t('layers') }); E.unit = h('p', { class: 'foot-note' }); E.stats = h('dl', { class: 'figures' });
    E.year = drums('h2'); E.event = h('p', { class: 'year-what' }); E.sum = h('p', { class: 'year-sum' }); E.moves = h('div', { class: 'moves' }, waiting(5)); E.doors = h('div'); E.all = h('div', { class: 'minis' });
    E.add = chooser({ name: t('addLine'), any: '', value: () => '', label: () => '', on: (v) => { if (v && !f.i.includes(v)) set({ i: [...f.i, v].slice(-4), b: 0 }); }, load: async () => { const kinds = f.k === 'bonds' ? ['bonds'] : [f.k, ...KINDS.filter((k) => k !== f.k && k !== 'bonds')]; const all = await Promise.all(kinds.map(open)); return all.flatMap((x, n) => x.list.map((s) => ({ v: n ? `${kinds[n]}.${s.id}` : s.id, label: label(s.id, kinds[n]), n: Math.floor((s.early?.a ?? s.a) / 12), find: `${label(s.id, kinds[n])} ${s.id} ${t(`mk_${kinds[n]}`)}`.toLowerCase() })).filter((o) => !f.i.includes(o.v)).sort((a, b) => a.label.localeCompare(b.label, loc()))); } }); E.add.classList.add('add');
    el.replaceChildren(h('header', { class: 'air-head' }, marketModes('then'), h('div', { class: 'sec-tools' }, iconBtn('save', t('saveCsv'), { onclick: save }), iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('longChart')) }))), E.kinds, h('div', { class: 'desk' }, h('section', { class: 'recorder', 'aria-label': t('longChart') }, h('div', { class: 'rec-legend' }, E.picks, E.add), chart.el, strip.el, h('div', { class: 'rec-foot' }, E.periods, E.sw, E.unit)), side.el), E.stats,
      h('section', { class: 'year', 'aria-label': t('yearAtNeedle') }, h('div', { class: 'year-top' }, E.year, h('div', { class: 'year-text' }, E.sum, E.event), h('div', { class: 'year-tools' }, iconBtn('back', t('yearBefore'), { onclick: () => turnTo(f.m - 12, true) }), iconBtn('fwd', t('yearAfter'), { onclick: () => turnTo(f.m + 12, true) }), btn(t('hearThis'), { onclick: hear }, 'play'))), E.moves, E.doors), section(t('everyMarket'), E.all, { note: t('everyMarketNote') }), h('p', { class: 'foot-note' }, t('longNote'), ' ', ...SOURCES.flatMap(([n, u]) => [h('a', { href: u, target: '_blank', rel: 'noopener' }, n), ' '])));
    draw();
  }

  // ---- what stands around the chart --------------------------------------------------------------

  function draw() {
    E.kinds.replaceChildren(...KINDS.map((k) => h('button', { type: 'button', class: `chip${f.k === k ? ' on' : ''}`, 'aria-pressed': String(f.k === k), onclick: () => { if (f.k !== k) set({ k, i: START[k].slice(), r: '', b: 0 }); } }, t(`mk_${k}`))));
    E.picks.replaceChildren(...f.i.map((id, n) => h('span', { class: `pickd${n ? '' : ' first'}` }, h('button', { type: 'button', class: 'pick-name', 'aria-pressed': String(!n), title: n ? t('makeFirst') : t('isFirst'), onclick: () => { if (n) set({ i: [id, ...f.i.filter((x) => x !== id)] }); } }, h('i', { class: `ink${n}` }), label(id)), f.i.length > 1 ? h('button', { type: 'button', class: 'pick-off', 'aria-label': t('removeLine', { name: label(id) }), title: t('remove'), onclick: () => set({ i: f.i.filter((x) => x !== id), b: 0 }) }, icon('x')) : null))); E.add.hidden = f.i.length >= 4; drawPeriods();
  }
  function bounds() { const l = f.i.map(series).filter(Boolean); if (!l.length) return [1709 * 12, LAST]; return [Math.min(...l.map((s) => s.early?.a ?? s.a)), Math.max(...l.map((s) => s.a + (s.v.length - 1) * s.step))]; }
  function drawPeriods() { const first = bounds()[0] / 12; E.periods.replaceChildren(choice(t('spanName'), PERIODS.filter((p) => !p || Number(p) > first + 5).map((p) => [p, p === '' ? t('allYears') : p === '2016' ? t('lastTen') : t('sinceWhen', { y: p })]), f.r, (r) => { f.r = r; f.b = 0; if (visible) note(hash()); drawPeriods(); plot(); })); }
  function drawSwitches() {
    const a = near[landOf(f.i[0])]; const [k] = kindOf(f.i[0]); const list = []; if (k === 'stocks' && a?.trade.length) list.push(['vol', t('la_vol'), t('la_vol_l')]); list.push(['macd', 'MACD', t('la_macd_l')]); if (k !== 'bonds') list.push(['fall', t('la_fall'), t('la_fall_s')]); if (a?.policy) list.push(['rate', t('la_rate'), t('la_rate_s')]); if (a?.cpi) list.push(['cpi', t('la_cpi'), t('la_cpi_s')]); if (a?.cape && k === 'stocks') list.push(['cape', t('la_cape'), t('la_cape_s')]);
    E.sw.replaceChildren(...switches('past', USUAL, list, async (on) => { if (on.has('rate')) await open('bonds').catch(() => {}); plot(true); }));
  }
  let laterT = 0; const later = () => { clearTimeout(laterT); laterT = setTimeout(() => { if (visible) note(hash()); }, 400); };

  // ---- the chart ------------------------------------------------------------------------------------

  /** One scale for all: each line is 100 in the same month, and stays so wherever the needle goes. */
  function scale() {
    const list = f.i.map((id) => [id, series(id)]).filter(([, s]) => s); const many = list.length > 1 && f.k !== 'bonds'; const [a, b] = bounds(); const own = /^([\d.]+)-([\d.]+)$/.exec(f.r); const from = own ? Number(own[1]) * 12 : f.r ? Math.max(a, Number(f.r) * 12) : a; const to = own ? Number(own[2]) * 12 : b;
    lines = list.map(([id, s], n) => { const [k] = kindOf(id); const p = points(s); const flip = k === 'money' && (many || FLIP.has(s.id)); const y = flip ? p.v.map((v) => 1 / v) : p.v; const first = p.m[y.findIndex((v) => v === v)]; const { early, a: start } = s; return { id, s, kind: k, name: label(id), x: p.m, y, first, ink: n, monthly: s.step === 1 ? p.m.findIndex((m) => m >= start) : -1, early }; });
    if (many) { const auto = Math.max(from, ...lines.map((l) => l.first)); if (f.b) base = f.b; else if (!own || !base || lines.some((l) => l.first > base)) base = Math.min(auto, b); for (const l of lines) { let i = place(l.x, base); while (i < l.y.length && l.y[i] !== l.y[i]) i++; if (i >= l.y.length || l.x[i] > base + 36) i = nearest(l.x, base); l.by = 100 / l.y[i]; } } else base = 0;
    return { many, from: clamp(from, a, b - 24), to: clamp(to, a + 24, b), full: [a, b] };
  }
  const unitOf = (l) => (l.kind === 'bonds' ? '%' : ''); const raw = (l, v) => (l.kind === 'bonds' ? `${num(v, 2)}%` : l.kind === 'goods' ? `$${tidy(v)}` : tidy(v));
  const valueAt = (l, x) => { const i = nearest(l.x, x); return l.x.length && Math.abs(l.x[i] - x) <= (i && l.x[i] - l.x[i - 1] > 6 ? 12 : 3) ? l.y[i] : NaN; };
  const pins = () => [...EV.filter((e) => e.near(f.k, f.i[0])).map((e) => ({ x: e.m, on: (at) => Math.round(at) === e.m })), ...side.hits().map((m) => ({ x: m, hit: true }))];

  function panes(many) {
    const on = layers('past', USUAL); const main = lines[0]; const land = landOf(main.id); const a = near[land]; const who = landName(land); const list = [{ key: 'price', log: f.k !== 'bonds', zero: f.k === 'bonds', names: many || lines.length > 1, much: 110 + lines.length * (many ? 155 : 90), fmt: (v) => (f.k === 'bonds' ? `${tidy(v)}%` : tidy(v)), marks: lines.map((l) => ({ k: 'line', id: l.id, name: l.name, x: l.x, y: l.y, by: l.by || 1, ink: l.ink, gap: 25, w: l.ink ? 1.6 : 2.2, over: !l.ink && lines.length > 1, fill: lines.length === 1 })), read: (x) => [[null, '', monthText(x)], ...lines.map((l) => { const v = valueAt(l, x); return [l.ink, l.name, v !== v ? '–' : many ? `${tidy(v * l.by)}${zh() ? `（${raw(l, v)}）` : ` (${raw(l, v)})`}` : raw(l, v)]; })] }];
    if (on.has('vol') && main.kind === 'stocks' && a?.trade.length) list.push({ key: 'vol', name: t('volOf', { land: who }), size: 78, own: true, zero: true, fmt: short, marks: a.trade.map((k) => ({ k: 'bars', own: true, x: k.every === 1 ? k.m.map((m) => m + 1) : k.m.map((m) => m + 1), y: k.v, wide: k.every, unit: t(`unit_${k.unit}`), ink: () => (k.unit === 'usd' ? 0 : 2) })), read: (x) => a.trade.flatMap((k) => { const i = nearest(k.m, x + (k.every > 1 ? 11 - (x % 12) : 0)); return Math.abs(k.m[i] - x) < k.every ? [[null, '', k.unit === 'usd' ? t('tradedIn', { y: Math.floor(k.m[i] / 12), v: `$${short(k.v[i] * 1e9)}` }) : t('sharesIn', { v: short(k.v[i] * 1e6) })]] : []; }) });
    if (on.has('macd') && main.monthly >= 0) { const x = main.x.slice(main.monthly); const y = main.y.slice(main.monthly); const pct = main.kind !== 'bonds'; const q = pct ? y.map((v) => Math.log(v) * 100) : y; const m = macd(q); const u = pct ? '%' : ''; const at = (k) => place(x, k); list.push({ key: 'macd', name: `MACD ${main.name}`, size: 92, even: true, guides: [0], fmt: (v) => `${num(v, 1)}${u}`, marks: [{ k: 'bars', x: x.map((k) => k + 0.5), y: m.hist, wide: 1, ink: (i) => (m.hist[i] >= 0 ? 0 : 3), alpha: 0.55 }, { k: 'line', x, y: m.dif, ink: 0, w: 1.5, gap: 2 }, { k: 'line', x, y: m.dea, ink: 1, w: 1.1, gap: 2 }], read: (k) => { const i = at(k); const g = (v) => (v == null || v !== v ? '–' : `${signed(v, 2)}${u}`); return [[0, t('m_dif'), g(m.dif[i])], [1, t('m_dea'), g(m.dea[i])], [null, t('m_hist'), g(m.hist[i])]]; } }); }
    if (on.has('fall') && main.kind !== 'bonds') { const d = drawdown(main.y); list.push({ key: 'fall', name: t('fallOf', { name: main.name }), size: 78, zero: true, fmt: (v) => percent(v, 0), marks: [{ k: 'line', x: main.x, y: d, ink: 0, w: 1.4, gap: 25 }], read: (k) => { const v = d[nearest(main.x, k)]; return [[0, '', v === v ? percent(v, 0) : '–']]; } }); }
    if (on.has('rate') && a?.policy) { const p = a.policy; const ten = have.bonds?.list.find((s) => s.id === land); const q = ten ? points(ten) : null; const held = (x) => { const i = place(p.m, x + 1) - 1; return i < 0 ? NaN : p.v[i]; }; list.push({ key: 'rate', name: t('rateOf', { land: who }), size: 84, zero: true, fmt: (v) => `${tidy(v)}%`, marks: [{ k: 'line', x: p.m, y: p.v, ink: 0, w: 1.5, step: true }, ...(q ? [{ k: 'line', x: q.m, y: q.v, ink: 1, w: 1.1, gap: 25 }] : [])], read: (x) => [[0, t('policy'), held(x) === held(x) ? `${num(held(x), 2)}%` : '–'], ...(q ? [[1, t('tenYear'), (() => { const i = nearest(q.m, x); return Math.abs(q.m[i] - x) < 12 && q.v[i] === q.v[i] ? `${num(q.v[i], 2)}%` : '–'; })()]] : [])] }); }
    if (on.has('cpi') && a?.cpi) { const c = a.cpi; list.push({ key: 'cpi', name: t('cpiOf', { land: who }), size: 80, zero: true, fmt: (v) => `${tidy(v)}%`, marks: [{ k: 'line', x: c.m, y: c.v, ink: 0, w: 1.4, gap: 25 }], read: (x) => { const i = nearest(c.m, x); return [[0, '', Math.abs(c.m[i] - x) < 12 ? `${signed(c.v[i], 1)}%` : '–']]; } }); }
    if (on.has('cape') && a?.cape && main.kind === 'stocks') { const c = a.cape; list.push({ key: 'cape', name: t('la_cape'), size: 78, fmt: (v) => tidy(v), marks: [{ k: 'line', x: c.m, y: c.v, ink: 0, w: 1.4 }], read: (x) => { const i = nearest(c.m, x); return [[0, '', Math.abs(c.m[i] - x) < 3 ? num(c.v[i], 1) : '–']]; } }); }
    return list;
  }
  function plot(keep) {
    if (!f.i.map(series).filter(Boolean).length) return; const z = scale(); const [from, to] = keep && chart.view ? chart.goal || chart.view : [z.from, z.to]; const main = lines[0]; const a = near[landOf(main.id)];
    chart.set({ key: `${f.k}${z.many}`, from, to, full: z.full, snap: (x) => clamp(Math.round(x), z.full[0], z.full[1]), panes: panes(z.many), shades: (a?.slump || []).map(([s, e]) => [s, e + 1]), pins: pins(), base: z.many ? { x: base, v: 100 } : null }); strip.set({ x: main.x, y: main.y, log: f.k !== 'bonds', full: z.full, gap: 25 }); strip.see([from, to]);
    chart.el.setAttribute('aria-valuemin', String(z.full[0])); chart.el.setAttribute('aria-valuemax', String(z.full[1])); chart.point(f.m, monthText(f.m)); said(); unit(z.many);
  }
  function unit(many) {
    const one = lines[0]; const s = one.s; const words = many ? t(lines.every((l) => l.kind === 'money') ? 'unitMoneyMany' : 'unitMany', { m: monthText(base) }) : one.kind === 'money' ? (FLIP.has(s.id) ? t('unitFlip', { c: one.name }) : t('unitMoney', { c: one.name })) : one.kind === 'goods' ? t('unitGoods', { u: s.unit.replace(/^\$\//, '') }) : t(`unit_${one.kind === 'bonds' ? 'bonds' : s.unit === 'S&P' ? 'sp' : s.unit}`);
    E.unit.replaceChildren(/[。.]$/.test(words) ? words : `${words}${zh() ? '。' : '.'}`, near[landOf(one.id)]?.slump.length ? `${zh() ? '' : ' '}${t('slumpNote')}` : '', many && f.m !== base ? h('button', { type: 'button', class: 'link', onclick: () => { f.b = f.m; if (visible) note(hash()); plot(true); } }, t('baseHere', { m: monthText(f.m) })) : '');
  }
  const said = () => chart.el.setAttribute('aria-valuetext', `${monthText(f.m)}: ${lines.map((l) => { const v = valueAt(l, f.m); return `${l.name} ${v === v ? raw(l, v) : '–'}`; }).join(', ')}`);
  function save() { const on = lines; if (!on.length) return; const all = [...new Set(on.flatMap((l) => Array.from(l.x)))].sort((p, q) => p - q); csv(`${f.k}-${f.i.join('-')}.csv`.replace(/[^\w.-]/g, '-'), ['month', ...on.map((l) => l.id)], all.map((m) => [`${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, ...on.map((l) => { const i = place(l.x, m); return l.x[i] === m && l.y[i] === l.y[i] ? Number(l.y[i].toPrecision(6)) : ''; })])); }

  // ---- under the chart -------------------------------------------------------------------------------

  async function figures() {
    const id = f.i[0]; const [k, i] = kindOf(id); const s = k === 'stocks' ? await call('mkStats', { kind: k, id: i }).catch(() => null) : null; if (id !== f.i[0]) return; E.stats.hidden = !s; if (!s) return; const it = (name, v, x) => [h('div', null, h('dt', null, name), h('dd', null, h('b', { class: 'num' }, v), h('span', null, x)))];
    E.stats.replaceChildren(...it(t('fg_growth'), s.growth == null ? '–' : percent(s.growth), t('fg_since', { name: label(id), y: Math.floor(s.from / 12) })), ...it(t('fg_worst'), percent(s.worst.fall, 0), `${monthText(s.worst.from)}–${monthText(s.worst.to)}`), ...it(t('fg_back'), s.worst.back ? t('yearsN', { n: Math.round((s.worst.back - s.worst.from) / 12) }) : t('fg_never'), s.worst.back ? monthText(s.worst.back) : t('fg_neverNote')), ...it(t('fg_best'), s.best ? percent(s.best[1], 0) : '–', s.best ? String(s.best[0]) : ''), ...it(t('fg_bad'), s.bad ? percent(s.bad[1], 0) : '–', s.bad ? String(s.bad[0]) : ''));
  }
  function minis() {
    const l = have[f.k].list; E.all.replaceChildren(...l.slice().sort((a, b) => (a.early?.a ?? a.a) - (b.early?.a ?? b.a)).map((s) => { const c = h('canvas', { 'aria-hidden': 'true' }); const p = points(s); const a = Math.floor(p.m[0] / 12); const z = p.v[p.v.length - 1]; const flip = f.k === 'money' && FLIP.has(s.id); const el2 = h('button', { type: 'button', class: `mini-chart${f.i.includes(s.id) ? ' on' : ''}`, 'aria-pressed': String(f.i.includes(s.id)), onclick: () => { set({ i: [s.id], r: '', b: 0 }); el.querySelector('.recorder').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); } }, h('b', null, label(s.id)), h('span', { class: 'num' }, `${a}–${Math.floor(p.m[p.m.length - 1] / 12)}`), c, h('span', { class: 'num last' }, f.k === 'bonds' ? `${z.toFixed(2)}%` : tidy(flip ? 1 / z : z))); el2.draw = () => spark(c, flip ? p.v.map((v) => 1 / v) : p.v, { log: f.k !== 'bonds', width: 1.3, x: p.m, gap: 25 }); requestAnimationFrame(el2.draw); return el2; }));
  }
  function turnTo(m, done) { m = clamp(Math.round(m), 1709 * 12, LAST); const was = f.m; const y = year(); f.m = m; if (m === was && !done) return; if (m !== was) { chart.point(m, monthText(m)); said(); } if (year() !== y) { setYear(year()); E.year.turn(year()); } clearTimeout(timer); timer = setTimeout(() => { if (visible) note(hash()); if (lines.length) unit(lines.length > 1 && f.k !== 'bonds'); side.at(f.m); if (year() !== shownYear || done) yearIs(); }, done ? 0 : 160); if (done && (m < chart.view?.[0] || m > chart.view?.[1])) { const w = chart.view[1] - chart.view[0]; chart.look(m - w / 2, m + w / 2); strip.see([clamp(m - w / 2, ...chart.m.full), clamp(m + w / 2, ...chart.m.full)]); } }
  let shownYear = 0;
  async function yearIs() {
    const my = ++turn; const y = shownYear = year(); E.year.turn(y); const list = await call('mkYear', { y, kind: f.k }).catch(() => []); if (my !== turn) return; const moved = list.filter((x) => x.d != null); E.event.textContent = EV.filter((e) => Math.floor(e.m / 12) === y).slice(0, 4).map((e) => e.title()).join(zh() ? '，' : ', ');
    const up = moved.filter((x) => (f.k === 'money' ? x.d < 0 : x.d > 0)).length; E.sum.textContent = moved.length ? t(`ys_${f.k}`, { n: moved.length, up, down: moved.length - up }) : t('nothingWritten', { y }); const val = (x) => (f.k === 'money' ? 1 / (1 + x.d) - 1 : x.d); const show = moved.map((x) => ({ ...x, d: val(x) })).sort((a, b) => b.d - a.d); const top = Math.max(0.0001, ...show.map((x) => Math.abs(x.d)));
    E.moves.classList.toggle('long-names', f.k === 'money'); E.moves.replaceChildren(...show.map((x) => h('button', { type: 'button', class: `mv ${x.d >= 0 ? 'up' : 'down'}${f.i.includes(x.id) ? ' on' : ''}`, onclick: () => set({ i: f.i.includes(x.id) ? f.i : [x.id, ...f.i.slice(0, 3)], b: 0 }) }, h('span', null, label(x.id, f.k)), h('i', null, h('i', { style: { '--v': (Math.abs(x.d) / top).toFixed(4) } })), h('b', { class: 'num' }, f.k === 'bonds' ? signed(x.d, 2) : percent(x.d, Math.abs(x.d) < 0.1 ? 1 : 0)))));
    E.doors.replaceChildren(doors(door(`#/news/past?y=${y}`, t('yearNews', { y }), t('doorNews')), y >= 1888 ? door(`#/records?y=${y}`, t('yearRecords', { y }), t('doorRecords')) : null, y >= 1920 ? door(`#/radio/past?y=${y}`, t('yearOnAir', { y }), t('doorRadio')) : null));
  }
  async function hear() { player.engine.unlock(); const y = year(); const x = await call('tlOne', { y }).catch(() => null); if (x) player.playList([x], 0, { from: { title: String(y), href: `#/records?y=${y}` } }); else toast(y < 1888 ? t('beforeRecords') : t('nothingFree', { y })); }

  async function set(v) {
    const k = f.k; const first = f.i[0]; Object.assign(f, v); if (visible) note(hash()); draw();
    try { await Promise.all([open(f.k), ...new Set(f.i.map((id) => kindOf(id)[0]))].map((x) => (typeof x === 'string' ? open(x) : x))); if (layers('past', USUAL).has('rate')) await open('bonds'); } catch { E.all.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => set({}) })); return; }
    f.i = f.i.filter((id) => series(id)); if (!f.i.length) f.i = START[f.k].slice(); const land = landOf(f.i[0]); if (land) near[land] ||= await call('mkAround', { land }).catch(() => null); draw(); drawSwitches(); plot(!!v.i && !v.r && k === f.k && ready && f.r !== ''); figures(); if (k !== f.k || !ready) minis(); else E.all.querySelectorAll('.mini-chart').forEach((x, n) => { const id = have[f.k].list.slice().sort((a, b) => (a.early?.a ?? a.a) - (b.early?.a ?? b.a))[n]?.id; x.classList.toggle('on', f.i.includes(id)); x.setAttribute('aria-pressed', String(f.i.includes(id))); });
    if (k !== f.k || v.i || !ready) yearIs(); if (first !== f.i[0] || k !== f.k || !ready) side.about(f.k, f.i[0], label(f.i[0])); ready = true;
  }
  const onInk = () => { for (const x of E.all?.children || []) x.draw?.(); }; addEventListener('inkchange', onInk); build();
  return {
    el, tab: 'markets', wide: true, get title() { return t('longChart'); },
    async show(route) {
      visible = true; const q = route.query; const k = KINDS.includes(q?.get('k')) ? q.get('k') : f.k; const i = q?.get('i') ? q.get('i').split(',').filter((x) => /^([a-z]{4,6}\.)?[A-Za-z]{2,10}$/.test(x)).slice(0, 4) : k !== f.k ? START[k].slice() : f.i; const y = asYear(q?.get('y'), 1709); const m = clamp(Math.round(Number(q?.get('m'))) || 0, 0, 12); const r = q?.get('r') || ''; const b = Math.round(Number(q?.get('b'))) || 0;
      EV = await events().catch(() => []); const big = EV.filter((e) => Math.floor(e.m / 12) === y && e.near(k, i[0])).sort((p, q2) => q2.n - p.n)[0]; f.m = Math.min(LAST, m ? y * 12 + m - 1 : year() === y && f.m ? f.m : big ? big.m : y * 12 + 11); setYear(y); if (r !== f.r) base = 0; await set({ k, i, r: PERIODS.includes(r) || /^\d{4}(\.\d)?-\d{4}(\.\d)?$/.test(r) ? r : '', b }); chart.point(f.m, monthText(f.m)); side.show(f.m); yearIs();
    },
    hide() { visible = false; clearTimeout(timer); clearTimeout(laterT); side.hide(); }, dispose() { this.hide(); chart.dispose(); strip.dispose(); side.dispose(); removeEventListener('inkchange', onInk); }, relabel() { build(); ready = false; set({}).then(() => { chart.point(f.m, monthText(f.m)); side.show(f.m); yearIs(); }); },
  };
}
