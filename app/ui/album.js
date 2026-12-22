// An album, a concert tape, a podcast or an opened torrent: the box, the signal
// chain it went through, the tracks, and other tapes of the same night.
import { h, btn, quiet, iconBtn, calm } from './dom.js';
import { t } from '../i18n.js';
import { call } from '../client.js';
import { fmtTime } from '../core/util.js';
import { hasLossless } from '../core/quality.js';
import { follows, playlists } from '../store.js';
import * as player from '../player.js';
import { hints, rows, albumTile, shelf, section, message, waiting, boxArt, artistHref, albumBadge, loadAlbum, openPicker, sharePage, shareTracks, toggleFollow, total, markPlaying, toast, saveTape, keepable, popover, menuItem } from './parts.js';
import { go } from './router.js';

/** Things opened by hand (files, torrents, pasted lists) have no address elsewhere. */
export const opened = new Map();
let serial = 0;
export function openBox(data) { const id = String(++serial); opened.set(id, data); go(`#/opened/${id}`); return id; }

const STEP = [[/nagra|reel|revox|ampex|studer|ips/i, 'reel'], [/cass|dat\b|minidisc|adat|pcm/i, 'tape'], [/schoeps|akg|neumann|mk\d|km\d|mic|beyer|sennheiser|aud\b/i, 'mic'], [/sbd|soundboard|matrix|fob/i, 'desk'], [/flac|shn|wav|eac|cd|mp3|24.?bit|16.?bit|adobe|audition|sound ?forge|wavelab|audacity/i, 'disc']];
const stepKind = (s) => STEP.find(([re]) => re.test(s))?.[1] || 'box';

/** "Nagra 7″ @ 7.5 ips > DAT > FLAC": the way from the microphone to this page. */
function chain(steps) {
  const ol = h('ol', { class: 'chain' }, steps.map((s) => h('li', { class: `step ${stepKind(s)}` }, h('i', { 'aria-hidden': 'true' }), h('span', null, s))));
  // Where the row wraps, let the tape run off one edge and come back in at the other.
  new ResizeObserver(() => { const li = [...ol.children]; const at = li.map((x) => x.offsetTop); li.forEach((x, i) => { x.classList.toggle('eol', i < li.length - 1 && at[i + 1] > at[i] + 8); x.classList.toggle('bol', i > 0 && at[i] > at[i - 1] + 8); }); }).observe(ol);
  return ol;
}
const linkify = (text) => text.split(/(https?:\/\/[^\s<>")]+)/).map((s, i) => (i % 2 ? h('a', { href: s, target: '_blank', rel: 'noopener' }, s.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)) : s));
const fold = (text) => { const p = h('div', { class: 'notes clamp4' }, linkify(text)); const long = text.length > 320 || text.split('\n').length > 5; return h('div', null, p, long ? h('button', { type: 'button', class: 'linkish', onclick: (e) => { const shut = p.classList.toggle('clamp4'); e.currentTarget.textContent = t(shut ? 'readMore' : 'readLess'); } }, t('readMore')) : null); };

class AlbumPage {
  constructor(route) {
    this.own = route.name === 'opened'; this.tab = this.own ? 'library' : 'search';
    this.src = route.args[0]; this.id = route.args.slice(1).join('/');
    const hint = this.own ? opened.get(this.src)?.album : hints.get(route.hash);
    this.a = hint ? { ...hint } : { kind: 'album', src: this.src, id: this.id, title: '', artist: '' };
    this.title = this.a.title;
    this.hash = route.hash;
    this.el = h('div', { class: 'page album' });
    this.head = h('header', { class: 'hero' }); this.body = h('div');
    this.el.append(this.head, this.body);
    this.drawHead(); this.body.replaceChildren(waiting(8));
    this.load();
  }

  async load() {
    try {
      const d = this.own ? opened.get(this.src) : await loadAlbum(this.src, this.id);
      if (!d) { this.body.replaceChildren(message(t('openedGone'), { label: t('openPanel'), run: () => document.getElementById('open-btn').click() })); return; }
      this.d = d; this.a = { ...this.a, ...d.album, art: d.album.art || this.a.art }; this.title = this.a.title;
      this.drawHead(); this.drawBody();
      this.changed?.();
    } catch (e) {
      console.warn(e);
      this.body.replaceChildren(message(t('loadFailed', { name: this.a.origin || this.src }), { label: t('retry'), run: () => { this.body.replaceChildren(waiting(8)); this.load(); } }));
    }
  }

  from() { return { title: this.a.title, href: this.hash }; }

  drawHead() {
    const a = this.a; const d = this.d; const tracks = d?.tracks || [];
    const who = a.artistRef && a.artist ? h('a', { href: artistHref({ name: a.artist, refs: [a.artistRef] }) }, a.artist) : a.artist ? h('span', null, a.artist) : null;
    const key = a.key || `album:${a.src}:${a.id}`; const on = follows.has(key);
    const pic = h('div', { class: 'hero-box' }, boxArt(a));
    this.pic = pic;
    const facts = [a.date, a.city, tracks.length ? t('tracksN', { n: tracks.length }) : null, total(tracks) > 60 ? fmtTime(total(tracks)) : null].filter(Boolean);
    const main = btn(t('playAll'), { disabled: !tracks.length, onclick: () => { player.engine.unlock(); player.playList(tracks, 0, { from: this.from() }); } }, 'play');
    this.head.replaceChildren(pic, h('div', { class: 'hero-text' },
      h('h1', { class: `hero-name${(a.title || '').length > 42 ? ' long' : ''}` }, a.title || '…'), who ? h('p', { class: 'hero-by' }, who) : null,
      h('p', { class: 'facts' }, facts.map((f) => h('span', null, f)), albumBadge({ hires: a.hires, lossless: a.lossless || tracks.some(hasLossless), formats: a.formats, codec: a.formats ? null : tracks.flatMap((x) => x.variants || []).find((v) => v.lossless)?.codec }), a.license ? h('span', { class: 'lic' }, a.license) : null),
      h('div', { class: 'acts' }, main,
        quiet(t('shuffle'), { disabled: !tracks.length, onclick: () => { player.engine.unlock(); player.playList(tracks, 0, { shuffle: true, from: this.from() }); } }, 'shuffle'),
        this.own ? quiet(t('saveAsPlaylist'), { disabled: !tracks.length, onclick: () => { playlists.create(a.title || t('untitled'), tracks); toast(t('added', { name: a.title })); } }, 'reel')
          : quiet(t(on ? 'keptAlbum' : 'keepAlbum'), { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: () => { toggleFollow({ ...a, key }); this.drawHead(); } }, 'heart'),
        quiet(t('share'), { onclick: () => (this.own ? shareTracks(a.title, tracks) : sharePage(this.hash, a.title)) }, 'share'),
        iconBtn('dots', t('more'), { 'aria-haspopup': 'menu', disabled: !tracks.length, onclick: (e) => this.menu(e.currentTarget) })),
      a.link || d?.torrent ? h('p', { class: 'links' }, a.link && /^https?:/.test(a.link) ? h('a', { href: a.link, target: '_blank', rel: 'noopener' }, t('openOn', { name: a.origin || t('source') })) : null, d?.torrent ? h('a', { href: d.torrent, target: '_blank', rel: 'noopener', title: t('torrentHint') }, t('getTorrent')) : null, d?.magnet && this.own ? h('a', { href: d.magnet }, t('magnet')) : null) : null));
  }

  menu(anchor) {
    const { tracks } = this.d;
    popover(anchor, (pop) => {
      pop.append(menuItem('list', t('addQueue'), () => { player.enqueue(tracks); toast(t('addedQueueN', { n: tracks.length })); }), menuItem('next', t('playNext'), () => { player.enqueue(tracks, { next: true }); toast(t('willPlayNext')); }),
        menuItem('plus', t('addToPlaylist'), () => setTimeout(() => openPicker(anchor, tracks))));
      if (keepable(tracks[0])) pop.append(menuItem('save', t('keepAll', { n: tracks.length }), async () => { for (const x of tracks) if (!await saveTape(x)) break; }));
      if (!this.own) pop.append(menuItem('share', t('shareAsList'), () => shareTracks(this.a.title, tracks)));
    });
  }

  drawBody() {
    const { tracks, lineage, facts, notes, moreNotes } = this.d; const a = this.a;
    const out = [];
    if (lineage?.length) out.push(section(t('lineage'), chain(lineage), { note: t('lineageNote') }));
    if (!tracks.length) out.push(message(t('noPlayable')));
    else {
      const various = new Set(tracks.map((x) => x.artist)).size > 1;
      const roomy = various || a.sub === 'podcast';
      out.push(h('section', { class: 'sec' }, rows(tracks, { numbered: true, trackNo: true, album: false, origin: false, bare: !roomy, class: roomy ? '' : 'tight', from: this.from(), tracks: () => tracks })));
    }
    const list = [[t('source'), facts?.source && !lineage ? facts.source : null], [t('taper'), facts?.taper], [t('transferer'), facts?.transferer], [t('rating'), facts?.rating ? t('ratingN', { a: facts.rating.avg.toFixed(1), n: facts.rating.n }) : null], [t('place'), [a.place, a.city].filter(Boolean).join(', ') || null]].filter(([, v]) => v);
    if (list.length) out.push(section(t('details'), h('dl', { class: 'details' }, list.map(([k, v]) => [h('dt', null, k), h('dd', null, v)]))));
    const text = [notes, moreNotes].filter(Boolean).join('\n\n');
    if (text) out.push(section(t('notes'), fold(text)));
    this.verSlot = h('div'); out.push(this.verSlot);
    this.body.replaceChildren(...out);
    markPlaying();
    if (a.sub === 'show' && a.date?.length >= 10 && !this.vers) { this.vers = true; call('versions', { album: a }).then((v) => { if (v.length) this.verSlot.replaceChildren(section(t('sameNight'), shelf(v, albumTile), { count: v.length, note: t('sameNightNote') })); }).catch(() => {}); } else if (this.vers) this.vers = false;
  }

  relabel() { this.drawHead(); if (this.d) this.drawBody(); }
}
export const albumPage = (route) => new AlbumPage(route);

/** Carry the cover from the shelf to the top of the page. Two transforms, no layout. */
export function flyCover(from, page) {
  const target = page?.pic;
  if (!from || !target || calm()) return;
  const a = from.getBoundingClientRect();
  requestAnimationFrame(() => {
    const b = target.getBoundingClientRect();
    if (!a.width || !b.width || b.bottom < 0) return;
    target.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})`, transformOrigin: '0 0', zIndex: 5 }, { transform: 'none', transformOrigin: '0 0', zIndex: 5 }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
}
