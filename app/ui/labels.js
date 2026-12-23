// Two thousand labels, giants and tape labels alike, each with its life on the same scale.
import { h, btn, quiet, icon } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { shuffled } from '../core/util.js';
import { MEDIA, SIZES, opensOn } from '../core/openly.js';
import { rows, message, waiting, section, markPlaying, sharePage, toast, labelHref } from './parts.js';
import { note } from './router.js';
import { landName } from './world.js';
import { recordModes } from './records.js';

const enc = encodeURIComponent; const count = (n) => (n || 0).toLocaleString(lang() === 'zh' ? 'zh-CN' : 'en-GB'); const FROM = 1888; const TO = new Date().getFullYear(); const SORTS = ['size', 'first', 'long', 'name'];
const at = (y) => `${(((y - FROM) / (TO - FROM + 1)) * 100).toFixed(2)}%`;
/** A life: five years to a bar, as tall as it was busy. */
export function lifeLine(x, big = false) {
  const from = x.first; const bars = x.life ? [...x.life].map((c, i) => [FROM + i * 5, parseInt(c, 36)]).filter((b) => b[1]) : []; const el = h('span', { class: `life${big ? ' big' : ''}`, role: 'img', 'aria-label': t('lifeOf', { a: x.first, b: x.last }) });
  if (bars.length) el.append(...bars.map(([y, v]) => h('i', { style: { left: at(Math.max(y, y === bars[0][0] ? Math.min(from, y + 4) : y)), width: `calc(${(500 / (TO - FROM + 1)).toFixed(3)}% - 1px)`, height: `${Math.max(12, (v / 35) * 100).toFixed(0)}%` } }))); else el.append(h('i', { class: 'flat', style: { left: at(x.first), width: `calc(${(((x.last - x.first + 1) / (TO - FROM + 1)) * 100).toFixed(2)}% - 1px)` } }));
  if (big) el.append(...[1900, 1920, 1940, 1960, 1980, 2000, 2020].map((y) => h('b', { class: 'num', style: { left: at(y) } }, String(y)))); return el;
}
const facts = (x) => [x.land ? h('span', null, landName(x.land)) : null, x.style ? h('span', { class: 'dim' }, t(`rs_${x.style}`)) : null, x.net ? h('span', { class: 'dim' }, t('netlabel')) : null];

export function labelsPage() {
  const el = h('div', { class: 'page labels' }); const f = { s: null, y: 0, sort: 'size', q: '' }; const E = {}; let shown = 0; let total = 0; let turn = 0; let seek = 0; let visible = false;
  const hash = () => { const p = new URLSearchParams(); if (f.s != null) p.set('s', SIZES[f.s]); if (f.y) p.set('y', f.y); if (f.sort !== 'size') p.set('o', f.sort); if (f.q) p.set('n', f.q); const s = p.toString(); return `#/labels${s ? `?${s}` : ''}`; };
  function build() {
    E.sizes = h('div', { class: 'chips scroll sizes', role: 'group', 'aria-label': t('bySize') }); E.sorts = h('div', { class: 'seg spans', role: 'group', 'aria-label': t('sortBy') }); E.q = h('input', { type: 'search', class: 'field air-q', placeholder: t('findLabel'), 'aria-label': t('findLabel'), autocomplete: 'off', spellcheck: false, oninput: () => { clearTimeout(seek); seek = setTimeout(() => set({ q: E.q.value.trim() }), 160); } });
    E.year = h('button', { type: 'button', class: 'pickbtn on', hidden: true, onclick: () => set({ y: 0 }) }, h('b'), icon('x')); E.count = h('p', { class: 'foot-note', role: 'status' }); E.list = h('ol', { class: 'firm-list' }); E.more = h('div', { class: 'more-foot' }); E.scale = h('div', { class: 'firm-scale', 'aria-hidden': 'true' }, h('span', { class: 'life' }, [1900, 1925, 1950, 1975, 2000].map((y) => h('b', { class: 'num', style: { left: at(y) } }, String(y)))));
    el.replaceChildren(h('header', { class: 'air-head' }, recordModes('labels')), E.sizes, h('div', { class: 'air-filters' }, E.sorts, E.year, E.q), E.count, E.scale, E.list, E.more); draw();
  }
  function draw() {
    E.sizes.replaceChildren(...[null, 0, 1, 2, 3, 4].map((i) => h('button', { type: 'button', class: `chip size${f.s === i ? ' on' : ''}`, 'aria-pressed': String(f.s === i), title: i == null ? null : t(`sz_${SIZES[i]}_s`), onclick: () => set({ s: i }) }, i == null ? null : h('i', { style: { background: `var(--sz${i})` } }), i == null ? t('all') : t(`sz_${SIZES[i]}`))));
    E.sorts.replaceChildren(...SORTS.map((k) => h('button', { type: 'button', class: f.sort === k ? 'on' : '', 'aria-pressed': String(f.sort === k), onclick: () => set({ sort: k }) }, t(`so_${k}`)))); E.year.hidden = !f.y; E.year.firstChild.textContent = t('activeIn', { y: f.y }); if (document.activeElement !== E.q) E.q.value = f.q;
  }
  const row = (x) => h('li', null, h('a', { class: 'firm', href: labelHref(x.id) }, h('i', { class: 'firm-size', style: { background: `var(--sz${x.s})` }, title: t(`sz_${SIZES[x.s]}`) }), h('b', null, x.name), h('span', { class: 'firm-sub' }, ...facts(x), h('span', { class: 'num dim' }, x.first === x.last ? String(x.first) : `${x.first}–${x.last}`)), lifeLine(x), h('span', { class: 'num firm-n' }, count(x.n))));
  async function load(more = false) {
    const my = ++turn; if (!more) shown = 0; const r = await call('labFind', { q: f.q, s: f.s, y: f.y, sort: f.sort, from: shown, n: 60 }).catch(() => null); if (my !== turn) return; if (!r) { E.list.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => load() })); return; }
    total = r.total; shown += r.list.length; const li = r.list.map(row); if (more) E.list.append(...li); else E.list.replaceChildren(...li); E.count.textContent = t('labelsShown', { n: count(total) }); E.more.replaceChildren(...(shown < total ? [btn(t('moreLabels'), { class: 'ghost', onclick: () => load(true) })] : [])); if (!total) E.list.replaceChildren(message(t('noLabel')));
  }
  function set(v) { Object.assign(f, v); draw(); if (visible) note(hash()); load(); }
  build();
  return { el, tab: 'records', get title() { return t('mode_labels'); }, show(route) { visible = true; const q = route.query; Object.assign(f, { s: SIZES.includes(q?.get('s')) ? SIZES.indexOf(q.get('s')) : null, y: Number(q?.get('y')) || 0, sort: SORTS.includes(q?.get('o')) ? q.get('o') : 'size', q: q?.get('n') || '' }); draw(); load(); }, hide() { visible = false; }, relabel() { build(); load(); } };
}

export function labelPage(route) {
  const id = route.args[0]; const el = h('div', { class: 'page label-page' }, waiting(6)); let x = null; let shown = []; let page = 0; const E = {};
  async function draw() {
    try { x = await call('labOne', { id }); } catch { el.replaceChildren(h('header', { class: 'air-head' }, recordModes('labels')), message(t('noLabel'))); return; }
    const sum = x.media ? [...x.media].reduce((a, c) => a + parseInt(c, 36), 0) || 1 : 0; const mix = x.media ? [...x.media].map((c, i) => [MEDIA[i], parseInt(c, 36) / sum]).filter((m) => m[1] >= 0.02).sort((a, b) => b[1] - a[1]) : []; E.list = h('div', null, waiting(4));
    el.replaceChildren(h('header', { class: 'air-head' }, recordModes('labels')), h('header', { class: 'hero label-hero' }, h('div', { class: 'hero-text' }, h('h1', { class: 'hero-name' }, x.name), h('p', { class: 'facts' }, h('span', null, h('i', { class: 'firm-size', style: { background: `var(--sz${x.s})` } }), t(`sz_${SIZES[x.s]}`)), ...facts(x), h('span', { class: 'num' }, `${x.first}–${x.last}`), h('span', { class: 'num' }, t(x.net ? 'releasesHere' : 'releasesKnown', { n: count(x.n) })), h('a', { class: 'lic', href: x.net ? `https://archive.org/details/${enc(id.slice(2))}` : `https://www.discogs.com/label/${x.no}`, target: '_blank', rel: 'noopener' }, x.net ? 'Internet Archive' : 'Discogs')),
      h('div', { class: 'acts' }, btn(t('play'), { onclick: () => { if (!shown.length) { toast(t('nothingOfLabel')); return; } player.engine.unlock(); player.playList(shuffled(shown), 0, { from: { title: x.name, href: labelHref(id) } }); } }, 'play'), quiet(t('share'), { onclick: () => sharePage(labelHref(id), x.name) }, 'share')))), lifeLine(x, true),
      mix.length ? h('ul', { class: 'mix' }, mix.map(([m, v]) => h('li', { style: { flex: `${(v * 100).toFixed(1)} 1 34px` } }, h('i'), h('b', null, t(`md_${m}`)), h('span', { class: 'num' }, `${Math.round(v * 100)}%`)))) : '', section(t('hearLabel'), E.list)); load();
  }
  async function load() {
    const r = await call('labMore', { id, page: ++page }).catch(() => null); if (!r) { E.list.replaceChildren(message(t('loadFailed', { name: 'Internet Archive' }), { label: t('retry'), run: () => { page--; load(); } })); return; } const have = new Set(shown.map((z) => z.key)); const add = r.list.filter((z) => !have.has(z.key)); shown = [...shown, ...add];
    if (!shown.length) { const free = x.net ? null : opensOn(x.first); E.list.replaceChildren(message(free ? t('labelLocked', { y: free.slice(0, 4) }) : t('nothingOfLabel'))); return; }
    if (page === 1) { E.ol = rows(shown, { tracks: () => shown }); E.foot = h('div', { class: 'more-foot' }); E.list.replaceChildren(E.ol, E.foot); } else E.ol.append(...rows(add).children); E.foot.replaceChildren(...(r.more ? [btn(t('moreRecordings'), { class: 'ghost', onclick: (e) => { e.currentTarget.disabled = true; load(); } })] : [])); markPlaying();
  }
  draw(); return { el, tab: 'records', get title() { return x?.name || t('mode_labels'); }, relabel() { page = 0; shown = []; draw(); } };
}
