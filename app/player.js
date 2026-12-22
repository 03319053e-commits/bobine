// Playback controller: the queue, what happens at the end of a track, quality
// preference, sleep timer, and glue between storage, sources and the engine.
import { Engine } from './audio/engine.js';
import { settings, saveSettings, queueStore, history, stats, tapes, flush } from './store.js';
import { rankVariants, badgeText, PREFS } from './core/quality.js';
import { genArt, shuffled } from './core/util.js';
import { call } from './client.js';
import { t } from './i18n.js';

export const engine = new Engine();
export const bus = new EventTarget();
export const queue = { items: [], index: -1, from: null };
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
export const toast = (text, action) => emit('toast', { text, action });
export const current = () => queue.items[queue.index] || null;
export const artFor = (x) => x?.art || genArt(x?.key || x?.title || x?.name || 'x');

let token = 0;
let failStreak = 0;
let counted = false;     // this play already entered history
let heard = 0;           // seconds of it actually listened to
let straight = null;     // the queue order before shuffling
let primed = null;       // key of the track already preloading

const place = () => { const tr = current(); if (tr) queueStore.place(tr.key, queue.index, tr.live ? 0 : engine.currentTime); };
const save = () => { place(); queueStore.save(queue.items, queue.index, engine.currentTime); };

// ---- turning a track into something with an address ----------------------------

const blobUrls = new Map();
async function tapeVariant(track) {
  const rec = tapes.all().find((x) => x.key === track.key);
  if (!rec) return null;
  if (!blobUrls.has(track.key)) { const b = await tapes.blob(track.key); if (!b) return null; blobUrls.set(track.key, URL.createObjectURL(b)); }
  return { id: 'tape', codec: rec.tape.codec || 'AUDIO', kbps: rec.tape.kbps, lossless: rec.tape.lossless, bits: rec.tape.bits, url: blobUrls.get(track.key), mime: rec.tape.type || '', cors: true, tape: true };
}

async function ready(track) {
  const tape = await tapeVariant(track);
  let tr = track;
  if (track.stub || !track.variants?.length) {
    if (tape && !navigator.onLine) tr = { ...track, stub: false, variants: [] };
    else { try { tr = await call('resolve', { track }); } catch (e) { if (!tape) throw e; tr = { ...track, stub: false, variants: [] }; } }
  }
  const variants = [...(tape ? [tape] : []), ...(tr.variants || []).filter((v) => v.id !== 'tape')];
  return { ...tr, alts: track.alts, variants };
}
/** Ranked copies; a saved tape always wins because it costs nothing to play. */
const order = (track, pref = settings.quality) => { const r = rankVariants(track.variants, pref); const i = r.findIndex((v) => v.tape); return i > 0 ? [r[i], ...r.filter((_, k) => k !== i)] : r; };

async function address(v, signal) {
  if (!v?.torrent || v.url) return v;
  const { torrentUrl } = await import('./audio/torrent.js');
  emit('swarm', { on: true });
  try { return { ...v, url: await torrentUrl(v.torrent, { signal, onStatus: (s) => emit('swarm', { on: true, ...s }) }) }; } finally { emit('swarm', { on: false }); }
}

// ---- playing -------------------------------------------------------------------

export async function playAt(i, { autoplay = true, at = 0, fade = 0 } = {}) {
  if (i < 0 || i >= queue.items.length) return;
  const my = ++token;
  queue.index = i;
  counted = false; heard = 0; primed = null;
  let track = queue.items[i];
  emit('queue'); emit('track', track);
  try {
    if (track.stub || !track.variants?.length || tapes.has(track.key)) {
      if (track.stub) emit('resolving', track);
      track = await ready(track);
      if (my !== token) return;
      queue.items[i] = track;
      emit('track', track); emit('resolved', track);
    }
    const [first, ...rest] = order(track);
    if (!first) throw new Error('Nothing playable');
    const v = await address(first);
    if (my !== token) return;
    engine.load(track, v, { autoplay, at, fallbacks: rest, fade });
    if (autoplay) { stats.play(); if (track.src === 'radio') call('clickStation', { id: track.id }).catch(() => {}); }
    describe(track);
    save();
  } catch (e) {
    if (my !== token) return;
    console.warn('Could not start', track.title, e);
    if (e.message === 'nopeers') toast(t('noPeers'));
    failed();
  }
}

export function playList(tracks, index = 0, { from = null, shuffle = false, at = 0 } = {}) {
  if (!tracks.length) return;
  straight = null;
  failStreak = 0;
  queue.from = from;
  queue.items = tracks.map((x) => ({ ...x }));
  if (settings.shuffle && !shuffle) saveSettings({ shuffle: false });
  if (shuffle) { straight = queue.items.slice(); queue.items = shuffled(queue.items); index = 0; saveSettings({ shuffle: true }); }
  playAt(index, { at });
}

export function enqueue(tracks, { next = false } = {}) {
  if (!tracks.length) return;
  const empty = !queue.items.length;
  const fresh = tracks.map((x) => ({ ...x }));
  if (next && queue.index >= 0) queue.items.splice(queue.index + 1, 0, ...fresh); else queue.items.push(...fresh);
  straight = null; primed = null;
  emit('queue');
  if (empty) playAt(0, { autoplay: false }); else save();
}

export function removeAt(i) {
  if (!queue.items[i]) return;
  const was = i === queue.index;
  const [gone] = queue.items.splice(i, 1);
  if (i < queue.index) queue.index--;
  straight = null; primed = null;
  if (was) {
    if (!queue.items.length) { queue.index = -1; engine.pause(); emit('queue'); emit('track', null); } else playAt(Math.min(i, queue.items.length - 1), { autoplay: engine.wantPlay });
  } else emit('queue');
  save();
  toast(t('removed', { name: gone.title }), { label: t('undo'), run() { queue.items.splice(i, 0, gone); if (i <= queue.index) queue.index++; emit('queue'); save(); } });
}

export function moveItem(from, to) {
  if (from === to) return;
  const [it] = queue.items.splice(from, 1);
  queue.items.splice(to, 0, it);
  if (queue.index === from) queue.index = to;
  else if (from < queue.index && to >= queue.index) queue.index--;
  else if (from > queue.index && to <= queue.index) queue.index++;
  primed = null;
  emit('queue'); save();
}

export function clearQueue() {
  const before = { items: queue.items, index: queue.index };
  const cur = current();
  queue.items = cur ? [cur] : []; queue.index = cur ? 0 : -1; straight = null; primed = null;
  emit('queue'); save();
  toast(t('queueCleared'), { label: t('undo'), run() { queue.items = before.items; queue.index = before.index; emit('queue'); save(); } });
}

export function setShuffle(on) {
  saveSettings({ shuffle: on });
  const cur = current();
  if (on && queue.items.length > 2) {
    straight = queue.items.slice();
    queue.items = [...queue.items.slice(0, queue.index + 1), ...shuffled(queue.items.slice(queue.index + 1))];
  } else if (!on && straight && straight.length === queue.items.length) {
    queue.items = straight; queue.index = cur ? Math.max(0, straight.findIndex((x) => x.key === cur.key)) : 0; straight = null;
  }
  primed = null;
  emit('queue'); emit('mode'); save();
}
export function setRepeat(mode) { saveSettings({ repeat: mode }); emit('queue'); emit('mode'); }
export function setAutoplay(on) { saveSettings({ autoplay: on }); emit('mode'); }

// ---- next and previous ------------------------------------------------------------

function nextIndex(auto) {
  if (queue.index < queue.items.length - 1) return queue.index + 1;
  return settings.repeat === 'all' || !auto ? 0 : -1;
}

export function next({ auto = false, fade = 0 } = {}) {
  if (!queue.items.length) return;
  if (auto && settings.repeat === 'one') { engine.seek(0); engine.play(); return; }
  const i = nextIndex(auto);
  if (i > queue.index || (i === 0 && (settings.repeat === 'all' || queue.items.length > 1) && (!auto || settings.repeat === 'all') && !(settings.autoplay && settings.repeat === 'off'))) { playAt(i, { fade }); return; }
  if (settings.autoplay && settings.repeat === 'off' && !current()?.live && !current()?.past) { extend(auto); return; }
  if (!auto) playAt(0);
}

let extending = false;
/** The reel ran out: thread on something related. */
async function extend(auto) {
  if (extending) return;
  extending = true;
  emit('extending', true);
  try {
    const list = await call('similar', { track: slimForCall(current()), seen: queue.items.slice(-200).map((x) => x.key) });
    if (list.length) {
      queue.items.push(...list);
      emit('queue');
      toast(t('autoplayAdded', { n: list.length }));
      playAt(queue.index + 1);
    } else if (!auto) playAt(0);
  } catch { if (!auto) playAt(0); } finally { extending = false; emit('extending', false); }
}
const slimForCall = (x) => { const { alts, variants, ...rest } = x; return rest; };

export function prev() {
  if (!queue.items.length) return;
  const tr = current();
  if (!tr?.live && engine.currentTime > 4) { engine.seek(0); return; }
  if (queue.index > 0) playAt(queue.index - 1); else if (!tr?.live) engine.seek(0);
}

export function togglePlay() {
  const tr = current();
  if (!tr) { emit('wantcontent'); return; }
  engine.unlock();
  if (engine.playing || (engine.wantPlay && ['loading', 'buffering'].includes(engine.state))) engine.pause();
  else if (engine.state === 'ended' && !tr.live) { engine.seek(0); engine.play(); } else startOrPlay();
}
export function play() { if (!current()) { emit('wantcontent'); return; } engine.unlock(); startOrPlay(); }
export const pause = () => engine.pause();
async function startOrPlay() {
  // A cued torrent track has no address until someone asks for it.
  if (engine.variant?.torrent && !engine.variant.url) { playAt(queue.index, { at: engine.currentTime }); return; }
  engine.play();
}

// ---- quality -----------------------------------------------------------------------

export function setQuality(pref) {
  if (!PREFS.includes(pref) || pref === settings.quality) return;
  saveSettings({ quality: pref });
  emit('quality', pref);
  const tr = current();
  if (!tr?.variants?.length || !engine.variant) return;
  const [top, ...rest] = order(tr, pref);
  if (top && top.id !== engine.variant.id) { switchTo(top, rest); toast(t('speedChanged', { label: badgeText(top) })); }
}
export function chooseVariant(v) {
  const tr = current();
  if (!tr || !v || v.id === engine.variant?.id) return;
  switchTo(v, order(tr).filter((x) => x.id !== v.id));
}
async function switchTo(v, rest) {
  const my = token;
  try { const a = await address(v); if (my === token) engine.switchVariant(a, rest); } catch { toast(t('noPeers')); }
}

// ---- when things fail ---------------------------------------------------------------

async function failed() {
  const tr = current();
  const my = token;
  // 1. The same recording from another source.
  const alt = (tr?.alts || []).find((a) => !a.tried);
  if (alt) {
    alt.tried = true;
    toast(t('otherSource', { name: alt.origin }));
    queue.items[queue.index] = { ...alt.track, alts: tr.alts };
    playAt(queue.index, { at: engine.lastTime });
    return;
  }
  // 2. Stored links go stale: ask the source for fresh ones, once.
  if (tr && !tr.refreshed && !tr.live) {
    const fresh = await call('refresh', { track: slimForCall(tr) }).catch(() => null);
    if (my !== token) return;
    if (fresh?.variants?.length) { queue.items[queue.index] = { ...fresh, refreshed: true }; playAt(queue.index, { at: engine.lastTime }); return; }
  }
  // 3. Move on.
  failStreak++;
  if (queue.index < queue.items.length - 1 && failStreak < 4) { toast(t('playError', { name: tr?.title || '' })); playAt(queue.index + 1); } else { toast(t('playErrorLast', { name: tr?.title || '' })); emit('state', 'error'); }
}

// ---- engine events --------------------------------------------------------------------

engine.addEventListener('ended', () => { failStreak = 0; if (timer.mode === 'track') { setTimer(null); emit('state', 'paused'); return; } next({ auto: true }); });
engine.addEventListener('failed', failed);
engine.addEventListener('state', ({ detail: s }) => {
  if (s === 'playing') failStreak = 0;
  emit('state', s);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = s === 'playing' ? 'playing' : s === 'paused' ? 'paused' : 'none';
});
engine.addEventListener('variant', (e) => emit('variant', e.detail));
engine.addEventListener('fallback', ({ detail: d }) => toast(t('fallback', { from: badgeText(d.from), to: badgeText(d.to) })));
engine.addEventListener('needgesture', () => toast(t('pressPlay')));
engine.addEventListener('meta', ({ detail }) => {
  const tr = current();
  if (!tr) return;
  if (!tr.live && Number.isFinite(engine.duration) && Math.abs((tr.duration || 0) - engine.duration) > 1.5) { tr.duration = engine.duration; emit('queue'); }
  if (detail?.title) emit('track', tr);
});

// ---- once a second: history, tape meter, preloading, fades, sleep ----------------------

const IPS = { eco: 3.75, high: 7.5, lossless: 15 };
const timer = { mode: null, until: 0 };
export const sleepTimer = timer;
export function setTimer(v) { // minutes, 'track' or null
  timer.mode = v === 'track' ? 'track' : v ? 'time' : null;
  timer.until = timer.mode === 'time' ? Date.now() + v * 60e3 : 0;
  engine.duck(1);
  emit('timer');
}

setInterval(() => {
  const tr = current();
  if (timer.mode === 'time') {
    const left = (timer.until - Date.now()) / 1000;
    if (left <= 0) { setTimer(null); engine.pause(); engine.duck(1); toast(t('timerDone')); } else { if (left < 12) engine.duck(left / 12); emit('timer'); }
  }
  if (!tr || !engine.playing) return;
  heard++;
  stats.run(1, IPS[settings.quality] * (tr.live ? 1 : engine.rate));
  if (!counted && (heard >= 20 || heard > (engine.duration || 1e9) * 0.4)) { counted = true; history.add(tr); }
  if (heard % 5 === 0) place();
  look(tr);
}, 1000);

/** Get the next track ready, and cross over to it if fades are on. */
function look(tr) {
  if (tr.live || settings.repeat === 'one' || engine.loop || engine.ext || timer.mode === 'track') return;
  const left = (engine.duration - engine.currentTime) / engine.rate;
  if (!Number.isFinite(left)) return;
  const i = nextIndex(true);
  const nx = queue.items[i];
  if (!nx || nx === tr) return;
  if (settings.fade > 0 && left <= settings.fade + 0.4 && primed === nx.key && engine.analysable) { next({ auto: true, fade: Math.max(0.5, left - 0.2) }); return; }
  if (!settings.gapless || primed === nx.key || left > 40 || engine.ahead < Math.min(left - 1, 20)) return;
  primed = nx.key;
  ready(nx).then((full) => {
    const k = queue.items.indexOf(nx);
    if (k < 0) return;
    queue.items[k] = full;
    engine.preload(order(full)[0]);
  }).catch(() => {});
}

addEventListener('pagehide', () => { save(); flush(); });
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { save(); flush(); } });

// ---- lock screen and headset buttons ------------------------------------------------------

function describe(track) {
  if (!('mediaSession' in navigator)) return;
  const s = track.live && track.song;
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: s ? s.title : track.title || '', artist: s ? [s.artist, track.title].filter(Boolean).join(' — ') : track.artist || '', album: track.album || track.origin || 'Bobine', artwork: [{ src: artFor(track), sizes: '512x512' }] }); } catch { /* older browsers */ }
}
/** A station has moved on to another song. */
export function nowSong(song) { const x = current(); if (!x?.live) return; x.song = song; describe(x); emit('song', x); }
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch { /* unsupported */ } };
  set('play', play); set('pause', pause); set('previoustrack', prev); set('nexttrack', () => next());
  set('seekbackward', (d) => seekBy(-(d.seekOffset || 10))); set('seekforward', (d) => seekBy(d.seekOffset || 10)); set('seekto', (d) => engine.seek(d.seekTime));
  setInterval(() => {
    const d = engine.duration;
    if (engine.playing && Number.isFinite(d) && ms.setPositionState) try { ms.setPositionState({ duration: d, position: Math.min(engine.currentTime, d), playbackRate: engine.rate }); } catch { /* ignore */ }
  }, 1000);
}

export function seekBy(delta) { const tr = current(); if (tr && !tr.live) engine.seek(engine.currentTime + delta); }

/** Mark a stretch to repeat: first press sets A, second sets B, third clears. */
export function markLoop() {
  const at = engine.currentTime;
  if (!current() || current().live) return;
  if (!engine.loop && engine.loopA == null) { engine.loopA = at; toast(t('loopA')); } else if (!engine.loop) {
    const a = Math.min(engine.loopA, at); const b = Math.max(engine.loopA, at);
    engine.loopA = null;
    if (b - a < 0.4) { emit('loop'); return; }
    engine.loop = { a, b }; engine.seek(a);
  } else { engine.loop = null; engine.loopA = null; }
  emit('loop');
}
bus.addEventListener('track', () => { engine.loopA = null; emit('loop'); });

/** Bring back the last session, cued: nothing downloads until play is pressed. */
export function restore() {
  const q = queueStore.load();
  if (!q?.items?.length) return false;
  queue.items = q.items;
  const i = Math.min(Math.max(0, q.index), q.items.length - 1);
  cue(i, q.items[i]?.live ? 0 : q.position || 0);
  return true;
}
function cue(i, at) {
  queue.index = i;
  const tr = queue.items[i];
  counted = false; heard = 0;
  emit('queue'); emit('track', tr);
  if (tr.stub || !tr.variants?.length || tapes.has(tr.key)) { playAt(i, { autoplay: false, at }); return; }
  const [first, ...rest] = order(tr);
  if (first) engine.load(tr, first, { autoplay: false, at, fallbacks: rest });
}
export function cueList(tracks, index = 0, at = 0) { if (tracks.length) { queue.items = tracks.slice(); queue.from = null; straight = null; cue(index, at); } }
export { save as saveQueueNow };
