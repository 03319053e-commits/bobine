// Playback controller: the queue, quality preference, and glue to the engine.
import { Engine } from './engine.js';
import { settings, saveSettings, saveQueue, loadQueue } from './store.js';
import { resolveTrack, radio } from './sources/index.js';
import { rankVariants, badgeText, PREFS } from './quality.js';
import { t } from './i18n.js';
import { artFor } from './share.js';

export const engine = new Engine();
export const bus = new EventTarget();
export const queue = { items: [], index: -1 };

const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
let token = 0;
let failStreak = 0;

export const current = () => queue.items[queue.index] || null;

export function toast(msg) { emit('toast', msg); }

function persist() {
  saveQueue(queue.items, queue.index, engine.currentTime);
}

export async function playAt(i, { autoplay = true, at = 0 } = {}) {
  if (i < 0 || i >= queue.items.length) return;
  queue.index = i;
  const my = ++token;
  let track = queue.items[i];
  emit('queue');
  emit('track', track);
  try {
    if (track.stub || !track.variants?.length) {
      emit('resolving', track);
      track = await resolveTrack(track);
      if (my !== token) return;
      queue.items[i] = track;
      emit('queue');
      emit('track', track);
      emit('resolved', track);
    }
    const ranked = rankVariants(track.variants, settings.quality);
    if (!ranked.length) throw new Error('No playable variant');
    const [first, ...rest] = ranked;
    engine.load(track, first, { autoplay, at, fallbacks: rest });
    if (autoplay && track.src === 'radio') radio.countClick(track.id);
    mediaSession(track);
    persist();
  } catch (e) {
    if (my !== token) return;
    console.warn('Could not start track', e);
    failed();
  }
}

export function playList(tracks, index = 0) {
  if (!tracks.length) return;
  queue.items = tracks.slice();
  failStreak = 0;
  playAt(index);
}

export function enqueue(tracks, { next = false } = {}) {
  if (!tracks.length) return;
  const wasEmpty = queue.items.length === 0;
  if (next && queue.index >= 0) queue.items.splice(queue.index + 1, 0, ...tracks);
  else queue.items.push(...tracks);
  emit('queue');
  if (wasEmpty) playAt(0, { autoplay: false });
  else persist();
}

export function removeAt(i) {
  if (i < 0 || i >= queue.items.length) return;
  const wasCurrent = i === queue.index;
  queue.items.splice(i, 1);
  if (i < queue.index) queue.index--;
  if (wasCurrent) {
    if (queue.items.length === 0) {
      queue.index = -1;
      engine.pause();
      emit('queue');
      emit('track', null);
    } else {
      const ni = Math.min(i, queue.items.length - 1);
      playAt(ni, { autoplay: engine.playing });
    }
  } else emit('queue');
  persist();
}

export function moveItem(from, to) {
  if (from === to) return;
  const [it] = queue.items.splice(from, 1);
  queue.items.splice(to, 0, it);
  if (queue.index === from) queue.index = to;
  else if (from < queue.index && to >= queue.index) queue.index--;
  else if (from > queue.index && to <= queue.index) queue.index++;
  emit('queue');
  persist();
}

export function clearQueue() {
  const cur = current();
  queue.items = cur ? [cur] : [];
  queue.index = cur ? 0 : -1;
  emit('queue');
  persist();
}

export function next({ auto = false } = {}) {
  if (!queue.items.length) return;
  if (auto && settings.repeat === 'one') { engine.seek(0); engine.play(); return; }
  if (queue.index < queue.items.length - 1) playAt(queue.index + 1);
  else if (settings.repeat === 'all' || !auto) playAt(0);
  else emit('end');
}

export function prev() {
  if (!queue.items.length) return;
  const tr = current();
  if (!tr?.live && engine.currentTime > 4) { engine.seek(0); return; }
  if (queue.index > 0) playAt(queue.index - 1);
  else if (!tr?.live) engine.seek(0);
}

export function togglePlay() {
  if (!current()) {
    emit('wantcontent');
    return;
  }
  engine.unlock();
  if (engine.playing) engine.pause();
  else if (engine.state === 'ended' && !current().live) { engine.seek(0); engine.play(); }
  else engine.play();
}

export function play() {
  if (!current()) { emit('wantcontent'); return; }
  engine.unlock();
  engine.play();
}

export function pause() { engine.pause(); }

export function setQuality(pref) {
  if (!PREFS.includes(pref) || pref === settings.quality) return;
  saveSettings({ quality: pref });
  emit('quality', pref);
  const tr = current();
  if (!tr || !engine.variant || !tr.variants?.length) return;
  const ranked = rankVariants(tr.variants, pref);
  const [top, ...rest] = ranked;
  if (top && top.id !== engine.variant.id) {
    engine.switchVariant(top, rest);
    toast(t('speedChanged', { label: badgeText(top) }));
  }
}

export function chooseVariant(v) {
  const tr = current();
  if (!tr || !v || v.id === engine.variant?.id) return;
  const rest = rankVariants(tr.variants, settings.quality).filter((x) => x.id !== v.id);
  engine.switchVariant(v, rest);
}

export function setRepeat(mode) {
  saveSettings({ repeat: mode });
  emit('queue');
}

function failed() {
  failStreak++;
  const more = queue.index < queue.items.length - 1;
  if (more && failStreak < 4) {
    toast(t('playError'));
    playAt(queue.index + 1);
  } else {
    toast(t('playErrorLast'));
    emit('state', 'error');
  }
}

// ---- engine wiring ----------------------------------------------------------

engine.addEventListener('ended', () => {
  failStreak = 0;
  next({ auto: true });
});
engine.addEventListener('failed', failed);
engine.addEventListener('state', (e) => {
  if (e.detail === 'playing') failStreak = 0;
  emit('state', e.detail);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = e.detail === 'playing' ? 'playing' : (e.detail === 'paused' ? 'paused' : 'none');
  }
});
engine.addEventListener('variant', (e) => emit('variant', e.detail));
engine.addEventListener('fallback', (e) => {
  toast(t('fallback', { from: badgeText(e.detail.from), to: badgeText(e.detail.to) }));
});
engine.addEventListener('needgesture', () => toast(t('pressPlay')));
engine.addEventListener('meta', () => {
  const tr = current();
  if (tr && !tr.live && !tr.duration && Number.isFinite(engine.duration)) {
    tr.duration = engine.duration;
    emit('queue');
  }
});

setInterval(() => { if (engine.playing) persist(); }, 5000);
addEventListener('pagehide', persist);
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persist(); });

// ---- media session ----------------------------------------------------------

function mediaSession(track) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || '',
      artist: track.artist || '',
      album: track.album || track.origin || 'Bobine',
      artwork: [{ src: artFor(track), sizes: '512x512' }],
    });
  } catch { /* older browsers */ }
}

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch { /* unsupported action */ } };
  set('play', () => play());
  set('pause', () => pause());
  set('previoustrack', () => prev());
  set('nexttrack', () => next());
  set('seekbackward', (d) => engine.seek(engine.currentTime - (d.seekOffset || 10)));
  set('seekforward', (d) => engine.seek(engine.currentTime + (d.seekOffset || 10)));
  set('seekto', (d) => engine.seek(d.seekTime));
  setInterval(() => {
    const d = engine.duration;
    if (!engine.playing || !Number.isFinite(d) || !ms.setPositionState) return;
    try { ms.setPositionState({ duration: d, position: Math.min(engine.currentTime, d), playbackRate: 1 }); } catch { /* ignore */ }
  }, 1000);
}

/** Bring back the last session's queue, cued (nothing downloads until play). */
export function restore() {
  const saved = loadQueue();
  if (!saved || !saved.items.length) return false;
  queue.items = saved.items;
  const i = Math.min(Math.max(0, saved.index), saved.items.length - 1);
  playAt(i, { autoplay: false, at: saved.items[i]?.live ? 0 : saved.position || 0 });
  return true;
}

/** Replace the queue with tracks but don't start playing. */
export function cueList(tracks, index = 0) {
  if (!tracks.length) return;
  queue.items = tracks.slice();
  playAt(index, { autoplay: false });
}

export function seekBy(delta) {
  const tr = current();
  if (!tr || tr.live) return;
  engine.seek(engine.currentTime + delta);
}
