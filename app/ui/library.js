// Yours: playlists, likes, follows, history and offline tapes. All of it lives in
// this browser and nowhere else.
import { $, h, put, btn, quiet, iconBtn } from './dom.js';
import { t, compact } from '../i18n.js';
import { fmtTime, uniqBy } from '../core/util.js';
import { readReel } from '../core/share.js';
import { settings, playlists, likes, follows, history as heard, tapes, stats, bus as store, exportAll } from '../store.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { rows, albumTile, artistTile, section, message, artImg, total, sortable, shareTracks, markPlaying, toast, popover, menuItem } from './parts.js';
import { go, current } from './router.js';

export function cover(tracks) {
  const arts = uniqBy(tracks.slice(0, 40), (x) => x.art || x.key).slice(0, 4);
  return h('span', { class: 'mosaic', 'data-n': String(arts.length), 'aria-hidden': 'true' }, arts.length ? arts.map((x) => h('span', null, artImg(x))) : h('i', { class: 'blank' }));
}
export function download(name, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** An M3U anyone's player can read; "#BOBINE:" lines keep the rest for us. */
export async function toM3U(name, tracks) {
  const { toStub } = await import('../core/share.js');
  const { bestVariant } = await import('../core/quality.js');
  const out = ['#EXTM3U', `#PLAYLIST:${name}`];
  for (const x of tracks) {
    const stub = toStub(x); const url = bestVariant(x)?.url || x.link; if (!stub && !url) continue;
    out.push(`#EXTINF:${Math.round(x.duration || -1)},${x.artist ? `${x.artist} - ` : ''}${x.title}`.replace(/[\r\n]+/g, ' '));
    if (stub) out.push(`#BOBINE:${JSON.stringify(stub)}`);
    out.push(url && !url.startsWith('blob:') ? url : 'about:blank');
  }
  return `${out.join('\n')}\n`;
}
const safe = (s) => (s || 'bobine').replace(/[^\p{L}\p{N}\-_ ]+/gu, ' ').trim().slice(0, 60) || 'bobine';

const TABS = ['playlists', 'likes', 'follows', 'history', 'tapes'];

class Library {
  constructor() {
    this.tab = 'library'; this.title = t('library'); this.on = 'playlists';
    this.el = h('div', { class: 'page library-page' });
    this.sub = () => { if (current() === this) this.draw(); else this.stale = true; };
    for (const e of ['playlists', 'likes', 'follows', 'tapes']) store.addEventListener(e, this.sub);
  }
  show(route) { const want = TABS.includes(route.args?.[0]) ? route.args[0] : 'playlists'; if (want !== this.on || !this.el.children.length || this.stale || want === 'history') { this.on = want; this.stale = false; this.draw(); } }

  draw() {
    const nav = h('nav', { class: 'types', 'aria-label': t('library') }, TABS.map((x) => {
      const n = { playlists: playlists.all().length, likes: likes.all().length, follows: follows.all().length, history: heard.all().length, tapes: tapes.all().length }[x];
      return h('a', { class: `type${x === this.on ? ' on' : ''}`, href: `#/library/${x}`, 'aria-current': x === this.on ? 'page' : null }, t(`l_${x}`), n ? h('span', { class: 'num' }, String(n)) : null);
    }));
    this.el.replaceChildren(nav, h('div', { class: 'lib-body' }, this[this.on]()));
    markPlaying();
  }

  playlists() {
    const all = playlists.all();
    const fresh = btn(t('newPlaylist'), { class: 'small', onclick: () => { const r = playlists.create(t('untitled')); go(`#/playlist/${r.id}`); setTimeout(() => current()?.rename?.(), 60); } }, 'plus');
    const bar = h('div', { class: 'bar' }, h('span', { class: 'facts' }, all.length ? h('span', null, t('tracksN', { n: all.reduce((s, r) => s + r.tracks.length, 0) })) : null), h('div', { class: 'bar-acts' }, quiet(t('backup'), { onclick: () => { download(`bobine-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportAll())); } }, 'save'), quiet(t('import'), { onclick: () => $('#open-btn').click() }, 'open'), fresh));
    if (!all.length) return [bar, h('div', { class: 'empty' }, h('p', null, t('playlistsEmpty')))];
    return [bar, h('ol', { class: 'reels' }, all.map((r) => h('li', { class: 'reel-item' }, h('a', { class: 'tile-hit', href: `#/playlist/${r.id}`, 'aria-label': r.name }), cover(r.tracks), h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, r.name), h('span', { class: 'row-sub' }, h('span', null, t('tracksN', { n: r.tracks.length })), r.tracks.length ? h('span', { class: 'num' }, fmtTime(total(r.tracks))) : null)),
      iconBtn('play', t('playAll'), { onclick: () => { if (r.tracks.length) { player.engine.unlock(); player.playList(r.tracks, 0, { from: { title: r.name, href: `#/playlist/${r.id}` } }); } } }), iconBtn('share', t('shareLink'), { onclick: () => shareTracks(r.name, r.tracks) })))), this.meter()];
  }

  list(items, empty, tools = []) {
    if (!items.length) return h('div', { class: 'empty' }, h('p', null, empty));
    return [h('div', { class: 'bar' }, h('span', { class: 'facts' }, h('span', null, t('tracksN', { n: items.length })), h('span', { class: 'num' }, fmtTime(total(items)))), h('div', { class: 'bar-acts' }, ...tools, quiet(t('shuffle'), { onclick: () => { player.engine.unlock(); player.playList(items, 0, { shuffle: true }); } }, 'shuffle'), btn(t('playAll'), { class: 'small', onclick: () => { player.engine.unlock(); player.playList(items, 0); } }, 'play'))), rows(items)];
  }
  likes() { return this.list(likes.all(), t('likesEmpty'), [quiet(t('shareLink'), { onclick: () => shareTracks(t('l_likes'), likes.all()) }, 'share')]); }
  history() { return this.list(heard.all(), t('historyEmpty'), [quiet(t('clear'), { onclick: () => { heard.clear(); this.draw(); } }, 'trash')]); }
  tapes() {
    const l = tapes.all();
    if (!l.length) return h('div', { class: 'empty' }, h('p', null, t('tapesEmpty')));
    return [h('p', { class: 'sec-note' }, t('tapesNote', { mb: (tapes.size() / 1048576).toFixed(tapes.size() > 1e8 ? 0 : 1) })), ...this.list(l, ''),];
  }
  follows() {
    const l = follows.all();
    if (!l.length) return h('div', { class: 'empty' }, h('p', null, t('followsEmpty')));
    const people = l.filter((x) => x.kind === 'artist'); const boxes = l.filter((x) => x.kind !== 'artist');
    return [people.length ? section(t('k_artists'), h('div', { class: 'grid people' }, people.map(artistTile))) : null, boxes.length ? section(t('k_albums'), h('div', { class: 'grid' }, boxes.map((x) => albumTile(x)))) : null].filter(Boolean);
  }

  /** How much tape has run past the heads. */
  meter() {
    const s = stats.get(); if (s.secs < 60) return null;
    const m = s.px * 0.0254; const hrs = s.secs / 3600;
    const dist = m >= 1000 ? `${(m / 1000).toFixed(m >= 1e4 ? 0 : 1)} km` : `${Math.round(m)} m`;
    return h('p', { class: 'odometer' }, h('i', { class: 'spin-reel static', 'aria-hidden': 'true' }), t('odometer', { dist, hours: hrs >= 10 ? Math.round(hrs) : hrs.toFixed(1), n: compact(s.plays) }));
  }
  relabel() { this.title = t('library'); this.draw(); }
  dispose() { for (const e of ['playlists', 'likes', 'follows', 'tapes']) store.removeEventListener(e, this.sub); }
}
export const libraryPage = () => new Library();

// ---- one playlist ------------------------------------------------------------------------------

class PlaylistPage {
  constructor(route) {
    this.tab = 'library'; this.shared = route.name === 'shared'; this.id = route.args?.[0]; this.payload = route.payload;
    this.el = h('div', { class: 'page playlist' }); this.title = '';
    this.sub = () => { if (!this.shared && !this.editing) this.draw(); };
    store.addEventListener('playlists', this.sub);
    if (this.shared) this.open(route.at); else this.draw();
  }

  async open(at) {
    this.el.replaceChildren(message(t('loading')));
    try {
      const r = await readReel(this.payload);
      if (!r.tracks.length) throw new Error('empty');
      this.r = r; this.title = r.name; this.draw();
      if (!player.engine.playing) player.cueList(r.tracks, 0, at);
      this.hydrate(r.tracks);
    } catch (e) { console.warn(e); this.el.replaceChildren(h('div', { class: 'empty' }, h('p', null, t('badLink')), h('a', { class: 'btn', href: '#/' }, t('goHome')))); }
  }
  /** Links carry only names and ids; fetch the pictures quietly. */
  async hydrate(tracks) {
    const todo = tracks.filter((x) => x.stub && (x.past || ['audius', 'hearthis', 'wavlake', 'commons', 'peertube', 'radio'].includes(x.src))).slice(0, 40);
    let n = 0;
    const next = async () => { for (;;) { const x = todo[n++]; if (!x) return; const full = await call('resolve', { track: x }).catch(() => null); if (full) Object.assign(x, full, { title: x.title === '—' ? full.title : x.title }); } };
    await Promise.all([next(), next(), next(), next()]);
    if (todo.length) this.draw();
  }

  draw() {
    const r = this.shared ? this.r : playlists.get(this.id);
    if (!r) { this.el.replaceChildren(h('div', { class: 'empty' }, h('p', null, t('playlistGone')), h('a', { class: 'btn', href: '#/library' }, t('l_playlists')))); return; }
    this.r = r; this.title = r.name; const { tracks } = r; const own = !this.shared;
    const from = { title: r.name, href: own ? `#/playlist/${r.id}` : `#r=${this.payload}` };
    this.name = h('h1', { class: 'hero-name' }, own ? h('button', { type: 'button', class: 'name-btn', title: t('rename'), onclick: () => this.rename() }, r.name) : r.name || t('untitled'));
    const head = h('header', { class: 'hero' }, cover(tracks), h('div', { class: 'hero-text' }, own ? null : h('p', { class: 'flag' }, t('sharedBanner')), this.name,
      h('p', { class: 'facts' }, h('span', null, t('tracksN', { n: tracks.length })), tracks.length ? h('span', { class: 'num' }, fmtTime(total(tracks))) : null),
      h('div', { class: 'acts' }, btn(t('playAll'), { disabled: !tracks.length, onclick: () => { player.engine.unlock(); player.playList(tracks, 0, { from }); } }, 'play'), quiet(t('shuffle'), { disabled: tracks.length < 2, onclick: () => { player.engine.unlock(); player.playList(tracks, 0, { shuffle: true, from }); } }, 'shuffle'),
        own ? quiet(t('shareLink'), { disabled: !tracks.length, onclick: () => shareTracks(r.name, tracks) }, 'share') : quiet(t('saveShared'), { onclick: () => { const s = playlists.create(r.name || t('untitled'), tracks); toast(t('savedShared')); go(`#/playlist/${s.id}`); } }, 'reel'),
        iconBtn('dots', t('more'), { 'aria-haspopup': 'menu', onclick: (e) => popover(e.currentTarget, (pop) => pop.append(menuItem('list', t('addQueue'), () => { player.enqueue(tracks); toast(t('addedQueueN', { n: tracks.length })); }, { disabled: !tracks.length }),
          menuItem('save', t('exportM3U'), async () => download(`${safe(r.name)}.m3u8`, await toM3U(r.name, tracks), 'audio/x-mpegurl'), { disabled: !tracks.length }),
          ...(own ? [menuItem('trash', t('deletePlaylist'), () => { const gone = playlists.remove(r.id); go('#/library'); toast(t('deleted', { name: r.name }), { label: t('undo'), run: () => playlists.restore(gone) }); })] : []))) }))));
    if (!tracks.length) { this.el.replaceChildren(head, h('div', { class: 'empty' }, h('p', null, t('playlistEmpty')))); return; }
    const list = rows(tracks, { from, sortable: own, tracks: () => this.r.tracks, remove: own ? (i) => { const x = playlists.removeAt(r.id, i); toast(t('removed', { name: x.title }), { label: t('undo'), run: () => playlists.insertAt(r.id, i, x) }); } : null, play: (x, i) => player.playList(this.r.tracks, i, { from }) });
    if (own) sortable(list, (a, b) => playlists.move(r.id, a, b));
    this.el.replaceChildren(head, list);
    markPlaying();
  }

  rename() {
    if (this.shared || this.editing) return;
    this.editing = true;
    const input = h('input', { type: 'text', class: 'rename', value: this.r.name, maxlength: '80', 'aria-label': t('playlistName') });
    this.name.replaceChildren(input); input.focus(); input.select();
    let done = false;
    const end = (keep) => { if (done) return; done = true; this.editing = false; const v = input.value.trim(); if (keep && v && v !== this.r.name) playlists.rename(this.r.id, v); else this.draw(); };
    input.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') end(true); if (e.key === 'Escape') { e.stopPropagation(); end(false); } });
    input.addEventListener('blur', () => end(true));
  }
  relabel() { if (this.r || !this.shared) this.draw(); }
  dispose() { store.removeEventListener('playlists', this.sub); }
}
export const playlistPage = (route) => new PlaylistPage(route);

// ---- the queue -----------------------------------------------------------------------------------

class QueuePage {
  constructor() { this.tab = 'queue'; this.title = t('queue'); this.el = h('div', { class: 'page queue-page' }); this.sub = () => { if (current() === this) this.draw(); else this.stale = true; }; player.bus.addEventListener('queue', this.sub); player.bus.addEventListener('mode', this.sub); player.bus.addEventListener('extending', this.sub); this.draw(); }
  show() { if (this.stale) this.draw(); }
  draw() {
    this.stale = false;
    const { items, index, from } = player.queue;
    if (!items.length) { this.el.replaceChildren(h('div', { class: 'empty' }, h('p', null, t('queueEmpty')), h('a', { class: 'btn', href: '#/' }, t('discover')))); return; }
    const rep = settings.repeat;
    const mode = (name, label, on, run) => quiet(label, { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: run }, name);
    const left = total(items.slice(index + 1)) + Math.max(0, (Number.isFinite(player.engine.duration) ? player.engine.duration : 0) - player.engine.currentTime);
    const list = rows(items, { sortable: true, class: 'queue', play: (x, i) => { if (i === player.queue.index) player.togglePlay(); else player.playAt(i); }, remove: (i) => player.removeAt(i) });
    // Rows already played are dimmed; the list is keyed by position because a track may appear twice.
    [...list.children].forEach((el, i) => { el.classList.toggle('played', i < index); el.classList.toggle('current', i === index); if (i !== index) el.classList.remove('playing'); });
    sortable(list, (a, b) => player.moveItem(a, b));
    put(this.el, h('div', { class: 'bar' }, h('span', { class: 'facts' }, from?.title ? h('a', { href: from.href }, from.title) : null, h('span', null, t('tracksN', { n: items.length })), Number.isFinite(left) && left > 0 ? h('span', { class: 'num' }, t('leftTime', { d: fmtTime(left) })) : null),
      h('div', { class: 'bar-acts' }, mode('shuffle', t('shuffle'), settings.shuffle, () => player.setShuffle(!settings.shuffle)), mode(rep === 'one' ? 'one' : 'repeat', t(`rep_${rep}`), rep !== 'off', () => player.setRepeat({ off: 'all', all: 'one', one: 'off' }[rep])), mode('similar', t('autoplay'), settings.autoplay, () => player.setAutoplay(!settings.autoplay)),
        iconBtn('dots', t('more'), { 'aria-haspopup': 'menu', onclick: (e) => popover(e.currentTarget, (pop) => pop.append(menuItem('reel', t('saveAsPlaylist'), () => { const d = new Date(); const name = from?.title || t('queueName', { date: `${d.getMonth() + 1}/${d.getDate()}` }); playlists.create(name, items); toast(t('added', { name })); }), menuItem('share', t('shareLink'), () => shareTracks(from?.title || t('queue'), items)), menuItem('trash', t('clearRest'), () => player.clearQueue()))) }))), list,
    settings.autoplay && rep === 'off' && !player.current()?.live ? h('p', { class: 'foot-note' }, t('autoplayNote')) : null);
  }
  relabel() { this.title = t('queue'); this.draw(); }
  dispose() { for (const e of ['queue', 'mode', 'extending']) player.bus.removeEventListener(e, this.sub); }
}
export const queuePage = () => new QueuePage();
