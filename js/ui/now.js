// Now-playing panel under the deck: Dymo label, source line, tape timeline,
// quality variants, and the mobile mini player.
import { h, $, fmtTime } from '../util.js';
import { t } from '../i18n.js';
import { rankVariants, badgeText, detailText, canPlay } from '../quality.js';
import { settings } from '../store.js';
import * as app from '../app.js';
import { openAddMenu, shareTracks, markPlaying } from './common.js';

let dragging = false;
let lastSec = -1;
let lastRem = '';
let lastFill = -1;

function setDymo(text) {
  const box = $('#dymo');
  const span = $('#dymo-text');
  if (span.textContent !== text) {
    span.textContent = text;
    box.classList.remove('scroll');
    span.style.removeProperty('--dx');
    requestAnimationFrame(() => {
      const over = span.scrollWidth - box.clientWidth + 28;
      if (over > 4) {
        span.style.setProperty('--dx', `${-over}px`);
        span.style.setProperty('--dur', `${Math.max(6, over / 22)}s`);
        box.classList.add('scroll');
      }
    });
  }
}

export function renderNow() {
  const tr = app.current();
  const from = $('#now-from');
  from.replaceChildren();
  $('#now-add').disabled = !tr;
  $('#now-share').disabled = !tr;
  if (!tr) {
    setDymo('BOBINE');
    $('#now-artist').textContent = t('idleHint');
    renderVariants();
    return;
  }
  setDymo(tr.title || '—');
  $('#now-artist').textContent = tr.artist || '';
  const origin = tr.origin || '';
  if (tr.link) {
    from.append(h('a', { href: tr.link, target: '_blank', rel: 'noopener', title: t('openOn', { name: origin }) }, origin));
  } else if (origin) from.append(h('span', null, origin));
  if (tr.album && tr.album !== tr.title) from.append(h('span', { class: 'now-album' }, tr.album));
  if (tr.license) from.append(h('span', { class: 'lic' }, tr.license));
  renderVariants();
  document.title = `${tr.title} — Bobine`;
}

export function renderVariants() {
  const box = $('#variants');
  box.replaceChildren();
  const tr = app.current();
  if (!tr || !tr.variants?.length) return;
  const cur = app.engine.variant;
  const ranked = rankVariants(tr.variants, 'lossless');
  for (const v of ranked) {
    const ok = canPlay(v);
    const on = cur && cur.id === v.id && cur.url === v.url;
    box.append(h('button', {
      type: 'button',
      role: 'radio',
      'aria-checked': String(!!on),
      class: 'variant' + (v.lossless ? ' lossless' : '') + (on ? ' on' : ''),
      disabled: !ok,
      title: ok ? detailText(v) : t('unsupported'),
      onclick: () => { app.engine.unlock(); app.chooseVariant(v); },
    }, badgeText(v)));
  }
}

function updateTimeline() {
  const tr = app.current();
  const e = app.engine;
  const live = !!tr?.live;
  const dur = e.duration;
  const cur = e.currentTime;
  const seek = $('#seek');
  const fill = $('#strip-fill');
  const finite = Number.isFinite(dur) && dur > 0;
  seek.disabled = !tr || live || !finite;
  $('#timeline').classList.toggle('live', live);
  if (!dragging) {
    const p = finite ? Math.min(1, cur / dur) : 0;
    const sx = live ? 1 : Math.round(p * 2000) / 2000;
    if (sx !== lastFill) {
      lastFill = sx;
      fill.style.transform = `scaleX(${sx})`;
      seek.value = String(Math.round(p * 1000));
    }
    const sec = Math.floor(cur);
    if (sec !== lastSec) {
      lastSec = sec;
      $('#t-el').textContent = fmtTime(tr ? cur : 0);
      seek.setAttribute('aria-valuetext', `${fmtTime(cur)} / ${finite ? fmtTime(dur) : '–'}`);
    }
    const rem = live ? t('liveNow') : finite ? '−' + fmtTime(Math.max(0, dur - cur)) : '–:––';
    if (rem !== lastRem) { lastRem = rem; $('#t-rem').textContent = rem; }
  }
}

function loop() {
  updateTimeline();
  requestAnimationFrame(loop);
}

function updateMini() {
  const tr = app.current();
  const mini = $('#mini');
  $('#mini-title').textContent = tr ? `${tr.title}${tr.artist ? ' — ' + tr.artist : ''}` : '';
  mini.classList.toggle('playing', app.engine.playing || ['loading', 'buffering'].includes(app.engine.state));
  mini.dataset.has = tr ? '1' : '';
  syncMiniVisibility();
}

let deckVisible = true;
function syncMiniVisibility() {
  const mini = $('#mini');
  const narrow = matchMedia('(max-width: 900px)').matches;
  mini.hidden = !(narrow && !deckVisible && mini.dataset.has);
}

export function initNow() {
  const seek = $('#seek');
  seek.addEventListener('input', () => {
    dragging = true;
    const d = app.engine.duration;
    if (!Number.isFinite(d)) return;
    const p = Number(seek.value) / 1000;
    $('#strip-fill').style.transform = `scaleX(${p})`;
    lastFill = -1;
    $('#t-el').textContent = fmtTime(p * d);
  });
  seek.addEventListener('change', () => {
    const d = app.engine.duration;
    if (Number.isFinite(d)) app.engine.seek((Number(seek.value) / 1000) * d);
    dragging = false;
    lastSec = -1;
  });
  seek.addEventListener('pointerup', () => { setTimeout(() => { dragging = false; }, 0); });

  $('#now-add').addEventListener('click', (e) => {
    const tr = app.current();
    if (tr) openAddMenu(e.currentTarget, [tr]);
  });
  $('#now-share').addEventListener('click', (e) => {
    const tr = app.current();
    if (tr) shareTracks(tr.title, [tr], e.currentTarget);
  });

  $('#mini-play').addEventListener('click', () => app.togglePlay());
  $('#mini-next').addEventListener('click', () => app.next());
  $('#mini-title').addEventListener('click', () => {
    $('#deck-wrap').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  const io = new IntersectionObserver((entries) => {
    deckVisible = entries[0].isIntersecting;
    syncMiniVisibility();
  }, { threshold: 0.15 });
  io.observe($('#deck-wrap'));
  matchMedia('(max-width: 900px)').addEventListener('change', syncMiniVisibility);

  app.bus.addEventListener('track', () => { renderNow(); updateMini(); markPlaying(); lastSec = -1; });
  app.bus.addEventListener('variant', renderVariants);
  app.bus.addEventListener('state', () => { updateMini(); markPlaying(); });
  app.bus.addEventListener('quality', renderVariants);
  renderNow();
  updateMini();
  requestAnimationFrame(loop);
}

export { settings };
