// Playlists pane: list, detail, and playlists opened from a share link.
import { h, $, fmtTime } from '../util.js';
import { t } from '../i18n.js';
import { playlists, bus as storeBus } from '../store.js';
import * as app from '../app.js';
import { resolveTrack } from '../sources/index.js';
import {
  trackRow, makeSortable, markPlaying, toast, shareTracks, totalDuration, artImg, iconBtn, ICON_PLAY,
} from './common.js';

const view = { mode: 'list', id: null, shared: null };

export function showShared(reel) {
  view.mode = 'shared';
  view.shared = reel;
  renderReels();
  hydrateArt(reel.tracks);
}

export function openPlaylist(id) {
  view.mode = 'detail';
  view.id = id;
  renderReels();
}

/** Stubs from share links have no artwork yet; fetch metadata quietly. */
async function hydrateArt(tracks) {
  const todo = tracks.filter((tr) => tr.stub && tr.src === 'audius').slice(0, 30);
  for (const tr of todo) {
    try {
      const full = await resolveTrack(tr);
      Object.assign(tr, full);
    } catch { /* leave stub */ }
  }
  if (todo.length && view.mode === 'shared') renderReels();
}

function cover(tracks) {
  const box = h('span', { class: 'reel-cover', 'aria-hidden': 'true' });
  const arts = tracks.slice(0, 4);
  if (!arts.length) box.append(h('span', { class: 'reel-cover-empty' }));
  for (const tr of arts) box.append(artImg(tr, 'cover-img'));
  box.dataset.n = String(arts.length);
  return box;
}

function listView(pane) {
  const all = playlists.all();
  pane.append(h('div', { class: 'pane-bar' },
    h('span', { class: 'pane-meta' }, all.length ? t('tracksN', { n: all.reduce((s, r) => s + r.tracks.length, 0) }) : ''),
    h('div', { class: 'pane-actions' },
      h('button', {
        type: 'button',
        class: 'btn',
        onclick: () => {
          const r = playlists.create(t('untitled'));
          openPlaylist(r.id);
          setTimeout(() => startRename(r.id), 30);
        },
      }, t('newPlaylist')),
    ),
  ));
  if (!all.length) {
    pane.append(h('p', { class: 'empty' }, t('playlistsEmpty')));
    return;
  }
  const list = h('ol', { class: 'reel-list' });
  for (const r of all) {
    list.append(h('li', { class: 'reel-item' },
      h('button', { type: 'button', class: 'reel-open', onclick: () => openPlaylist(r.id) },
        cover(r.tracks),
        h('span', { class: 'row-text' },
          h('span', { class: 'row-title' }, r.name),
          h('span', { class: 'row-sub' },
            h('span', null, t('tracksN', { n: r.tracks.length })),
            r.tracks.length ? h('span', null, fmtTime(totalDuration(r.tracks))) : null),
        ),
      ),
      iconBtn('reel-play', t('playAll'), ICON_PLAY, () => {
        if (!r.tracks.length) return;
        app.engine.unlock();
        app.playList(r.tracks.map((x) => ({ ...x })), 0);
      }),
      h('button', { type: 'button', class: 'btn-quiet', onclick: (e) => shareTracks(r.name, r.tracks, e.currentTarget) }, t('shareLink')),
    ));
  }
  pane.append(list);
}

function detailView(pane, r, shared) {
  const tracks = r.tracks;
  pane.append(h('div', { class: 'pane-bar' },
    h('button', {
      type: 'button',
      class: 'btn-quiet back',
      onclick: () => { view.mode = 'list'; view.shared = null; renderReels(); },
    }, '‹ ', t('allPlaylists')),
  ));
  if (shared) pane.append(h('p', { class: 'shared-banner' }, t('sharedBanner')));
  const title = h('h2', { class: 'reel-title', id: 'reel-title' }, r.name);
  if (!shared) {
    title.tabIndex = 0;
    title.title = t('rename');
    title.addEventListener('click', () => startRename(r.id));
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') startRename(r.id); });
  }
  const actions = h('div', { class: 'reel-actions' },
    h('button', {
      type: 'button',
      class: 'btn',
      disabled: !tracks.length,
      onclick: () => { app.engine.unlock(); app.playList(tracks.map((x) => ({ ...x })), 0); },
    }, t('playAll')),
    shared
      ? h('button', {
        type: 'button',
        class: 'btn-quiet',
        onclick: () => {
          const saved = playlists.create(r.name || t('untitled'), tracks);
          toast(t('savedShared'));
          try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
          openPlaylist(saved.id);
        },
      }, t('saveShared'))
      : h('button', { type: 'button', class: 'btn-quiet', disabled: !tracks.length, onclick: (e) => shareTracks(r.name, tracks, e.currentTarget) }, t('shareLink')),
    shared ? null : h('button', {
      type: 'button',
      class: 'btn-quiet danger',
      onclick: () => {
        if (!confirm(t('confirmDelete', { name: r.name }))) return;
        playlists.remove(r.id);
        toast(t('deleted', { name: r.name }));
        view.mode = 'list';
        renderReels();
      },
    }, t('deletePlaylist')),
  );
  pane.append(h('header', { class: 'reel-head' },
    cover(tracks),
    h('div', { class: 'reel-head-text' },
      title,
      h('p', { class: 'pane-meta' },
        h('span', null, t('tracksN', { n: tracks.length })),
        tracks.length ? h('span', null, t('totalDuration', { d: fmtTime(totalDuration(tracks)) })) : null),
      actions,
    ),
  ));
  if (!tracks.length) {
    pane.append(h('p', { class: 'empty' }, t('playlistEmpty')));
    return;
  }
  const list = h('ol', { class: 'rows' });
  tracks.forEach((tr, i) => list.append(trackRow(tr, {
    sortable: !shared,
    onPlay: () => app.playList(tracks.map((x) => ({ ...x })), i),
    onRemove: shared ? null : () => { playlists.removeTrack(r.id, i); },
  })));
  if (!shared) makeSortable(list, (from, to) => playlists.moveTrack(r.id, from, to));
  pane.append(list);
}

function startRename(id) {
  const r = playlists.get(id);
  const title = $('#reel-title');
  if (!r || !title) return;
  const input = h('input', { type: 'text', class: 'rename-input', value: r.name, maxlength: '80', 'aria-label': t('playlistName') });
  title.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const commit = (save) => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (save && name && name !== r.name) playlists.rename(id, name);
    else renderReels();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit(true);
    if (e.key === 'Escape') commit(false);
  });
  input.addEventListener('blur', () => commit(true));
}

export function renderReels() {
  const pane = $('#pane-reels');
  pane.replaceChildren();
  const n = playlists.all().length;
  $('#reels-count').textContent = n ? String(n) : '';
  if (view.mode === 'shared' && view.shared) detailView(pane, view.shared, true);
  else if (view.mode === 'detail' && playlists.get(view.id)) detailView(pane, playlists.get(view.id), false);
  else { view.mode = 'list'; listView(pane); }
  markPlaying();
}

export function initReels() {
  storeBus.addEventListener('reels', () => {
    if (!document.activeElement?.classList.contains('rename-input')) renderReels();
    else $('#reels-count').textContent = String(playlists.all().length || '');
  });
  renderReels();
}
