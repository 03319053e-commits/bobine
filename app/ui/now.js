// The panel under the deck: label, credits, waveform timeline, quality, and the
// small console with speed, tone, looping and the sleep timer.
import { $, h, put, icon, narrow } from './dom.js';
import { t } from '../i18n.js';
import { clamp, fmtTime } from '../core/util.js';
import { rankVariants, badgeText, detailText, canPlay } from '../core/quality.js';
import { settings, saveSettings, likes } from '../store.js';
import * as player from '../player.js';
import { Wave } from '../deck/wave.js';
import { artistHref, albumHref, artistOf, openPicker, shareOne, toggleLike, popover, markPlaying, trackMenu } from './parts.js';
import { showPicture, pictureOn } from './monitor.js';
import { clock, timeText, placeName } from './world.js';
import { songList, initOnAir } from './onair.js';

const { engine } = player;
let wave = null;
let dragging = false;
let hovering = null;

function setLabel(text) {
  const box = $('#dymo'); const span = $('#dymo-text');
  if (span.textContent === text) return;
  span.textContent = text;
  box.classList.remove('scroll'); span.style.removeProperty('--dx');
  requestAnimationFrame(() => {
    const over = span.scrollWidth - box.clientWidth + 28;
    if (over > 4) { span.style.setProperty('--dx', `${-over}px`); span.style.setProperty('--dur', `${Math.max(6, over / 22)}s`); box.classList.add('scroll'); }
  });
}

export function renderNow() {
  const x = player.current(); const from = $('#now-from'); const by = $('#now-artist');
  for (const id of ['now-like', 'now-add', 'now-share', 'now-more']) $(`#${id}`).disabled = !x;
  from.replaceChildren(); by.replaceChildren(); renderLike();
  if (!x) { setLabel('BOBINE'); by.textContent = t('idleHint'); renderVariants(); return; }
  setLabel(x.title || '—');
  const who = artistOf(x);
  if (x.live && x.cc) by.append(h('span', null, placeName(x)), x.tz ? h('span', { class: 'now-clock', title: t('localTime') }, clock(x.tz, 'tiny'), timeText(x.tz)) : '');
  else if (x.past && x.cc) by.append(placeName(x));
  else by.append(who ? h('a', { href: artistHref(who) }, x.artist) : x.artist || (x.live ? t('station') : ''));
  if (x.live && x.song) from.append(h('button', { type: 'button', class: 'linkish now-song', id: 'now-song', 'aria-haspopup': 'dialog', title: t('songsTitle'), onclick: (e) => songList(e.currentTarget) }, [x.song.artist, x.song.title].filter(Boolean).join(' – ')));
  if (x.album && x.album !== x.title) from.append(x.albumRef ? h('a', { class: 'now-album', href: albumHref({ ...x.albumRef, title: x.album, artist: x.artist, art: x.art }) }, x.album) : h('span', { class: 'now-album' }, x.album));
  from.append(x.link && /^https?:/.test(x.link) ? h('a', { href: x.link, target: '_blank', rel: 'noopener', title: t('openOn', { name: x.live ? t('stationSite') : x.origin }) }, x.live && x.src === 'radio' ? t('stationSite') : x.origin) : h('span', null, x.origin || ''));
  if (x.license) from.append(h('span', { class: 'lic' }, x.license));
  if (x.chapters?.length) from.append(h('button', { type: 'button', class: 'linkish', id: 'now-chapter', onclick: (e) => cues(e.currentTarget) }, t('cueSheet', { n: x.chapters.length })));
  renderVariants();
  document.title = `${x.title} — Bobine`;
}
export function renderLike() { const x = player.current(); const on = !!x && likes.has(x.key); const b = $('#now-like'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = t(on ? 'unlike' : 'like'); b.setAttribute('aria-label', b.title); }

function cues(anchor) {
  const x = player.current();
  popover(anchor, (pop) => {
    pop.append(h('p', { class: 'panel-title' }, t('cueTitle')), h('ol', { class: 'cues' }, x.chapters.map((c, i) => h('li', null, h('button', { type: 'button', class: `cue${chapterAt(x, engine.currentTime) === i ? ' on' : ''}`, onclick: () => { engine.seek(c.at); if (!engine.playing) player.play(); } }, h('span', { class: 'num' }, fmtTime(c.at)), h('span', null, c.title))))));
    setTimeout(() => pop.querySelector('.on')?.scrollIntoView({ block: 'center' }));
  }, { cls: 'panel', role: 'dialog', label: t('cueTitle') });
}
const chapterAt = (x, s) => { let i = -1; for (const c of x.chapters || []) { if (c.at > s + 0.3) break; i++; } return i; };

export function renderVariants() {
  const box = $('#variants'); const x = player.current();
  box.replaceChildren();
  if (!x?.variants?.length) return;
  const cur = engine.variant;
  for (const v of rankVariants(x.variants, 'lossless').slice(0, 7)) {
    const ok = canPlay(v); const on = !!cur && cur.id === v.id && (cur.url === v.url || !!v.torrent);
    box.append(h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: `variant${on ? ' on' : ''}`, disabled: !ok, title: ok ? (v.tape ? t('fromTape') : detailText(v)) : t('unsupported'), onclick: () => { engine.unlock(); player.chooseVariant(v); } }, v.tape ? `${badgeText(v)} ${t('tapeTag')}` : badgeText(v)));
  }
  if (x.kind === 'video' && !cur?.embed) box.append(h('button', { type: 'button', class: `variant pic${pictureOn() ? ' on' : ''}`, 'aria-pressed': String(pictureOn()), onclick: () => showPicture(!pictureOn()) }, icon('film'), t('picture')));
}

// ---- timeline ---------------------------------------------------------------------------------

const last = { sec: -1, rem: '', cue: -2, dis: null, live: null };
function tick() {
  if (document.hidden) return;
  const x = player.current(); const live = !!x?.live; const d = engine.duration; const at = engine.currentTime;
  const ok = !!x && !live && Number.isFinite(d) && d > 0;
  const seek = $('#seek');
  if (last.dis !== !ok) { last.dis = !ok; seek.disabled = !ok; }
  if (last.live !== live) { last.live = live; $('#timeline').classList.toggle('live', live); }
  if (dragging) return;
  const p = ok ? clamp(at / d, 0, 1) : 0;
  wave.progress(live ? 1 : p);
  if (live && engine.playing && engine.analysable) wave.roll(Math.max(engine.levels.l.rms, engine.levels.r.rms)); else if (engine.playing && engine.analysable && ok) wave.record(p, Math.max(engine.levels.l.rms, engine.levels.r.rms));
  const sec = Math.floor(at);
  if (sec !== last.sec) {
    last.sec = sec;
    $('#t-el').textContent = fmtTime(x ? at : 0);
    seek.value = String(Math.round(p * 1000));
    seek.setAttribute('aria-valuetext', ok ? `${fmtTime(at)} / ${fmtTime(d)}` : '');
    if (x?.chapters?.length) { const i = chapterAt(x, at); if (i !== last.cue) { last.cue = i; const b = $('#now-chapter'); if (b) b.textContent = i >= 0 ? x.chapters[i].title : t('cueSheet', { n: x.chapters.length }); } }
  }
  const rem = live ? t('onAir') : ok ? `−${fmtTime(Math.max(0, (d - at) / (engine.rate || 1)))}` : '–:––';
  if (rem !== last.rem) { last.rem = rem; $('#t-rem').textContent = rem; }
}

// ---- the console -------------------------------------------------------------------------------------

const tidy = (v) => (Math.abs(v) < 0.05 ? 0 : v);
function slider(label, min, max, step, value, show, on, o = {}) {
  const out = h('output', { class: 'num' }, show(value));
  const input = h('input', { type: 'range', class: 'fader', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label, disabled: o.disabled });
  const set = (v) => { input.value = String(v); out.textContent = show(v); on(v); };
  input.addEventListener('input', () => { let v = Number(input.value); if (o.detent != null && Math.abs(v - o.detent) < step * 1.6) v = o.detent; out.textContent = show(v); on(v); });
  input.addEventListener('dblclick', () => set(o.detent ?? 0));
  const row = h('label', { class: 'fader-row' }, h('span', null, label), input, out);
  row.set = set;
  return row;
}
const toggle = (label, on, run, o = {}) => h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), disabled: o.disabled, onclick: (e) => { const v = e.currentTarget.getAttribute('aria-checked') !== 'true'; e.currentTarget.setAttribute('aria-checked', String(v)); run(v); } }, h('i', { class: 'bat', 'aria-hidden': 'true' }), h('span', { class: 'switch-text' }, h('b', null, label), o.note ? h('small', null, o.note) : null));
export { toggle, slider };

function consolePanel(anchor) {
  popover(anchor, (pop) => {
    const x = player.current(); const shape = engine.shapable;
    const speed = slider(t('tapeSpeed'), 0.5, 2, 0.01, settings.rate, (v) => `${v.toFixed(2)}×`, (v) => { saveSettings({ rate: v }); engine.setRate(v, settings.keepPitch); }, { detent: 1, disabled: x?.live });
    const tone = (k) => slider(t(`tone_${k}`), -12, 12, 0.5, settings.tone[k], (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(v % 1 ? 1 : 0)}`, (v) => { const tn = { ...settings.tone, [k]: tidy(v) }; saveSettings({ tone: tn }); engine.setTone(tn); }, { detent: 0, disabled: !shape });
    const lo = tone('low'); const mid = tone('mid'); const hi = tone('high');
    const timer = h('div', { class: 'seg', role: 'group', 'aria-label': t('sleep') });
    const st = player.sleepTimer;
    const drawTimer = () => {
      const left = st.mode === 'time' ? Math.max(0, st.until - Date.now()) / 60000 : 0;
      timer.replaceChildren(...[[null, t('off')], [15, '15'], [30, '30'], [60, '60'], ['track', t('thisTrack')]].map(([v, l]) => h('button', { type: 'button', class: (v === null && !st.mode) || (v === 'track' && st.mode === 'track') || (typeof v === 'number' && st.mode === 'time' && st.set === v) ? 'on' : '', onclick: () => { st.set = v; player.setTimer(v); drawTimer(); } }, l)));
      note.textContent = st.mode === 'time' ? t('stopsIn', { m: Math.ceil(left) }) : '';
    };
    const note = h('small', { class: 'dim' });
    const loop = h('button', { type: 'button', class: 'btn-quiet', disabled: !x || x.live, onclick: () => { player.markLoop(); drawLoop(); } }, icon('repeat'), h('span'));
    const drawLoop = () => { loop.lastChild.textContent = engine.loop ? t('loopOff') : engine.loopA != null ? t('loopSetB') : t('loopSetA'); loop.classList.toggle('on', !!engine.loop || engine.loopA != null); };
    drawLoop(); drawTimer();
    put(pop, h('p', { class: 'panel-title' }, t('console')),
      speed, toggle(t('keepPitch'), settings.keepPitch, (v) => { saveSettings({ keepPitch: v }); engine.setRate(settings.rate, v); }, { note: t('keepPitchNote') }),
      h('hr'), lo, mid, hi, x && !shape ? h('p', { class: 'panel-note' }, t('noShape')) : null,
      h('button', { type: 'button', class: 'linkish', onclick: () => { speed.set(1); for (const f of [lo, mid, hi]) f.set(0); } }, t('flat')),
      h('hr'), h('div', { class: 'panel-row' }, h('span', null, t('sleep')), note), timer, h('div', { class: 'panel-row' }, h('span', null, t('loop')), loop),
      h('hr'), slider(t('fade'), 0, 12, 1, settings.fade, (v) => (v ? t('secs', { n: v }) : t('off')), (v) => saveSettings({ fade: v })),
      toggle(t('gapless'), settings.gapless, (v) => saveSettings({ gapless: v })), toggle(t('mono'), settings.mono, (v) => { saveSettings({ mono: v }); engine.setMono(v); }, { disabled: !shape && !!x }));
  }, { cls: 'panel console-panel', role: 'dialog', label: t('console') });
}

// ---- phone: a small bar once the deck has scrolled away -------------------------------------------------

let deckSeen = true;
function mini() {
  const x = player.current(); const bar = $('#mini');
  $('#mini-title').textContent = x ? `${x.title}${x.artist ? ` — ${x.artist}` : ''}` : '';
  bar.classList.toggle('playing', engine.playing || ['loading', 'buffering'].includes(engine.state));
  $('#mini-play').setAttribute('aria-label', t(engine.playing ? 'pause' : 'play'));
  bar.hidden = !(narrow() && !deckSeen && x);
}

export function relabelNow() { last.rem = ''; last.sec = -1; last.cue = -2; renderNow(); mini(); tick(); }

export function initNow() {
  wave = new Wave($('#wave'));
  const seek = $('#seek');
  const at = () => (Number(seek.value) / 1000) * engine.duration;
  seek.addEventListener('input', () => { if (!Number.isFinite(engine.duration)) return; dragging = true; wave.progress(Number(seek.value) / 1000); $('#t-el').textContent = fmtTime(at()); });
  seek.addEventListener('change', () => { if (Number.isFinite(engine.duration)) engine.seek(at()); dragging = false; last.sec = -1; });
  // time under the pointer
  const tip = $('#wave-tip');
  seek.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || seek.disabled) return; const r = $('#wave').getBoundingClientRect(); const p = clamp((e.clientX - r.left) / r.width, 0, 1); const s = p * engine.duration; const x = player.current(); const c = x?.chapters ? x.chapters[chapterAt(x, s)] : null; tip.textContent = c ? `${fmtTime(s)}  ${c.title}` : fmtTime(s); tip.style.transform = `translateX(${p * r.width}px) translateX(-50%)`; if (!hovering) { hovering = true; tip.classList.add('on'); } });
  seek.addEventListener('pointerleave', () => { hovering = null; tip.classList.remove('on'); });
  $('#now-like').addEventListener('click', () => { const x = player.current(); if (x) toggleLike(x); });
  $('#now-add').addEventListener('click', (e) => { const x = player.current(); if (x) openPicker(e.currentTarget, [x]); });
  $('#now-share').addEventListener('click', () => { const x = player.current(); if (x) shareOne(x, engine.currentTime); });
  $('#now-more').addEventListener('click', (e) => { const x = player.current(); if (x) trackMenu(e.currentTarget, x); });
  $('#console-btn').addEventListener('click', (e) => consolePanel(e.currentTarget));
  $('#mini-play').addEventListener('click', () => player.togglePlay());
  $('#mini-next').addEventListener('click', () => player.next());
  $('#mini-title').addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
  new IntersectionObserver(([e]) => { deckSeen = e.isIntersecting; mini(); }, { threshold: 0.5 }) // below half, the play lever is off the screen
    .observe($('.console'));
  addEventListener('resize', mini);

  const { bus } = player;
  let key = null;
  bus.addEventListener('track', () => { const x = player.current(); last.sec = -1; last.cue = -2; renderNow(); if (x?.key !== key || x?.wave?.url !== wave.track?.wave?.url) { key = x?.key; wave.set(x); } mini(); markPlaying(); });
  bus.addEventListener('song', () => renderNow()); initOnAir();
  bus.addEventListener('variant', renderVariants); bus.addEventListener('picture', renderVariants);
  bus.addEventListener('state', () => { mini(); markPlaying(); });
  bus.addEventListener('loop', () => { const l = engine.loop; wave.setLoop(l ? l.a : engine.loopA ?? null, l ? l.b : null, engine.duration); });
  setInterval(tick, 120);
  renderNow(); tick();
}
export const repaintWave = () => wave?.paint();
