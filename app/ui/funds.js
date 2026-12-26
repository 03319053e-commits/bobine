// The third side of the markets: funds that Nordea sells in Finland. On top the day in short, made
// anew from the latest prices: four dials that show how every fund moved, the markets one by one,
// and what else happened that day. Under it all the funds to choose from. One fund is in fund.js.
import { h, put, again, iconBtn, icon, svgOf, sync, calm } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import { summary, closed, dayBefore, AREAS } from '../core/funds.js';
import { clamp } from '../core/util.js';
import { section, message, waiting, sharePage, popover, menuItem } from './parts.js';
import { note } from './router.js';
import { percent } from './records.js';
import { marketModes } from './markets.js';
import { readings, headline, dayText } from './brief.js';
import { zh, num, signed, nameOf, ago, csv } from './figures.js';

const THERE = (v) => typeof v === 'number' && v === v; export const pc = (v, d = 2) => (THERE(v) ? (Math.abs(v) < 0.5 / 10 ** (d + 2) ? `${(0).toFixed(d)}%` : percent(v, d)) : '–');
export const way = (v, d = 2) => (!THERE(v) || Math.abs(v) < 0.5 / 10 ** (d + 2) ? '' : v > 0 ? ' up' : ' down');
/** On Nordea's own shelf the first word says nothing, so it steps back. */
export const shortName = (s) => s.replace(/^Nordea /, '').replace(/ Fund(?= \(hedged\)$|$)/, ''); export const euro = (v, d = 0) => (zh() ? `${num(v, d)} €` : `€${num(v, d)}`);
/** "Global equity", and what else sets it apart. */
export function sortOf(f) { const own = AREAS[f.kind].filter((a) => f.tags.includes(a)); const first = own.filter((a) => a !== 'theme' && !(a === 'corp' && own.length > 1) && !(a === 'asia' && own.includes('em')))[0] || own[0]; return [first ? t(`fk_${first}`) : t(`fn_${f.kind}F`), ...['index', 'plus', 'theme', 'green'].filter((k) => f.tags.includes(k) && k !== first).map((k) => t(`fa_${k}`))]; }
/** The risk class as a row of seven lamps. */
export const lamps = (n) => h('span', { class: 'fn-lamps', 'aria-hidden': 'true' }, Array.from({ length: 7 }, (_, i) => h('i', { class: i < n ? 'on' : '' })));

/** Year by year as small bars either side of a line. Pointing at one says which year it was. */
export function yearBars({ from, v }) {
  const most = Math.max(0.12, ...v.filter(THERE).map(Math.abs)); const w = 6; const up = []; const down = []; v.forEach((x, i) => { if (!THERE(x)) return; const s = Math.max(0.7, (Math.min(Math.abs(x), most) / most) * 13); (x >= 0 ? up : down).push(`M${i * w} 14v${(x >= 0 ? -s : s).toFixed(1)}h4.6v${(x >= 0 ? s : -s).toFixed(1)}z`); });
  const el = svgOf(`<svg class="fn-years" viewBox="0 0 ${v.length * w} 28" preserveAspectRatio="none" aria-hidden="true"><path class="base" d="M0 14h${v.length * w}"/><path class="up" d="${up.join('')}"/><path class="down" d="${down.join('')}"/></svg>`); el.yearAt = (e) => { const r = el.getBoundingClientRect(); const i = clamp(Math.floor(((e.clientX - r.left) / r.width) * v.length), 0, v.length - 1); return [from + i, v[i]]; }; return el;
}

// ---- a dial ---------------------------------------------------------------------------------------------------

const ARC = 50; const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return `${(100 + r * Math.sin(a)).toFixed(1)} ${(112 - r * Math.cos(a)).toFixed(1)}`; };
/** A meter with zero in the middle. Every fund is a short line on it and the needle is their average; a
    fund that moved further than the scale goes stands at its end. */
function dial({ k, marks, d1, n, ytd }, top) {
  const at = (v) => clamp(v / top, -1, 1) * ARC; const step = top < 0.005 ? 2 : top < 0.02 && top !== 0.01 ? 1 : top === 0.01 ? 1 : 0; const lab = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(step)}`; const five = [-1, -0.5, 0, 0.5, 1]; const line = (deg, a, b) => `M${pt(deg, a)}L${pt(deg, b)}`;
  const face = svgOf(`<svg viewBox="0 0 200 114" aria-hidden="true"><path class="arc" d="M${pt(-ARC, 84)}A84 84 0 0 1 ${pt(ARC, 84)}"/><path class="arc strong" d="M${pt(0, 84)}A84 84 0 0 1 ${pt(ARC, 84)}"/><path class="tick" d="${Array.from({ length: 21 }, (_, i) => line((i / 10 - 1) * ARC, 84, i % 5 ? 88 : 92)).join('')}"/>${five.map((v) => `<text x="${pt(v * ARC, 101).split(' ')[0]}" y="${(Number(pt(v * ARC, 99).split(' ')[1]) + 2).toFixed(1)}">${v ? lab(v * top) : '0'}</text>`).join('')}<path class="marks" d="${marks.map((v) => line(at(v), 64, 79)).join('')}"/><g class="needle"><path d="M100 112L100 26"/></g><circle cx="100" cy="112" r="7"/><text class="unit" x="186" y="106">%</text></svg>`);
  const needle = face.querySelector('.needle'); const el = h('div', { class: 'fn-dial', role: 'img', 'aria-label': t('fn_dialSaid', { k: t(`fn_${k}F`), n, x: pc(d1) }) }, h('div', { class: 'fn-face' }, face), h('div', { class: 'fn-dial-text' }, h('b', null, t(`fn_${k}`)), h('b', { class: `num fn-big${way(d1)}` }, pc(d1)), h('span', null, t('fn_num', { n })), h('span', { class: 'num' }, `${t('p_ytd')} ${pc(ytd, 1)}`)));
  el.swing = () => { needle.style.transform = `rotate(${at(THERE(d1) ? d1 : 0).toFixed(2)}deg)`; }; return el;
}

// ---- the page --------------------------------------------------------------------------------------------------

const COLS = [['name', 'fc_name', 1], ['risk', 'fc_risk', 1], ['cost', 'fc_cost', 1], ['d1', 'p_d1', -1], ['ytd', 'p_ytd', -1], ['y1', 'p_y1', -1], ['a5', 'p_a5', -1], ['a10', 'p_a10', -1]]; const KINDS = ['eq', 'bo', 'mx', 'al']; const MORE = ['index', 'plus', 'green', 'ten', 'saves'];
const meets = { index: (f) => f.tags.includes('index'), plus: (f) => f.tags.includes('plus'), green: (f) => f.tags.includes('green'), ten: (f) => f.min != null && f.min <= 10, saves: (f) => f.classes.some((c) => c.save) };

/** The date in Finland. */
const today = () => Number(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date()).replace(/-/g, ''));

export function fundsPage() {
  const el = h('div', { class: 'page markets funds' }); const f = { k: '', a: '', t: new Set(), r: 7, q: '', s: 'cost', d: 1 }; const E = {}; let D = null; let S = null; let shown = 0; let visible = false; let ac = null; let busy = false; let list = [];
  const hash = () => { const p = new URLSearchParams(); for (const [k, v] of [['k', f.k], ['a', f.a], ['t', [...f.t].join(',')], ['r', f.r < 7 ? f.r : ''], ['q', f.q], ['s', f.s === 'cost' && f.d === 1 ? '' : `${f.d < 0 ? '-' : ''}${f.s}`]]) if (v) p.set(k, v); const s = p.toString(); return `#/markets/funds${s ? `?${s.replace(/%2C/g, ',')}` : ''}`; };

  function build() {
    E.brief = h('section', { class: 'fn-brief', 'aria-label': t('fn_brief') }); E.kinds = h('div', { class: 'chips scroll fn-kinds', role: 'group', 'aria-label': t('fn_kinds') }); E.parts = h('div', { class: 'chips scroll fn-parts', role: 'group', 'aria-label': t('fn_parts') }); E.more = h('div', { class: 'sws', role: 'group', 'aria-label': t('fn_more') }); E.risk = h('div', { class: 'fn-risk-pick', role: 'group', 'aria-label': t('fn_riskUp') });
    E.q = h('input', { type: 'search', autocomplete: 'off', spellcheck: false, enterkeyhint: 'search', placeholder: t('fn_find'), 'aria-label': t('fn_find'), value: f.q }); E.q.addEventListener('input', () => { f.q = E.q.value.trim(); keep(); choose(); }); E.said = h('p', { class: 'fn-said', role: 'status' }); E.order = h('button', { type: 'button', class: 'pickbtn fn-order', 'aria-haspopup': 'menu', onclick: () => order() });
    E.head = h('div', { class: 'fn-row fn-head', role: 'row' }); E.rows = h('div', { class: 'fn-rows', role: 'rowgroup' }); E.table = h('div', { class: 'fn-table', role: 'table', 'aria-label': t('fn_options') }, h('div', { role: 'rowgroup' }, E.head), E.rows); E.tag = h('b', { class: 'fn-tag num', hidden: true, 'aria-hidden': 'true' }); E.none = h('div');
    E.options = section(t('fn_options'), h('div', { class: 'fn-options' }, h('div', { class: 'fn-pick' }, E.kinds, E.parts, h('div', { class: 'fn-pick-row' }, E.more, E.risk)), h('div', { class: 'fn-bar' }, E.said, E.order), E.table, E.none, E.tag), { class: 'fn-list', tools: h('form', { class: 'brief-find fn-find', role: 'search', onsubmit: (e) => e.preventDefault() }, icon('search'), E.q) });
    el.replaceChildren(h('header', { class: 'air-head' }, marketModes('funds'), h('div', { class: 'sec-tools' }, iconBtn('save', t('saveCsv'), { onclick: save }), iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('tab_funds')) }))), E.brief, E.options, h('div', { class: 'foot-note fn-notes' }, h('p', null, t('fn_note')), h('p', null, t('fn_own'), zh() ? '' : ' ', t('fn_advice')))); E.options.hidden = !D;
    E.rows.addEventListener('pointermove', (e) => { const s = e.target.closest?.('.fn-years'); if (!s || e.pointerType === 'touch') { E.tag.hidden = true; return; } const [y, v] = s.yearAt(e); E.tag.textContent = v == null ? t('fn_noYear', { y }) : t('fn_yearIs', { y, x: pc(v, 1) }); E.tag.hidden = false; const b = E.options.getBoundingClientRect(); const r = s.getBoundingClientRect(); const w = E.tag.offsetWidth; E.tag.style.transform = `translate(${clamp(e.clientX - b.left - w / 2, 0, b.width - w).toFixed(0)}px, ${(r.top - b.top - 27).toFixed(0)}px)`; }); E.rows.addEventListener('pointerleave', () => { E.tag.hidden = true; });
    if (D) { drawBrief(); drawPicks(); choose(); } else wait();
  }
  function wait() { E.load = h('i'); E.brief.replaceChildren(h('p', { class: 'fn-wait' }, t('fn_reading')), h('div', { class: 'fn-load', role: 'progressbar', 'aria-label': t('fn_reading'), 'aria-valuemin': '0', 'aria-valuemax': '100' }, E.load), waiting(6)); }

  // ---- the day in short --------------------------------------------------------------------------------------

  /** What a careful reader would say about the day, by plain rules: broadly up is three in four, still is a twentieth of a per cent. */
  function lead() {
    const say = (x) => { if (!x?.marks.length) return ''; const up = x.marks.filter((v) => v > 0.00005).length / x.marks.length; const down = x.marks.filter((v) => v < -0.00005).length / x.marks.length; const k = t(`fn_${x.k}F`); return Math.abs(x.d1) < 0.0005 ? t('fh_still', { k }) : up >= 0.75 ? t('fh_broadUp', { k }) : down >= 0.75 ? t('fh_broadDown', { k }) : Math.min(up, down) > 0.3 ? t('fh_mixed', { k }) : t(x.d1 > 0 ? 'fh_up' : 'fh_down', { k }); };
    const [a, b] = ['eq', 'bo'].map((k) => say(S.kinds.find((x) => x.k === k))); return [a, zh() || !a ? b : b.replace(/^./, (c) => c.toLowerCase())].filter(Boolean).join(t('fh_and'));
  }
  function drawBrief() {
    const inText = (a) => (a === 'em' ? t('fa_em').toLowerCase() : t(`fa_${a}`)); const k = (id) => S.kinds.find((x) => x.k === id); const eq = S.areas.filter((x) => x.k === 'eq' && !['theme', 'world'].includes(x.a) && THERE(x.d1)).sort((a, b) => b.d1 - a.d1); const late = S.all - S.n; const gap = zh() ? '' : ' ';
    const words = [t(S.flat ? 'fn_count' : 'fn_count0', { n: S.n, up: S.up, down: S.down, flat: S.flat }), eq.length > 2 ? t('fn_edges', { a: inText(eq[0].a), x: pc(eq[0].d1), b: inText(eq[eq.length - 1].a), y: pc(eq[eq.length - 1].d1) }) : '', k('eq') && k('bo') ? t('fn_year', { eq: pc(k('eq').ytd, 1), bo: pc(k('bo').ytd, 1) }) : ''].filter(Boolean).join(gap);
    const dials = S.kinds.map((x) => dial(x, S.top)); const most = Math.max(...[...S.best, ...S.worst].map((x) => Math.abs(x.d1)), 0.0001); const move = (l, none) => (l.length ? h('ol', { class: 'fn-moves' }, l.map((x) => h('li', null, h('a', { href: `#/markets/funds/${x.id}`, title: x.name }, shortName(x.name)), h('i', { class: way(x.d1).trim() }, h('i', { style: { width: `${((Math.abs(x.d1) / most) * 100).toFixed(1)}%` } })), h('b', { class: 'num' }, pc(x.d1))))) : h('p', { class: 'dim' }, none)); E.why = h('div', { class: 'fn-why' }, waiting(3));
    put(E.brief, h('header', { class: 'fn-brief-top' }, h('h2', null, t('fn_brief')), h('span', { class: 'num' }, t('fn_priced', { d: dayText(S.day, true) }))), D.failed ? h('p', { class: 'fn-old' }, t('fn_kept', { t: ago(D.at / 1000) })) : null, h('div', { class: 'fn-cols' },
      h('div', { class: 'fn-main' }, h('p', { class: 'fn-lead' }, lead()), h('p', { class: 'fn-words' }, words, late ? `${gap}${t('fn_late', { n: late })}` : '', closed(today()) && dayBefore(today()) === S.day ? `${gap}${t('fn_closed')}` : ''), h('div', { class: 'fn-dials', role: 'group', 'aria-label': t('fn_dials') }, dials), h('p', { class: 'foot-note' }, t('fn_dialNote'))),
      h('div', { class: 'fn-aside' }, h('div', { class: 'fn-side' }, h('section', null, h('h3', null, t('fn_best')), move(S.best, t('fn_noneUp'))), h('section', null, h('h3', null, t('fn_worst')), move(S.worst, t('fn_noneDown')))), h('section', null, h('h3', null, t('fn_why')), E.why)),
      h('div', { class: 'fn-areas-box' }, h('h3', null, t('fn_areas')), areas(), h('p', { class: 'foot-note' }, t('fn_areasNote')))));
    E.dials = dials; requestAnimationFrame(() => requestAnimationFrame(() => dials.forEach((x) => x.swing()))); why();
  }
  /** One line for each market. The tint goes with the size of the number, column by column. */
  function areas() {
    const cols = ['d1', 'w1', 'm1', 'ytd', 'y1']; const top = Object.fromEntries(cols.map((c) => [c, Math.max(0.0001, ...S.areas.map((x) => Math.abs(x[c]) || 0))])); let kind = ''; const rows = [];
    for (const x of S.areas) { if (x.k !== kind) { kind = x.k; rows.push(AREAS[kind].length ? h('tr', { class: 'fn-kind' }, h('th', { scope: 'rowgroup', colspan: cols.length + 1 }, t(`fn_${kind}F`))) : rows[rows.length - 1]?.className === 'alone' ? '' : h('tr', { class: 'fn-gap', 'aria-hidden': 'true' }, h('td', { colspan: cols.length + 1 }))); } rows.push(h('tr', { class: AREAS[x.k].length ? '' : 'alone', onclick: () => only(x.k, x.a) }, h('th', { scope: 'row' }, h('button', { type: 'button', onclick: (e) => { e.stopPropagation(); only(x.k, x.a); } }, x.a ? t(`fa_${x.a}`) : t(`fn_${x.k}F`)), h('span', { class: 'num' }, String(x.n))), cols.map((c) => h('td', { class: `num c-${c}${way(x[c], c === 'd1' ? 2 : 1)}`, style: THERE(x[c]) ? { '--v': (Math.abs(x[c]) / top[c]).toFixed(3) } : null }, pc(x[c], c === 'd1' ? 2 : 1))))); }
    return h('table', { class: 'fn-areas' }, h('thead', null, h('tr', null, h('th', { scope: 'col' }, t('fn_area')), cols.map((c) => h('th', { scope: 'col', class: `c-${c}` }, t(`p_${c}`))))), h('tbody', null, rows));
  }
  function only(k, a) { f.k = k; f.a = a; f.t.clear(); f.r = 7; f.q = E.q.value = ''; keep(); drawPicks(); choose(); E.options.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }

  /** Prices of that day with their usual reading, and what the papers wrote on it. */
  async function why() {
    const d = S.day; const box = E.why; const say = (r, done) => { if (box !== E.why || !r) return; const q = (k) => r.q[k]; const list = readings(q, r.heads); const prices = ['SPX', 'NDX', 'US10Y', 'EURUSD', 'XAU', 'BRENT'].filter(q); const used = new Set(list.map((x) => x.head?.id)); const heads = r.heads.filter((x) => !used.has(x.id) && x.about.some((k) => ['shares', 'rates', 'growth', 'europe', 'trade'].includes(k))).sort((a, b) => (lang() === 'zh' ? (b.l === 'zh') - (a.l === 'zh') : 0) || b.n - a.n).slice(0, list.length > 2 ? 2 : 4);
      if (!prices.length && !r.heads.length) { if (done) box.replaceChildren(h('p', { class: 'dim' }, t('fn_noWhy'))); return; }
      put(box, prices.length ? h('dl', { class: 'fn-prices' }, prices.map((k) => h('div', null, h('dt', null, nameOf(k)), h('dd', { class: `num${way(k === 'US10Y' ? (Math.abs(q(k)[2]) < 0.005 ? 0 : q(k)[2]) : q(k)[1] / 100)}` }, k === 'US10Y' ? (Math.abs(q(k)[2]) < 0.005 ? '0.00' : signed(q(k)[2], 2)) : pc(q(k)[1] / 100))))) : null, list.length ? h('div', { class: 'reads' }, list.map((x) => h('div', { class: 'read' }, h('p', null, x.text), x.head ? h('a', { href: x.head.url, target: '_blank', rel: 'noopener', lang: x.head.l === 'zh' ? 'zh-CN' : 'en' }, x.head.title, h('span', null, x.head.src)) : null)), h('p', { class: 'foot-note' }, t('fn_whyNote'))) : null, heads.length ? h('ol', { class: 'heads' }, heads.map((x) => headline(x))) : null);
    };
    ac?.abort(); ac = new AbortController(); const s = ac.signal; const r = await call('fnDay', { d, lang: lang() }, { signal: s, onPart: (x) => say(x) }).catch(() => null); if (!s.aborted) say(r || { q: {}, heads: [] }, true);
  }

  // ---- the funds to choose from ------------------------------------------------------------------------------

  const keep = () => { if (visible) note(hash()); };
  function drawPicks() {
    const n = (k) => (k ? D.list.filter((x) => x.kind === k).length : D.list.length); again(E.kinds, ...['', ...KINDS].map((k) => h('button', { type: 'button', class: `chip${f.k === k ? ' on' : ''}`, 'aria-pressed': String(f.k === k), onclick: () => { f.k = k; f.a = ''; keep(); drawPicks(); choose(); } }, t(k ? `fn_${k}` : 'all'), h('span', { class: 'num' }, String(n(k))))));
    const parts = AREAS[f.k] || []; E.parts.hidden = !parts.length; again(E.parts, ...parts.map((a) => h('button', { type: 'button', class: `chip${f.a === a ? ' on' : ''}`, 'aria-pressed': String(f.a === a), onclick: () => { f.a = f.a === a ? '' : a; keep(); drawPicks(); choose(); } }, t(`fa_${a}`))));
    E.more.replaceChildren(...MORE.map((k) => h('button', { type: 'button', class: `sw${f.t.has(k) ? ' on' : ''}`, 'aria-pressed': String(f.t.has(k)), title: t(`fn_${k}S`), onclick: (e) => { if (!f.t.delete(k)) f.t.add(k); e.currentTarget.classList.toggle('on', f.t.has(k)); e.currentTarget.setAttribute('aria-pressed', String(f.t.has(k))); keep(); choose(); } }, h('i', { 'aria-hidden': 'true' }), t(['ten', 'saves'].includes(k) ? `fn_${k}` : `fa_${k}`))));
    again(E.risk, h('span', null, t('fn_riskUp')), h('div', { class: 'fn-steps' }, Array.from({ length: 7 }, (_, i) => h('button', { type: 'button', class: i < f.r ? 'on' : '', 'aria-pressed': String(f.r === i + 1), 'aria-label': t('fn_riskSet', { n: i + 1 }), title: t('fn_riskSet', { n: i + 1 }), onclick: () => { f.r = i + 1; keep(); drawPicks(); choose(); } }, String(i + 1)))));
  }
  function drawHead() {
    again(E.head, ...COLS.map(([k, name, d]) => { const on = f.s === k; return h('div', { role: 'columnheader', class: `c-${k}${on ? ' on' : ''}`, 'aria-sort': on ? (f.d > 0 ? 'ascending' : 'descending') : 'none' }, h('button', { type: 'button', onclick: () => { if (on) f.d *= -1; else { f.s = k; f.d = d; } keep(); choose(true); } }, t(name), h('i', { class: on ? (f.d > 0 ? 'asc' : 'desc') : '', 'aria-hidden': 'true' }))); }), h('div', { role: 'columnheader', class: 'c-years' }, t('fc_years')));
    const label = t(COLS.find(([k]) => k === f.s)[1]); E.order.replaceChildren(h('span', null, t('fn_sortBy')), h('b', null, label), icon('down')); E.table.dataset.m = ['name', 'd1'].includes(f.s) ? 'ytd' : f.s; E.said.replaceChildren(h('b', { class: 'num' }, t('fn_shown', { n: list.length })), h('span', null, `${t('fn_by', { c: !zh() ? label.toLowerCase() : /^\d/.test(label) ? ` ${label}` : label })}${f.s === 'name' ? '' : zh() ? `，${t(f.d > 0 ? 'fn_low' : 'fn_high')}` : `, ${t(f.d > 0 ? 'fn_low' : 'fn_high')}`}`));
  }
  function order() { popover(E.order, (pop) => { pop.append(...COLS.map(([k, name, d]) => menuItem(f.s === k ? 'check' : '', t(name), () => { if (f.s === k) f.d *= -1; else { f.s = k; f.d = d; } keep(); choose(true); }))); }, { label: t('fn_sortBy') }); }
  const row = (x) => h('div', { class: 'fn-row', role: 'row' }, h('div', { role: 'rowheader', class: 'c-name' }, h('a', { href: `#/markets/funds/${x.id}`, title: x.name }, shortName(x.name)), h('span', { class: 'fn-sub' }, sortOf(x).map((s) => h('span', null, s)))), h('div', { role: 'cell', class: 'c-risk' }, lamps(x.risk), h('b', { class: 'num' }, x.risk ?? '–')), h('div', { role: 'cell', class: 'c-cost num' }, x.cost == null ? '–' : `${(x.cost * 100).toFixed(2)}%`), ...['d1', 'ytd', 'y1', 'a5', 'a10'].map((k) => h('div', { role: 'cell', class: `c-${k} num${way(x[k], k === 'd1' ? 2 : 1)}` }, pc(x[k], k === 'd1' ? 2 : 1))), h('div', { role: 'cell', class: 'c-years' }, x.years.v.length ? yearBars(x.years) : ''));
  /** The list as asked for. Lines that stay on the screen slide to their new places. */
  function choose(move = false) {
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean); const find = (x) => { x.find ||= [x.name, x.by, x.house, ...x.classes.map((c) => c.id), ...sortOf(x), t(`fn_${x.kind}F`), ...x.tags.map((k) => t(`fa_${k}`))].join(' ').toLowerCase(); return words.every((w) => x.find.includes(w)); };
    list = D.list.filter((x) => (!f.k || x.kind === f.k) && (!f.a || x.tags.includes(f.a)) && [...f.t].every((k) => meets[k](x)) && (f.r > 6 || (x.risk != null && x.risk <= f.r)) && find(x)).sort((a, b) => { if (f.s === 'name') return f.d * shortName(a.name).localeCompare(shortName(b.name)); const p = a[f.s]; const q = b[f.s]; return THERE(p) !== THERE(q) ? (THERE(p) ? -1 : 1) : f.d * (p - q) || shortName(a.name).localeCompare(shortName(b.name)); });
    const seen = (r) => { const b = r.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight ? b.top : null; }; const was = move && !calm() ? new Map([...E.rows.children].map((r) => [r, seen(r)]).filter(([, y]) => y != null)) : null; drawHead(); sync(E.rows, list, (x) => x.id, row); E.table.hidden = !list.length; E.none.replaceChildren(...(list.length ? [] : [message(t('fn_none'), { label: t('fn_reset'), run: () => { Object.assign(f, { k: '', a: '', r: 7, q: '' }); f.t.clear(); E.q.value = ''; keep(); drawPicks(); choose(); } })]));
    if (was) for (const r of E.rows.children) { const y = seen(r); if (y == null) continue; const from = was.has(r) ? was.get(r) - y : innerHeight / 3; if (Math.abs(from) > 1) r.animate([{ transform: `translateY(${clamp(from, -innerHeight, innerHeight).toFixed(0)}px)`, ...(was.has(r) ? {} : { opacity: 0 }) }, { transform: 'none', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
  }
  function save() { if (!D) return; const keys = ['min', 'risk', 'cost', 'nav', 'date', 'd1', 'w1', 'm1', 'm3', 'm6', 'ytd', 'y1', 'a3', 'a5', 'a10']; const from = Math.min(...list.map((x) => x.years.from)); const last = Math.floor(S.day / 10000); const years = Array.from({ length: Math.max(0, last - from + 1) }, (_, i) => from + i); csv(`nordea-funds-${S.day}.csv`, ['isin', 'fund', 'class', 'kind', ...keys, ...years], list.map((x) => [x.id, x.name, x.letter, t(`fn_${x.kind}F`), ...keys.map((k) => x[k]), ...years.map((y) => x.years.v[y - x.years.from])])); }

  // ---- reading -----------------------------------------------------------------------------------------------

  function got(r) { if (r?.part != null) { E.load.style.transform = `scaleX(${r.part.toFixed(3)})`; E.load.parentElement.setAttribute('aria-valuenow', String(Math.round(r.part * 100))); return; } if (!r) return; const same = shown === r.at && !!r.failed === !!D?.failed; D = r; if (same) return; shown = r.at; S = summary(r); E.options.hidden = false; drawBrief(); drawPicks(); choose(); }
  async function load() { if (busy) return; busy = true; try { got(await call('fnList', {}, { onPart: got })); } catch { if (!D) E.brief.replaceChildren(message(t('fn_lost'), { label: t('retry'), run: () => { wait(); load(); } })); } finally { busy = false; } }
  build();
  return {
    el, tab: 'markets', wide: true, get title() { return t('tab_funds'); },
    show(route) {
      visible = true; const q = route.query; const k = q?.get('k') || ''; const s = /^(-?)(\w+)$/.exec(q?.get('s') || 'cost'); f.k = KINDS.includes(k) ? k : ''; f.a = AREAS[f.k]?.includes(q?.get('a')) ? q.get('a') : ''; f.t = new Set((q?.get('t') || '').split(',').filter((x) => MORE.includes(x))); f.r = clamp(Math.round(Number(q?.get('r'))) || 7, 1, 7); f.q = (q?.get('q') || '').slice(0, 60); f.s = COLS.some(([c]) => c === s?.[2]) ? s[2] : 'cost'; f.d = s?.[1] ? -1 : 1; E.q.value = f.q; if (D) { drawPicks(); choose(); } load();
    },
    hide() { visible = false; }, dispose() { ac?.abort(); }, relabel() { for (const x of D?.list || []) x.find = null; build(); },
  };
}
