// An artist, put together from every source that knows the name: who they are
// (MusicBrainz, Wikipedia), what they published here, and who sounds similar.
import { h, btn, quiet } from './dom.js';
import { t, compact, lang } from '../i18n.js';
import { call } from '../client.js';
import { settings, follows } from '../store.js';
import { norm, coreTitle } from '../core/text.js';
import { genArt, uniqBy } from '../core/util.js';
import { ORIGINS } from '../core/model.js';
import * as player from '../player.js';
import { composerName, stave, playMotif } from './composers.js';
import { hints, rows, trackRow, albumTile, artistTile, shelf, grid, section, message, waiting, artImg, artistHref, sharePage, toggleFollow, playAlbum, markPlaying } from './parts.js';

class ArtistPage {
  constructor(route) {
    this.tab = 'search'; this.name = route.args[0] || '';
    const known = hints.get(route.hash);
    this.refs = route.query.getAll('r').map((x) => { const i = x.indexOf(':'); return { src: x.slice(0, i), id: x.slice(i + 1) }; });
    this.a = { kind: 'artist', key: `name:${norm(this.name)}`, name: this.name, art: known?.art || null, refs: this.refs, origins: known?.origins || [], followers: known?.followers || 0 };
    this.title = this.name;
    this.parts = new Map(); this.about = {}; this.pending = true;
    this.el = h('div', { class: 'page artist' });
    this.head = h('header', { class: 'hero' }); this.body = h('div');
    this.el.append(this.head, this.body);
    this.ctrl = new AbortController();
    this.build(); this.load();
  }

  async load() {
    try {
      await call('artist', { name: this.name, refs: this.refs, lang: settings.lang || lang() }, { signal: this.ctrl.signal, onPart: (p) => this.take(p) });
    } catch (e) { if (e.name === 'AbortError') return; console.warn(e); }
    this.pending = false; this.fill();
  }

  take(p) {
    if (p.recordings) this.rec = p.recordings;
    if (p.about) Object.assign(this.about, p.about);
    if (p.part) {
      this.parts.set(`${p.ref.src}:${p.ref.id}`, { ref: p.ref, ...p.part });
      const a = p.part.artist;
      if (!this.a.art || (a.followers || 0) > (this.a.followers || 0)) this.a.art = a.art || this.a.art;
      this.a.followers = Math.max(this.a.followers || 0, a.followers || 0);
      if (!this.a.refs.some((r) => r.src === p.ref.src && r.id === p.ref.id)) this.a.refs = [...this.a.refs, p.ref];
    }
    this.raf ??= requestAnimationFrame(() => { this.raf = null; this.fill(); });
  }

  tracks() {
    const all = [...this.parts.values()].flatMap((p) => p.tracks || []).filter((x) => x.kind !== 'station');
    const best = [...this.parts.values()].map((p) => Math.max(1, ...(p.tracks || []).map((x) => x.plays || 0)));
    const top = new Map([...this.parts.values()].map((p, i) => [p, best[i]]));
    const weight = new Map(); // compare plays within a source, not across them
    for (const [p, m] of top) (p.tracks || []).forEach((x, i, l) => weight.set(x.key, Math.log1p(x.plays || 0) / Math.log1p(m) - (i / l.length) * 0.4 + ((p.artist.followers || 0) > 100 ? 0.1 : 0)));
    if (this.rec) return uniqBy([...this.rec.tracks, ...all], (x) => x.key).filter((x) => x.kind !== 'station');
    return uniqBy(all.sort((a, b) => weight.get(b.key) - weight.get(a.key)), (x) => `${coreTitle(x.title)}|${Math.round((x.duration || 0) / 4)}`);
  }

  build() {
    const a = this.a;
    this.photo = h('div', { class: 'hero-face' }, artImg(a));
    this.facts = h('p', { class: 'facts' }); this.bio = h('div', { class: 'bio' }); this.links = h('p', { class: 'links' });
    this.follow = quiet('', { onclick: () => { toggleFollow({ ...a }); this.label(); } }, 'heart');
    this.playBtn = btn(t('playTop'), { disabled: true, onclick: () => { player.engine.unlock(); const l = this.tracks(); if (l.length) player.playList(l, 0, { from: { title: a.name, href: artistHref(a) } }); else if (this.albums?.length) playAlbum(this.albums[0]); } }, 'play');
    this.head.replaceChildren(this.photo, h('div', { class: 'hero-text' }, h('h1', { class: 'hero-name' }, a.name), this.facts, this.bio, h('div', { class: 'acts' }, this.playBtn,
      this.shufBtn = quiet(t('shuffle'), { onclick: () => { player.engine.unlock(); const l = this.tracks(); if (l.length) player.playList(l, 0, { shuffle: true, from: { title: a.name, href: artistHref(a) } }); else if (this.albums?.length) playAlbum(this.albums[Math.floor(Math.random() * this.albums.length)]); } }, 'shuffle'), this.follow,
      quiet(t('share'), { onclick: () => sharePage(artistHref(this.a), a.name) }, 'share')), this.links));
    const sec = (title, inner) => { const s = section(title, inner); s.hidden = true; return s; };
    this.s = {};
    this.topBox = rows([], { album: true }); this.topBox.tracks = () => this.tracks();
    this.moreTop = h('button', { type: 'button', class: 'linkish', onclick: () => { this.allTop = !this.allTop; this.fill(); } });
    this.s.works = sec(t('works'), h('div'));
    this.s.top = sec(t('topTracks'), h('div', null, h('div', { class: 'cols' }, this.topBox), this.moreTop));
    this.s.years = sec(t('byYear'), h('div'));
    this.s.albums = sec(t('albumsLives'), h('div'));
    this.s.discs = sec(t('discography'), h('div'));
    this.s.near = sec(t('neighbours'), h('div'));
    this.s.from = sec(t('foundIn'), h('div'));
    this.wait = h('div', null, waiting(7));
    this.body.replaceChildren(this.s.works, this.wait, this.s.top, this.s.years, this.s.albums, this.s.discs, this.s.near, this.s.from);
    this.label(); this.fill();
  }
  label() { const on = follows.has(this.a.key); this.follow.classList.toggle('on', on); this.follow.querySelector('span').textContent = t(on ? 'following' : 'follow'); this.follow.setAttribute('aria-pressed', String(on)); }

  fill() {
    const { info, links, discs, neighbours, wiki, composer: c } = this.about; const a = this.a;
    if (c && this.s.works.hidden) this.asComposer(c);
    // portrait: Wikipedia's picture is usually the better one
    // An account named after a composer is not the composer.
    const art = wiki?.art || (c ? null : a.art); const img = this.photo.querySelector('img');
    if (art && img.dataset.want !== art) { img.dataset.want = art; img.src = art; }
    const loc = info?.area || [...this.parts.values()].map((p) => p.artist.loc).find(Boolean);
    const facts = c ? [composerName({ ...c, name: a.name }) !== a.name ? a.name : null, `${c.from}–${c.to}`, t('composer'), ...(info?.tags || []).filter((x) => !/classical|composer/i.test(x)).slice(0, 3)].filter(Boolean) : [wiki?.localName && wiki.localName !== a.name ? wiki.localName : null, info?.type && info.type !== 'Person' ? t(`mb_${info.type}`) : null, loc, info?.from ? (info.to ? `${info.from}–${info.to}` : t(info.type === 'Person' ? 'born' : 'since', { y: info.from })) : null, a.followers ? t('followersN', { n: compact(a.followers) }) : null, ...(info?.tags || []).slice(0, 3)].filter(Boolean);
    this.facts.replaceChildren(...facts.map((f) => h('span', null, f)));
    const own = [...this.parts.values()].map((p) => p.artist.bio).filter(Boolean).sort((x, y) => y.length - x.length)[0];
    if (!c && info?.name && norm(info.name) === norm(this.name) && info.name !== this.title) { this.title = info.name; this.head.querySelector('h1').textContent = info.name; }
    const text = wiki?.bio || own;
    if (text && this.bio.dataset.of !== text.slice(0, 40)) {
      this.bio.dataset.of = text.slice(0, 40);
      const p = h('p', { class: 'clamp' }, text);
      this.bio.replaceChildren(p, h('p', { class: 'bio-foot' }, text.length > 180 ? h('button', { type: 'button', class: 'linkish', onclick: (e) => { const open = p.classList.toggle('clamp'); e.currentTarget.textContent = t(open ? 'readMore' : 'readLess'); } }, t('readMore')) : null,
        wiki?.bio ? h('a', { href: wiki.bioUrl, target: '_blank', rel: 'noopener', class: 'dim' }, t('fromWikipedia')) : null));
    }
    if (links?.length && !this.links.children.length) this.links.replaceChildren(h('span', { class: 'dim' }, t(c ? 'elsewhere' : 'officialPages')), ...links.map((l) => h('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.name)));

    const top = this.tracks();
    const n = this.allTop ? 100 : 10;
    this.s.top.hidden = !top.length;
    if (top.length) {
      const sig = top.slice(0, n).map((x) => x.key).join();
      if (sig !== this.topSig) { this.topSig = sig; this.topBox.replaceChildren(...top.slice(0, n).map((x) => trackRow(x))); }
      this.moreTop.hidden = top.length <= 10; this.moreTop.textContent = this.allTop ? t('showFewer') : t('showAll', { n: Math.min(100, top.length) });
    }
    const parts = [...this.parts.values()];
    const shows = parts.filter((p) => p.years);
    if (shows.length && this.s.years.hidden) { this.s.years.hidden = false; this.s.years.lastChild.replaceWith(this.yearPicker(shows[0])); }
    const albums = uniqBy([...(this.rec?.albums || []), ...parts.flatMap((p) => p.albums || [])], (x) => x.key);
    this.albums = albums; const none = !top.length && !albums.length;
    this.playBtn.disabled = none; this.playBtn.hidden = this.shufBtn.hidden = none && !this.pending;
    if (albums.length && albums.length !== this.nAlb) {
      this.nAlb = albums.length; this.s.albums.hidden = false;
      const list = albums.slice(0, this.allAlb ? 200 : 24);
      this.s.albums.lastChild.replaceWith(h('div', null, grid(list), albums.length > list.length ? h('button', { type: 'button', class: 'linkish', onclick: () => { this.allAlb = true; this.nAlb = 0; this.fill(); } }, t('showAll', { n: albums.length })) : null));
    }
    if (discs?.length && this.s.discs.hidden && !c) { this.s.discs.hidden = false; this.s.discs.lastChild.replaceWith(this.discRail(discs)); }
    const near = uniqBy([...parts.flatMap((p) => p.related || []), ...(neighbours || []).map((x) => ({ kind: 'artist', key: `n:${x}`, name: x, art: genArt(x), refs: [], origins: [] }))], (x) => norm(x.name)).filter((x) => norm(x.name) !== norm(a.name));
    if (near.length && near.length !== this.nNear) { this.nNear = near.length; this.s.near.hidden = false; this.s.near.lastChild.replaceWith(shelf(near.slice(0, 24), artistTile)); }
    if (parts.length && parts.length !== this.nFrom) {
      this.nFrom = parts.length; this.s.from.hidden = false;
      this.s.from.lastChild.replaceWith(h('ul', { class: 'found' }, parts.map((p) => h('li', null, h('a', { href: p.artist.link || '#', target: '_blank', rel: 'noopener' }, p.artist.origin || ORIGINS[p.ref.src]), h('span', { class: 'dim' }, [p.artist.name !== a.name ? p.artist.name : null, p.tracks?.length ? t('tracksN', { n: p.tracks.length }) : null, p.total || p.albums?.length ? t('albumsN', { n: compact(p.total || p.albums.length) }) : null].filter(Boolean).map((x) => h('span', null, x)))))));
    }
    if (!this.pending || top.length || albums.length) this.wait.replaceChildren(!this.pending && !top.length && !albums.length ? h('div', { class: 'empty' }, h('p', null, t('artistEmpty', { name: this.title })), h('a', { class: 'btn', href: `#q=${encodeURIComponent(a.name)}` }, t('searchName', { name: a.name }))) : '');
    markPlaying();
  }

  /** Composers have works rather than a discography, and a name that can be played. */
  asComposer(c) {
    const zh = lang() === 'zh'; this.title = composerName({ ...c, name: this.a.name });
    this.head.querySelector('h1').textContent = this.title;
    if (!this.head.querySelector('.motif')) { const s = stave(c.short); const b = h('button', { type: 'button', class: 'motif', title: t('motif'), onclick: () => playMotif(c.short, s) }, s, h('span', null, t('motifShort'))); this.facts.after(b); }
    this.s.works.hidden = false;
    this.s.works.lastChild.replaceWith(h('ul', { class: 'works' }, c.works.map((w) => h('li', null, h('a', { href: `#q=${encodeURIComponent(`${c.short} ${w.en}`)}` }, h('b', null, zh ? w.zh : w.full), zh ? h('span', null, w.full) : null)))));
    this.s.top.querySelector('h2').textContent = t('performances'); this.s.albums.querySelector('h2').textContent = t('performanceAlbums');
  }

  /** The Live Music Archive keeps every night of a band; walk through them by year. */
  yearPicker(p) {
    const { from, to } = p.years; const list = h('div', { class: 'year-out' }); let on = null;
    const pick = async (y, b) => {
      if (on === y) return; on = y;
      for (const x of ruler.children) x.setAttribute('aria-pressed', String(x === b));
      list.replaceChildren(waiting(3));
      try {
        const shows = await call('artistYear', { ref: p.ref, year: y });
        if (on !== y) return;
        const nights = new Map(); // a night often has several tapes; show the favourite, count the rest
        for (const s of shows) { const n = nights.get(s.date); if (!n) nights.set(s.date, { ...s, tapes: 1 }); else { n.tapes++; if (s.plays > n.plays) nights.set(s.date, { ...s, tapes: n.tapes }); } }
        const l = [...nights.values()];
        list.replaceChildren(l.length ? h('div', null, h('p', { class: 'foot-note' }, t('nightsN', { n: l.length, m: shows.length })), grid(l)) : message(t('noShows', { y })));
      } catch { list.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => { on = null; pick(y, b); } })); }
    };
    const ruler = h('div', { class: 'ruler', role: 'group', 'aria-label': t('byYear') });
    for (let y = from; y <= to; y++) { const b = h('button', { type: 'button', class: `yr${y % 5 === 0 ? ' five' : ''}`, 'aria-pressed': 'false' }, String(y)); b.addEventListener('click', () => pick(y, b)); ruler.append(b); }
    return h('div', null, h('p', { class: 'sec-note' }, t('byYearNote', { n: compact(p.total) })), ruler, list);
  }

  /** Official releases, for reference. Most aren't free to stream; pressing one looks for it here. */
  discRail(discs) {
    const s = shelf(discs, (d) => h('article', { class: 'tile disc' }, h('div', { class: 'box-art' }, artImg({ art: d.art, key: d.mbid }, 'box-img')),
      h('a', { class: 'tile-hit', href: `#q=${encodeURIComponent(`${this.name} ${d.title}`)}`, 'aria-label': t('searchName', { name: d.title }) }), h('p', { class: 'tile-title' }, d.title), h('p', { class: 'tile-meta' }, d.date ? h('span', { class: 'num' }, d.date.slice(0, 4)) : null, d.type === 'EP' ? h('span', null, 'EP') : null)));
    return h('div', null, h('p', { class: 'sec-note' }, t('discographyNote')), s);
  }

  relabel() { this.topSig = null; this.nAlb = 0; this.nNear = 0; this.nFrom = 0; this.bio.dataset.of = ''; this.build(); }
  dispose() { this.ctrl.abort(new DOMException('', 'AbortError')); }
}
export const artistPage = (route) => new ArtistPage(route);
