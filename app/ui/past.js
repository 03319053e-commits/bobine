// Channels of the past: days that run by the clock again, a map with a year scale, and
// stations that keep their programmes at the Internet Archive.
import { h, btn, iconBtn, quiet, icon, narrow } from './dom.js';
import { t, lang, compact } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { pad2, fmtTime } from '../core/util.js';
import { rows, message, waiting, waitingTiles, shelf, section, toast, markPlaying, sharePage } from './parts.js';
import { go, note } from './router.js';
import { Dial } from './dial.js';
import { modes, chooser, landItems, langItems } from './radio.js';
import { placeName, landName, langName, dateText } from './world.js';
import { setYear, door, doors } from './when.js';
import { continentOf, CONTINENTS } from '../core/stations.js';

const { engine } = player;
const KINDS = ['world', 'event', 'music', 'drama', 'speech', 'talk', 'art', 'pirate', 'signal'];
const enc = encodeURIComponent;
let store = null; const openPast = () => (store ||= call('pastOpen').catch((e) => { store = null; throw e; }));
const hhmm = (secs) => { const m = Math.floor(secs / 60) % 1440; return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; };
const nameOf = (id) => t(`ch_${id}`);

/** Join a channel where it is now, or from the top. */
async function playChannel(id, { top = false, k = null } = {}) {
  engine.unlock();
  try {
    const c = await call('pastChannel', { id }); const n = c.now; const i = k ?? (top ? 0 : n.k);
    if (!top && k == null && n.off) toast(t('signedOff', { time: hhmm(n.until) }));
    player.playList(c.tracks, i, { at: top || k != null || n.off ? 0 : n.at, from: { title: nameOf(id), href: `#/radio/channel/${id}` } });
  } catch { toast(t('loadFailed', { name: 'Internet Archive' })); }
}

/** The front of a channel: a tape box with its year, and what it is playing. */
function channelBox(c) {
  const bar = h('i'); const what = h('span', { class: 'era-what' }); const el = h('article', { class: 'tile channel' },
    h('div', { class: 'box-art' }, h('span', { class: 'era-label' }, h('b', { class: 'num' }, c.year.slice(0, 4)), h('span', { class: 'num' }, c.date ? c.date.slice(5).replace('-', '.') : c.year.length > 4 ? `–${c.year.slice(5)}` : ' ')), h('span', { class: 'era-now' }, h('small', null, c.clock ? t('nowThen') : t('nowOn')), what, h('span', { class: 'era-bar' }, bar))),
    h('a', { class: 'tile-hit', href: `#/radio/channel/${enc(c.id)}`, 'aria-label': nameOf(c.id) }), iconBtn('play', t('playTitle', { title: nameOf(c.id) }), { class: 'tile-play', onclick: (e) => { e.stopPropagation(); playChannel(c.id); } }),
    h('p', { class: 'tile-title' }, nameOf(c.id)), h('p', { class: 'tile-sub' }, t(`ch_${c.id}_s`)));
  el.tell = (n) => { what.textContent = n.off ? t('offUntil', { time: hhmm(n.until) }) : n.title.replace(/^(Command Performance|Jubilee|One Night Stand|G\.I\. Jive|X Minus One|Dimension X|The Mercury Theatre on the Air|Ode to Gravity|Geek of the Week):\s*(no\. \w+, )?/, ''); bar.style.transform = `scaleX(${n.off ? 0 : Math.min(1, n.at / (n.secs || 1)).toFixed(3)})`; };
  el.tell(c.now); el.id2 = c.id;
  return el;
}

export function pastPage() {
  const el = h('div', { class: 'page radio-page past' }); const g = { from: 0, land: '', lang: '', kind: '', q: '', day: '' };
  let w = null; let dial = null; let here = -1; let turn = 0; let visible = false; let timer = 0; let seek = 0; let shown = []; let total = 0; let ready = null; const E = {};
  const label = (i) => { const p = w.names[i]; return lang() === 'zh' ? p[1] || p[0] : p[0]; };
  const hash = () => { const p = new URLSearchParams(); if (g.from) p.set('y', g.from); if (g.kind) p.set('k', g.kind); if (g.land) p.set('c', g.land); if (g.lang) p.set('l', g.lang); if (g.q) p.set('n', g.q); if (g.day) p.set('d', g.day); const s = p.toString().replace(/%40/g, '@'); return `#/radio/past${s ? `?${s}` : ''}`; };
  const read = (q) => ({ from: +q?.get('y') || 0, land: q?.get('c') || '', lang: q?.get('l') || '', kind: KINDS.includes(q?.get('k')) ? q.get('k') : '', q: q?.get('n') || '', day: /^\d\d-\d\d$/.test(q?.get('d') || '') ? q.get('d') : '' });

  function build() {
    E.shelf = h('div', { class: 'channels' }, waitingTiles(6)); E.kinds = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('byKind') });
    E.land = chooser({ name: t('byLand'), any: t('anywhere'), value: () => g.land, label: landName, on: (v) => set({ land: v }), tabs: CONTINENTS.map((c) => ({ v: `@${c}`, label: t(`cont_${c}`), has: (x) => x && x[0] !== '@' && continentOf(x) === c })), load: async () => landItems((await call('pastFacets', { g })).land, continentOf) });
    E.lang = chooser({ name: t('byLang'), any: t('anyLang'), value: () => g.lang, label: langName, on: (v) => set({ lang: v }), load: async () => langItems((await call('pastFacets', { g })).lang) });
    E.q = h('input', { type: 'search', class: 'field air-q', placeholder: t('findPast'), 'aria-label': t('findPast'), autocomplete: 'off', spellcheck: false, oninput: () => { clearTimeout(seek); seek = setTimeout(() => set({ q: E.q.value.trim() }), 220); } });
    E.day = h('button', { type: 'button', class: 'pickbtn', onclick: () => set({ day: g.day ? '' : `${pad2(new Date().getMonth() + 1)}-${pad2(new Date().getDate())}`, from: 0 }) }, icon('clock'), h('b', null, t('sameDay')));
    E.reset = quiet(t('clearFilters'), { onclick: () => { E.q.value = ''; set({ from: 0, land: '', lang: '', kind: '', q: '', day: '' }); } });
    E.year = h('output', { class: 'band-year num' }); E.bars = h('div', { class: 'band-bars', 'aria-hidden': 'true' }); E.range = h('input', { type: 'range', class: 'band-range', step: '1', 'aria-label': t('yearScale'), oninput: () => pick(+E.range.value) }); E.any = quiet(t('allYears'), { class: 'band-any', onclick: () => set({ from: 0 }) });
    E.band = h('div', { class: 'band' }, h('div', { class: 'band-top' }, E.year, E.any), h('div', { class: 'band-scale' }, E.bars, h('i', { class: 'band-needle', 'aria-hidden': 'true' }), E.range));
    E.note = h('span'); E.plate = h('div', { class: 'plate' }, h('div', { class: 'dial flat waiting' })); E.here = h('section', { class: 'here', 'aria-label': t('atNeedle'), hidden: true }); E.list = h('div', { class: 'air-list' }); E.doors = h('div'); E.stations = h('div', { class: 'keeps' }, waiting(4));
    el.replaceChildren(h('header', { class: 'air-head' }, modes('past'), h('div', { class: 'sec-tools' }, E.reset, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('mode_past')) }))),
      section(t('timeChannels'), E.shelf, { note: t('timeChannelsNote') }),
      section(t('yearDial'), h('div', null, E.kinds, h('div', { class: 'air-filters' }, h('div', { class: 'picks' }, E.land, E.lang, E.day), E.q), h('div', { class: 'time-machine' }, E.plate, E.band), E.doors, E.here, E.list), { note: E.note }),
      section(t('keptStations'), E.stations, { note: t('keptStationsNote') }));
    if (w) fill(); drawFilters();
  }
  function drawFilters() {
    E.kinds.replaceChildren(...['', ...KINDS].map((k) => h('button', { type: 'button', class: `chip${g.kind === k ? ' on' : ''}`, 'aria-pressed': String(g.kind === k), onclick: () => set({ kind: g.kind === k ? '' : k }) }, k ? t(`kd_${k}`) : t('all'))));
    E.land.draw(); E.lang.draw(); E.day.classList.toggle('on', !!g.day); E.day.setAttribute('aria-pressed', String(!!g.day)); E.reset.hidden = !(g.from || g.land || g.lang || g.kind || g.q || g.day); if (document.activeElement !== E.q) E.q.value = g.q;
  }
  function fill() {
    E.note.textContent = t('yearDialNote', { n: w.total, h: w.hours });
    E.boxes = w.channels.map(channelBox); const row = E.boxes.slice(); E.shelf.replaceChildren(shelf(row, (x) => x));
    E.stations.replaceChildren(...w.stations.map((s) => h('a', { class: 'keep', href: `#/radio/station/${enc(s.id)}` }, h('b', null, s.name), h('span', null, placeName(s)), h('span', { class: 'dim' }, s.langs.map(langName).join(', ')), h('span', { class: 'num' }, `${s.from.slice(0, 4)}–${s.to.slice(0, 4)}`), h('span', { class: 'dim num' }, t(s.keep === 'hours' ? 'hoursN' : 'showsN', { n: compact(s.n) })))));
    dial?.dispose();
    dial = new Dial({ label: t('pastDialLabel'), zh: lang() === 'zh', name: (i, n) => (n ? `${label(i)} ${n}` : label(i)), time: () => '', on: { settle, tap: (i, how) => { if (how === 'key' || i === here) listen(); else dial.tune(i, { by: 'tap' }); } } });
    dial.night = false; dial.scale = false; dial.el.classList.add('flat'); dial.places(w.lat, w.lon); dial.el.append(h('div', { class: 'dial-zoom' }, iconBtn('plus', t('zoomIn'), { onclick: () => dial.zoom(1.8) }), iconBtn('minus', t('zoomOut'), { onclick: () => dial.zoom(1 / 1.8) }))); E.plate.replaceChildren(dial.el); E.dial = dial;
    dial.cam.x = 12; dial.cam.y = 30;
    const ys = Object.keys(w.years).map(Number); w.y0 = Math.min(...ys); w.y1 = Math.max(...ys); E.range.min = w.y0; E.range.max = w.y1;
  }
  function drawBand(years) {
    const top = Math.max(1, ...Object.values(years)); const out = [];
    for (let y = w.y0; y <= w.y1; y++) { const n = years[y] || 0; out.push(h('i', { class: `${n ? '' : 'none'}${y === g.from ? ' on' : ''}${y % 10 === 0 ? ' ten' : ''}`, style: { '--h': n ? (0.12 + 0.88 * Math.sqrt(n / top)).toFixed(3) : 0 } }, y % 10 === 0 ? h('b', { class: 'num' }, String(y)) : null)); }
    E.bars.replaceChildren(...out); E.year.textContent = g.day ? dateText(`2000-${g.day}`, { year: false }) : g.from ? String(g.from) : `${w.y0}–${w.y1}`; E.any.hidden = !g.from; E.band.classList.toggle('any', !g.from);
    E.range.value = String(g.from || w.y1); E.range.setAttribute('aria-valuetext', g.from ? String(g.from) : t('allYears')); E.band.style.setProperty('--p', ((g.from || w.y1) - w.y0 + 0.5) / (w.y1 - w.y0 + 1));
  }
  let fast = 0; const pick = (y) => { g.day = ''; g.from = y; setYear(y); E.year.textContent = String(y); E.band.style.setProperty('--p', (y - w.y0 + 0.5) / (w.y1 - w.y0 + 1)); E.band.classList.remove('any'); clearTimeout(fast); fast = setTimeout(() => set({ from: y }), 70); };

  async function set(v) {
    const land = g.land; Object.assign(g, v); drawFilters(); if (visible) note(hash()); if (!w) return;
    const my = ++turn; const r = await call('pastFind', { g, n: 40 }).catch(() => null); if (my !== turn) return; if (!r) { E.list.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => set({}) })); return; }
    if (g.from) setYear(g.from); E.doors.replaceChildren(doors(...(g.from ? [door(`#/records?y=${g.from}`, t('yearRecords', { y: g.from }), t('doorRecords')), door(`#/markets/past?y=${g.from}`, t('yearMarkets', { y: g.from }), t('marketsPast')), door(`#/news/past?y=${g.from}`, t('yearNews', { y: g.from }), t('doorNews'))] : [])));
    total = r.total; shown = r.list; dial.show(r.counts); drawBand(r.years); drawList(); here = -1; E.here.hidden = true; dial._mark(-1); dial.at = -1;
    if (g.land && g.land !== land) { const ids = []; for (let i = 0; i < w.names.length; i++) if (r.counts[i] && (g.land[0] === '@' ? continentOf(w.names[i][2]) === g.land.slice(1) : w.names[i][2] === g.land)) ids.push(i); const to = dial.frame(ids, { most: 9 }); if (to) dial.fly(to); }
  }
  async function settle(i, by) {
    here = i; if (i < 0) { E.here.hidden = true; return; } const my = turn; const { list } = await call('pastPlace', { g, i }).catch(() => ({ list: [] })); if (my !== turn || here !== i) return;
    E.local = list; E.here.hidden = !list.length; const few = list.slice(0, 5);
    E.here.replaceChildren(h('div', { class: 'here-top' }, h('div', { class: 'here-text' }, h('h3', { class: 'here-name' }, label(i)), h('p', { class: 'here-sub' }, label(i) === landName(w.names[i][2]) ? null : h('span', null, landName(w.names[i][2])), h('span', null, t('recordingsHere', { n: list.length })))), h('div', { class: 'here-tools' }, btn(t('playAll'), { class: 'small', onclick: () => { engine.unlock(); player.playList(list.slice(0, 300), 0); } }, 'play'))), h('div', { class: 'cols' }, rows(few, { tracks: () => list.slice(0, 300), place: false })), ...(list.length > 5 ? [quiet(t('allHere', { n: list.length }), { class: 'here-more', onclick: (e) => { e.currentTarget.remove(); E.here.querySelector('.cols').replaceChildren(rows(list.slice(0, 300), { place: false })); markPlaying(); } })] : []));
    markPlaying(); if (by === 'tap' && list.length) { engine.unlock(); player.playList(list.slice(0, 300), 0); }
  }
  const listen = () => { if (E.local?.length) { engine.unlock(); player.playList(E.local.slice(0, 300), 0); } };
  function drawList() {
    const ol = rows(shown, { tracks: () => shown }); const foot = h('div', { class: 'more-foot' });
    const drawFoot = () => foot.replaceChildren(...(shown.length < total ? [btn(t('moreRecordings'), { class: 'ghost', onclick: async (e) => { e.currentTarget.disabled = true; const r = await call('pastFind', { g, from: shown.length, n: 60 }).catch(() => null); if (r) { shown = [...shown, ...r.list]; ol.append(...rows(r.list).children); markPlaying(); } drawFoot(); } })] : []));
    drawFoot(); const near = total ? null : Object.keys(w.years).map(Number).sort((a, b) => Math.abs(a - g.from) - Math.abs(b - g.from)).find((y) => y !== g.from);
    E.list.replaceChildren(h('header', { class: 'sec-head list-head' }, h('h3', { class: 'sec-title' }, g.day ? t('sameDayTitle', { day: dateText(`2000-${g.day}`, { year: false }) }) : g.from ? t('yearTitle', { y: g.from }) : t('allRecordings')), h('span', { class: 'sec-count num', role: 'status' }, t('recordingsHere', { n: total }))), total ? h('div', { class: 'cols' }, ol) : message(t('nothingThatYear'), g.from && near ? { label: t('goYear', { y: near }), run: () => set({ from: near }) } : null), foot);
    markPlaying();
  }
  async function tellAll() { clearTimeout(timer); if (visible && !document.hidden && w) { const l = await call('pastNow').catch(() => []); for (const b of E.boxes || []) { const n = l.find((x) => x.id === b.id2); if (n) b.tell(n); } } timer = setTimeout(tellAll, 15000); }
  async function begin() {
    try { w = await openPast(); } catch { E.shelf.replaceChildren(message(t('radioFailed'), { label: t('retry'), run: begin })); return; }
    fill(); await set({}); tellAll();
  }
  build();
  return {
    el, tab: 'radio', get title() { return t('mode_past'); },
    show(route) { visible = true; const v = read(route.query); if (!ready) { Object.assign(g, v); drawFilters(); ready = begin(); } else { if (JSON.stringify(v) !== JSON.stringify(read(new URLSearchParams(hash().split('?')[1] || '')))) set(v); tellAll(); dial?.paint(); } },
    hide() { visible = false; clearTimeout(timer); }, dispose() { this.hide(); dial?.dispose(); },
    relabel() { build(); if (w) set({}); },
  };
}

// ---- one channel ---------------------------------------------------------------------------------------

export function channelPage(route) {
  const id = route.args[1]; const el = h('div', { class: 'page channel-page' }, waiting(6)); let c = null; let timer = 0; let visible = false; const E = {};
  const spot = () => { if (!c) return; const d = new Date(); const s = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); return s; };
  async function draw() {
    try { c = await call('pastChannel', { id }); } catch { el.replaceChildren(modes('past'), message(t('nothingHere'))); return; }
    const n = c.now; E.now = h('p', { class: 'channel-now' }); const total = c.secs;
    el.replaceChildren(...[h('header', { class: 'air-head' }, modes('past')),
      h('header', { class: 'hero' }, h('div', { class: 'era-big' }, h('b', { class: 'num' }, c.year.slice(0, 4)), h('span', { class: 'num' }, c.date ? c.date.slice(5).replace('-', '.') : c.year.length > 4 ? `–${c.year.slice(5)}` : '')),
        h('div', { class: 'hero-text' }, h('h1', { class: 'hero-name' }, nameOf(id)), h('p', { class: 'facts' }, c.town ? h('span', null, placeName({ town: c.town, cc: c.town.cc })) : null, h('span', null, t('partsN', { n: c.count })), h('span', { class: 'num' }, t('hoursLong', { n: Math.round(total / 3600) })), h('a', { class: 'lic', href: c.set.link, target: '_blank', rel: 'noopener' }, `${c.set.name}, ${c.set.lic}`)), h('p', { class: 'bio' }, t(`ch_${id}_d`)), E.now,
          h('div', { class: 'acts' }, btn(n.off ? t('listenFirst') : t('listenNow'), { onclick: () => playChannel(id) }, 'play'), quiet(t('fromTop'), { onclick: () => playChannel(id, { top: true }) }, 'repeat'), quiet(t('share'), { onclick: () => sharePage(`#/radio/channel/${enc(id)}`, nameOf(id)) }, 'share')))),
      c.clock ? E.day = h('div', { class: 'day', role: 'group', 'aria-label': t('dayScale') }) : null,
      section(c.clock ? t('programme') : t('onThisReel'), h('div', { class: 'cols one' }, E.rows = rows(c.tracks, { mark: c.clock ? (_x, i) => hhmm(c.parts[i]) : (_x, i) => i + 1, wide: c.clock, place: !c.town, when: c.clock ? false : 'full', tongue: false, from: { title: nameOf(id), href: `#/radio/channel/${id}` } })), { note: c.clock ? t('programmeNote') : null })].filter(Boolean));
    if (c.clock) drawDay(); tell(); markPlaying();
  }
  /** The whole day as one strip: press an hour to jump there. */
  function drawDay() {
    const a = Math.floor(c.parts[0] / 3600) * 3600; const last = c.parts.length - 1; const b = Math.ceil((c.parts[last] + c.tracks[last].duration) / 3600) * 3600; E.a = a; E.b = b; const pc = (s) => `${(((s - a) / (b - a)) * 100).toFixed(3)}%`; const hours = []; for (let s = a; s < b; s += 3600) hours.push(s);
    E.day.replaceChildren(h('div', { class: 'day-strip' }, ...c.tracks.map((x, i) => h('i', { style: { left: pc(c.parts[i]), width: `${((x.duration / (b - a)) * 100).toFixed(3)}%` } })), E.pin = h('b', { class: 'day-pin', 'aria-hidden': 'true' })),
      h('div', { class: 'day-hours', style: { '--n': hours.length } }, hours.map((s, i) => h('button', { type: 'button', class: `num${i % (narrow() ? 6 : 3) ? ' minor' : ''}`, 'aria-label': t('jumpTo', { time: hhmm(s) }), title: hhmm(s), onclick: () => { let k = 0; c.parts.forEach((p, q) => { if (p <= s) k = q; }); engine.unlock(); player.playList(c.tracks, k, { at: Math.min(Math.max(0, s - c.parts[k]), Math.max(0, c.tracks[k].duration - 5)), from: { title: nameOf(id), href: `#/radio/channel/${id}` } }); } }, pad2(Math.floor(s / 3600) % 24)))));
  }
  async function tell() {
    clearTimeout(timer); if (!c || !visible) return; const n = (await call('pastNow').catch(() => [])).find((x) => x.id === id);
    if (n) { E.now.replaceChildren(h('b', null, n.off ? t('offAir') : t(c.clock ? 'nowThen' : 'nowOn')), n.off ? t('offUntil', { time: hhmm(n.until) }) : `${n.title.replace(/^Ode to Gravity:\s*/, '')} (${fmtTime(n.at)} / ${fmtTime(n.secs)})`); [...E.rows.children].forEach((r, i) => r.classList.toggle('airing', i === n.k && !n.off)); if (E.pin) { const s = spot(); const at = s >= E.a ? s : s + 86400; E.pin.style.left = `${Math.min(100, Math.max(0, ((at - E.a) / (E.b - E.a)) * 100)).toFixed(2)}%`; } }
    timer = setTimeout(tell, 15000);
  }
  draw();
  return { el, tab: 'radio', get title() { return nameOf(id); }, show() { visible = true; tell(); }, hide() { visible = false; clearTimeout(timer); }, dispose() { this.hide(); }, relabel: draw };
}

// ---- one station's archive -------------------------------------------------------------------------------

export function keepPage(route) {
  const id = route.args[1]; const el = h('div', { class: 'page keep-page' }, waiting(6)); let s = null; let turn = 0; const E = {}; const q = route.query;
  const head = () => h('header', { class: 'plain-head' }, h('h1', { class: 'hero-name' }, s.name), h('p', { class: 'facts' }, h('span', null, placeName(s)), h('span', null, s.langs.map(langName).join(', ')), h('span', { class: 'num' }, `${dateText(s.from)} – ${dateText(s.to)}`), h('a', { href: `https://archive.org/details/${enc(s.id)}`, target: '_blank', rel: 'noopener' }, t('openOn', { name: 'Internet Archive' }))), h('p', { class: 'sec-note' }, t(`keep_${s.keep}_note`, { n: compact(s.n) })));
  const frame = (...body) => el.replaceChildren(h('header', { class: 'air-head' }, modes('past')), head(), ...body);
  const back = (years) => { const d = new Date(); d.setFullYear(d.getFullYear() - years); return d; };

  // Recorded around the clock: a date, twenty-four hours, and "this very minute, n years ago".
  let date = ''; let day = [];
  const localDate = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: s.names?.tz || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
  async function load(d) {
    date = d; const my = ++turn; E.at = d; E.date.value = d; E.prev.disabled = d <= s.from; E.next.disabled = d >= s.to; note(`#/radio/station/${enc(id)}?d=${d}`); E.hours.replaceChildren(waiting(3)); day = [];
    const cells = Array.from({ length: 24 }, (_, k) => h('button', { type: 'button', class: 'hour num', 'aria-label': t('playHour', { time: `${pad2(k)}:00` }), onclick: () => play(cover(k * 60), k * 60) }, pad2(k), h('small', null, ':00')));
    const draw = (r) => {
      day = r; if (!r.length) { E.hours.replaceChildren(message(t('noTapeThatDay'))); return; }
      cells.forEach((b, k) => { const i = cover(k * 60); b.disabled = i < 0; b.dataset.key = i < 0 ? '' : r[i].track.key; }); if (!cells[0].isConnected) E.hours.replaceChildren(h('div', { class: 'hours' }, cells)); light();
    };
    // The Archive's search can take twenty seconds. Where the names are predictable there is no need to wait for it.
    const soon = await call('pastDay', { id, date: d, quick: true }).catch(() => []); if (my !== turn) return null; if (soon.length) draw(soon);
    const sure = call('pastDay', { id, date: d }).then((r) => { if (my === turn) draw(r); return r; }, () => { if (my === turn && !soon.length) E.hours.replaceChildren(message(t('loadFailed', { name: 'Internet Archive' }), { label: t('retry'), run: () => load(d) })); return null; });
    const r = soon.length ? soon : await sure; return my === turn ? r : null;
  }
  /** The hours of the tape that is playing. */
  const light = () => { const k = player.current()?.key; E.hours?.querySelectorAll('.hour').forEach((b) => b.classList.toggle('on', !!k && b.dataset.key === k)); };
  const mins = (x) => +x.hour.slice(0, 2) * 60 + +x.hour.slice(3);
  /** The recording that covers a minute of the day. Some run for an hour, some for three. */
  const cover = (m) => { let i = -1; day.forEach((x, k) => { if (mins(x) <= m) i = k; }); if (i < 0) return -1; const len = Math.min(180, i + 1 < day.length ? mins(day[i + 1]) - mins(day[i]) : day.length > 1 ? mins(day[i]) - mins(day[i - 1]) : 60); return m - mins(day[i]) < len ? i : -1; };
  function play(i, m) { engine.unlock(); player.playList(day.slice(i).map((x) => x.track), 0, { at: Math.max(0, (m - mins(day[i])) * 60), from: { title: s.name, href: `#/radio/station/${id}?d=${date}` } }); }
  async function then(years) { engine.unlock(); const d = back(years); const r = await load(localDate(d.getTime())); if (!r) return; const p = new Intl.DateTimeFormat('en-GB', { timeZone: s.names?.tz || 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d); const m = +p.slice(0, 2) * 60 + +p.slice(3); const i = cover(m); if (i >= 0) play(i, m); else toast(t('noTapeThatHour')); }
  function hoursPage() {
    E.date = h('input', { type: 'date', class: 'field day-field', min: s.from, max: s.to, 'aria-label': t('chooseDate'), onchange: () => { if (E.date.value) load(E.date.value); } }); const move = (k) => { const d = new Date(Date.parse(`${date}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10); load(d); };
    E.prev = iconBtn('back', t('dayBefore'), { onclick: () => move(-1) }); E.next = iconBtn('fwd', t('dayAfter'), { onclick: () => move(1) }); E.hours = h('div', { class: 'hours-box' });
    const now = new Date().getFullYear(); const spans = []; for (let y = 1; y <= 25; y++) { const d = localDate(back(y).getTime()); if (d >= s.from && d <= s.to) spans.push(y); }
    frame(section(t('thisMoment'), h('div', { class: 'chips' }, spans.map((y) => h('button', { type: 'button', class: 'chip', onclick: () => then(y) }, t('yearsAgo', { n: y }), h('span', { class: 'dim num' }, String(now - y))))), { note: t('thisMomentNote') }),
      section(t('byDate'), h('div', null, h('div', { class: 'day-pick' }, E.prev, E.date, E.next), E.hours), { note: t('stationTime') }));
    E.go = load; const d0 = q.get('d'); load(d0 && d0 >= s.from && d0 <= s.to ? d0 : spans.length ? localDate(back(spans[0]).getTime()) : s.to);
  }

  // Programmes, by year.
  function showsPage() {
    const y0 = +s.from.slice(0, 4); const y1 = +s.to.slice(0, 4); const slot = h('div', { class: 'slot' }); const ruler = h('div', { class: 'ruler', role: 'group', 'aria-label': t('yearScale') }); const years = []; for (let y = y1; y >= Math.max(y0, y1 - 60); y--) years.push(y);
    const load2 = async (y, page = 1, into = null) => {
      const my = ++turn; E.at = String(y); for (const b of ruler.children) b.setAttribute('aria-pressed', String(+b.dataset.y === y)); if (!into) { note(`#/radio/station/${enc(id)}?y=${y}`); slot.replaceChildren(waiting(6)); }
      let r; try { r = await call('pastShows', { id, year: y, page }); } catch { if (my === turn) slot.replaceChildren(message(t('loadFailed', { name: 'Internet Archive' }), { label: t('retry'), run: () => load2(y) })); return; } if (my !== turn) return;
      if (into) into.append(...rows(r.list, { place: false, tongue: false }).children); else { into = rows(r.list, { place: false, tongue: false }); slot.replaceChildren(r.list.length ? h('div', { class: 'cols' }, into) : message(t('nothingThatYear'))); }
      slot.querySelector('.more-foot')?.remove(); if (r.more) slot.append(h('div', { class: 'more-foot' }, btn(t('moreRecordings'), { class: 'ghost', onclick: () => load2(y, page + 1, into) }))); markPlaying();
    };
    ruler.append(...years.map((y) => h('button', { type: 'button', class: `yr${y % 5 === 0 ? ' five' : ''}`, dataset: { y }, 'aria-pressed': 'false', onclick: () => load2(y) }, String(y))));
    E.go = (v) => load2(+v); frame(section(t('byYear'), h('div', null, ruler, slot))); load2(+q.get('y') || y1);
  }
  async function draw() { let w; try { w = await openPast(); } catch { el.replaceChildren(message(t('radioFailed'), { label: t('retry'), run: draw })); return; } s = w.stations.find((x) => x.id === id); if (!s) { go('#/radio/past', { replace: true }); return; } const p = w.names.find((n) => n[0] === s.town?.en && n[2] === s.town?.cc); s = { ...s, cc: s.town?.cc, names: { tz: p?.[3] } }; pg.title = s.name; if (s.keep === 'hours') hoursPage(); else showsPage(); }
  player.bus.addEventListener('track', light);
  const pg = {
    el, tab: 'radio', title: '', relabel: draw,
    show(r) { const v = r.query?.get(s?.keep === 'hours' ? 'd' : 'y'); if (E.go && v && v !== E.at && v >= s.from.slice(0, v.length) && v <= s.to) E.go(v); }, // another day of a page that is already here
    dispose() { turn++; player.bus.removeEventListener('track', light); },
  };
  draw();
  return pg;
}
