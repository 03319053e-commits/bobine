// The timeline under the deck: the recording's waveform as a strip of tape.
//
// Peaks come from the source when it publishes them (Internet Archive draws one for
// every file, hearthis serves numbers). Otherwise the strip starts blank and the
// machine writes the trace itself as the music passes the heads.
import { call } from '../client.js';
import { clamp } from '../core/util.js';

const BARS = 480;

/** Archive's 800 × 200 picture is a stencil: the waveform is the transparent part. */
async function peaksFromPNG(url, signal) {
  const res = await fetch(url, { signal, credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const w = bmp.width; const hh = bmp.height;
  const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, hh) : Object.assign(document.createElement('canvas'), { width: w, height: hh });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const { data } = g.getImageData(0, 0, w, hh);
  const out = new Float32Array(w);
  for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < hh; y++) if (data[(y * w + x) * 4 + 3] < 128) n++; out[x] = n / hh; }
  return out;
}
function resample(src, n) {
  const out = new Float32Array(n); let max = 0;
  for (let i = 0; i < n; i++) { const a = Math.floor((i / n) * src.length); const b = Math.max(a + 1, Math.floor(((i + 1) / n) * src.length)); let m = 0; for (let k = a; k < b && k < src.length; k++) m = Math.max(m, src[k]); out[i] = m; max = Math.max(max, m); }
  if (max > 0) for (let i = 0; i < n; i++) out[i] /= max;
  return out;
}

const cache = new Map();
async function loadPeaks(wave, signal) {
  if (cache.has(wave.url)) return cache.get(wave.url);
  let raw;
  if (wave.type === 'png') raw = await peaksFromPNG(wave.url, signal);
  else { const j = await call('peaks', { url: wave.url }, { signal }); raw = Array.isArray(j) ? j : j?.data; }
  if (!raw?.length) throw new Error('No peaks');
  const p = resample(raw, BARS);
  cache.set(wave.url, p);
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return p;
}

export class Wave {
  /** host: element holding .w-base canvas, .w-clip > .w-fill canvas, .w-marks, .w-loop */
  constructor(host) {
    const q = (s) => host.querySelector(s);
    this.host = host; this.base = q('.w-base'); this.clip = q('.w-clip'); this.fill = q('.w-fill'); this.marks = q('.w-marks'); this.loop = q('.w-loop');
    this.peaks = null; this.trace = null; this.p = -1;
    new ResizeObserver(() => { this.size(); this.paint(); this.progress(this.p, true); }).observe(host);
  }

  size() {
    const k = Math.min(2, window.devicePixelRatio || 1);
    this.w = this.host.clientWidth; this.h = this.host.clientHeight;
    for (const c of [this.base, this.fill]) { c.width = Math.round(this.w * k); c.height = Math.round(this.h * k); }
    this.k = k;
  }

  async set(track) {
    this.ctrl?.abort();
    this.ctrl = new AbortController();
    const mine = this.ctrl;
    this.track = track;
    this.peaks = null;
    this.trace = track && !track.live ? new Float32Array(BARS) : null;
    this.host.classList.toggle('live', !!track?.live); this.host.classList.remove('rolling'); this.tape = null;
    this.paint(); this.chapters(); this.progress(0, true);
    if (!track?.wave) return;
    try {
      const p = await loadPeaks(track.wave, mine.signal);
      if (mine.signal.aborted) return;
      this.peaks = p;
      this.paint();
      this.host.animate?.([{ opacity: 0.35 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    } catch { /* the machine will write its own */ }
  }

  /** Remember how loud this moment was. `db` is dBFS. */
  record(pos, db) {
    if (!this.trace || this.peaks || !(pos >= 0 && pos < 1)) return;
    const i = Math.floor(pos * BARS);
    const v = clamp((db + 42) / 36, 0.04, 1);
    if (v <= this.trace[i]) return;
    this.trace[i] = v;
    const now = performance.now();
    if (now - (this.painted || 0) > 400) { this.painted = now; this.paint(); }
  }

  /** Live: the last half minute as it went past the heads, the newest at the right. */
  roll(db) {
    if (!this.w) this.size(); const n = Math.floor(this.w / 3); if (this.tape?.length !== n) this.tape = new Float32Array(n);
    this.tape.copyWithin(0, 1); this.tape[n - 1] = clamp((db + 42) / 36, 0.03, 1); this.host.classList.add('rolling');
    const g = this.base.getContext('2d'); const { width: W, height: H } = this.base; const k = this.k; g.clearRect(0, 0, W, H); g.fillStyle = this.live ||= getComputedStyle(this.host).getPropertyValue('--cobalt').trim();
    for (let i = 0; i < n; i++) { const v = this.tape[i]; if (!v) continue; const hh = Math.max(k * 1.5, v ** 1.25 * H * 0.94); g.globalAlpha = 0.25 + 0.75 * (i / n); g.fillRect(i * 3 * k, (H - hh) / 2, 2 * k, hh); }
    g.globalAlpha = 1;
  }

  paint() {
    if (!this.w) this.size(); this.live = null;
    const css = getComputedStyle(this.host);
    this.draw(this.base, css.getPropertyValue('--w-base'), true);
    this.draw(this.fill, css.getPropertyValue('--w-fill'), false);
  }
  draw(c, colour, base) {
    const g = c.getContext('2d'); const { width: W, height: H } = c;
    g.clearRect(0, 0, W, H);
    if (this.track?.live) return;
    g.fillStyle = colour.trim() || '#0c1633';
    const src = this.peaks || this.trace;
    const mid = H / 2; const thin = Math.max(1, Math.round(this.k * 1.5));
    const step = 3 * this.k; const bar = 2 * this.k; const n = Math.floor(W / step);
    g.fillRect(0, mid - thin / 2, W, thin); // the tape itself
    if (!src) return;
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i / n) * BARS); const b = Math.max(a + 1, Math.floor(((i + 1) / n) * BARS));
      let v = 0; for (let k = a; k < b; k++) v = Math.max(v, src[k]);
      if (v <= 0) continue;
      const hh = Math.max(thin, v ** 1.25 * H * 0.94);
      g.fillRect(i * step, mid - hh / 2, bar, hh);
    }
    void base;
  }

  /** p in 0…1. Two layers slide against each other, so nothing is repainted. */
  progress(p, force = false) {
    const x = Math.round(p * this.w * 4) / 4;
    if (!force && x === this.x) return;
    this.x = x; this.p = p;
    this.clip.style.transform = `translate3d(${x - this.w}px,0,0)`;
    this.fill.style.transform = `translate3d(${this.w - x}px,0,0)`;
  }

  chapters() {
    const list = this.track?.chapters; const d = this.track?.duration;
    this.marks.replaceChildren(...(list && d ? list.filter((c) => c.at > 0 && c.at < d).slice(0, 80).map((c) => { const i = document.createElement('i'); i.style.left = `${(c.at / d) * 100}%`; i.title = c.title; return i; }) : []));
  }
  setLoop(a, b, d) {
    const on = a != null && d > 0;
    this.loop.hidden = !on;
    if (!on) return;
    this.loop.style.left = `${(a / d) * 100}%`;
    this.loop.style.width = b != null ? `${((b - a) / d) * 100}%` : '2px';
    this.loop.classList.toggle('open', b == null);
  }
}
