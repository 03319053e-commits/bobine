// Search: one ranked answer from every source, growing as they reply. Tabs narrow
// it to tracks, albums, artists and so on; the bar on top shows who is being asked.
import { $, h, icon, iconBtn, btn, sync, narrow } from './dom.js';
import { t, compact, lang } from '../i18n.js';
import { call } from '../client.js';
import { settings, saveSettings, recent, likes, playlists, history as heard } from '../store.js';
import { hasLossless } from '../core/quality.js';
import { matchScore, norm } from '../core/text.js';
import { recognise } from '../core/links.js';
import { SOURCE_INFO } from '../core/sources/info.js';
import * as player from '../player.js';
import { trackRow, postRow, albumTile, artistTile, shelf, section, message, waiting, artImg, boxArt, artistHref, albumHref, albumBadge, playAlbum, popover, toggleFollow, markPlaying, toast } from './parts.js';
import { go, note, current, forget } from './router.js';
import { follows } from '../store.js';
import { composerName } from './composers.js';

const TYPES = ['tracks', 'albums', 'artists', 'playlists', 'stations', 'shows', 'videos', 'posts'];
const RANGES = ['core', 'extended', 'deep'];
const TILES = { albums: albumTile, playlists: albumTile, videos: albumTile, artists: artistTile };
const ROWS = { tracks: 8, shows: 5, stations: 5, posts: 5 };
const keyOf = (x) => x.key;

let live = null; // the page whose search the worker is running

class SearchPage {
  constructor({ q, type }) {
    this.q = q; this.type = type; this.tab = 'search'; this.title = q;
    this.data = { lists: {}, totals: {}, sources: {}, more: {}, phase: 'search', best: null, net: { hosts: 0, requests: 0, queued: 0 } };
    this.el = h('div', { class: 'page search-page' });
    this.bar = h('div', { class: 'crawl' }); this.tabs = h('nav', { class: 'types', 'aria-label': t('kinds') }); this.body = h('div', { class: 'results' });
    this.el.append(this.bar, this.tabs, this.body);
    this.boxes = {};
    // Once somebody is pointing at the results, stop reshuffling them.
    const hold = () => { this.held = true; };
    this.body.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') hold(); }, { passive: true });
    this.body.addEventListener('focusin', hold);
    this.sentinel = h('div', { class: 'sentinel' });
    this.io = new IntersectionObserver((es) => { if (es[0].isIntersecting) this.grow(); }, { rootMargin: '900px 0px' });
    this.run();
  }

  async run() {
    live = this;
    this.held = false; this.asked = null;
    this.range = settings.range;
    this.data = { ...this.data, sources: {}, phase: 'search', net: { hosts: 0, requests: 0, queued: 0 } };
    this.render();
    try {
      await call('search', { q: this.q, range: settings.range, enabled: settings.sources }, { onPart: (d) => this.take(d) });
    } catch (e) { if (e.name !== 'AbortError') console.warn(e); }
  }

  take(d) {
    if (live !== this) return;
    Object.assign(this.data.lists, d.lists);
    this.data = { ...d, lists: this.data.lists };
    // While the reader is busy, or the tab is in the background, one redraw per frame at most.
    this.raf ??= requestAnimationFrame(() => { this.raf = null; this.render(); });
  }

  show(route) {
    if (route.type !== this.type) { this.type = route.type; this.boxes = {}; this.body.replaceChildren(); }
    $('#q').value = this.q;
    if (live !== this && this.data.phase !== 'done') this.run(); else this.render();
  }

  list(type) {
    const l = this.data.lists[type] || [];
    return settings.losslessOnly && ['tracks', 'albums', 'shows'].includes(type) ? l.filter(hasLossless) : l;
  }

  render() {
    if (current() !== this && current()) return;
    this.renderBar(); this.renderTabs();
    if (this.type === 'all') this.renderAll(); else this.renderOne(this.type);
    markPlaying();
  }

  // ---- who is being asked -------------------------------------------------------------

  renderBar() {
    const { sources, phase, net, totals, alt } = this.data;
    const list = SOURCE_INFO.filter((s) => s.range <= this.range && settings.sources[s.id] !== false);
    const done = list.filter((s) => sources[s.id] && sources[s.id].status !== 'loading').length;
    const n = Object.values(totals).reduce((a, b) => a + b, 0);
    if (!this.lamps || this.lamps.children.length !== list.length || this.lamps.range !== this.range) {
      this.lamps = h('span', { class: 'lamps', 'aria-hidden': 'true' }, list.map((s) => h('i', { dataset: { s: s.id } })));
      this.lamps.range = this.range;
      this.say = h('span', { class: 'crawl-say', role: 'status' });
      this.stopBtn = h('button', { type: 'button', class: 'linkish', onclick: () => { call('searchStop').catch(() => {}); this.stopBtn.disabled = true; } }, t('stop'));
      this.wideBtn = h('button', { type: 'button', class: 'linkish', onclick: () => setRange(Math.min(2, this.range + 1)) }, '');
      this.bar.replaceChildren(h('button', { type: 'button', class: 'lamps-btn', 'aria-label': t('sourcesLabel'), title: t('sourcesLabel'), onclick: (e) => sourcePanel(e.currentTarget) }, this.lamps), this.say, this.stopBtn, this.wideBtn);
    }
    for (const i of this.lamps.children) { const s = sources[i.dataset.s]; i.className = !s ? 'loading' : s.status === 'done' ? (s.n ? 'done' : 'none') : s.status; }
    const count = compact(n);
    const say = phase === 'search' ? t('asking', { done, all: list.length, n: count })
      : phase === 'crawl' ? t('crawling', { hosts: net.hosts, requests: net.requests, queued: net.queued, n: count })
        : t('found', { n: count, hosts: net.hosts });
    const full = `${say}${alt ? `${lang() === 'zh' ? '。' : '. '}${t('alsoSearched', { q: alt })}` : ''}`;
    if (this.say.textContent !== full) this.say.textContent = full;
    this.stopBtn.hidden = phase !== 'crawl';
    this.wideBtn.hidden = phase !== 'done' || this.range >= 2;
    this.wideBtn.textContent = this.range === 0 ? t('widen1') : t('widen2');
    this.bar.classList.toggle('busy', phase !== 'done');
  }

  renderTabs() {
    const have = TYPES.filter((x) => (this.data.totals[x] || 0) > 0 || x === this.type);
    const sig = have.join() + this.type;
    if (sig !== this.sig) {
      this.sig = sig;
      const link = (x, label) => h('a', { class: `type${x === this.type ? ' on' : ''}`, href: this.href(x), 'aria-current': x === this.type ? 'page' : null, dataset: { type: x } }, label, x === 'all' ? null : h('span', { class: 'num' }));
      this.tabs.replaceChildren(link('all', t('all')), ...have.map((x) => link(x, t(`k_${x}`))));
      this.tabs.addEventListener('click', this.pick ??= (e) => { const a = e.target.closest('a[data-type]'); if (!a || e.metaKey || e.ctrlKey) return; e.preventDefault(); e.stopPropagation(); this.setType(a.dataset.type); });
    }
    for (const a of this.tabs.children) { const s = a.querySelector('span'); if (s) { const v = compact(this.data.totals[a.dataset.type] || 0); if (s.textContent !== v) s.textContent = v; } }
  }
  href(type) { return `#q=${encodeURIComponent(this.q)}${type === 'all' ? '' : `&t=${type}`}`; }
  setType(type) {
    if (type === this.type) return;
    this.type = type; this.boxes = {}; this.body.replaceChildren(); this.held = false; this.asked = null;
    note(this.href(type)); this.render();
    this.tabs.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---- everything -------------------------------------------------------------------------

  renderAll() {
    const { best, totals, phase } = this.data;
    const parts = this.boxes;
    if (!parts.all) {
      parts.all = true;
      parts.best = h('div', { class: 'best-slot' });
      this.body.append(parts.best);
      for (const type of ['tracks', 'artists', 'albums', 'shows', 'playlists', 'videos', 'stations', 'posts']) {
        const tiles = TILES[type];
        const inner = tiles ? shelf([], tiles) : h('ol', { class: `rows${type === 'tracks' ? '' : ' slim'}` });
        const box = tiles ? inner.rail : inner;
        box.tracks = () => this.list(type).map((x) => (type === 'posts' ? x.media : x)).filter((x) => x.kind !== 'album');
        const more = h('button', { type: 'button', class: 'linkish', onclick: () => { this.setType(type); $('#view').scrollIntoView?.({ block: 'start' }); } });
        const sec = section(t(`k_${type}`), inner, { tools: more });
        sec.hidden = true;
        parts[type] = { sec, box, more, shelf: tiles ? inner : null };
        this.body.append(sec);
      }
      parts.empty = h('div'); this.body.append(parts.empty);
    }
    this.renderBest(best);
    if (this.playAny) this.playAny.disabled = !this.list('tracks').length && !this.list('albums').length;
    let any = false;
    for (const type of TYPES) {
      const p = parts[type]; const list = this.list(type);
      p.sec.hidden = !list.length;
      if (!list.length) continue;
      any = true;
      const show = list.slice(0, TILES[type] ? (type === 'artists' ? 14 : 18) : ROWS[type]);
      sync(p.box, this.held ? keepTop(p.box, show, list) : show, keyOf, type === 'posts' ? postRow : TILES[type] || ((x) => trackRow(x)), { freeze: false });
      if (p.shelf) { if (!p.shelf.rail.touched && p.shelf.rail.scrollLeft) p.shelf.rail.scrollLeft = 0; p.shelf.mark(); }
      const n = totals[type] || list.length;
      p.more.hidden = n <= show.length;
      const label = t('showAll', { n: compact(n) });
      if (p.more.textContent !== label) p.more.textContent = label;
    }
    if (any) parts.empty.replaceChildren(); else parts.empty.replaceChildren(phase === 'done' ? this.none() : waiting(7));
  }

  none() {
    const lim = Object.values(this.data.sources).some((s) => s.error);
    if (settings.losslessOnly && Object.values(this.data.totals).some((n) => n > 0)) return message(t('noLossless'), { label: t('showEverything'), run: () => { saveSettings({ losslessOnly: false }); syncTools(); this.boxes = {}; this.body.replaceChildren(); this.render(); } });
    return h('div', { class: 'empty' }, h('p', null, t('noResultsFor', { q: this.q })), h('p', { class: 'dim' }, this.range < 2 ? t('tryWider') : lim ? t('someDown') : t('trySpelling')), this.range < 2 ? btn(this.range === 0 ? t('widen1') : t('widen2'), { onclick: () => setRange(this.range + 1) }) : null);
  }

  renderBest(b) {
    const slot = this.boxes.best;
    const sig = `${b?.key || ''}${b?.refs?.length || ''}${b?.famous ? '!' : ''}${b?.composer ? b.art || '-' : ''}`;
    if (sig === slot.key) return;
    slot.key = sig;
    if (!b) { slot.replaceChildren(); return; }
    // For a composer, records matter more than accounts that share the name.
    if (b.composer) { slot.replaceChildren(this.composerCard(b)); this.body.insertBefore(this.boxes.albums.sec, this.boxes.artists.sec); return; }
    const person = b.kind === 'artist';
    const facts = person ? [b.role === 'label' ? t('label') : null, b.followers ? t('followersN', { n: compact(b.followers) }) : null, b.count ? t(b.refs.some((r) => /^c:/.test(r.id)) ? 'recordingsN' : 'worksN', { n: compact(b.count) }) : null, b.loc] : [b.artist, b.date, b.count ? t('tracksN', { n: b.count }) : null];
    slot.replaceChildren(h('section', { class: 'best', 'aria-label': t('bestMatch') },
      h('div', { class: person ? 'face-art' : 'box-art' }, person ? artImg(b) : boxArt(b)),
      h('div', { class: 'best-text' }, h('a', { class: 'best-name', href: person ? artistHref(b) : albumHref(b) }, b.name || b.title), h('p', { class: 'facts' }, facts.filter(Boolean).map((f) => h('span', null, f)), person ? null : albumBadge(b)), b.famous ? h('p', { class: 'best-note' }, t('famousNote')) : h('p', { class: 'facts dim' }, (b.origins || [b.origin]).filter(Boolean).map((o) => h('span', null, o)))),
      h('div', { class: 'best-acts' }, b.famous ? h('a', { class: 'btn', href: artistHref(b) }, icon('user'), h('span', null, t('goArtist'))) : person ? btn(t('playTop'), { onclick: () => playArtist(b) }, 'play') : btn(t('playAll'), { onclick: () => playAlbum(b) }, 'play'),
        person ? h('button', { type: 'button', class: 'btn-quiet', onclick: (e) => { const on = toggleFollow(b); e.currentTarget.textContent = t(on ? 'following' : 'follow'); } }, t(follows.has(b.key) ? 'following' : 'follow')) : null)));
  }

  /** A composer: who, when, and the works to start from. */
  composerCard(b) {
    const c = b.composer; const zh = lang() === 'zh'; const href = artistHref(b);
    return h('section', { class: 'best', 'aria-label': t('bestMatch') }, h('div', { class: 'face-art' }, artImg(b)),
      h('div', { class: 'best-text' }, h('a', { class: 'best-name', href }, composerName({ ...c, name: b.name })), h('p', { class: 'facts' }, zh && c.zh ? h('span', null, b.name) : null, h('span', { class: 'num' }, `${c.from}–${c.to}`), h('span', null, t('composer'))),
        h('p', { class: 'links' }, c.works.slice(0, 5).map((w) => h('a', { href: workHref(c, w), title: w.full }, zh ? w.zh : w.full)), h('a', { class: 'dim', href }, t('worksAndTakes')))),
      h('div', { class: 'best-acts' }, this.playAny = btn(t('playTop'), { disabled: true, onclick: () => { player.engine.unlock(); const l = this.list('tracks'); if (l.length) player.playList(l, 0, { from: { title: b.name, href } }); else if (this.list('albums').length) playAlbum(this.list('albums')[0]); } }, 'play'),
        h('button', { type: 'button', class: 'btn-quiet', onclick: (e) => { const on = toggleFollow(b); e.currentTarget.textContent = t(on ? 'following' : 'follow'); } }, t(follows.has(b.key) ? 'following' : 'follow'))));
  }

  // ---- one kind --------------------------------------------------------------------------------

  renderOne(type) {
    const list = this.list(type); const p = this.boxes;
    if (!p.box) {
      p.box = TILES[type] ? h('div', { class: `grid${type === 'artists' ? ' people' : type === 'videos' ? ' films' : ''}` }) : h('ol', { class: 'rows' });
      p.box.tracks = () => this.list(type).map((x) => (type === 'posts' ? x.media : x)).filter((x) => x.kind !== 'album');
      p.tail = h('div', { class: 'tail' });
      this.body.replaceChildren(type === 'posts' ? h('p', { class: 'sec-note' }, t('postsNote')) : type === 'videos' ? h('p', { class: 'sec-note' }, t('videosNote')) : '', p.box, p.tail, this.sentinel);
      this.io.disconnect(); this.io.observe(this.sentinel);
    }
    sync(p.box, list, keyOf, type === 'posts' ? postRow : TILES[type] || ((x) => trackRow(x)), { freeze: this.held || this.asked != null });
    const more = this.data.more?.[type]; const busy = this.data.phase === 'search' || this.asked === type;
    p.tail.replaceChildren(!list.length ? (busy && !settings.losslessOnly ? waiting(7) : this.data.phase === 'done' ? this.none() : waiting(3)) : more ? waiting(2) : h('p', { class: 'foot-note' }, t('thatsAll', { n: compact(list.length) })));
    if (more && this.near()) this.grow();
  }
  near() { const r = this.sentinel.getBoundingClientRect(); return r.top < innerHeight + 900 && r.top > 0; }

  async grow() {
    const type = this.type;
    if (type === 'all' || this.growing || !this.data.more?.[type] || this.data.phase === 'search') return;
    if (live !== this) { live = this; await call('search', { q: this.q, range: this.range, enabled: settings.sources }, { onPart: (d) => this.take(d) }).catch(() => {}); return; }
    this.growing = true; this.asked = type;
    const before = this.data.totals[type];
    await call('searchMore', { type }).catch(() => {});
    await new Promise((r) => setTimeout(r, 180));
    this.growing = false;
    if (this.data.totals[type] === before && this.list(type).length >= before) this.data.more[type] = false;
    this.render();
  }

  relabel() { this.sig = null; this.lamps = null; this.boxes = {}; this.body.replaceChildren(); this.tabs.setAttribute('aria-label', t('kinds')); this.render(); }
  dispose() { this.io.disconnect(); if (live === this) { live = null; call('searchCancel').catch(() => {}); } }
}

export const workHref = (c, w) => `#q=${encodeURIComponent(`${c.short} ${w.en}`)}`;
/** Keep the rows somebody is looking at; only fill the empty places. */
function keepTop(box, show, all) {
  const byKey = new Map(all.map((x) => [x.key, x]));
  const kept = [...box.children].map((el) => byKey.get(el.dataset.key) || el.item).filter(Boolean);
  const have = new Set(kept.map((x) => x.key));
  return [...kept, ...show.filter((x) => !have.has(x.key))].slice(0, Math.max(kept.length, show.length));
}

export async function playArtist(a) {
  player.engine.unlock();
  toast(t('threading', { name: a.name }));
  const got = [];
  let started = false;
  const start = (list) => { if (!started && list.length) { started = true; player.playList(list, 0, { from: { title: a.name, href: artistHref(a) } }); } };
  const ctrl = new AbortController();
  await call('artist', { name: a.name, refs: a.refs, lang: settings.lang }, { signal: ctrl.signal, onPart: (p) => {
    if (!p.part) return;
    const tr = (p.part.tracks || []).filter((x) => !x.live).sort((x, y) => (y.plays || 0) - (x.plays || 0)).slice(0, 40);
    got.push(...tr); if (tr.length >= 3) { start(tr); ctrl.abort(); }
    if (!tr.length && p.part.albums?.length && !started) got.albums ??= p.part.albums;
  } }).catch(() => {});
  if (!started) { if (got.length) start(got); else if (got.albums) playAlbum(got.albums[0]); else toast(t('noPlayable')); }
}

// ---- the search box, range switch and source panel -----------------------------------------------

export function setRange(r) {
  saveSettings({ range: r });
  syncTools();
  const pg = current();
  if (pg instanceof SearchPage) { pg.lamps = null; pg.run(); } else toast(t(`range_${RANGES[r]}_note`));
}
function syncTools() {
  for (const b of document.querySelectorAll('#range button')) { const on = Number(b.dataset.r) === settings.range; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  $('#range').style.setProperty('--at', settings.range);
  $('#lossless').setAttribute('aria-pressed', String(!!settings.losslessOnly));
}

function sourcePanel(anchor) {
  popover(anchor, (pop) => {
    const st = live?.data.sources || {};
    pop.append(h('p', { class: 'panel-title' }, t('sourcesLabel')));
    const cols = h('div', { class: 'source-cols' }); pop.append(cols);
    for (const r of [0, 1, 2]) {
      const col = h('div', { role: 'group', 'aria-label': t(`range_${RANGES[r]}`) }, h('p', { class: 'panel-sub' }, t(`range_${RANGES[r]}`))); cols.append(col);
      for (const s of SOURCE_INFO.filter((x) => x.range === r)) {
        const on = settings.sources[s.id] !== false; const now = st[s.id];
        const tail = now?.error === 'limit' ? t('limited') : now?.error ? t('down') : now?.status === 'done' ? compact(now.n) : '';
        col.append(h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), title: t(`src_${s.id}`), onclick: (e) => {
          const next = { ...settings.sources }; const was = e.currentTarget.getAttribute('aria-checked') === 'true';
          if (was) next[s.id] = false; else delete next[s.id];
          saveSettings({ sources: next }); e.currentTarget.setAttribute('aria-checked', String(!was)); dirty = true;
        } }, h('i', { class: 'bat', 'aria-hidden': 'true' }), h('span', { class: 'switch-text' }, h('b', null, s.name), h('small', null, t(`src_${s.id}`))), h('span', { class: `switch-tail num${now?.error ? ' warn' : ''}` }, tail)));
      }
    }
    let dirty = false;
    const watch = new MutationObserver(() => { if (!pop.isConnected) { watch.disconnect(); const pg = current(); if (dirty && pg instanceof SearchPage) { pg.lamps = null; pg.data.lists = {}; pg.boxes = {}; pg.body.replaceChildren(); pg.run(); } } });
    watch.observe(document.body, { childList: true });
  }, { cls: 'panel sources', role: 'dialog', label: t('sourcesLabel') });
}

/** Suggestions under the search box: what you typed before, what you keep, what Audius knows. */
function initBox(openUrl) {
  const input = $('#q'); const form = $('#search-form'); const list = $('#suggest');
  let items = []; let at = -1; let ctrl = null; let timer = 0; let armed = false;
  const close = () => { armed = false; clearTimeout(timer); ctrl?.abort(); list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); at = -1; };
  const search = (q) => { q = q.trim(); if (!q) { go('#/'); return; } close(); ctrl?.abort(); if (recognise(q)) { openUrl(q); return; } recent.add(q); const key = `search:${q.toLowerCase()}`; if (current()?.key === key) { current().run(); return; } forget(key); go(`#q=${encodeURIComponent(q)}`); if (narrow()) input.blur(); };
  const draw = () => {
    list.replaceChildren(...items.map((it, i) => h('li', { role: 'option', id: `sg-${i}`, class: `sg${i === at ? ' on' : ''}`, 'aria-selected': String(i === at), onpointerdown: (e) => { if (e.target.closest('.sg-x')) return; e.preventDefault(); it.run(); } },
      it.art ? artImg(it.art, it.round ? 'round' : '') : h('i', { class: 'sg-icon' }, icon(it.icon)), h('span', { class: 'sg-label' }, it.label), it.sub ? h('span', { class: 'sg-sub' }, it.sub) : null,
      it.drop ? iconBtn('x', t('remove'), { class: 'sg-x', tabindex: '-1', onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); it.drop(); fresh(); } }) : null)));
    list.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length));
    if (at >= 0) { input.setAttribute('aria-activedescendant', `sg-${at}`); list.children[at]?.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const pick = (x) => { close(); input.blur(); player.engine.unlock(); player.playList([x], 0); };
  function fresh() {
    const q = input.value.trim(); at = -1;
    if (document.activeElement !== input) return;
    armed = true;
    if (!q) { items = recent.all().slice(0, 8).map((r) => ({ icon: 'clock', label: r, run: () => { input.value = r; search(r); }, drop: () => recent.remove(r) })); draw(); return; }
    if (recognise(q)) { items = [{ icon: 'open', label: t('openThis'), sub: q.slice(0, 60), run: () => search(q) }]; draw(); return; }
    const mine = [...likes.all(), ...playlists.all().flatMap((p) => p.tracks), ...heard.all()]; const seen = new Set();
    const own = norm(q).length > 1 ? mine.filter((x) => !seen.has(x.key) && matchScore(q, x.title, x.artist) > 0.6 && seen.add(x.key)).slice(0, 3) : [];
    const past = recent.all().filter((r) => norm(r).startsWith(norm(q)) && norm(r) !== norm(q)).slice(0, 2);
    const base = [{ icon: 'search', label: q, sub: t('searchFor'), run: () => search(q) }, ...past.map((r) => ({ icon: 'clock', label: r, run: () => { input.value = r; search(r); } })), ...own.map((x) => ({ art: x, label: x.title, sub: x.artist, run: () => pick(x) }))];
    items = [...base, ...(fresh.tail?.q === q ? fresh.tail.items : [])]; draw();
    clearTimeout(timer); ctrl?.abort();
    if (q.length < 2) return;
    timer = setTimeout(async () => {
      ctrl = new AbortController();
      const r = await call('suggest', { q }, { signal: ctrl.signal }).catch(() => null);
      if (!r || !armed || input.value.trim() !== q || document.activeElement !== input) return;
      const tail = [...r.artists.map((a) => ({ art: a, round: true, label: a.name, sub: t('artist'), run: () => { close(); input.blur(); go(artistHref(a)); } })), ...r.tracks.filter((x) => !own.some((o) => o.key === x.key)).map((x) => ({ art: x, label: x.title, sub: x.artist, run: () => pick(x) }))];
      fresh.tail = { q, items: tail };
      const keep = at; items = [...base, ...tail]; at = keep; draw();
    }, 170);
  }
  input.addEventListener('focus', () => { fresh(); });
  input.addEventListener('input', () => { fresh(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!items.length) return; e.preventDefault(); at = e.key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length : at) - 1; draw(); }
    if (e.key === 'Escape') { if (!list.hidden) { e.preventDefault(); e.stopPropagation(); close(); } else input.blur(); } // the browser would also wipe the text
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); items[at].run(); }
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); search(input.value); });
}

export function initSearch(openUrl) {
  initBox(openUrl);
  const range = $('#range');
  range.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && Number(b.dataset.r) !== settings.range) setRange(Number(b.dataset.r)); });
  range.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const r = Math.min(2, Math.max(0, settings.range + d)); if (r !== settings.range) { setRange(r); range.children[r + 1]?.focus?.(); } } });
  $('#lossless').addEventListener('click', () => { saveSettings({ losslessOnly: !settings.losslessOnly }); syncTools(); const pg = current(); if (pg instanceof SearchPage) { pg.boxes = {}; pg.body.replaceChildren(); pg.render(); } });
  $('#sources').addEventListener('click', (e) => sourcePanel(e.currentTarget));
  syncTools();
}
export const searchPage = (route) => new SearchPage(route);
