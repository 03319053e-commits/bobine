// Live radio from everywhere: a world-shaped dial, filters, and the stations they leave.
// The list of stations lives in the worker; this page only knows where the places are.
import { h, btn, iconBtn, quiet, icon, calm, narrow } from './dom.js';
import { t, lang, compact } from '../i18n.js';
import { call } from '../client.js';
import { likes, settings, saveSettings } from '../store.js';
import * as player from '../player.js';
import { STYLE_ORDER, CONTINENTS } from '../core/stations.js';
import { rows, message, waiting, popover, toast, markPlaying, sharePage } from './parts.js';
import { note, bus as routes } from './router.js';
import { Dial } from './dial.js';
import { clock, timeText, timeIn, dayWord, placeName, landName, langName } from './world.js';

const { engine } = player;
export const PARTS = ['dawn', 'day', 'evening', 'night'];

/** The switch at the top of every radio page. */
export const modes = (on) => h('nav', { class: 'modes', 'aria-label': t('radio') }, [['live', '#/radio'], ['past', '#/radio/past']].map(([k, u]) => h('a', { href: u, class: `mode${k === on ? ' on' : ''}`, 'aria-current': k === on ? 'page' : null }, t(`mode_${k}`))));

/** A button that opens a list to choose from. `load()` → [{ v, label, n, group, find }] */
export function chooser({ name, any, value, label, load, tabs, on }) {
  const text = h('b', null, ''); const el = h('button', { type: 'button', class: 'pickbtn', 'aria-haspopup': 'dialog' }, h('span', null, name), text, icon('down'));
  const draw = () => { const v = value(); text.textContent = v ? label(v) : any; el.classList.toggle('on', !!v); };
  el.addEventListener('click', () => popover(el, (pop, close) => {
    const list = h('div', { class: 'pick-list', role: 'listbox', 'aria-label': name }); const field = h('input', { type: 'search', class: 'menu-input', placeholder: t('findInList'), 'aria-label': t('findInList'), autocomplete: 'off', ...(narrow() ? {} : { autofocus: true }) }); let items = []; let tab = tabs?.find((x) => x.v === value() || x.has?.(value()))?.v || '';
    const choose = (v) => { close(); on(v); };
    const show = () => {
      const q = field.value.trim().toLowerCase(); const out = items.filter((x) => (!tab || q || x.group === tab) && (!q || x.find.includes(q)));
      list.replaceChildren(...(q ? [] : [option({ v: tab, label: tab ? t('allOf', { name: label(tab) }) : any, n: tab ? items.filter((x) => x.group === tab).reduce((a, x) => a + x.n, 0) : null })]), ...out.map(option), ...(q && !out.length ? [h('p', { class: 'msg' }, t('noMatchInList'))] : []));
      strip?.querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.v === tab)); b.classList.toggle('on', b.dataset.v === tab); });
      pop.place?.();
    };
    const option = (x) => h('button', { type: 'button', role: 'option', 'aria-selected': String((value() || '') === x.v), class: `menu-item${(value() || '') === x.v ? ' accent' : ''}`, onclick: () => choose(x.v) }, h('span', { class: 'menu-label' }, x.label), x.n != null ? h('span', { class: 'menu-meta num' }, String(x.n)) : null);
    const strip = tabs ? h('div', { class: 'seg pick-tabs' }, [{ v: '', label: t('all') }, ...tabs].map((x) => h('button', { type: 'button', dataset: { v: x.v }, onclick: () => { tab = x.v; field.value = ''; show(); list.scrollTop = 0; } }, x.label))) : null;
    field.addEventListener('input', show);
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button')?.click(); } else if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); } });
    list.addEventListener('keydown', (e) => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const l = [...list.querySelectorAll('button')]; const i = l.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1); (l[i] || field).focus(); });
    pop.append(field, ...(strip ? [strip] : []), list); list.append(waiting(4));
    load().then((x) => { items = x; show(); }).catch(() => list.replaceChildren(message(t('loadFailedShort'))));
  }, { cls: 'picker', role: 'dialog', label: name, start: true }));
  draw(); el.draw = draw;
  return el;
}
const byCount = (a, b) => b.n - a.n;
/** Countries with how many each has, for a chooser; grouped by continent. */
export const landItems = (counts, groupOf) => Object.entries(counts).map(([v, n]) => ({ v, n, label: landName(v), group: `@${groupOf(v)}`, find: `${landName(v)} ${v} ${new Intl.DisplayNames(['en'], { type: 'region' }).of(v)}`.toLowerCase() })).sort(byCount);
export const langItems = (counts) => Object.entries(counts).map(([v, n]) => ({ v, n, label: langName(v), find: `${langName(v)} ${v} ${new Intl.DisplayNames(['en'], { type: 'language' }).of(v)}`.toLowerCase() })).sort(byCount);

const shuffleIcon = () => icon('shuffle');
let world = null; const openWorld = () => (world ||= call('airOpen').catch((e) => { world = null; throw e; }));
let toured = false;

export function radioPage() {
  const el = h('div', { class: 'page radio-page' }); const f = { style: '', land: '', lang: '', part: '', loss: false, q: '' };
  let w = null; let dial = null; let here = -1; let turn = 0; let seek = 0; let found = { total: 0, off: 0 }; let shown = []; let wide = false; let onAir = false; let pulse = 0; let ready = null; let visible = false; let moreAt = -1; let wanted = ''; let picked = 0;
  const E = {};

  const isOn = () => player.current()?.src === 'radio' && engine.wantPlay;
  const nameOf = (i) => { const p = w.names[i]; return lang() === 'zh' ? p[1] || p[0] : p[0]; };
  const placeOf = (i) => { const p = w.names[i]; return { town: { en: p[0], zh: p[1] || p[0] }, cc: p[2], tz: p[3] }; };
  const filtered = () => !!(f.style || f.land || f.lang || f.part || f.loss || f.q);
  const hash = () => { const p = new URLSearchParams(); if (f.style) p.set('s', f.style); if (f.land) p.set('c', f.land); if (f.lang) p.set('l', f.lang); if (f.part) p.set('t', f.part); if (f.loss) p.set('hq', '1'); if (f.q) p.set('n', f.q); const s = p.toString().replace(/%40/g, '@'); return `#/radio${s ? `?${s}` : ''}`; };
  const read = (q) => { const v = { style: q?.get('s') || '', land: q?.get('c') || '', lang: q?.get('l') || '', part: q?.get('t') || '', loss: q?.get('hq') === '1', q: q?.get('n') || '' }; if (v.style && !STYLE_ORDER.includes(v.style)) v.style = ''; if (v.part && !PARTS.includes(v.part)) v.part = ''; return v; };

  // ---- drawing ---------------------------------------------------------------------------

  function build() {
    E.styles = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('byStyle') });
    E.land = chooser({ name: t('byLand'), any: t('anywhere'), value: () => f.land, label: landName, on: (v) => set({ land: v }), tabs: CONTINENTS.map((c) => ({ v: `@${c}`, label: t(`cont_${c}`), has: (x) => x && x[0] !== '@' && groupOf(x) === c })), load: async () => landItems((await call('airFacets', { f })).land, groupOf) });
    E.lang = chooser({ name: t('byLang'), any: t('anyLang'), value: () => f.lang, label: langName, on: (v) => set({ lang: v }), load: async () => langItems((await call('airFacets', { f })).lang) });
    E.part = h('button', { type: 'button', class: 'pickbtn', 'aria-haspopup': 'menu', onclick: () => popover(E.part, (pop, close) => pop.append(h('div', { class: 'menu-head' }, t('partNote')), ...['', ...PARTS].map((p) => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(f.part === p), class: `menu-item${f.part === p ? ' accent' : ''}`, onclick: () => { close(); set({ part: p }); } }, h('span', { class: 'menu-label' }, p ? t(`part_${p}`) : t('anyTime')), p ? h('span', { class: 'menu-meta num' }, t(`part_${p}_h`)) : null))), { label: t('byPart'), start: true }) }, h('span', null, t('byPart')), E.partText = h('b'), icon('down'));
    E.loss = h('button', { type: 'button', class: 'flip', onclick: () => set({ loss: !f.loss }), title: t('lossRadio') }, h('i', { class: 'bat', 'aria-hidden': 'true' }), h('span', null, t('lossOnly')));
    E.q = h('input', { type: 'search', class: 'field air-q', placeholder: t('findStation'), 'aria-label': t('findStation'), autocomplete: 'off', spellcheck: false, oninput: () => { clearTimeout(seek); seek = setTimeout(() => set({ q: E.q.value.trim() }), 220); } });
    E.reset = quiet(t('clearFilters'), { onclick: () => { E.q.value = ''; set({ style: '', land: '', lang: '', part: '', loss: false, q: '' }); } });
    E.plate = h('div', { class: 'plate' }, h('div', { class: 'dial waiting' }));
    E.here = h('section', { class: 'here', 'aria-label': t('atNeedle') });
    E.tick = h('p', { class: 'air-tick' });
    E.presets = h('div', { class: 'presets' });
    E.list = h('div', { class: 'air-list' });
    const head = h('header', { class: 'air-head' }, modes('live'), h('div', { class: 'sec-tools' }, E.reset, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('radio')) })));
    el.replaceChildren(head, E.styles, h('div', { class: 'air-filters' }, h('div', { class: 'picks' }, E.land, E.lang, E.part, E.loss), E.q), E.plate, E.tick, E.here, E.presets, E.list);
    if (w) mount();
    drawFilters(); drawPresets();
  }
  const groupOf = (cc) => w?.group?.[cc];
  function drawFilters() {
    E.styles.replaceChildren(...['', ...STYLE_ORDER].map((k) => h('button', { type: 'button', class: `chip${f.style === k ? ' on' : ''}`, 'aria-pressed': String(f.style === k), onclick: () => set({ style: f.style === k ? '' : k }) }, k ? t(`st_${k}`) : t('all'))));
    E.styles.querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    E.land.draw(); E.lang.draw(); E.partText.textContent = f.part ? t(`part_${f.part}`) : t('anyTime'); E.part.classList.toggle('on', !!f.part); E.loss.setAttribute('aria-pressed', String(f.loss)); E.reset.hidden = !filtered(); if (document.activeElement !== E.q) E.q.value = f.q;
  }
  function drawPresets() {
    const l = likes.all().filter((x) => x.kind === 'station').slice(0, 12); E.presets.hidden = !l.length; if (!l.length) return;
    E.presets.replaceChildren(h('span', { class: 'presets-name' }, t('presets')), h('div', { class: 'chips scroll' }, l.map((x) => h('button', { type: 'button', class: `chip preset${player.current()?.key === x.key ? ' on' : ''}`, title: placeName(x) || x.artist, onclick: () => { engine.unlock(); player.playList(l, l.indexOf(x), { from: { title: t('presets'), href: '#/library/likes' } }); } }, x.title))));
  }

  // ---- the dial ---------------------------------------------------------------------------------

  function mount() {
    dial?.dispose();
    dial = new Dial({ label: t('dialLabel'), zh: lang() === 'zh', name: (i, n) => (n ? `${nameOf(i)} ${n}` : nameOf(i)), time: timeIn, on: { settle, pass, tap: (i, how) => { if (how === 'key' || i === here) listen(); else { engine.unlock(); dial.tune(i, { by: 'tap', s: Math.max(dial.cam.s, dial.min * 2) }); } }, drag: (on) => { if (on) onAir = isOn(); }, hush } });
    E.dial = dial; dial.places(w.lat, w.lon);
    const zoom = h('div', { class: 'dial-zoom' }, iconBtn('plus', t('zoomIn'), { onclick: () => dial.zoom(1.8) }), iconBtn('minus', t('zoomOut'), { onclick: () => dial.zoom(1 / 1.8) }));
    dial.el.append(zoom); E.plate.replaceChildren(dial.el);
  }
  /** While the sheet moves: the name under the needle, and how far off station it is. */
  function pass(i) { if (i >= 0 && i !== here) { here = i; drawHere(null); } }
  function hush(x) {
    if (!onAir) return; const mine = player.current()?.town; const same = here >= 0 && mine && w.names[here][0] === mine.en && w.names[here][2] === player.current().cc;
    engine.detune(same ? x : Math.max(0.5, x), settings.hiss);
  }
  async function settle(i, by) {
    here = i; const my = ++turn; const before = picked; const wants = by === 'tap' || by === 'random' || (onAir && by === 'drag') || (isOn() && (by === 'key' || by === 'step'));
    if (i < 0) { drawHere([]); if (onAir) { engine.detune(0); onAir = false; } return; }
    drawHere(null); let r; try { r = await call('airPlace', { f, i }); } catch { return; } if (my !== turn) return;
    if (E.first) { const k = r.list.findIndex((x) => x.key === E.first); if (k > 0) r.list.unshift(...r.list.splice(k, 1)); if (by !== 'link') E.first = null; }
    drawHere(r.list, r.others);
    if (wants && before === picked && r.list.length) {
      const cur = player.current()?.key; const k = by === 'random' && E.pick ? r.list.findIndex((x) => x.key === E.pick) : 0; E.pick = null;
      if (by !== 'random' && r.list.some((x) => x.key === cur) && isOn()) engine.detune(0); else { if (engine.ctx && settings.hiss) engine.detune(0.6); start(r.list, Math.max(0, k)); }
    } else if (onAir) engine.detune(0);
    onAir = false;
  }
  function start(list, i = 0) { E.mine = list[i].key; player.playList(list, i, { from: { title: here >= 0 ? placeName(placeOf(here)) : t('radio'), href: hash() } }); }
  function listen() { const l = E.local || []; if (!l.length) return; engine.unlock(); if (isOn() && l.some((x) => x.key === player.current().key)) player.pause(); else start(l, 0); }
  const step = (dx) => { engine.unlock(); const i = dial.next(dx, 0); if (i >= 0) { onAir = isOn(); dial.tune(i, { by: 'step' }); } };
  async function random() { engine.unlock(); const x = await call('airRandom', { f }).catch(() => null); if (!x) return; const i = find(x); if (i < 0) { player.playList([x], 0); toast(x.title); return; } E.pick = x.key; dial.tune(i, { by: 'random', s: Math.max(dial.min * 1.9, Math.min(dial.cam.s, dial.min * 4)) }); }
  const find = (x) => (x?.town ? w.names.findIndex((n) => n[0] === x.town.en && n[2] === x.cc) : -1);

  /** A link to one station: turn there and have it ready to play. */
  async function goTo(id) {
    const x = await call('airStation', { id }).catch(() => null); if (!x) { toast(t('stationGone')); return false; }
    const i = find(x); const list = i < 0 ? [x] : (await call('airPlace', { f: {}, i })).list; E.first = x.key;
    if (!engine.playing) player.cueList(list, Math.max(0, list.findIndex((s) => s.key === x.key))); else if (player.current()?.key !== x.key) toast(t('foundStation', { name: x.title }));
    if (i >= 0) dial.tune(i, { by: 'link', s: Math.max(dial.cam.s, dial.min * 3) });
    return i >= 0;
  }

  /** What the needle points at. */
  function drawHere(list, others = 0) {
    if (here < 0) { E.local = []; E.here.replaceChildren(h('div', { class: 'here-top' }, clock(null, 'big'), h('div', { class: 'here-text' }, h('h2', { class: 'here-name' }, t('openSea')), h('p', { class: 'here-sub' }, t('openSeaNote'))), tools())); return; }
    const p = placeOf(here); const d = dayWord(p.tz);
    const top = h('div', { class: 'here-top' }, clock(p.tz, 'big'), h('div', { class: 'here-text' }, h('h2', { class: 'here-name' }, nameOf(here)), h('p', { class: 'here-sub' }, nameOf(here) === landName(p.cc) ? null : h('span', null, landName(p.cc)), h('span', null, timeText(p.tz), d ? ` ${d}` : ''), list ? h('span', null, t('stationsN', { n: list.length })) : null)), tools());
    if (!list) { if (E.top) { E.top.replaceWith(top); E.top = top; } else E.here.replaceChildren(E.top = top); return; }
    E.local = list; const few = wide ? list : list.slice(0, narrow() ? 3 : 4);
    E.here.replaceChildren(E.top = top, list.length ? h('div', { class: 'cols' }, rows(few, { tracks: () => list, origin: false, place: false })) : h('p', { class: 'msg' }, t('noneHere', { n: others }), h('button', { type: 'button', class: 'linkish', onclick: () => E.reset.click() }, t('clearFilters'))),
      ...(list.length > few.length ? [quiet(t('allHere', { n: list.length }), { class: 'here-more', onclick: () => { wide = true; drawHere(list, others); } })] : list.length && others && filtered() ? [h('p', { class: 'foot-note' }, t('othersHere', { n: others }))] : []));
    markPlaying();
  }
  const tools = () => h('div', { class: 'here-tools' }, iconBtn('back', t('nextWest'), { onclick: () => step(-1) }), iconBtn('fwd', t('nextEast'), { onclick: () => step(1) }), btn(t('surprise'), { class: 'small ghost', onclick: random }, 'shuffle'));

  // ---- finding -------------------------------------------------------------------------------------

  /** Change the filters: the dots, the place under the needle and the list all follow. */
  async function set(v, { move = true } = {}) {
    const land = f.land; Object.assign(f, v); drawFilters(); if (visible) note(hash());
    if (!w) return;
    const my = ++turn; shown = []; moreAt = -1;
    let r; try { r = await call('airFind', { f, n: 40 }); } catch { E.list.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => set({}) })); return; }
    if (my !== turn) return;
    found = r; shown = r.list; dial.show(r.counts); drawList();
    if (move) { // go and look at it, and always come to rest on a town
      // A name leads to its best-known station, a language to its busiest town, a style to the nearest one.
      if (f.land && f.land !== land) { const ids = []; for (let i = 0; i < w.n; i++) if (r.counts[i] && (f.land[0] === '@' ? w.group[w.names[i][2]] === f.land.slice(1) : w.names[i][2] === f.land)) ids.push(i); const to = dial.frame(ids); if (to) { dial.tune(f.land[0] === '@' ? to.mid : to.top, { by: 'filter', s: to.s }); return; } }
      if (!(here >= 0 && r.counts[here])) { const i = v.q ? r.list.map(find).find((k) => k >= 0) ?? -1 : v.lang ? dial.order[0] ?? -1 : dial.find(dial.cam.x, dial.cam.y, 1e5); if (i >= 0) { dial.tune(i, { by: 'filter' }); return; } }
    }
    if (here >= 0) settle(here, 'filter');
  }
  function drawList() {
    const box = h('div', { class: 'cols' }, rows(shown, { tracks: () => shown, origin: false })); const n = found.total;
    const title = filtered() ? t('matching') : t('mostPlayed');
    const foot = h('div', { class: 'more-foot' });
    const drawFoot = () => {
      if (shown.length < n) foot.replaceChildren(btn(t('moreStations'), { class: 'ghost', onclick: async (e) => { e.currentTarget.disabled = true; const more = await call('airPage', { f, from: shown.length, n: 60 }).catch(() => []); add(more); } }));
      else if (moreAt !== null) foot.replaceChildren(h('p', { class: 'foot-note' }, t('directoryNote', { n: compact(w.listed) })), btn(t('askDirectory'), { class: 'ghost', onclick: async (e) => { e.currentTarget.disabled = true; try { const r = await call('airMore', { f, from: Math.max(0, moreAt) }); moreAt = r.more ? r.next : null; if (!r.list.length && moreAt !== null) { drawFoot(); return; } if (!r.list.length) toast(t('thatsAllStations')); add(r.list); } catch { toast(t('loadFailed', { name: 'Radio Browser' })); drawFoot(); } } }));
      else foot.replaceChildren(h('p', { class: 'foot-note' }, t('thatsAllStations')));
    };
    const add = (list) => { const ol = box.querySelector('ol'); const from = shown.length; shown = [...shown, ...list]; ol.append(...rows(list, { origin: false }).children); drawFoot(); markPlaying(); if (from && list.length) ol.children[from]?.querySelector('.row-hit')?.focus({ preventScroll: true }); };
    drawFoot();
    E.list.replaceChildren(h('section', { class: 'sec' }, h('header', { class: 'sec-head' }, h('h2', { class: 'sec-title' }, title), h('span', { class: 'sec-count num', role: 'status' }, t('stationsN', { n })), h('p', { class: 'sec-note' }, filtered() ? '' : t('radioNote', { n: compact(w.total), m: w.lands }))), n ? box : message(t('noStations'), filtered() ? { label: t('clearFilters'), run: () => E.reset.click() } : null), foot));
    markPlaying();
  }

  // ---- life -------------------------------------------------------------------------------------------

  const onTrack = () => {
    // Chosen somewhere else, from a list or a preset: whatever the dial was about to play no longer counts.
    const x = player.current(); const mine = x?.key === E.mine; if (!mine) { picked++; onAir = false; if (engine.near < 1) engine.detune(0); }
    drawPresets(); if (!visible || !w || x?.src !== 'radio') return; const i = find(x);
    if (i >= 0 && !dial.dragging && (mine ? i !== here && !dial.anim : i !== here || dial.anim)) dial.tune(i, { by: 'follow', s: Math.max(dial.cam.s, dial.min * 1.9) });
  };
  const onState = (e) => { if ((e.detail === 'playing' || e.detail === 'error' || e.detail === 'paused') && engine.near < 1 && !dial?.dragging) engine.detune(0); };
  player.bus.addEventListener('track', onTrack); player.bus.addEventListener('state', onState);
  async function beat() { // who else is listening
    clearTimeout(pulse); if (!visible || document.hidden || calm()) { pulse = setTimeout(beat, 20000); return; }
    try { const l = await call('airPulse'); l.slice(0, 24).forEach((x, k) => setTimeout(() => { if (!visible) return; dial.pulse(x.i); if (k % 4 === 0) E.tick.replaceChildren(h('span', null, t('justNow')), h('button', { type: 'button', class: 'linkish', onclick: () => { engine.unlock(); player.playList([x.track], 0); } }, x.track.title), h('span', { class: 'dim' }, placeName(x.track))); }, k * 900)); } catch { /* it's only decoration */ }
    pulse = setTimeout(beat, 24000);
  }
  async function begin() {
    try { w = await openWorld(); } catch { E.plate.replaceChildren(message(t('radioFailed'), { label: t('retry'), run: () => { E.plate.replaceChildren(h('div', { class: 'dial waiting' })); begin(); } })); return; }
    const { continentOf } = await import('../core/stations.js'); w.group = {}; for (const n of w.names) w.group[n[2]] = continentOf(n[2]);
    mount(); await set({}, { move: false });
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone; let home = -1; const cur = find(player.current());
    for (let i = 0; i < w.n; i++) if (w.names[i][3] === zone && found.counts[i] && (home < 0 || found.counts[i] > found.counts[home])) home = i;
    if (wanted) { const id = wanted; wanted = ''; toured = true; if (await goTo(id)) return; }
    if (f.land) { const l = f.land; f.land = ''; set({ land: l }); return; }
    if (cur >= 0) home = cur; if (home < 0) home = w.names.findIndex((n) => n[0] === 'London');
    dial.cam.x = dial.px[home] - 18; dial.cam.y = 22; requestAnimationFrame(() => setTimeout(() => dial.tune(home, { by: 'home', s: dial.min * 3 }), toured || calm() ? 0 : 420)); toured = true;
  }

  build();
  return {
    el, tab: 'radio', get title() { return t('radio'); },
    show(route) { visible = true; const v = read(route.query); wanted = route.query?.get('i') || ''; if (ready && wanted) { const id = wanted; wanted = ''; set(v, { move: false }).then(() => goTo(id)); return; } if (!ready) { Object.assign(f, v); drawFilters(); ready = begin(); } else if (JSON.stringify(v) !== JSON.stringify(f)) set(v); else { drawPresets(); onTrack(); } clearTimeout(pulse); pulse = setTimeout(beat, 6000); if (dial) dial.paint(); },
    hide() { visible = false; clearTimeout(pulse); if (engine.near < 1) engine.detune(0); },
    dispose() { this.hide(); dial?.dispose(); player.bus.removeEventListener('track', onTrack); player.bus.removeEventListener('state', onState); },
    relabel() { const cam = dial && { ...dial.cam }; build(); if (!w) return; dial.cam = cam; set({}, { move: false }); },
  };
}
