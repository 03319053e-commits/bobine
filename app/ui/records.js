// The start page: a hundred and forty years of records as a multitrack tape, and what can be
// heard of the year at the needle.
import { h, btn, iconBtn, quiet, icon } from './dom.js';
import { t, lang, compact } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { shuffled } from '../core/util.js';
import { MEDIA, SIZES } from '../core/openly.js';
import { continentOf, CONTINENTS } from '../core/stations.js';
import { rows, message, waiting, section, toast, markPlaying, sharePage, labelHref } from './parts.js';
import { note } from './router.js';
import { chooser, landItems } from './radio.js';
import { landName, dateText } from './world.js';
import { Tracks } from './tracks.js';
import { theYear, asYear, setYear, twins, door, doors, drums } from './when.js';

const { engine } = player;
const count = (n) => (n || 0).toLocaleString(lang() === 'zh' ? 'zh-CN' : 'en-GB');
const styleName = (k) => t(`rs_${k}`);
export const recordModes = (on) => twins(t('records'), [['line', '#/', t('mode_line')], ['labels', '#/labels', t('mode_labels')]], on);
export const percent = (x, digits = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(digits)}%`;
let store = null; const open = () => (store ||= call('tlOpen').catch((e) => { store = null; throw e; }));

export function recordsPage() {
  const el = h('div', { class: 'page records' }); const f = { y: 0, m: '', s: null, land: '', style: '' }; const E = {};
  let o = null; let tape = null; let ready = null; let visible = false; let turn = 0; let timer = 0; let clock = 0; let shown = []; let found = null; let pages = 0; let pull = false; let open2 = false; let hand = 0; let tour = null;
  const hash = () => { const p = new URLSearchParams(); p.set('y', f.y); if (f.m) p.set('m', f.m); if (f.s != null) p.set('s', SIZES[f.s]); if (f.land) p.set('c', f.land); if (f.style) p.set('g', f.style); return `#/records?${p}`; };
  const read = (q) => ({ y: asYear(q?.get('y'), 1888), m: MEDIA.includes(q?.get('m')) ? q.get('m') : '', s: SIZES.includes(q?.get('s')) ? SIZES.indexOf(q.get('s')) : null, land: /^[A-Z]{2}$/.test(q?.get('c') || '') ? q.get('c') : '', style: /^[a-z]{3,10}$/.test(q?.get('g') || '') ? q.get('g') : '' });
  const isOn = () => ['playing', 'loading', 'buffering'].includes(engine.state); const mine = () => player.current()?.tl || player.current()?.past;

  function build() {
    tape?.dispose();
    tape = new Tracks({ label: t('yearNeedle'), names: (m, full) => t(full ? `md_${m}_s` : `md_${m}`), count: (n) => (n > 99999 ? compact(n) : count(n)), on: { year: turnTo, solo: (m) => set({ m }) } });
    E.sizes = h('div', { class: 'chips scroll sizes', role: 'group', 'aria-label': t('bySize') });
    E.land = chooser({ name: t('byLand'), any: t('anywhere'), value: () => f.land, label: landName, on: (v) => slice({ land: v, style: '' }), tabs: CONTINENTS.map((c) => ({ v: `@${c}`, label: t(`cont_${c}`), has: () => true })), load: async () => landItems(Object.fromEntries((await open()).lands), continentOf).map((x) => ({ ...x, n: compact(x.n) })) });
    E.style = chooser({ name: t('rsName'), any: t('all'), value: () => f.style, label: styleName, on: (v) => slice({ style: v, land: '' }), load: async () => (await open()).styles.map(([v, n]) => ({ v, n: compact(n), label: styleName(v), find: `${styleName(v)} ${v}`.toLowerCase() })) });
    E.clear = quiet(t('clearFilters'), { onclick: () => { set({ m: '', s: null }); if (f.land || f.style) slice({ land: '', style: '' }); } });
    E.year = drums('h1'); E.sum = h('p', { class: 'year-sum' }); E.what = h('p', { class: 'year-what' });
    E.list = h('div', { class: 'year-list' }, waiting(6)); E.facts = h('div', { class: 'year-facts' }); E.note = h('p', { class: 'foot-note tape-note' });
    el.replaceChildren(h('header', { class: 'air-head' }, recordModes('line'), h('div', { class: 'sec-tools' }, E.land, E.style, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('yearRecords', { y: f.y })) }))),
      h('div', { class: 'size-row' }, E.sizes, E.clear), h('div', { class: 'tape-wrap' }, tape.el),
      h('section', { class: 'year', 'aria-label': t('yearAtNeedle') }, h('div', { class: 'year-top' }, E.year, h('div', { class: 'year-text' }, E.sum, E.what), h('div', { class: 'year-tools' }, iconBtn('back', t('yearBefore'), { onclick: () => tape.go(f.y - 1, true) }), iconBtn('fwd', t('yearAfter'), { onclick: () => tape.go(f.y + 1, true) }), btn(t('anyRecord'), { onclick: lucky }, 'shuffle'), quiet(t('throughYears'), { onclick: through, title: t('throughYearsNote') }, 'play')))),
      E.list, E.facts, E.note);
    if (o) { tape.load(o); fill(); }
    draw();
  }
  function draw() {
    E.sizes.replaceChildren(...SIZES.map((k, i) => h('button', { type: 'button', class: `chip size${f.s === i ? ' on' : ''}`, 'aria-pressed': String(f.s === i), title: `${t(`sz_${k}_s`)}${o ? ` · ${t('labelsN', { n: count(o.families[i]) })}` : ''}`, onclick: () => set({ s: f.s === i ? null : i }) }, h('i', { style: { background: `var(--sz${i})` } }), t(`sz_${k}`))));
    E.land.draw(); E.style.draw(); E.clear.hidden = !(f.m || f.s != null || f.land || f.style);
  }
  function fill() { E.note.replaceChildren(t('tapeNote', { all: count(o.all), openly: count(o.openly), dump: dateText(o.dump) }), ' ', h('a', { href: 'https://data.discogs.com/', target: '_blank', rel: 'noopener' }, 'Discogs'), ' ', h('a', { href: 'https://archive.org/details/audio', target: '_blank', rel: 'noopener' }, 'Internet Archive')); }

  /** The numbers at the needle. Cheap enough to run on every step of the hand. */
  function tell() {
    if (!o) return; const i = f.y - o.from; let all = 0; for (let m = 0; m < MEDIA.length - 1; m++) if (!f.m || MEDIA[m] === f.m) all += tape.sum[m][i]; let play = 0; MEDIA.forEach((m, k) => { if (!f.m || m === f.m) play += o.play[k][i]; });
    E.year.turn(f.y); const firms = o.active.reduce((a, x, s) => a + (f.s == null || f.s === s ? x[i] : 0), 0); const fresh = o.born.reduce((a, x, s) => a + (f.s == null || f.s === s ? x[i] : 0), 0); const where = f.land || f.style;
    const what = f.m === 'off' ? t('offHeld', { n: count(tape.sum[MEDIA.length - 1][i]) }) : [f.land ? t('cameOutIn', { n: count(all), land: landName(f.land) }) : f.style ? t('cameOutOf', { n: count(all), style: styleName(f.style) }) : t('cameOut', { n: count(all) }), f.m ? t(`on_${f.m}`) : ''].join('');
    E.sum.replaceChildren(h('span', null, what), ...(where || f.m || f.s === 5 ? [] : [h('span', null, t('labelsAtWork', { n: count(firms) })), ...(fresh ? [h('span', null, t('labelsNew', { n: count(fresh) }))] : [])])); E.what.textContent = play ? t(f.land ? 'canHearLand' : f.style ? 'canHearStyle' : 'canHear', { n: count(play) }) : '';
  }
  /** The needle moved. While a hand is on it only the numbers follow. */
  function turnTo(y, done) { hand = Date.now(); f.y = y; setYear(y); pull = !done; tell(); clearTimeout(timer); timer = setTimeout(async () => { pull = false; if (visible) note(hash()); await load(); if (done && isOn() && mine() && (player.current().tl?.y ?? Number(player.current().date?.slice(0, 4))) !== f.y) lucky(); }, done ? 0 : 260); }
  function set(v) { Object.assign(f, v); draw(); tape.only({ solo: f.m, size: f.s }); tell(); if (visible) note(hash()); load(); }
  async function slice(v) {
    Object.assign(f, v); draw(); if (visible) note(hash()); if (!f.land && !f.style) { tape.show(o.n); tell(); return; }
    const kind = f.land ? 'land' : 'style'; const id = f.land || f.style; try { const r = await call('tlSlice', { kind, id }); if ((f.land || f.style) !== id) return; tape.show(r.n); tell(); } catch { toast(t('loadFailedShort')); Object.assign(f, { land: '', style: '' }); draw(); }
  }

  async function load() {
    const my = ++turn; const { y, m, s } = f; pages = 0; open2 = false; let r; try { r = await call('tlYear', { y, m, s }); } catch { if (my === turn) E.list.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: load })); return; }
    if (my !== turn) return; found = r; shown = r.list; drawList(); facts(y);
  }
  function drawList() {
    const { y, m } = f; const left = found.opens && y <= 1946 && (!m || m === 'shellac' || m === 'cylinder') ? Math.ceil((Date.parse(`${found.opens}T00:00:00`) - Date.now()) / 864e5) : 0; const soon = left ? h('p', { class: 'opens' }, icon('clock'), h('span', null, left <= 366 ? t('opensSoon', { y, n: left }) : t('opensOn', { y, d: dateText(found.opens) }))) : null;
    if (!shown.length) { const near = nearest(); E.list.replaceChildren(...[soon, message(m ? t('onlyNumbers', { m: t(`md_${m}`), y }) : t('nothingFree', { y }), m ? { label: t('hearYear', { y }), run: () => set({ m: '', s: null }) } : near ? { label: t('goYear', { y: near }), run: () => tape.go(near, true) } : null)].filter(Boolean)); return; }
    const FIRST = 8; const ol = rows(open2 ? shown : shown.slice(0, FIRST), { tracks: () => shown }); const foot = h('div', { class: 'more-foot' }); const more = found.more || (found.total > shown.length && !!shown[0].tl);
    if (!open2 && shown.length > FIRST + 2) { foot.append(btn(t('showYear', { n: count(shown.length) }), { class: 'ghost', onclick: () => { open2 = true; drawList(); } })); } else if (more) foot.append(btn(t('moreOfYear', { y }), { class: 'ghost', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; const my = turn; try { const r = await call('tlMore', { y: f.y, m: f.m, s: f.s, page: ++pages }); if (my !== turn) return; const have = new Set(shown.map((x) => x.key)); const add = r.list.filter((x) => !have.has(x.key)); shown = [...shown, ...add]; ol.append(...rows(add).children); if (!r.more) b.remove(); markPlaying(); } catch { toast(t('loadFailed', { name: 'Internet Archive' })); } b.disabled = false; } }));
    if (found.air > 0) foot.append(quiet(t('airOfYear', { y, n: count(found.air) }), { onclick: () => { location.hash = `#/radio/past?y=${y}`; } }, 'radio'));
    E.list.replaceChildren(...[soon, ol, foot].filter(Boolean)); markPlaying();
  }
  const nearest = () => { let best = 0; for (let y = o.from; y <= o.to; y++) if (o.play.some((p) => p[y - o.from]) && (!best || Math.abs(y - f.y) < Math.abs(best - f.y))) best = y; return best; };

  /** Who was in business, what was pressed again and again, and doors to the other archives. */
  async function facts(y) {
    const my = turn; const [r, mk] = await Promise.all([call('tlFacts', { y }).catch(() => null), y >= 1816 ? call('mkYear', { y, kind: 'stocks' }).catch(() => null) : null]); if (my !== turn || !r) return;
    const labels = r.labels.some((c) => c.length) ? section(t('yearLabels'), h('dl', { class: 'firms' }, r.labels.flatMap((c, i) => (c.length ? [h('dt', null, h('i', { style: { background: `var(--sz${i})` } }), t(`sz_${SIZES[i]}`)), h('dd', null, c.map((l) => h('a', { href: labelHref(l.id) }, l.name, h('span', { class: 'num' }, count(l.n)))))] : []))), { tools: h('a', { class: 'btn-quiet', href: `#/labels?y=${y}` }, h('span', null, t('allLabels'))) }) : null;
    const top = r.hits[0]?.n || 1; const hits = r.hits.length ? section(t('yearHits'), h('ol', { class: 'hits' }, r.hits.map((x) => h('li', null, h('a', { href: `https://www.discogs.com/master/${x.id}`, target: '_blank', rel: 'noopener' }, h('b', null, x.title), h('span', null, [x.artist, x.label, x.m ? t(`md_${x.m}`) : ''].filter(Boolean).join(lang() === 'zh' ? '，' : ', '))), h('span', { class: 'hit-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.max(2, (x.n / top) * 100).toFixed(1)}%` } })), h('span', { class: 'num' }, t('pressings', { n: count(x.n) }))))), { note: t('yearHitsNote') }) : null;
    const us = mk?.find((x) => x.id === 'US' && x.d != null); const gb = mk?.find((x) => x.id === 'GB' && x.d != null); const m = [us, gb].filter(Boolean).map((x) => `${landName(x.id)} ${percent(x.d)}`).join(lang() === 'zh' ? '，' : ', ');
    E.facts.replaceChildren(...[h('div', { class: 'cols' }, labels, hits), doors(y >= 1920 ? door(`#/radio/past?y=${y}`, t('yearOnAir', { y }), found.air ? t('recordingsHere', { n: count(found.air) }) : t('airNear')) : null, door(`#/markets/past?y=${y}`, t('yearMarkets', { y }), m || t('marketsPast')), door(`#/news/past?y=${y}`, t('yearNews', { y }), t('doorNews')))].filter(Boolean));
  }

  // ---- playing ------------------------------------------------------------------------------------

  async function lucky() {
    engine.unlock(); hand = Date.now(); const not = player.current()?.id || ''; let x = await call('tlOne', { y: f.y, m: f.m, s: f.s, not }).catch(() => null); if (!x && shown.length) x = shown[Math.floor(Math.random() * shown.length)]; if (!x) { toast(f.m && f.m !== 'off' ? t('onlyNumbers', { m: t(`md_${f.m}`), y: f.y }) : t('nothingFree', { y: f.y })); return; }
    player.playList([x, ...shuffled(shown.filter((z) => z.key !== x.key)).slice(0, 60)], 0, { from: { title: String(f.y), href: hash() } });
  }
  async function through() {
    engine.unlock(); const from = f.y; const list = await call('tlThrough', { from, m: f.m, s: f.s }).catch(() => []); if (!list.length) { toast(t('nothingFree', { y: from })); return; }
    tour = new Set(list.map((x) => x.key)); hand = 0; player.playList(list, 0, { from: { title: t('throughTitle'), href: '#/' } }); toast(t('throughGo', { from: list[0].tl?.y || from, n: list.length }));
  }
  /** The needle follows what is playing, unless somebody is holding it or has just turned it elsewhere. */
  function follow() { const x = player.current(); if (!visible || !o || pull || Date.now() - hand < (tour?.has(x?.key) ? 900 : 5000)) return; const y = x?.tl?.y || (x?.past ? Number(x.date?.slice(0, 4)) : 0); if (!y || y === f.y || y < o.from) return; tape.el.classList.add('gliding'); setTimeout(() => tape.el.classList.remove('gliding'), 700); f.y = y; setYear(y); tape.go(y, false, true); tell(); note(hash()); load(); }
  const tick = () => { clearInterval(clock); if (visible) clock = setInterval(() => { const x = player.current(); if (!document.hidden && tape && !pull) tape.lean(x?.tl && x.tl.y === f.y && engine.duration > 0 ? engine.currentTime / engine.duration : 0.5); }, 1000); };
  player.bus.addEventListener('track', follow);

  async function begin() { try { o = await open(); } catch { E.list.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: begin })); return; } tape.load(o); fill(); draw(); tape.only({ solo: f.m, size: f.s }); tape.go(f.y, false, true); tell(); if (f.land || f.style) slice({}); await load(); }
  build();
  return {
    el, tab: 'records', get title() { return f.y && location.hash.startsWith('#/records') ? t('yearRecords', { y: f.y }) : t('records'); },
    show(route) { visible = true; tick(); const v = read(route.query); if (!ready) { Object.assign(f, v); draw(); ready = begin(); return; } const was = { ...f }; hand = Date.now(); if (route.query?.has('y') || f.y !== theYear()) { Object.assign(f, v); draw(); tape.only({ solo: f.m, size: f.s }); tape.go(f.y, false, true); tell(); if (was.land !== f.land || was.style !== f.style) slice({}); if (was.y !== f.y || was.m !== f.m || was.s !== f.s) load(); } },
    hide() { visible = false; clearInterval(clock); clearTimeout(timer); }, dispose() { this.hide(); tape?.dispose(); player.bus.removeEventListener('track', follow); },
    relabel() { build(); if (o) { tape.only({ solo: f.m, size: f.s }); tape.go(f.y, false, true); if (f.land || f.style) slice({}); tell(); load(); } },
  };
}
