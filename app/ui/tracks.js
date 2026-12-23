// A hundred and forty years as a multitrack tape. Every medium has a track; its waveform is
// the number of records that came out each year, dark in the middle where the giants are,
// paler towards the edge where people put their own out.
//
// The sheet is one canvas, painted when what it shows changes. The needle, the numbers and
// the names are ordinary elements on top, so turning through the years paints nothing.
import { h, calm } from './dom.js';
import { clamp } from '../core/util.js';
import { MEDIA, SIZES } from '../core/openly.js';

const HEAD = 30; const FOOT = 26; // room for the year above and the scale below
const RIGHT = new Set(['cylinder', 'shellac']); // tracks that are silent at the end, not at the beginning
const M = MEDIA.length; const S = SIZES.length;

export class Tracks {
  /** on: { year(y, done), solo(medium) } */
  constructor({ label, names, count, on }) {
    this.on = on; this.count = count; this.y = 0; this.solo = ''; this.size = null; this.at = null; this.raf = 0;
    this.canvas = h('canvas', { class: 'tape-sheet', 'aria-hidden': 'true' }); this.g = this.canvas.getContext('2d');
    this.nums = MEDIA.map(() => h('span', { class: 'num' }));
    this.names = MEDIA.map((m, i) => h('button', { type: 'button', class: `tape-name${RIGHT.has(m) ? ' right' : ''}`, style: { '--i': i }, 'aria-pressed': 'false', title: names(m, true), onclick: () => this.on.solo?.(this.solo === m ? '' : m) }, h('b', null, names(m)), this.nums[i]));
    this.flag = h('b', { class: 'num' }); this.needle = h('i', { class: 'tape-needle', 'aria-hidden': 'true' }, this.flag); this.ghost = h('i', { class: 'tape-ghost', 'aria-hidden': 'true', hidden: true }, h('b', { class: 'num' }));
    this.range = h('input', { type: 'range', class: 'tape-range', step: '1', 'aria-label': label, oninput: () => this.go(Number(this.range.value), true) });
    this.el = h('div', { class: 'multitrack waiting', style: { '--rows': M } }, this.canvas, this.range, this.ghost, this.needle, ...this.names); this.el.tracks = this; // for the tests
    this._hands(); this._step = this._step.bind(this);
    this.ro = new ResizeObserver(() => this._size()); this.ro.observe(this.el);
    this.lamp = new MutationObserver(() => { this.ink = null; this.paint(); }); this.lamp.observe(document.documentElement, { attributes: true, attributeFilter: ['data-lamp'] });
  }
  dispose() { this.ro.disconnect(); this.lamp.disconnect(); cancelAnimationFrame(this.raf); }

  /** What tlOpen() returned. */
  load(o) {
    this.o = o; this.years = o.to - o.from + 1; this.n = o.n; this.play = o.play; this.range.min = o.from; this.range.max = o.to; this.el.classList.remove('waiting');
    this.to = this._heights(); this.cur = calm() ? this.to : new Float32Array(this.to.length); this._size(); this._run(620);
  }
  /** Another grid: a country, a style, or everything again. */
  show(n) { this.n = n; this._change(); }
  only({ solo = this.solo, size = this.size }) {
    if (solo === this.solo && size === this.size) return; this.solo = solo; this.size = size;
    this.names.forEach((b, i) => { b.setAttribute('aria-pressed', String(MEDIA[i] === solo)); b.classList.toggle('off', !!solo && MEDIA[i] !== solo); }); this._change(); this._tell();
  }
  _change() { if (!this.o) return; this.from = this.cur.slice(); this.to = this._heights(); this._run(340); this._tell(); }

  /** Each track at its own level, the way a recording is: the loudest year reaches the edge. */
  _heights() {
    const out = new Float32Array(M * S * this.years); this.sum = MEDIA.map((_, m) => { const a = new Float64Array(this.years); for (let s = 0; s < S; s++) { if (this.size != null && s !== this.size) continue; const v = this.n[m][s]; for (let i = 0; i < this.years; i++) a[i] += v[i]; } return a; });
    this.dim = MEDIA.map((m) => (this.solo && m !== this.solo ? 0.22 : 1));
    for (let m = 0; m < M; m++) { const top = Math.max(1, ...this.sum[m]); for (let i = 0; i < this.years; i++) { let c = 0; for (let s = 0; s < S; s++) { if (this.size == null || s === this.size) c += this.n[m][s][i]; out[(m * S + s) * this.years + i] = c / top; } } }
    return out;
  }
  _run(ms) { if (calm() || !this.w) { this.cur = this.to; this.paint(); return; } this.from ||= new Float32Array(this.to.length); this.t0 = 0; this.ms = ms; if (!this.busy) { this.busy = true; requestAnimationFrame(this._step); } }
  _step(now) {
    // A machine that can't keep up sees the result at once instead of a stutter.
    if (!this.t0) { this.t0 = now; this.late = 0; } else if (now - this.prev > 25) this.late++; this.prev = now; const t = this.late > 2 ? 1 : Math.min(1, (now - this.t0) / this.ms); const e = 1 - (1 - t) ** 3; const { from, to } = this; if (this.cur === to || this.cur.length !== to.length) this.cur = new Float32Array(to.length); const c = this.cur; for (let i = 0; i < c.length; i++) c[i] = from[i] + (to[i] - from[i]) * e;
    this._draw(); if (t < 1) requestAnimationFrame(this._step); else { this.busy = false; this.cur = to; this.from = null; }
  }

  // ---- the needle ----------------------------------------------------------------------------

  x(y) { return ((y - this.o.from + 0.5) / this.years) * this.w; }
  _year(px) { return clamp(this.o.from + Math.floor((px / this.w) * this.years), this.o.from, this.o.to); }
  /** Move to a year. done: the hand has come to rest there. */
  go(y, done = false, quiet = false) {
    if (!this.o) return; y = clamp(y, this.o.from, this.o.to); const same = y === this.y; this.y = y; this.range.value = String(y); this.range.setAttribute('aria-valuetext', String(y)); this._place();
    if (!same) { this.flag.textContent = String(y); this._tell(); } if (!quiet && (!same || done)) this.on.year?.(y, done);
  }
  /** Within the year, by how far the record that is playing has got. */
  lean(f) { this.part = clamp(f, 0, 1) - 0.5; this._place(); }
  _place() { if (!this.w || !this.y) return; const x = this.x(this.y) + (this.part || 0) * (this.w / this.years); this.needle.style.transform = `translateX(${x.toFixed(2)}px)`; this.flag.style.transform = `translateX(${clamp(x, 27, this.w - 27) - x}px) translateX(-50%)`; }
  _tell() { if (!this.o || !this.y || !this.sum) return; const i = this.y - this.o.from; for (let m = 0; m < M; m++) { const v = this.sum[m][i]; const s = v ? this.count(v) : ''; if (this.nums[m].textContent !== s) this.nums[m].textContent = s; this.names[m].classList.toggle('none', !v); } }

  _hands() {
    const el = this.el; const px = (e) => e.clientX - el.getBoundingClientRect().left; let held = null; let start = 0; let moved = false;
    el.addEventListener('pointerdown', (e) => { if (e.button || !this.o || e.target.closest('.tape-name')) return; held = e.pointerId; start = px(e); moved = false; if (e.pointerType === 'mouse') { el.setPointerCapture(held); el.classList.add('pulling'); this.go(this._year(px(e))); this.ghost.hidden = true; } });
    el.addEventListener('pointermove', (e) => {
      if (!this.o) return; if (held !== e.pointerId) { if (e.pointerType === 'mouse' && !e.target.closest('.tape-name')) { const y = this._year(px(e)); this.ghost.hidden = y === this.y; this.ghost.style.transform = `translateX(${this.x(y).toFixed(1)}px)`; const b = this.ghost.firstChild; b.textContent = String(y); b.style.transform = `translateX(${clamp(this.x(y), 27, this.w - 27) - this.x(y)}px) translateX(-50%)`; } else this.ghost.hidden = true; return; }
      if (!moved && Math.abs(px(e) - start) < 4) return; if (!moved) { moved = true; el.setPointerCapture(held); el.classList.add('pulling'); this.ghost.hidden = true; } this.go(this._year(px(e)));
    });
    const up = (e) => { if (held !== e.pointerId) return; held = null; el.classList.remove('pulling'); if (e.type === 'pointerup') this.go(this._year(px(e)), true); else if (moved) this.go(this.y, true); }; // cancelled: the finger was scrolling the page
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { this.ghost.hidden = true; });
  }

  // ---- painting ----------------------------------------------------------------------------------

  _size() {
    const r = this.el.getBoundingClientRect(); if (!r.width) return; const dpr = Math.min(3, devicePixelRatio || 1); const w = this.el.clientWidth; const hh = this.el.clientHeight; if (w === this.w && hh === this.h && dpr === this.dpr) return;
    this.w = w; this.h = hh; this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(hh * dpr); this._place(); if (this.o) this._draw();
  }
  paint() { if (!this.raf && this.o && !this.busy) this.raf = requestAnimationFrame(() => { this.raf = 0; this._draw(); }); }
  colours() { const c = getComputedStyle(document.documentElement); const v = (k) => c.getPropertyValue(k).trim(); this.ink = { sizes: SIZES.map((_, i) => v(`--sz${i}`)), off: v('--sz-off'), line: v('--line'), text: v('--slate-2'), play: v('--cobalt-2') }; this.font = v('--font'); }
  _draw() {
    if (!this.w || !this.cur) return; if (!this.ink) this.colours(); const { g, w, h: hh, dpr, ink, years, cur } = this; const rh = (hh - HEAD - FOOT) / M; const step = w / years; const px = (v) => Math.round(v * dpr) / dpr; const thin = 1 / dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
    g.fillStyle = ink.line; for (let m = 0; m <= M; m++) g.fillRect(0, px(HEAD + m * rh), w, thin);
    const xs = new Float32Array(years); const ws = new Float32Array(years); for (let i = 0; i < years; i++) { const a = px(i * step); const b = px((i + 1) * step); xs[i] = a; ws[i] = Math.max(thin, b - a - (step > 2.6 ? Math.max(thin, px(step * 0.16)) : 0)); }
    const amp = rh / 2 - 5;
    for (let m = 0; m < M; m++) {
      const mid = HEAD + (m + 0.5) * rh; g.globalAlpha = this.dim[m]; const off = MEDIA[m] === 'off';
      for (let s = S - 1; s >= 0; s--) { // from the outside in, each over the last
        const base = (m * S + s) * years; g.fillStyle = off ? ink.off : ink.sizes[s]; g.beginPath(); let any = false;
        for (let i = 0; i < years; i++) { const v = cur[base + i]; if (v <= 0) continue; if (s && cur[base - years + i] >= v && this.size == null) continue; const a = Math.max(0.5, v * amp); g.rect(xs[i], mid - a, ws[i], a * 2); any = true; }
        if (any) g.fill(); if (off) break;
      }
      // What can be heard: a fine line along the bottom of the track.
      if (this.play) { g.fillStyle = ink.play; const p = this.play[m]; g.beginPath(); const y = px(HEAD + (m + 1) * rh - 3); for (let i = 0; i < years; i++) if (p[i]) g.rect(px(i * step), y, Math.max(thin, px((i + 1) * step) - px(i * step)), 2); g.fill(); }
    }
    g.globalAlpha = 1; g.font = `600 11px ${this.font}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const ten = w > 520 ? 10 : 20;
    for (let y = Math.ceil(this.o.from / 10) * 10; y <= this.o.to; y += 10) { const x = this.x(y); g.fillStyle = ink.text; g.globalAlpha = 0.55; g.fillRect(px(x), hh - FOOT, thin, y % ten === 0 ? 6 : 4); g.globalAlpha = 1; if (y % ten === 0) g.fillText(String(y), clamp(x, 15, w - 15), hh - 7); }
  }
}
