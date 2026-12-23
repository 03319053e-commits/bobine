// Pieces used on every page: rows, tiles, menus, toasts, links between pages.
import { $, h, put, icon, iconBtn, narrow, calm } from './dom.js';
import { t, compact } from '../i18n.js';
import { fmtTime, genArt } from '../core/util.js';
import { bestVariant, badgeText, canPlay, detailText } from '../core/quality.js';
import { reelPayload, shareable } from '../core/share.js';
import { playlists, likes, tapes, follows } from '../store.js';
import * as player from '../player.js';
import { call } from '../client.js';
import { clock, placeName, styleNames, langName, dateText } from './world.js';

const enc = encodeURIComponent;

// ---- addresses ---------------------------------------------------------------------

export const hints = new Map(); // what we already know about a page before it loads
const hint = (k, x) => { hints.set(k, x); if (hints.size > 600) hints.delete(hints.keys().next().value); };
export const artistHref = (a) => { const u = `#/artist/${enc(a.name)}${a.refs?.length ? `?${a.refs.map((r) => `r=${enc(`${r.src}:${r.id}`)}`).join('&')}` : ''}`; hint(u, a); return u; };
export const albumHref = (a) => { const u = `#/album/${enc(a.src)}/${enc(a.id)}`; hint(u, a); return u; };
export const artistOf = (x) => (x.artist && x.artistRef && !x.past && !['radio', 'local'].includes(x.src) ? { name: x.artist, refs: [x.artistRef] } : null);

// ---- toast ---------------------------------------------------------------------------

let toastTimer = 0;
export function toast(text, action) {
  const el = $('#toast');
  put(el, h('span', null, text), action && h('button', { type: 'button', class: 'toast-act', onclick: () => { action.run(); el.classList.remove('show'); } }, action.label));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2800);
}
export const hush = () => $('#toast').classList.remove('show');
player.bus.addEventListener('toast', (e) => toast(e.detail.text, e.detail.action));

// ---- pictures --------------------------------------------------------------------------

export function artImg(x, cls = '') {
  const seed = x.key || x.title || x.name || 'x';
  const img = h('img', { class: cls, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', draggable: false });
  img.addEventListener('error', () => { const fb = genArt(seed); img.dataset.drawn = seed; if (img.src !== fb) img.src = fb; });
  // Many Archive items have no picture, only a drawing of their first track's waveform
  // (always 4 : 1). Those become a printed tape-box label instead.
  if (/archive\.org\/services\/img/.test(x.art || '')) img.addEventListener('load', () => { const r = img.naturalWidth / img.naturalHeight; img.parentElement?.classList.toggle('wavy', r > 3.6 && r < 4.4); });
  if (!x.art) img.dataset.drawn = seed; img.src = x.art || genArt(seed);
  return img;
}

// Covers we drew ourselves are drawn again when the colours change.
addEventListener('inkchange', () => { for (const img of document.querySelectorAll('img[data-drawn]')) img.src = genArt(img.dataset.drawn); });

// ---- badges ------------------------------------------------------------------------------

export function trackBadge(x) {
  const v = bestVariant(x);
  if (!v) return null;
  return h('span', { class: `badge${v.lossless ? ' lossless' : ''}${v.live ? ' live' : ''}${canPlay(v) ? '' : ' na'}`, title: detailText(v) }, badgeText(v));
}
export function albumBadge(a) {
  if (a.hires) return h('span', { class: 'badge lossless' }, 'FLAC 24');
  if (a.lossless) return h('span', { class: 'badge lossless' }, a.codec || (a.formats && !a.formats.includes('Flac') && a.formats.includes('WAVE') ? 'WAV' : 'FLAC'));
  return null;
}
const origins = (x) => { const n = x.alts?.length || 0; return n ? t('originPlus', { name: x.origin, n }) : x.origin; };

// ---- rows -----------------------------------------------------------------------------------

/** What stands at the front of a row: a cover, a number, the time at a station, the year of a broadcast. */
function lead(x, o) {
  if (o.no != null) return h('span', { class: `row-no${o.wide ? ' wide' : ''}` }, h('span', { class: 'num' }, String(o.no)), h('i', { class: 'spin-reel' }));
  if (x.kind === 'station' && x.tz) return h('span', { class: 'art face' }, clock(x.tz), h('i', { class: 'spin-reel' }));
  if (x.past && x.date) return h('span', { class: 'art era' }, h('b', { class: 'num' }, x.date.slice(0, 4)), h('i', { class: 'spin-reel' }));
  return h('span', { class: `art${x.kind === 'video' ? ' wide' : ''}` }, artImg(x), h('i', { class: 'spin-reel' }));
}
/** Second line of a station or an old broadcast: where, what kind, which language, when. */
const airSub = (x, o) => h('span', { class: 'row-sub' }, o.place === false || !(placeName(x) || x.artist) ? null : h('span', null, placeName(x) || x.artist), x.past && o.when !== false && x.date?.length > 4 ? h('span', { class: 'num' }, dateText(x.date, { year: o.when === 'full' })) : o.when === 'full' && x.past && x.date ? h('span', { class: 'num' }, dateText(x.date)) : null, x.styles?.length ? h('span', { class: o.place === false ? '' : 'dim' }, styleNames(x)) : null,
  x.langs?.length && o.tongue !== false && (o.place === false || x.past) ? h('span', { class: 'dim tongue' }, x.langs.slice(0, 2).map(langName).join(', ')) : null, x.far ? h('span', { class: 'dim' }, t('farAway')) : null, x.past && x.album ? h('span', { class: 'dim from' }, x.album) : null, o.origin === false || x.past ? null : h('span', { class: 'dim' }, x.origin));

export const labelHref = (id) => `#/label/${enc(id).replace('%3A', ':')}`;
/** Second line of a record on the timeline: who, on which label, and the evening if it was one. */
const recordSub = (x) => h('span', { class: 'row-sub' }, x.artist ? h('span', null, x.artist) : null, x.tl.label ? (x.tl.lab ? h('a', { class: 'row-link dim', href: labelHref(x.tl.lab) }, x.tl.label) : h('span', { class: 'dim' }, x.tl.label)) : null, x.date?.length > 7 && x.tl.m === 'off' ? h('span', { class: 'dim num' }, dateText(x.date, { year: false })) : null);
const recordBadge = (x) => h('span', { class: 'badge medium' }, t(x.tl.m === 'off' ? `kd2_${x.tl.k || 'live'}` : `md_${x.tl.m}`));

/** One playable thing. o: { no, sortable, remove, bare, album:false, origin:false } */
export function trackRow(x, o = {}) {
  const who = artistOf(x);
  const liked = likes.has(x.key);
  const sub = x.tl && !x.album && o.origin !== true ? recordSub(x) : (x.kind === 'station' && (x.cc || x.styles)) || x.past ? airSub(x, o) : o.bare && x.kind !== 'show' ? null : h('span', { class: 'row-sub' },
    x.artist ? (who ? h('a', { class: 'row-link', href: artistHref(who) }, x.artist) : h('span', null, x.artist)) : null,
    o.album !== false && x.album && x.album !== x.title ? (x.albumRef ? h('a', { class: 'row-link dim', href: albumHref({ ...x.albumRef, title: x.album, artist: x.artist, art: x.art }) }, x.album) : h('span', { class: 'dim' }, x.album)) : null,
    x.kind === 'show' && x.date ? h('span', { class: 'dim num' }, x.date) : null,
    o.origin === false ? null : h('span', { class: 'dim' }, origins(x)));
  const li = h('li', { class: `row${o.no != null ? ' numbered' : ''}`, dataset: { key: x.key } },
    h('button', { type: 'button', class: 'row-hit', 'data-act': 'play', 'aria-label': t('playTitle', { title: x.title }) }),
    o.sortable ? h('span', { class: 'drag', title: t('dragToReorder'), 'aria-hidden': 'true' }, icon('drag')) : null,
    lead(x, o),
    h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, x.title), sub),
    iconBtn('heart', liked ? t('unlike') : t('like'), { class: `row-like${liked ? ' on' : ''}`, 'data-act': 'like', 'aria-pressed': String(liked) }),
    x.tl && !x.variants?.length ? recordBadge(x) : trackBadge(x),
    x.live ? h('span', { class: 'row-dur live' }, t('live')) : h('span', { class: 'row-dur num' }, x.duration ? fmtTime(x.duration) : ''),
    o.remove ? iconBtn('x', t('remove'), { 'data-act': 'remove' }) : null,
    iconBtn('dots', t('more'), { 'data-act': 'menu', 'aria-haspopup': 'menu' }));
  li.item = x;
  if (player.current()?.key === x.key) li.classList.add('playing');
  return li;
}

/** An <ol> of rows. Pressing one plays the whole list from there. */
export function rows(list, o = {}) {
  const ol = h('ol', { class: `rows ${o.class || ''}` });
  ol.tracks = o.tracks || (() => [...ol.children].map((el) => el.item).filter((x) => x && x.kind !== 'album'));
  ol.ctx = o;
  list.forEach((x, i) => ol.append(trackRow(x, { ...o, no: o.mark ? o.mark(x, i) : o.numbered ? (o.trackNo ? x.trackNo : null) || i + 1 : undefined })));
  return ol;
}

/** Someone's post with something playable in it. */
export function postRow(p) {
  const m = p.media;
  const album = m.kind === 'album';
  const li = h('li', { class: 'row post', dataset: { key: p.key } },
    album ? h('a', { class: 'row-hit', href: albumHref(m), 'aria-label': m.title }) : h('button', { type: 'button', class: 'row-hit', 'data-act': 'play', 'aria-label': t('playTitle', { title: m.title }) }),
    h('span', { class: 'art' }, artImg(m), h('i', { class: 'spin-reel' })),
    h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, p.title), p.body && p.body !== p.title ? h('span', { class: 'post-body' }, p.body) : null,
      h('span', { class: 'row-sub' }, h('a', { class: 'row-link', href: p.link, target: '_blank', rel: 'noopener' }, p.author || p.place), h('span', { class: 'dim' }, p.place), h('span', { class: 'dim num' }, p.date), p.score > 0 ? h('span', { class: 'dim num' }, t('votes', { n: compact(p.score) })) : null)),
    album ? h('span', { class: 'badge' }, t('album')) : trackBadge(m) || h('span', { class: 'badge' }, m.origin),
    album ? null : iconBtn('dots', t('more'), { 'data-act': 'menu', 'aria-haspopup': 'menu' }));
  li.item = m; li.post = p;
  return li;
}

// ---- tiles --------------------------------------------------------------------------------------

/** The front of a tape box. The label only shows when there is no real cover. */
export function boxArt(a, reel = true) {
  const d = /^(\d{4})-(\d\d)-(\d\d)/.exec(a.date || '');
  return [reel ? h('i', { class: 'box-reel' }) : null, h('span', { class: 'box-label', 'aria-hidden': 'true' }, d ? h('b', null, d[1]) : a.date ? h('b', null, a.date.slice(0, 4)) : null, d ? h('span', null, `${d[2]}.${d[3]}`) : null, h('i')), artImg(a, 'box-img')];
}

/** An album as a tape box: the reel slides out when you reach for it. */
export function albumTile(a, o = {}) {
  const film = a.kind === 'video';
  const el = h('article', { class: `tile box${film ? ' film' : ''}`, dataset: { key: a.key } },
    h('div', { class: 'box-art' }, film ? artImg(a, 'box-img') : boxArt(a), a.sub === 'show' && a.date ? h('span', { class: 'box-year' }, a.date.slice(0, 4)) : null, film && a.duration ? h('span', { class: 'box-len num' }, fmtTime(a.duration)) : null),
    film ? h('button', { type: 'button', class: 'tile-hit', 'data-act': 'play', 'aria-label': t('playTitle', { title: a.title }) }) : h('a', { class: 'tile-hit', href: albumHref(a), 'aria-label': [a.title, a.artist, a.date].filter(Boolean).join(', ') }),
    film ? iconBtn('dots', t('more'), { class: 'tile-play', 'data-act': 'menu', 'aria-haspopup': 'menu' }) : iconBtn('play', t('playTitle', { title: a.title }), { class: 'tile-play', 'data-act': 'playalbum' }),
    h('p', { class: 'tile-title' }, a.title),
    h('p', { class: 'tile-sub' }, a.artist || a.owner || a.origin),
    o.meta === false ? null : h('p', { class: 'tile-meta' }, a.date ? h('span', { class: 'num' }, a.sub === 'show' ? a.date : a.date.slice(0, 4)) : null, albumBadge(a), !a.date && a.count ? h('span', null, t('tracksN', { n: a.count })) : null));
  el.item = a;
  return el;
}
export function artistTile(a) {
  const el = h('article', { class: 'tile person', dataset: { key: a.key } },
    h('div', { class: 'face-art' }, artImg(a)),
    h('a', { class: 'tile-hit', href: artistHref(a), 'aria-label': a.name }),
    h('p', { class: 'tile-title' }, a.name),
    h('p', { class: 'tile-sub' }, a.origins?.length > 1 ? t('originPlus', { name: a.origins[0], n: a.origins.length - 1 }) : a.origin || a.origins?.[0] || ''));
  el.item = a;
  return el;
}
export function grid(list, make = albumTile) { return h('div', { class: 'grid' }, list.map((x) => make(x))); }

/** A sideways shelf with arrow buttons for mouse users. */
export function shelf(list, make = albumTile) {
  const rail = h('div', { class: 'rail' }, list.map((x) => make(x)));
  const go = (d) => { rail.touched = true; rail.scrollBy({ left: d * rail.clientWidth * 0.82, behavior: calm() ? 'auto' : 'smooth' }); };
  const a = iconBtn('back', t('scrollBack'), { class: 'rail-btn prev', onclick: () => go(-1), tabindex: '-1' });
  const b = iconBtn('fwd', t('scrollOn'), { class: 'rail-btn next', onclick: () => go(1), tabindex: '-1' });
  const box = h('div', { class: 'shelf' }, rail, a, b);
  const mark = () => { a.hidden = rail.scrollLeft < 8; b.hidden = rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 8; };
  rail.addEventListener('scroll', mark, { passive: true });
  for (const e of ['pointerdown', 'wheel', 'keydown']) rail.addEventListener(e, () => { rail.touched = true; }, { passive: true, once: true });
  new ResizeObserver(mark).observe(rail);
  box.rail = rail; box.mark = mark;
  return box;
}

export const section = (title, body, o = {}) => h('section', { class: `sec ${o.class || ''}` }, h('header', { class: 'sec-head' }, h('h2', { class: 'sec-title' }, title), o.count != null ? h('span', { class: 'sec-count num' }, String(o.count)) : null, o.tools ? h('div', { class: 'sec-tools' }, o.tools) : null, o.note ? h('p', { class: 'sec-note' }, o.note) : null), body);
export const message = (text, action) => h('p', { class: 'msg' }, text, action ? h('button', { type: 'button', class: 'linkish', onclick: action.run }, action.label) : null);
export const waiting = (n = 5) => h('div', { class: 'ghosts', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('i')));
export const waitingTiles = (n = 7) => h('div', { class: 'rail ghosts-t', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('i')));
export const total = (list) => list.reduce((s, x) => s + (x.duration || 0), 0);

/** Highlight whatever is playing, everywhere on the page. */
export function markPlaying() {
  const key = player.current()?.key;
  for (const el of document.querySelectorAll('.row.playing')) if (el.dataset.key !== key && el.item?.key !== key) el.classList.remove('playing');
  if (key) for (const el of document.querySelectorAll('.row')) if (el.item?.key === key) el.classList.add('playing');
  document.body.classList.toggle('is-playing', player.engine.playing);
}

// ---- menus -------------------------------------------------------------------------------------------

let shut = null;
export const closeMenu = () => { shut?.(); shut = null; };

/** Open a floating panel next to `anchor`. `build(panel, close)` fills it. */
export function popover(anchor, build, { cls = '', role = 'menu', label, start = false } = {}) {
  const same = shut?.anchor === anchor;
  closeMenu();
  if (same) return null;
  const pop = h('div', { class: `popover ${cls}`, role, 'aria-label': label });
  document.body.append(pop);
  build(pop, closeMenu);
  const place = () => {
    const r = anchor.getBoundingClientRect(); const vw = document.documentElement.clientWidth; const vh = innerHeight;
    const w = pop.offsetWidth; const hh = pop.offsetHeight;
    pop.style.left = `${Math.min(vw - w - 8, Math.max(8, start ? r.left : r.right - w))}px`;
    const up = r.bottom + 6 + hh > vh - 8; pop.style.top = `${up ? Math.max(8, r.top - hh - 6) : r.bottom + 6}px`; pop.style.setProperty('--ox', `${Math.round(r.left + r.width / 2 - parseFloat(pop.style.left))}px`); pop.style.setProperty('--oy', up ? '100%' : '0%');
  };
  place();
  pop.place = place;
  anchor.setAttribute('aria-expanded', 'true');
  (pop.querySelector('[autofocus]') || pop.querySelector('button, input, [tabindex="0"]'))?.focus({ preventScroll: true });
  const down = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); anchor.focus?.(); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && role === 'menu' && e.target.tagName !== 'INPUT') {
      const items = [...pop.querySelectorAll('.menu-item:not(:disabled)')]; const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); e.preventDefault();
    }
  };
  const scroll = (e) => { if (!pop.contains(e.target)) closeMenu(); };
  setTimeout(() => { document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key, true); document.addEventListener('scroll', scroll, true); addEventListener('resize', closeMenu); });
  shut = () => {
    const inside = pop.contains(document.activeElement);
    anchor.setAttribute('aria-expanded', 'false'); if (calm()) pop.remove(); else { pop.inert = true; pop.classList.add('going'); setTimeout(() => pop.remove(), 130); }
    if (inside && anchor.isConnected) anchor.focus({ preventScroll: true });
    document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); document.removeEventListener('scroll', scroll, true); removeEventListener('resize', closeMenu);
  };
  shut.anchor = anchor;
  return pop;
}
export const menuItem = (name, label, run, o = {}) => h('button', { type: 'button', role: 'menuitem', class: `menu-item ${o.class || ''}`, disabled: o.disabled, onclick: () => { if (!o.keep) closeMenu(); run(); } }, name ? icon(name) : h('i', { class: 'no-icon' }), h('span', { class: 'menu-label' }, label), o.meta ? h('span', { class: 'menu-meta num' }, o.meta) : null);
const menuLink = (name, label, href, out) => h('a', { role: 'menuitem', class: 'menu-item', href, ...(out ? { target: '_blank', rel: 'noopener' } : {}), onclick: closeMenu }, icon(name), h('span', { class: 'menu-label' }, label));
const rule = () => h('div', { class: 'menu-sep', role: 'separator' });

/** The playlist picker inside a menu. */
function picker(pop, tracks) {
  const box = h('div', { class: 'menu-list' });
  const add = (r) => { playlists.add(r.id, tracks); toast(t('added', { name: r.name })); };
  for (const r of playlists.all()) box.append(menuItem('reel', r.name, () => add(r), { meta: String(r.tracks.length) }));
  const fresh = menuItem('plus', t('newPlaylistDots'), () => {
    const input = h('input', { type: 'text', class: 'menu-input', maxlength: '80', 'aria-label': t('playlistName'), placeholder: t('playlistName') });
    const form = h('form', { class: 'menu-form', onsubmit: (e) => { e.preventDefault(); const name = input.value.trim() || t('untitled'); playlists.create(name, tracks); toast(t('added', { name })); closeMenu(); } }, input, h('button', { type: 'submit', class: 'btn small' }, t('create')));
    fresh.replaceWith(form); input.focus(); pop.place?.();
  }, { keep: true, class: 'accent' });
  return [h('div', { class: 'menu-head' }, t('addToPlaylist')), box, fresh];
}
export const openPicker = (anchor, tracks) => popover(anchor, (pop) => pop.append(...picker(pop, tracks)), { label: t('addToPlaylist') });

/** May this be kept for offline listening? Only what its author lets people download. */
export function keepable(x) {
  if (!x || x.live || x.variants?.some((v) => v.embed) || ['local', 'torrent', 'youtube', 'soundcloud', 'vimeo', 'spotify', 'bandcamp', 'mixcloud'].includes(x.src)) return false;
  return ['audius', 'hearthis'].includes(x.src) ? x.dl === true : x.dl !== false;
}

export function trackMenu(anchor, x, o = {}) {
  popover(anchor, (pop) => {
    const who = artistOf(x);
    pop.append(menuItem('next', t('playNext'), () => { player.enqueue([x], { next: true }); toast(t('willPlayNext')); }),
      menuItem('list', t('addQueue'), () => { player.enqueue([x]); toast(t('addedQueue')); }),
      menuItem('heart', likes.has(x.key) ? t('unlike') : t('like'), () => toggleLike(x)), rule());
    if (who) pop.append(menuLink('user', t('goArtist'), artistHref(who)));
    if (x.albumRef) pop.append(menuLink('box', t('goAlbum'), albumHref({ ...x.albumRef, title: x.album, artist: x.artist, art: x.art })));
    if (!x.live && !x.past && !['local', 'torrent'].includes(x.src)) pop.append(menuItem('similar', t('playSimilar'), () => startRadio(x)));
    if (shareable(x)) pop.append(menuItem('share', t('shareTrack'), () => shareOne(x)));
    if (keepable(x)) pop.append(tapes.has(x.key) ? menuItem('trash', t('dropTape'), () => { tapes.remove(x.key); toast(t('tapeGone')); }) : menuItem('save', t('keepTape'), () => saveTape(x)));
    if (x.link && /^https?:/.test(x.link)) pop.append(menuLink('out', t('openOn', { name: x.origin }), x.link, true));
    for (const a of (x.alts || []).slice(0, 3)) pop.append(menuItem('radio', t('playFrom', { name: a.origin }), () => player.playList([{ ...a.track, alts: [] }], 0)));
    if (o.extra) pop.append(...o.extra());
    pop.append(rule(), ...picker(pop, [x]));
  }, { label: x.title });
}

// ---- small jobs --------------------------------------------------------------------------------------

export function toggleLike(x) { const on = likes.toggle(x); toast(on ? t('liked') : t('unliked')); return on; }
export function toggleFollow(x) { const on = follows.toggle(x); toast(t(on ? 'followed' : 'unfollowed', { name: x.name || x.title })); return on; }

export async function startRadio(x) {
  toast(t('findingSimilar'));
  const { alts, variants, ...seed } = x;
  const list = await call('similar', { track: seed, seen: [x.key] }).catch(() => []);
  if (list.length) player.playList([x, ...list], 0); else toast(t('noSimilar'));
}

const albumCache = new Map();
export async function loadAlbum(src, id) {
  const k = `${src}/${id}`;
  if (!albumCache.has(k)) { albumCache.set(k, call('album', { src, id }).catch((e) => { albumCache.delete(k); throw e; })); if (albumCache.size > 60) albumCache.delete(albumCache.keys().next().value); }
  return albumCache.get(k);
}
export async function playAlbum(a, { shuffle = false, how = 'play' } = {}) {
  player.engine.unlock();
  try {
    const { tracks, album } = await loadAlbum(a.src, a.id);
    if (!tracks.length) { toast(t('noPlayable')); return; }
    if (how === 'queue') { player.enqueue(tracks); toast(t('addedQueueN', { n: tracks.length })); } else player.playList(tracks, 0, { shuffle, from: { title: album.title, href: albumHref(a) } });
  } catch { toast(t('loadFailed', { name: a.origin || a.title })); }
}

/** Download one track into this browser, with a progress toast. */
export async function saveTape(x) {
  if (!tapes.available()) { toast(t('noStorage')); return false; }
  try {
    toast(t('taping', { name: x.title, p: 0 }));
    const full = x.stub || !x.variants?.length ? await call('resolve', { track: x }) : x;
    if (!keepable(full)) { toast(t('notKeepable')); return false; }
    const { rankVariants } = await import('../core/quality.js');
    const { settings } = await import('../store.js');
    const v = rankVariants(full.variants, settings.quality).find((k) => k.url && !k.live && !k.embed && canPlay(k) && !k.hls);
    if (!v) throw new Error('No file');
    const res = await fetch(v.url, { credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const size = Number(res.headers.get('content-length')) || v.size || 0;
    const reader = res.body.getReader(); const parts = []; let got = 0; let shown = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      parts.push(value); got += value.length;
      const p = size ? Math.min(99, Math.round((got / size) * 100)) : 0;
      if (p - shown >= 4) { shown = p; toast(t('taping', { name: x.title, p })); }
    }
    await tapes.save({ ...full, art: full.art || x.art }, v, new Blob(parts, { type: (v.mime || res.headers.get('content-type') || 'audio/mpeg').replace(/;.*$/, '') }));
    toast(t('taped', { name: x.title }));
    return true;
  } catch (e) { console.warn('tape', e); toast(t('tapeFailed')); return false; }
}

// ---- sharing --------------------------------------------------------------------------------------------

export async function shareUrl(url, title) {
  if (matchMedia('(pointer: coarse)').matches && navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast(t('linkCopied')); } catch { linkDialog(url); }
}
const page = () => location.href.split('#')[0];
export async function shareTracks(name, tracks, at = 0) {
  const ok = tracks.filter(shareable);
  if (!ok.length) { toast(t('cantShare')); return; }
  const url = `${page()}#r=${await reelPayload(name, ok)}${at > 5 ? `&t=${Math.floor(at)}` : ''}`;
  await shareUrl(url, name);
  if (ok.length < tracks.length) toast(t('sharedSome', { n: ok.length, m: tracks.length - ok.length }));
}
export const sharePage = (hash, title) => shareUrl(page() + hash, title);
/** A station is shared as a spot on the dial, anything else as a playlist of one. */
export const shareOne = (x, at = 0) => (x.src === 'radio' && x.tz ? sharePage(`#/radio?i=${encodeURIComponent(x.id)}`, x.title) : shareTracks(x.artist && !x.past && !x.live ? `${x.artist} - ${x.title}` : x.title, [x], x.live ? 0 : at));
function linkDialog(url) {
  const input = h('input', { type: 'text', class: 'field', readOnly: true, value: url, onfocus: (e) => e.target.select() });
  const dlg = h('dialog', { class: 'sheet small' }, h('p', null, t('copyManually')), input, h('form', { method: 'dialog', class: 'sheet-foot' }, h('button', { class: 'btn' }, t('close'))));
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal(); input.select();
}

// ---- reorder by dragging --------------------------------------------------------------------------------------

export function sortable(list, onMove) {
  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.drag'); if (!grip) return;
    const li = grip.closest('li'); const all = () => [...list.children]; const from = all().indexOf(li);
    e.preventDefault(); grip.setPointerCapture(e.pointerId); li.classList.add('dragging');
    const move = (ev) => {
      for (const other of all()) {
        if (other === li) continue;
        const b = other.getBoundingClientRect();
        if (ev.clientY > b.top && ev.clientY < b.bottom) { const after = ev.clientY > b.top + b.height / 2; if (after && other.nextSibling !== li) other.after(li); else if (!after && other.previousSibling !== li) other.before(li); break; }
      }
    };
    const up = () => { grip.removeEventListener('pointermove', move); li.classList.remove('dragging'); const to = all().indexOf(li); if (to !== from) onMove(from, to); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', up, { once: true });
  });
}

// ---- one listener for every row and tile ------------------------------------------------------------------------

const ACTS = {
  play(b, el) {
    player.engine.unlock();
    const box = el.parentElement;
    if (box.ctx?.play) { box.ctx.play(el.item, [...box.children].indexOf(el)); return; }
    const list = box.tracks ? box.tracks() : [...box.children].map((k) => k.item).filter((x) => x && x.kind !== 'album');
    const i = list.findIndex((x) => x.key === el.item.key);
    if (player.current()?.key === el.item.key && player.queue.items.length) { player.togglePlay(); return; }
    player.playList(i < 0 ? [el.item] : list, Math.max(0, i), { from: box.ctx?.from || null });
  },
  menu(b, el) { trackMenu(b, el.item, { extra: el.parentElement.ctx?.extra && (() => el.parentElement.ctx.extra(el.item, [...el.parentElement.children].indexOf(el))) }); },
  like(b, el) { toggleLike(el.item); },
  remove(b, el) { el.parentElement.ctx?.remove?.([...el.parentElement.children].indexOf(el), el.item); },
  playalbum(b, el) { playAlbum(el.item); },
};
export function bindActions(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const el = b.closest('.row, .tile');
    if (el?.item && ACTS[b.dataset.act]) { e.preventDefault(); ACTS[b.dataset.act](b, el, e); }
  });
}
/** Keep hearts in step when a like changes elsewhere. */
export function markLikes(key, on) {
  for (const el of document.querySelectorAll('.row')) if (el.item?.key === key) { const b = el.querySelector('.row-like'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = t(on ? 'unlike' : 'like'); b.setAttribute('aria-label', b.title); } }
}
export { compact, narrow };
