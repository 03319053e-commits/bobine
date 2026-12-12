// Audio engine. Two <audio> elements:
//  - `a` is CORS-enabled and routed through Web Audio, so the meter can read levels;
//  - `b` is a plain element for hosts that don't send CORS headers (radio, some CDNs).
// If a CORS load fails we retry on `b`, then fall back through the remaining variants.
import { clamp, isIOS } from './util.js';

// 0.1 s of silence, used to unlock media elements inside the first user gesture (Safari).
const SILENCE = 'data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';

export class Engine extends EventTarget {
  constructor() {
    super();
    this.canAnalyse = !isIOS && !!(window.AudioContext || window.webkitAudioContext);
    this.a = this._make(true);
    this.b = this._make(false);
    this.el = this.b;
    this.ctx = null;
    this.analyser = null;
    this.gain = null;
    this.buf = null;
    this.volume = 0.8;
    this.track = null;
    this.variant = null;
    this.fallbacks = [];
    this.token = 0;
    this.state = 'idle';
    this.primed = false;
    this.pendingSeek = null;
    this.wantPlay = false;
    this.triedPlain = false;
    this.lastTime = 0;
    this.loaded = false;
  }

  _make(cors) {
    const el = document.createElement('audio');
    el.preload = 'auto';
    if (cors) el.crossOrigin = 'anonymous';
    el.setAttribute('playsinline', '');
    for (const type of ['play', 'playing', 'pause', 'waiting', 'ended', 'error', 'loadedmetadata', 'durationchange', 'timeupdate', 'canplay']) {
      el.addEventListener(type, (e) => this._on(el, e));
    }
    document.body.append(el);
    el.hidden = true;
    return el;
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  _setState(s) {
    if (this.state === s) return;
    this.state = s;
    this._emit('state', s);
  }

  /** Call from inside a user gesture: creates the audio graph and unlocks playback. */
  unlock() {
    if (this.canAnalyse && !this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC({ latencyHint: 'playback' });
        const src = this.ctx.createMediaElementSource(this.a);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.smoothingTimeConstant = 0;
        this.gain = this.ctx.createGain();
        src.connect(this.analyser);
        this.analyser.connect(this.gain);
        this.gain.connect(this.ctx.destination);
        this.buf = new Float32Array(this.analyser.fftSize);
        this._applyVolume();
      } catch (e) {
        console.warn('Web Audio unavailable, meter will be simulated', e);
        this.canAnalyse = false;
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (!this.primed) {
      this.primed = true;
      for (const el of [this.a, this.b]) {
        if (el.src) continue;
        el.src = SILENCE;
        const p = el.play();
        if (p) p.then(() => { if (el.src === SILENCE) el.pause(); }).catch(() => {});
      }
    }
  }

  get analysable() { return this.el === this.a && !!this.analyser; }

  load(track, variant, { autoplay = true, at = 0, fallbacks = [] } = {}) {
    this.token++;
    this.track = track;
    this.variant = variant;
    this.fallbacks = fallbacks.slice();
    this.triedPlain = false;
    this.wantPlay = autoplay;
    this.lastTime = at || 0;
    if (autoplay) {
      this._start(variant, at);
    } else {
      // Cue only: nothing is downloaded until play is pressed.
      for (const el of [this.a, this.b]) {
        if (el.src && el.src !== SILENCE) {
          el.pause();
          el.removeAttribute('src');
          el.load();
        }
      }
      this.loaded = false;
      this._setState('cued');
    }
    this._emit('variant', variant);
  }

  _start(variant, at) {
    const useA = !!this.ctx && variant.cors !== false && !variant.live;
    this._activate(useA ? this.a : this.b);
    this.pendingSeek = at > 0 ? at : null;
    this._setState('loading');
    this.el.src = variant.url;
    this.el.load();
    this.loaded = true;
    if (this.wantPlay) this._play();
  }

  _activate(el) {
    const other = el === this.a ? this.b : this.a;
    if (other.src && other.src !== SILENCE) {
      other.pause();
      other.removeAttribute('src');
      other.load();
    }
    this.el = el;
    this._applyVolume();
  }

  _play() {
    const token = this.token;
    const p = this.el.play();
    if (p) {
      p.catch((err) => {
        if (token !== this.token) return;
        if (err && err.name === 'NotAllowedError') {
          this.wantPlay = false;
          this._setState('paused');
          this._emit('needgesture');
        }
      });
    }
  }

  play() {
    this.unlock();
    if (!this.variant) return false;
    this.wantPlay = true;
    const live = !!this.track?.live;
    if (!this.loaded || this.state === 'error' || (live && (this.state === 'ended' || this.el.readyState < 2))) {
      this._start(this.variant, live ? 0 : this.lastTime);
      return true;
    }
    this._play();
    return true;
  }

  pause() {
    this.wantPlay = false;
    this.el.pause();
    if (this.track?.live) {
      // Live streams can't resume where they paused; drop the connection.
      this.el.removeAttribute('src');
      this.el.load();
      this.loaded = false;
      this._setState('paused');
    }
  }

  toggle() {
    if (this.wantPlay && !this.el.paused) this.pause();
    else this.play();
  }

  /** Swap to another variant of the same track, keeping the position. */
  switchVariant(variant, fallbacks = []) {
    if (!this.track) return;
    const at = this.track.live ? 0 : this.currentTime || this.lastTime;
    const keep = this.wantPlay;
    this.token++;
    this.variant = variant;
    this.fallbacks = fallbacks.slice();
    this.triedPlain = false;
    this.wantPlay = keep;
    if (keep || this.loaded) this._start(variant, at);
    else this.lastTime = at;
    this._emit('variant', variant);
  }

  seek(t) {
    const d = this.duration;
    if (!Number.isFinite(d) || this.track?.live) return;
    t = clamp(t, 0, Math.max(0, d - 0.3));
    if (this.loaded && this.el.readyState >= 1) this.el.currentTime = t;
    else this.pendingSeek = t;
    this.lastTime = t;
    this._emit('seek', t);
  }

  get currentTime() {
    if (!this.loaded) return this.lastTime || 0;
    const t = this.el.currentTime;
    return Number.isFinite(t) ? t : 0;
  }

  get duration() {
    if (this.track?.live) return Infinity;
    const d = this.loaded ? this.el.duration : NaN;
    if (Number.isFinite(d) && d > 0) return d;
    return this.track?.duration || NaN;
  }

  get playing() { return this.wantPlay && !this.el.paused; }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    this._applyVolume();
    this._emit('volume', this.volume);
  }

  _applyVolume() {
    if (this.el === this.a && this.gain) {
      this.a.volume = 1;
      this.gain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    } else {
      this.el.volume = this.volume;
    }
  }

  /** RMS and peak in dBFS of the latest ~46 ms, or null when levels can't be read. */
  level() {
    if (!this.analysable || this.el.paused) return null;
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < this.buf.length; i++) {
      const x = this.buf[i];
      sum += x * x;
      const ax = x < 0 ? -x : x;
      if (ax > peak) peak = ax;
    }
    const rms = Math.sqrt(sum / this.buf.length);
    return { rms: 20 * Math.log10(rms + 1e-9), peak: 20 * Math.log10(peak + 1e-9) };
  }

  _on(el, e) {
    if (el !== this.el || el.src === SILENCE || !el.src) return;
    switch (e.type) {
      case 'loadedmetadata':
        if (this.pendingSeek != null && Number.isFinite(el.duration)) {
          try { el.currentTime = this.pendingSeek; } catch { /* ignore */ }
        }
        this.pendingSeek = null;
        this._emit('meta');
        break;
      case 'durationchange':
        this._emit('meta');
        break;
      case 'timeupdate':
        if (el.currentTime > 0) this.lastTime = el.currentTime;
        break;
      case 'playing':
        this._setState('playing');
        break;
      case 'play':
        if (el.readyState < 3) this._setState('loading');
        break;
      case 'canplay':
        if (this.wantPlay && el.paused) this._play();
        else if (!this.wantPlay && this.state === 'loading') this._setState('paused');
        break;
      case 'waiting':
        if (this.wantPlay) this._setState('buffering');
        break;
      case 'pause':
        if (!el.ended && this.state !== 'loading') this._setState('paused');
        break;
      case 'ended':
        this._setState('ended');
        this._emit('ended');
        break;
      case 'error':
        this._fail(el);
        break;
    }
  }

  _fail(el) {
    const at = this.track?.live ? 0 : this.lastTime;
    // A CORS-enabled load can fail only because the host omits CORS headers.
    if (el === this.a && !this.triedPlain) {
      this.triedPlain = true;
      this._activate(this.b);
      this.pendingSeek = at > 0 ? at : null;
      this.b.src = this.variant.url;
      this.b.load();
      if (this.wantPlay) this._play();
      return;
    }
    const next = this.fallbacks.shift();
    if (next) {
      const from = this.variant;
      this.variant = next;
      this.triedPlain = false;
      this._start(next, at);
      this._emit('variant', next);
      this._emit('fallback', { from, to: next });
      return;
    }
    this.wantPlay = false;
    this._setState('error');
    this._emit('failed', { code: el.error?.code });
  }
}
