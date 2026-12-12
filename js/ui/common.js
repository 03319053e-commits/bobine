// Shared UI pieces: rows, the add-to menu, drag reordering, toasts, sharing.
import { h, $, fmtTime, genArt } from '../util.js';
import { t } from '../i18n.js';
import { rankVariants, badgeText, canPlay } from '../quality.js';
import { playlists } from '../store.js';
import * as app from '../app.js';
import { reelLink, artFor } from '../share.js';

// ---- toast ------------------------------------------------------------------

let toastTimer = 0;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
app.bus.addEventListener('toast', (e) => toast(e.detail));

// ---- art --------------------------------------------------------------------

export function artImg(track, cls = 'art-img') {
  const img = h('img', { class: cls, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', src: artFor(track) });
  img.addEventListener('error', () => {
    const fb = genArt(track.key || track.title || 'x');
    if (img.src !== fb) img.src = fb;
  }, { once: true });
  return img;
}

// ---- badges -----------------------------------------------------------------

export function trackBadge(track) {
  if (!track.variants?.length) return null;
  const v = rankVariants(track.variants, 'lossless')[0];
  if (!v) return null;
  const cls = ['badge'];
  if (v.lossless) cls.push('lossless');
  if (v.live) cls.push('live');
  if (!canPlay(v)) cls.push('na');
  return h('span', { class: cls.join(' '), title: v.live ? t('liveNow') : null }, badgeText(v));
}

const FORMAT_LABEL = {
  '24bit Flac': 'FLAC 24', 'Flac': 'FLAC', 'WAVE': 'WAV', 'VBR MP3': 'MP3 VBR',
  'Ogg Vorbis': 'OGG', 'Apple Lossless Audio': 'ALAC', 'AIFF': 'AIFF', 'MP3': 'MP3',
};
export function albumBadges(album) {
  const labels = [];
  const fmts = album.formats || [];
  for (const f of ['24bit Flac', 'Flac', 'WAVE']) if (fmts.includes(f)) { labels.push([FORMAT_LABEL[f], true]); break; }
  const mp3 = fmts.find((f) => /MP3$/.test(f));
  if (mp3) labels.push([FORMAT_LABEL[mp3] || mp3.replace('Kbps MP3', '').replace(/^(\d+)$/, 'MP3 $1'), false]);
  if (fmts.includes('Ogg Vorbis')) labels.push(['OGG', false]);
  return h('span', { class: 'badges' }, labels.slice(0, 3).map(([l, ll]) => h('span', { class: 'badge' + (ll ? ' lossless' : '') }, l)));
}

// ---- rows -------------------------------------------------------------------

const ICON_PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
const ICON_X = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const ICON_DRAG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5h10M3 8h10M3 11h10"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l8 5-8 5z"/></svg>';

export function iconBtn(cls, label, svg, onclick) {
  return h('button', { type: 'button', class: 'icon-btn ' + cls, 'aria-label': label, title: label, html: svg, onclick });
}

/**
 * A track row.
 * opts: { onPlay, onAdd (default menu), onRemove, sortable, sub }
 */
export function trackRow(track, opts = {}) {
  const dur = track.live
    ? h('span', { class: 'row-dur live' }, t('live'))
    : h('span', { class: 'row-dur' }, track.duration ? fmtTime(track.duration) : '');
  const main = h('button', {
    type: 'button',
    class: 'row-main',
    'aria-label': t('playTitle', { title: track.title }),
    onclick: (e) => { app.engine.unlock(); opts.onPlay?.(e); },
  },
  h('span', { class: 'art' }, artImg(track), h('span', { class: 'art-reel', 'aria-hidden': 'true' })),
  h('span', { class: 'row-text' },
    h('span', { class: 'row-title' }, track.title),
    h('span', { class: 'row-sub' }, opts.sub ?? track.artist ?? ''),
  ));
  const li = h('li', { class: 'row', dataset: { key: track.key } },
    opts.sortable ? h('span', { class: 'drag', title: t('dragToReorder'), 'aria-hidden': 'true', html: ICON_DRAG }) : null,
    main,
    trackBadge(track),
    dur,
    iconBtn('row-add', t('addMenu'), ICON_PLUS, (e) => {
      e.stopPropagation();
      (opts.onAdd || ((ev) => openAddMenu(ev.currentTarget, [track])))(e);
    }),
    opts.onRemove ? iconBtn('row-remove', t('remove'), ICON_X, (e) => { e.stopPropagation(); opts.onRemove(e); }) : null,
  );
  if (app.current()?.key === track.key) li.classList.add('playing');
  return li;
}

export { ICON_PLAY, ICON_PLUS, ICON_X };

/** Mark rows of the current track across the page. */
export function markPlaying() {
  const key = app.current()?.key;
  for (const row of document.querySelectorAll('.row[data-key]')) {
    row.classList.toggle('playing', !!key && row.dataset.key === key);
  }
  document.body.classList.toggle('is-playing', app.engine.playing);
}

// ---- add-to menu ------------------------------------------------------------

let menuCleanup = null;

export function closeMenu() {
  if (menuCleanup) { menuCleanup(); menuCleanup = null; }
}

export function openAddMenu(anchor, tracks) {
  closeMenu();
  const pop = $('#popover');
  pop.replaceChildren();
  const item = (label, fn, extra = {}) => h('button', {
    type: 'button', role: 'menuitem', class: 'menu-item ' + (extra.cls || ''),
    onclick: () => { fn(); if (!extra.keep) closeMenu(); },
  }, label, extra.meta ? h('span', { class: 'menu-meta' }, extra.meta) : null);

  pop.append(
    item(t('playNext'), () => { app.enqueue(tracks, { next: true }); toast(t('willPlayNext')); }),
    item(t('addQueue'), () => { app.enqueue(tracks); toast(t('addedQueue')); }),
    h('div', { class: 'menu-sep', role: 'separator' }),
    h('div', { class: 'menu-head' }, t('addToPlaylist')),
  );
  const list = h('div', { class: 'menu-list' });
  for (const r of playlists.all()) {
    list.append(item(r.name, () => {
      playlists.addTracks(r.id, tracks);
      toast(t('added', { name: r.name }));
    }, { meta: String(r.tracks.length) }));
  }
  pop.append(list);
  const newBtn = item(t('newPlaylistDots'), () => {
    const form = h('form', { class: 'menu-form' },
      h('input', { type: 'text', class: 'menu-input', maxlength: '80', 'aria-label': t('playlistName'), placeholder: t('playlistName'), value: tracks.length === 1 ? '' : '' }),
      h('button', { type: 'submit', class: 'btn btn-small' }, t('create')),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.querySelector('input').value.trim() || t('untitled');
      playlists.create(name, tracks);
      toast(t('added', { name }));
      closeMenu();
    });
    newBtn.replaceWith(form);
    form.querySelector('input').focus();
  }, { keep: true, cls: 'menu-new' });
  pop.append(newBtn);

  pop.hidden = false;
  positionPopover(pop, anchor);
  const first = pop.querySelector('.menu-item');
  first?.focus({ preventScroll: true });

  const onDown = (e) => { if (!pop.contains(e.target) && e.target !== anchor) closeMenu(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { closeMenu(); anchor.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...pop.querySelectorAll('.menu-item')];
      const i = items.indexOf(document.activeElement);
      const n = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[n]?.focus();
      e.preventDefault();
    }
  };
  const onScroll = (e) => { if (!pop.contains(e.target)) closeMenu(); };
  setTimeout(() => {
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('scroll', onScroll, true);
    addEventListener('resize', closeMenu);
  });
  menuCleanup = () => {
    pop.hidden = true;
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('scroll', onScroll, true);
    removeEventListener('resize', closeMenu);
  };
}

function positionPopover(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  let left = Math.min(vw - pw - 8, Math.max(8, r.right - pw));
  let top = r.bottom + 6;
  if (top + ph > vh - 8) top = Math.max(8, r.top - ph - 6);
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

// ---- drag reorder -----------------------------------------------------------

/** Pointer-based reordering via each row's .drag handle (works with touch). */
export function makeSortable(list, onMove) {
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag');
    if (!handle || !list.contains(handle)) return;
    const li = handle.closest('li');
    const rows = () => [...list.children];
    const from = rows().indexOf(li);
    if (from < 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    li.classList.add('dragging');
    const move = (ev) => {
      const y = ev.clientY;
      for (const other of rows()) {
        if (other === li) continue;
        const b = other.getBoundingClientRect();
        if (y > b.top && y < b.bottom) {
          const after = y > b.top + b.height / 2;
          if (after && other.nextSibling !== li) other.after(li);
          else if (!after && other.previousSibling !== li) other.before(li);
          break;
        }
      }
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      li.classList.remove('dragging');
      const to = rows().indexOf(li);
      if (to !== from) onMove(from, to);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

// ---- sharing ----------------------------------------------------------------

export async function shareTracks(name, tracks, anchor) {
  let url;
  try {
    url = await reelLink(name, tracks);
  } catch (e) {
    console.warn(e);
    toast(t('shareFailed'));
    return;
  }
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (coarse && navigator.share) {
    try { await navigator.share({ title: name, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t('linkCopied'));
  } catch {
    showLinkDialog(url, anchor);
  }
}

function showLinkDialog(url) {
  const dlg = h('dialog', { class: 'link-dialog' },
    h('p', null, t('copyManually')),
    h('input', { type: 'text', class: 'link-input', readonly: true, value: url, onfocus: (e) => e.target.select() }),
    h('form', { method: 'dialog' }, h('button', { class: 'btn' }, t('close'))),
  );
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  dlg.querySelector('input').select();
}

export function totalDuration(tracks) {
  return tracks.reduce((s, tr) => s + (tr.duration || 0), 0);
}
