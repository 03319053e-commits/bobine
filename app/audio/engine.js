// Audio engine.
//
// Four media elements in two pairs. The `cors` pair runs through Web Audio, so we
// can meter, shape and fade the sound; the `plain` pair is for hosts that don't
// send CORS headers (some radio, some CDNs). Each pair has a spare element, which
// preloads the next track so it can start the moment this one ends. Official
// embedded players (YouTube, Mixcloud…) plug in behind the same interface.
import { clamp } from '../core/util.js';
import { attach, detach, scripted, native } from './hls.js';
import { Hiss } from './hiss.js';

// 0.05 s of silence, used to unlock media elements inside the first user gesture.
const SILENCE = 'data:audio/wav;base64,' + (() => {
  const n = 400; const b = new Uint8Array(44 + n); const v = new DataView(b.buffer);
  const s = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  return btoa(String.fromCharCode(...b));
})();
const isIOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STALL_MS = 14000;
// The Internet Archive answers with a detour to the machine that holds the file. On the way
// WebKit (Safari, and every browser on an iPhone) forgets which part of the file it wanted,
// gets all of it, and refuses a load that we would be allowed to meter. So there the way is
// looked up first, unless whoever listed the file already knew the machine (variant.direct).
const forgetful = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent);
const DETOUR = /^https:\/\/archive\.org\/download\//;
const homes = new Map();
const home = (url) => { if (!homes.has(url)) homes.set(url, fetch(url, { method: 'HEAD' }).then((r) => (r.ok && r.url) || url, () => url).then((u) => { if (u === url) homes.delete(url); return u; })); return homes.get(url); };
const taper = (v) => v * v; // a volume knob should feel even across its travel
const db = (x) => 20 * Math.log10(x + 1e-9);

export class Engine extends EventTarget {
  constructor() {
    super();
    this.canAnalyse = !isIOS && !!(window.AudioContext || window.webkitAudioContext);
    this.cors = [this._slot(true), this._slot(true)];
    this.plain = [this._slot(false), this._slot(false)];
    this.slot = this.plain[0];
    this.ext = null;          // active embedded player
    this.ctx = null;
    this.volume = 0.8;
    this.muted = false;
    this.rate = 1;
    this.keepPitch = true;
    this.fade = 0;
    this.track = null; this.variant = null; this.fallbacks = [];
    this.state = 'idle'; this.loaded = false; this.wantPlay = false;
    this.lastTime = 0; this.token = 0;
    this.loop = null;         // { a, b } in seconds
    this.near = 1;            // how clearly the station comes in while the dial is turning
    this.hiss = new Hiss(this);
    this.levels = { l: { rms: -90, peak: -90 }, r: { rms: -90, peak: -90 } };
  }

  _slot(cors, film = null) {
    const el = film || document.createElement('audio');
    el.preload = 'auto';
    if (cors) el.crossOrigin = 'anonymous';
    el.setAttribute('playsinline', '');
    if (!film) { el.hidden = true; document.body.append(el); }
    const slot = { el, cors, gain: null, key: null, seek: null, from: null, hls: null, triedPlain: false, direct: false };
    for (const type of ['play', 'playing', 'pause', 'waiting', 'ended', 'error', 'loadedmetadata', 'durationchange', 'timeupdate', 'canplay']) el.addEventListener(type, (e) => this._on(slot, e));
    return slot;
  }

  /** A <video> that plays film soundtracks, so the picture can be shown without loading it twice. */
  addFilm(el) { this.film = this._slot(true, el); }
  get slots() { return this.film ? [...this.cors, ...this.plain, this.film] : [...this.cors, ...this.plain]; }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  _set(s) { if (this.state !== s) { this.state = s; this._watch(); this._emit('state', s); } }

  // ---- graph -----------------------------------------------------------------

  /** Call from inside a user gesture: builds the audio graph and unlocks playback. */
  unlock() {
    if (this.canAnalyse && !this.ctx) {
      try { this._graph(); } catch (e) { console.warn('Web Audio unavailable, the meter will be simulated', e); this.canAnalyse = false; this.ctx = null; }
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    if (!this.primed) {
      this.primed = true;
      for (const { el } of this.slots) {
        if (el.src) continue;
        el.src = SILENCE;
        el.play()?.then(() => { if (el.src === SILENCE) el.pause(); }).catch(() => {});
      }
    }
  }

  _graph() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const c = new AC({ latencyHint: 'playback' });
    const node = (type, props = {}) => { const n = c[`create${type}`](); for (const [k, v] of Object.entries(props)) { if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v; } return n; };
    // Upmix mono to both channels so both needles move.
    this.bus = node('Gain', { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    this.low = node('BiquadFilter', { type: 'lowshelf', frequency: 110 });
    this.mid = node('BiquadFilter', { type: 'peaking', frequency: 1100, Q: 0.7 });
    this.high = node('BiquadFilter', { type: 'highshelf', frequency: 7000 });
    this.monoNode = node('Gain', { channelCount: 2, channelCountMode: 'explicit' });
    this.master = node('Gain');
    const split = c.createChannelSplitter(2);
    this.anL = node('Analyser', { fftSize: 2048, smoothingTimeConstant: 0 }); // 43 ms: nothing slips between two looks of the meter
    this.anR = node('Analyser', { fftSize: 2048, smoothingTimeConstant: 0 });
    this.spectrum = node('Analyser', { fftSize: 2048, smoothingTimeConstant: 0.72, minDecibels: -82, maxDecibels: -18 });
    for (const s of this.slots) { if (!s.cors) continue; s.gain = node('Gain'); c.createMediaElementSource(s.el).connect(s.gain); s.gain.connect(this.bus); }
    this.bus.connect(this.low); this.low.connect(this.mid); this.mid.connect(this.high); this.high.connect(this.monoNode);
    this.monoNode.connect(split); split.connect(this.anL, 0); split.connect(this.anR, 1);
    this.monoNode.connect(this.master); this.master.connect(c.destination);
    this.bufL = new Float32Array(2048); this.bufR = new Float32Array(2048); this.bins = new Uint8Array(1024);
    this.ctx = c;
    if (this.tone) this.setTone(this.tone);
    this.setMono(this.mono);
    this._applyVolume();
  }

  setTone(t) { this.tone = t; if (!this.ctx) return; for (const k of ['low', 'mid', 'high']) this[k].gain.setTargetAtTime(t[k] || 0, this.ctx.currentTime, 0.03); }
  setMono(on) { this.mono = !!on; if (this.monoNode) this.monoNode.channelCount = on ? 1 : 2; }

  get analysable() { return !this.ext && this.slot.cors && !!this.slot.gain; }
  get shapable() { return this.canAnalyse && !this.ext && (this.slot.cors || !this.track); }

  /** Latest level of each channel in dBFS, or null when it can't be read. */
  level() {
    if (!this.hiss.x && (!this.analysable || this.slot.el.paused)) return null;
    this.anL.getFloatTimeDomainData(this.bufL);
    this.anR.getFloatTimeDomainData(this.bufR);
    const read = (b, o) => { let sum = 0; let peak = 0; for (let i = 0; i < b.length; i++) { const x = b[i]; sum += x * x; const a = x < 0 ? -x : x; if (a > peak) peak = a; } o.rms = db(Math.sqrt(sum / b.length)); o.peak = db(peak); };
    read(this.bufL, this.levels.l); read(this.bufR, this.levels.r);
    return this.levels;
  }

  /** For the scope: raw samples (after a level() call) or frequency bins. */
  samples() { return this.analysable ? [this.bufL.subarray(1024), this.bufR.subarray(1024)] : null; }
  frequencies() { if (!this.analysable) return null; if (!this.tapped) { this.monoNode.connect(this.spectrum); this.tapped = true; } this.spectrum.getByteFrequencyData(this.bins); return this.bins; }

  // ---- loading -----------------------------------------------------------------

  load(track, variant, { autoplay = true, at = 0, fallbacks = [], fade = 0 } = {}) {
    this.token++;
    this.track = track; this.variant = variant; this.fallbacks = fallbacks.slice();
    this.wantPlay = autoplay; this.lastTime = at || 0; this.loop = null;
    if (autoplay) this._start(variant, at, fade);
    else { this._quiet(); this.loaded = false; this._set('cued'); }
    this._emit('variant', variant);
  }

  _pick(variant) {
    if (variant.film && variant.cors !== false && this.film) return [this.film];
    return this.ctx && variant.cors !== false && !(variant.live && this.deaf > 1) ? this.cors : this.plain;
  }

  _start(variant, at, fade = 0) {
    if (variant.embed) { this._quiet(); this._external(variant, at); return; }
    this._dropExternal();
    const pair = this._pick(variant);
    const key = variant.url;
    // The spare element may already hold this file.
    let slot = pair.find((s) => s.key === key && s !== this.slot) || pair.find((s) => s !== this.slot) || pair[0];
    const ready = slot.key === key && slot.el.readyState >= 2;
    const old = this.slot;
    if (fade > 0 && old !== slot && !old.el.paused) this._fadeOut(old, fade); else this._quiet(slot);
    this.slot = slot;
    slot.triedPlain = !slot.cors && !variant.hls;
    slot.seek = at > 0 ? at : null;
    if (!ready) { slot.key = key; this._source(slot, variant); }
    this._shape(slot, fade);
    this.loaded = true;
    this._set('loading');
    if (this.wantPlay) this._play();
    if (ready) { if (slot.seek != null) slot.el.currentTime = slot.seek; else if (slot.el.currentTime > 0.05) slot.el.currentTime = 0; slot.seek = null; this._emit('meta'); }
  }

  /** Point an element at a file, or let hls.js feed it. */
  _source(slot, variant) {
    detach(slot); slot.from = null; slot.heard = false; slot.quiet = 0;
    if (!variant.hls || !scripted) { this._load(slot, variant); return; }
    slot.el.removeAttribute('src');
    attach(slot, variant.url, { fail: () => { if (slot === this.slot && slot.key === variant.url) this._fail(); }, title: (song) => { if (slot === this.slot) this._emit('song', song); } });
  }

  /** By the shortest way there is. */
  _load(slot, variant) {
    const { el, key } = slot; const set = (u) => { slot.direct = u !== variant.url; el.src = u; el.load(); };
    if (variant.direct || !(slot.cors && forgetful && DETOUR.test(variant.url))) { set(variant.direct || variant.url); return; }
    el.removeAttribute('src'); el.load(); home(variant.url).then((u) => { if (slot.key !== key) return; set(u); if (slot === this.slot && this.wantPlay) this._play(); });
  }

  /** Fetch the next track into the spare element. */
  preload(variant) {
    if (!variant || variant.live || variant.embed || !variant.url || this.ext) return;
    const pair = this._pick(variant);
    const spare = pair.find((s) => s !== this.slot && !s.fading);
    if (!spare || spare.key === variant.url) return;
    spare.key = variant.url; spare.seek = null;
    spare.el.preload = 'auto'; this._load(spare, variant);
  }

  _shape(slot, fade) {
    slot.el.preservesPitch = this.keepPitch;
    slot.el.playbackRate = this.track?.live ? 1 : this.rate;
    if (slot.gain) {
      const t = this.ctx.currentTime;
      slot.gain.gain.cancelScheduledValues(t);
      if (fade > 0) { slot.gain.gain.setValueAtTime(0.0001, t); slot.gain.gain.linearRampToValueAtTime(1, t + fade); } else slot.gain.gain.setValueAtTime(this.near, t);
    }
    this._applyVolume();
  }

  _fadeOut(slot, secs) {
    slot.fading = true;
    if (slot.gain) { const t = this.ctx.currentTime; slot.gain.gain.cancelScheduledValues(t); slot.gain.gain.setValueAtTime(slot.gain.gain.value, t); slot.gain.gain.linearRampToValueAtTime(0.0001, t + secs); }
    setTimeout(() => { slot.fading = false; if (slot !== this.slot) this._empty(slot); }, secs * 1000 + 60);
  }

  _empty(slot) {
    slot.el.pause();
    detach(slot);
    if (slot.key || (slot.el.src && slot.el.src !== SILENCE)) { slot.key = null; slot.el.removeAttribute('src'); slot.el.load(); }
  }
  /** Stop everything except `keep` and whatever is fading out; stale preloads go too. */
  _quiet(keep) { for (const s of this.slots) if (s !== keep && !s.fading) this._empty(s); }

  // ---- embedded players ----------------------------------------------------------

  /** `factory(embed, hooks)` returns an object with play/pause/seek/time/duration/volume/destroy. */
  setEmbedFactory(f) { this.embedFactory = f; }
  async _external(variant, at) {
    this._dropExternal();
    const token = this.token;
    this.loaded = true;
    this._set('loading');
    const hooks = {
      state: (s) => { if (token !== this.token) return; if (s === 'playing') this.wantPlay = true; if (s === 'paused') this.wantPlay = false; if (s === 'ended') { this._set('ended'); this._emit('ended'); } else this._set(s); },
      meta: (m = {}) => {
        if (token !== this.token) return;
        const t = this.track;
        for (const [k, v] of Object.entries(m)) if (v && (!t[k] || (t.untitled && (k === 'title' || k === 'artist')))) t[k] = v;
        if (m.title) t.untitled = false;
        this._emit('meta', m);
      },
      error: () => { if (token === this.token) this._fail(); },
    };
    try {
      const p = await this.embedFactory(variant.embed, hooks, { autoplay: this.wantPlay, at });
      if (token !== this.token) { p.destroy(); return; }
      this.ext = p;
      p.volume(this.muted ? 0 : this.volume);
      if (!p.controllable) { this.wantPlay = true; this._set('playing'); }
    } catch (e) { console.warn('Embedded player failed', e); if (token === this.token) this._fail(); }
  }
  /** The listener shut the monitor: stop, but keep the place. */
  closeExternal() { if (!this.ext) return; this.lastTime = this.currentTime; this.wantPlay = false; this._dropExternal(); this.loaded = false; this._set('paused'); }
  _dropExternal() { if (this.ext) { this.ext.destroy(); this.ext = null; this._emit('embedclosed'); } }

  // ---- transport -----------------------------------------------------------------

  _play() {
    const token = this.token;
    this.slot.el.play()?.catch((err) => {
      if (token === this.token && err?.name === 'NotAllowedError') { this.wantPlay = false; this._set('paused'); this._emit('needgesture'); }
    });
  }

  play() {
    this.unlock();
    if (!this.variant) return false;
    this.wantPlay = true;
    if (this.ext) { this.ext.play(); return true; }
    const live = !!this.track?.live;
    if (!this.loaded || this.state === 'error' || (live && (this.state === 'ended' || this.slot.el.readyState < 2))) this._start(this.variant, live ? 0 : this.lastTime);
    else this._play();
    return true;
  }

  pause() {
    this.wantPlay = false;
    if (this.ext) { this.ext.pause(); return; }
    this.slot.el.pause();
    if (this.track?.live) { this._empty(this.slot); this.loaded = false; this._set('paused'); } // live streams can't resume where they stopped
  }

  /** Swap to another copy of the same track, keeping the position. */
  switchVariant(variant, fallbacks = []) {
    if (!this.track) return;
    const at = this.track.live ? 0 : this.currentTime || this.lastTime;
    const loop = this.loop;
    this.token++;
    this.variant = variant; this.fallbacks = fallbacks.slice();
    if (this.wantPlay || this.loaded) this._start(variant, at); else this.lastTime = at;
    this.loop = loop;
    this._emit('variant', variant);
  }

  seek(t) {
    const d = this.duration;
    if (!Number.isFinite(d) || this.track?.live) return;
    t = clamp(t, 0, Math.max(0, d - 0.25));
    if (this.ext) this.ext.seek(t);
    else if (this.loaded && this.slot.el.readyState >= 1) this.slot.el.currentTime = t;
    else this.slot.seek = t;
    this.lastTime = t;
    this._emit('seek', t);
  }

  get currentTime() {
    if (this.ext) return this.ext.time() || 0;
    if (!this.loaded) return this.lastTime || 0;
    if (this.slot.seek != null) return this.slot.seek;
    const t = this.slot.el.currentTime;
    if (this.track?.live) return this.slot.from == null ? 0 : Math.max(0, t - this.slot.from); // count from when it came on
    return Number.isFinite(t) ? t : 0;
  }
  get duration() {
    if (this.track?.live) return Infinity;
    const d = this.ext ? this.ext.duration() : this.loaded ? this.slot.el.duration : NaN;
    return Number.isFinite(d) && d > 0 ? d : this.track?.duration || NaN;
  }
  get playing() { return this.wantPlay && (this.ext ? this.state === 'playing' : !this.slot.el.paused); }
  /** Seconds buffered ahead of the playhead. */
  get ahead() { if (this.ext || !this.loaded) return 0; const { buffered: b, currentTime: t } = this.slot.el; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.2 && b.end(i) > t) return b.end(i) - t; return 0; }

  setVolume(v) { this.volume = clamp(v, 0, 1); this.muted = false; this._applyVolume(); this._emit('volume', this.volume); }
  setMuted(on) { this.muted = on; this._applyVolume(); this._emit('volume', this.volume); }
  /** A slow ramp used by the sleep timer; `k` multiplies the volume. */
  duck(k) { this.ducked = k; this._applyVolume(); }
  /** The dial is turning: `x` is how far the needle is from the nearest station (0…1). */
  detune(x, hiss = true) {
    this.near = this.track?.live ? 1 - x : 1; this.hiss.set(hiss ? x : 0);
    if (this.slot.gain) this.slot.gain.gain.setTargetAtTime(this.near, this.ctx.currentTime, 0.05); else this._applyVolume();
  }
  _applyVolume() {
    const v = this.muted ? 0 : taper(this.volume) * (this.ducked ?? 1);
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.015);
    for (const s of this.slots) s.el.volume = s.cors && this.ctx ? 1 : v * this.near;
    this.ext?.volume(this.muted ? 0 : this.volume * (this.ducked ?? 1));
  }

  setRate(rate, keepPitch = this.keepPitch) {
    this.rate = clamp(rate, 0.25, 3); this.keepPitch = keepPitch;
    if (!this.track?.live) { this.slot.el.preservesPitch = keepPitch; this.slot.el.playbackRate = this.rate; }
    this.ext?.rate?.(this.rate);
    this._emit('rate', this.rate);
  }

  // ---- element events --------------------------------------------------------------

  _on(slot, e) {
    const el = slot.el;
    if (slot !== this.slot || this.ext || el.src === SILENCE || !(el.src || slot.hls) || !slot.key) {
      if (e.type === 'error' && slot !== this.slot) slot.key = null; // a failed preload is simply forgotten
      return;
    }
    switch (e.type) {
      case 'loadedmetadata':
        if (slot.seek != null && Number.isFinite(el.duration)) { try { el.currentTime = slot.seek; } catch { /* ignore */ } }
        slot.seek = null;
        el.playbackRate = this.track?.live ? 1 : this.rate; // loading resets it in some browsers
        el.preservesPitch = this.keepPitch;
        this._emit('meta');
        break;
      case 'durationchange': this._emit('meta'); break;
      case 'timeupdate':
        if (el.currentTime > 0) this.lastTime = el.currentTime;
        if (this.loop && el.currentTime >= this.loop.b) el.currentTime = this.loop.a;
        if (this.track?.live && slot.cors && !slot.heard && this.near === 1 && this.ctx?.state === 'running') this._listen(slot);
        break;
      case 'playing': if (slot.from == null) slot.from = el.currentTime; this._set('playing'); break;
      case 'play': if (el.readyState < 3) this._set('loading'); break;
      case 'canplay':
        if (this.wantPlay && el.paused) this._play();
        else if (!this.wantPlay && this.state === 'loading') this._set('paused');
        break;
      case 'waiting': if (this.wantPlay) this._set('buffering'); break;
      case 'pause': if (!el.ended && this.state !== 'loading') this._set('paused'); break;
      case 'ended': this._set('ended'); this._emit('ended'); break;
      case 'error': this._fail(); break;
      default: break;
    }
  }

  /** Some browsers hand a live stream to Web Audio as pure silence. When nothing at all has come
   *  through after five seconds, play it the plain way; if that keeps happening, begin that way. */
  _listen(slot) {
    if (!this.level()) return;
    if (Math.max(this.levels.l.peak, this.levels.r.peak) > -120) { slot.heard = true; this.deaf = 0; return; }
    if (++slot.quiet < 8 || this.currentTime < 5 || (this.variant.hls && !native)) return;
    this.deaf = (this.deaf || 0) + 1; this._plainly(0);
  }
  /** The same address once more, without Web Audio in between. */
  _plainly(at) { this._empty(this.slot); this._start({ ...this.variant, cors: false, hls: false }, at); this._emit('variant', this.variant); }

  /** Give up on a copy that never starts, or that stops arriving. */
  _watch() {
    clearTimeout(this.stall);
    if (this.state !== 'loading' && this.state !== 'buffering') return;
    const token = this.token;
    const got = () => { const b = this.slot.el.buffered; return b.length ? b.end(b.length - 1) : 0; };
    const mark = got();
    if (this.ext) { if (this.ext.controllable) this.stall = setTimeout(() => { if (token === this.token && this.ext && this.state === 'loading' && this.wantPlay) this._fail(); }, STALL_MS * 2); return; }
    this.stall = setTimeout(() => {
      if (token !== this.token || !this.wantPlay || this.slot.el.readyState >= 3 || !['loading', 'buffering'].includes(this.state)) return;
      if (got() > mark) this._watch(); else this._fail(); // slow is fine, silent is not
    }, STALL_MS);
  }

  _fail() {
    const at = this.track?.live ? 0 : this.lastTime;
    const slot = this.slot;
    // The file has moved to another machine: ask at the front door.
    if (!this.ext && slot.direct && this.variant?.url) {
      const { direct, ...v } = this.variant; homes.delete(v.url); this.variant = v; if (forgetful) this._plainly(at); else { this._empty(slot); this._start(v, at); } return;
    }
    // A CORS load can fail only because the host omits CORS headers: retry it plainly.
    // The same goes for a segmented stream the script may not read, if the browser knows HLS itself.
    if (!this.ext && !slot.triedPlain && this.variant?.url && (slot.hls || this.variant.hls ? native : slot.cors)) {
      this._plainly(at);
      return;
    }
    const next = this.fallbacks.shift();
    if (next) {
      const from = this.variant;
      this.token++;
      this.variant = next;
      this._start(next, at);
      this._emit('variant', next);
      this._emit('fallback', { from, to: next });
      return;
    }
    this.wantPlay = false;
    this._dropExternal();
    this._set('error');
    this._emit('failed', { code: slot.el.error?.code });
  }
}
