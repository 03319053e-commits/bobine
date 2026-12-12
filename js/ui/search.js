// Search pane: source filters, parallel search, per-source result sections,
// and the start screen (sample playlist + Audius trending).
import { h, $, isAbort, fmtTime } from '../util.js';
import { t } from '../i18n.js';
import { SOURCES, archive, audius } from '../sources/index.js';
import { RateLimitError } from '../sources/openverse.js';
import { settings, saveSettings, playlists } from '../store.js';
import { hasLossless } from '../quality.js';
import * as app from '../app.js';
import { fromStub } from '../share.js';
import {
  trackRow, albumBadges, artImg, iconBtn, ICON_PLAY, markPlaying, toast, openAddMenu, totalDuration,
} from './common.js';

const PREVIEW = 6;
const state = {
  q: '',
  ctrl: null,
  sections: {},        // id → { status, items, error, expanded }
  albums: new Map(),   // archive id → { open, status, tracks }
  trending: null,      // null | 'loading' | track[] | 'error'
};

// The sample playlist, as share-link stubs (see share.js for the format).
export const SAMPLE = [
  ['i', 'OpenGoldbergVariations', 'Aria', 'Kimiko Ishizaka', 300,
    'Kimiko Ishizaka - J.S. Bach- -Open- Goldberg Variations, BWV 988 (Piano) - 01 Aria.flac'],
  ['a', '82oW3', 'Water Dungeon', 'RAC', 161],
  ['i', 'gd77-05-08.sbd.hicks.4982.sbeok.shnf', 'Scarlet Begonias-> Fire On The Mountain', 'Grateful Dead', 1555,
    'gd77-05-08eaton-d2t04.shn'],
  ['r', '766a0b33-3936-458b-ab92-db8500dccaf9', 'Radio Swiss Jazz', 'Switzerland, jazz', 0,
    ['https://stream.srg-ssr.ch/srgssr/rsj/aac/192', 'AAC', 192]],
  ['i', 'OpenGoldbergVariations', 'Variatio 1 a 1 Clav.', 'Kimiko Ishizaka', 115,
    'Kimiko Ishizaka - J.S. Bach- -Open- Goldberg Variations, BWV 988 (Piano) - 02 Variatio 1 a 1 Clav..flac'],
];
export const sampleTracks = () => SAMPLE.map(fromStub).filter(Boolean);

const SUGGESTIONS = ['Grateful Dead', 'Bach', 'lofi', 'jazz', 'ambient', 'piano', 'synthwave', 'Radio Swiss'];

// ---- filters ----------------------------------------------------------------

export function renderFilters() {
  const box = $('#filters');
  box.replaceChildren();
  for (const s of SOURCES) {
    const on = settings.sources[s.id] !== false;
    box.append(h('button', {
      type: 'button',
      class: 'toggle',
      'aria-pressed': String(on),
      title: t('src_' + s.id),
      onclick: () => {
        saveSettings({ sources: { ...settings.sources, [s.id]: !on } });
        renderFilters();
        if (!on && state.q && !state.sections[s.id]) runSource(s, state.q, state.ctrl?.signal);
        renderResults();
      },
    }, h('span', { class: 'toggle-bat', 'aria-hidden': 'true' }), s.name));
  }
  box.append(h('span', { class: 'filters-sep', 'aria-hidden': 'true' }));
  box.append(h('button', {
    type: 'button',
    class: 'toggle toggle-ll',
    'aria-pressed': String(!!settings.losslessOnly),
    onclick: () => {
      saveSettings({ losslessOnly: !settings.losslessOnly });
      renderFilters();
      renderResults();
    },
  }, h('span', { class: 'toggle-bat', 'aria-hidden': 'true' }), t('losslessOnly')));
}

// ---- searching --------------------------------------------------------------

export function search(q) {
  q = (q || '').trim();
  state.ctrl?.abort();
  state.q = q;
  state.sections = {};
  state.albums.clear();
  const input = $('#q');
  if (input.value !== q) input.value = q;
  try {
    history.replaceState(null, '', q ? `#q=${encodeURIComponent(q)}` : location.pathname + location.search);
  } catch { /* file:// */ }
  if (!q) { renderResults(); return; }
  state.ctrl = new AbortController();
  for (const s of SOURCES) {
    if (settings.sources[s.id] === false) continue;
    runSource(s, q, state.ctrl.signal);
  }
  renderResults();
  $('#pane-search').scrollTop = 0;
}

async function runSource(src, q, signal) {
  state.sections[src.id] = { status: 'loading', items: [], expanded: false };
  try {
    const items = await src.search(q, { signal });
    if (state.q !== q) return;
    state.sections[src.id] = { status: 'done', items, expanded: false };
  } catch (e) {
    if (isAbort(e) || state.q !== q) return;
    console.warn(src.id, e);
    state.sections[src.id] = {
      status: 'error',
      items: [],
      error: e instanceof RateLimitError ? t('srcRateLimited', { name: src.name }) : t('srcError', { name: src.name }),
    };
  }
  renderSection(src.id);
}

// ---- rendering --------------------------------------------------------------

export function renderResults() {
  const pane = $('#pane-search');
  pane.replaceChildren();
  if (!state.q) { pane.append(home()); markPlaying(); return; }
  for (const s of SOURCES) {
    if (settings.sources[s.id] === false) continue;
    pane.append(h('section', { class: 'src-sec', id: `sec-${s.id}`, dataset: { src: s.id } }));
    renderSection(s.id);
  }
}

function filtered(items) {
  return settings.losslessOnly ? items.filter((it) => hasLossless(it)) : items;
}

function renderSection(id) {
  const box = document.getElementById(`sec-${id}`);
  if (!box) return;
  const src = SOURCES.find((s) => s.id === id);
  const sec = state.sections[id] || { status: 'loading', items: [] };
  const items = filtered(sec.items);
  const shown = sec.expanded ? items : items.slice(0, PREVIEW);

  const head = h('header', { class: 'src-head' },
    h('span', { class: `lamp-dot ${sec.status}`, 'aria-hidden': 'true' }),
    h('h3', { class: 'src-name' }, src.name),
    sec.status === 'done' ? h('span', { class: 'src-count' }, String(items.length)) : null,
    h('p', { class: 'src-desc' }, t('src_' + id)),
  );
  const body = [];
  if (sec.status === 'loading') body.push(h('p', { class: 'src-msg' }, t('searching')));
  else if (sec.status === 'error') body.push(h('p', { class: 'src-msg err' }, sec.error));
  else if (!items.length) body.push(h('p', { class: 'src-msg' }, t('noResults')));
  else {
    const list = h('ol', { class: 'rows' });
    if (src.kind === 'albums') {
      for (const al of shown) list.append(albumRow(al));
    } else {
      shown.forEach((tr, i) => list.append(trackRow(tr, {
        onPlay: () => app.playList(items, items.indexOf(tr) >= 0 ? items.indexOf(tr) : i),
      })));
    }
    body.push(list);
    if (items.length > PREVIEW) {
      body.push(h('button', {
        type: 'button',
        class: 'more',
        onclick: () => { sec.expanded = !sec.expanded; renderSection(id); },
      }, sec.expanded ? t('showFewer') : t('showAll', { n: items.length })));
    }
  }
  box.replaceChildren(head, ...body);
  box.setAttribute('aria-busy', String(sec.status === 'loading'));
  markPlaying();
}

function albumRow(al) {
  const st = state.albums.get(al.id) || { open: false, status: 'idle', tracks: [] };
  const sub = [al.artist ? h('span', null, al.artist) : null, al.date ? h('span', { class: 'row-date' }, al.date) : null];
  const main = h('button', {
    type: 'button',
    class: 'row-main',
    'aria-expanded': String(st.open),
    onclick: () => toggleAlbum(al),
  },
  h('span', { class: 'art' }, artImg(al), h('span', { class: 'art-reel', 'aria-hidden': 'true' })),
  h('span', { class: 'row-text' },
    h('span', { class: 'row-title' }, al.title),
    h('span', { class: 'row-sub' }, sub),
  ));
  const li = h('li', { class: 'row album' + (st.open ? ' open' : ''), dataset: { album: al.id } },
    main,
    albumBadges(al),
    h('span', { class: 'row-dur' }, al.live ? 'LMA' : ''),
    iconBtn('row-playall', t('playAll'), ICON_PLAY, async () => {
      app.engine.unlock();
      const tracks = await loadAlbum(al);
      if (tracks?.length) app.playList(filtered(tracks).length ? filtered(tracks) : tracks, 0);
    }),
  );
  if (st.open) {
    const box = h('div', { class: 'album-tracks' });
    if (st.status === 'loading') box.append(h('p', { class: 'src-msg' }, t('loadingTracks')));
    else if (st.status === 'error') box.append(h('p', { class: 'src-msg err' }, t('srcError', { name: 'Internet Archive' })));
    else if (!st.tracks.length) box.append(h('p', { class: 'src-msg' }, t('noPlayable')));
    else {
      const tracks = filtered(st.tracks).length ? filtered(st.tracks) : st.tracks;
      const ol = h('ol', { class: 'rows sub-rows' });
      tracks.forEach((tr, i) => ol.append(trackRow(tr, {
        onPlay: () => app.playList(tracks, i),
        sub: [h('span', { class: 'row-no' }, String(tr.trackNo || i + 1).padStart(2, '0')), h('span', null, tr.artist || '')],
      })));
      box.append(ol);
    }
    li.append(box);
  }
  return li;
}

async function loadAlbum(al) {
  let st = state.albums.get(al.id);
  if (st?.status === 'done') return st.tracks;
  st = { open: st?.open ?? false, status: 'loading', tracks: [] };
  state.albums.set(al.id, st);
  refreshAlbum(al);
  try {
    st.tracks = await archive.expand(al);
    st.status = 'done';
  } catch (e) {
    console.warn(e);
    st.status = 'error';
  }
  refreshAlbum(al);
  return st.tracks;
}

function toggleAlbum(al) {
  const st = state.albums.get(al.id) || { open: false, status: 'idle', tracks: [] };
  st.open = !st.open;
  state.albums.set(al.id, st);
  if (st.open && st.status !== 'done' && st.status !== 'loading') loadAlbum(al);
  else refreshAlbum(al);
}

function refreshAlbum(al) {
  const old = document.querySelector(`li.album[data-album="${CSS.escape(al.id)}"]`);
  if (old) {
    const fresh = albumRow(al);
    old.replaceWith(fresh);
    markPlaying();
  }
}

// ---- start screen -------------------------------------------------------------

function home() {
  const wrap = h('div', { class: 'home' });
  wrap.append(
    h('p', { class: 'home-intro' }, t('intro')),
    h('div', { class: 'chips', role: 'list' },
      h('span', { class: 'chips-label' }, t('tryThese')),
      SUGGESTIONS.map((s) => h('button', { type: 'button', class: 'chip', role: 'listitem', onclick: () => search(s) }, s)),
    ),
  );

  const sample = sampleTracks();
  const sampleList = h('ol', { class: 'rows' });
  sample.forEach((tr, i) => sampleList.append(trackRow(tr, { onPlay: () => app.playList(sampleTracks(), i) })));
  wrap.append(h('section', { class: 'card sample' },
    h('header', { class: 'card-head' },
      h('div', null,
        h('h3', { class: 'card-title' }, t('sampleReel')),
        h('p', { class: 'card-desc' }, t('sampleDesc')),
      ),
      h('div', { class: 'card-actions' },
        h('button', { type: 'button', class: 'btn', onclick: () => { app.engine.unlock(); app.playList(sampleTracks(), 0); } }, t('playAll')),
        iconBtn('card-add', t('addMenu'), '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
          (e) => openAddMenu(e.currentTarget, sampleTracks())),
      ),
    ),
    sampleList,
    h('p', { class: 'card-foot' }, t('totalDuration', { d: fmtTime(totalDuration(sample)) })),
  ));

  const trend = h('section', { class: 'card trending' },
    h('header', { class: 'card-head' }, h('h3', { class: 'card-title' }, t('trending'))),
  );
  if (state.trending === null) loadTrending();
  if (state.trending === 'loading' || state.trending === null) trend.append(h('p', { class: 'src-msg' }, t('searching')));
  else if (state.trending === 'error') trend.append(h('p', { class: 'src-msg err' }, t('srcError', { name: 'Audius' })));
  else {
    const list = h('ol', { class: 'rows' });
    const items = state.trending.slice(0, 10);
    items.forEach((tr, i) => list.append(trackRow(tr, { onPlay: () => app.playList(items, i) })));
    trend.append(list);
  }
  wrap.append(trend);
  return wrap;
}

async function loadTrending() {
  state.trending = 'loading';
  try {
    state.trending = await audius.trending();
  } catch {
    state.trending = 'error';
  }
  if (!state.q) renderResults();
}

export function currentQuery() { return state.q; }

export function initSearch() {
  const form = $('#search-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#q').value;
    search(q);
    if (matchMedia('(max-width: 900px)').matches) $('#q').blur();
  });
  $('#q').addEventListener('input', (e) => {
    if (!e.target.value && state.q) search('');
  });
  renderFilters();
  const m = /^#q=(.+)$/.exec(location.hash);
  if (m) search(decodeURIComponent(m[1]));
  else {
    $('#q').value = ''; // don't let the browser restore a stale query
    renderResults();
  }
}

export { playlists };
