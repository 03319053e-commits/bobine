// Lines on paper: a chart recorder for prices that are being made right now, and the long
// scroll of three centuries. One canvas, drawn when something changes; what follows the
// pointer are ordinary elements on top.
import { h, calm } from './dom.js';
import { clamp } from '../core/util.js';

const RIGHT = 58; const TOP = 14; const FOOT = 24;
/** Round values for a scale. */
export function ticks(min, max, n, log) {
  const out = []; if (!(max > min)) return [min];
  if (log && max / min > 6) { const a = Math.floor(Math.log10(min)); const b = Math.ceil(Math.log10(max)); const wide = Math.log10(max / min); const steps = wide > 2.6 ? [1] : wide > 1.5 ? [1, 3] : [1, 2, 5]; for (let k = a; k <= b; k++) for (const s of steps) { const v = s * 10 ** k; if (v >= min && v <= max) out.push(v); } const skip = Math.ceil(out.length / n); return out.filter((_, i) => i % skip === 0); }
  const raw = (max - min) / n; const p = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 2.5, 5, 10].find((s) => s * p >= raw) * p; for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v); return out;
}
const near = (a, x) => { let lo = 0; let hi = a.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m; else hi = m; } return x - a[lo] < a[hi] - x ? lo : hi; };

export class Plot {
  /** lines: [{ id, name, x, y, tone }], the first is the one that matters. fmt(v), xs(from, to, width) → [[x, text]], when(x) */
  constructor({ cls = '', label, fmt, xs, when, on = {}, pen = false }) {
    this.fmt = fmt; this.xs = xs; this.when = when; this.on = on; this.pen = pen; this.lines = []; this.marks = []; this.raf = 0;
    this.canvas = h('canvas', { 'aria-hidden': 'true' }); this.g = this.canvas.getContext('2d'); this.hair = h('i', { class: 'plot-hair', hidden: true, 'aria-hidden': 'true' }); this.dots = Array.from({ length: 4 }, (_, i) => h('i', { class: `plot-dot tone${i}`, hidden: true, 'aria-hidden': 'true' })); this.tip = h('div', { class: 'plot-tip', hidden: true, 'aria-hidden': 'true' });
    this.flag = h('b', { class: 'num' }); this.needle = h('i', { class: 'tape-needle plot-needle', hidden: true, 'aria-hidden': 'true' }, this.flag); this.dot = h('i', { class: 'plot-pen', hidden: true, 'aria-hidden': 'true' });
    this.el = h('div', { class: `plot ${cls}`, role: 'img', 'aria-label': label }, this.canvas, this.hair, this.needle, ...this.dots, this.dot, this.tip); this.el.plot = this;
    this.ro = new ResizeObserver(() => this._size()); this.ro.observe(this.el); this.lamp = new MutationObserver(() => { this.ink = null; this.paint(); }); this.lamp.observe(document.documentElement, { attributes: true, attributeFilter: ['data-lamp'] }); this._hands();
  }
  dispose() { this.ro.disconnect(); this.lamp.disconnect(); cancelAnimationFrame(this.raf); this.gone = true; }

  /** What to draw. `full` is how far one can zoom out. */
  set({ lines, log = false, from, to, full, marks = [], zero = false, floor = null }) {
    const same = this.lines[0]?.id === lines[0]?.id && lines.length === this.lines.length; Object.assign(this, { lines, log, marks, zero, floor }); this.full = full || [from, to]; const view = [from, to];
    if (same && this.view && !calm() && !this.pen && (view[0] !== this.view[0] || view[1] !== this.view[1])) this._glide(view); else { this.view = view; this.paint(); }
    this.leave();
  }
  _glide(view) { const a = this.view.slice(); let t0 = 0; let prev = 0; let late = 0; const my = this.gliding = {}; const step = (now) => { if (my !== this.gliding || this.gone) return; t0 ||= now; if (prev && now - prev > 25) late++; prev = now; const t = late > 2 ? 1 : Math.min(1, (now - t0) / 380); const e = 1 - (1 - t) ** 3; this.view = [a[0] + (view[0] - a[0]) * e, a[1] + (view[1] - a[1]) * e]; this._draw(); if (t < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  /** Another moment on the recorder. */
  push(x, y) {
    const l = this.lines[0]; if (!l || !l.x.length) return; const old = l.y[l.y.length - 1]; if (x - l.x[l.x.length - 1] < (this.view[1] - this.view[0]) / 600) l.y[l.y.length - 1] = y; else { l.x.push(x); l.y.push(y); } const w = this.view[1] - this.view[0]; this.view = [x - w, x]; while (l.x.length > 3 && l.x[1] < this.view[0]) { l.x.shift(); l.y.shift(); }
    if (calm() || document.hidden) { this.paint(); return; } this.last = { a: this.last?.at ?? old, b: y, t0: performance.now() }; const my = this.last; const step = (now) => { if (my !== this.last || this.gone) return; const t = Math.min(1, (now - my.t0) / 240); my.at = my.a + (my.b - my.a) * (1 - (1 - t) ** 3); this._draw(); if (t < 1) requestAnimationFrame(step); else this.last = null; }; requestAnimationFrame(step);
  }
  point(year, text) { this.at = year; this.flag.textContent = text; this.needle.hidden = false; this._point(); }
  _point() { if (this.at == null || !this.w || !this.view) return; const x = this.px(this.at); const on = x >= -1 && x <= this.w - RIGHT + 1; this.needle.style.visibility = on ? '' : 'hidden'; this.needle.style.transform = `translateX(${x.toFixed(1)}px)`; this.flag.style.transform = `translateX(${clamp(x, 27, this.w - 27) - x}px) translateX(-50%)`; }

  px(x) { return ((x - this.view[0]) / (this.view[1] - this.view[0])) * (this.w - RIGHT); }
  ux(p) { return this.view[0] + (p / (this.w - RIGHT)) * (this.view[1] - this.view[0]); }
  py(v) { const [a, b] = this.span; const f = this.log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a); return TOP + (1 - f) * (this.h - TOP - FOOT); }

  _hands() {
    const el = this.el; const px = (e) => e.clientX - el.getBoundingClientRect().left; const held = new Map(); let wide = 0; let from = 0; let sure = false; // a finger that comes down may only want to scroll the page
    const show = (e) => { if (e.pointerType !== 'touch' || held.size) this.hover(px(e)); };
    el.addEventListener('pointerdown', (e) => { if (e.button) return; held.set(e.pointerId, px(e)); if (held.size === 2) { const [a, b] = [...held.values()]; wide = Math.abs(a - b); } from = px(e); sure = e.pointerType === 'mouse'; if (sure) el.setPointerCapture(e.pointerId); this.hover(px(e)); if (sure && this.on.pick && held.size === 1) this.on.pick(this.ux(clamp(px(e), 0, this.w - RIGHT)), false); });
    el.addEventListener('pointermove', (e) => { if (held.has(e.pointerId)) held.set(e.pointerId, px(e)); if (held.size === 2) { const [a, b] = [...held.values()]; const d = Math.abs(a - b); if (wide > 20 && d > 20) this.zoom(wide / d, (a + b) / 2); wide = d; return; } show(e); if (held.size === 1 && !sure && Math.abs(px(e) - from) > 5) { sure = true; el.setPointerCapture(e.pointerId); } if (held.size === 1 && sure && this.on.pick) this.on.pick(this.ux(clamp(px(e), 0, this.w - RIGHT)), false); });
    const up = (e) => { if (!held.delete(e.pointerId)) return; if (this.on.pick && !held.size && (sure || e.type === 'pointerup')) this.on.pick(this.ux(clamp(px(e), 0, this.w - RIGHT)), true); if (e.pointerType !== 'mouse') this.leave(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { if (!held.size) this.leave(); });
    if (!this.pen) el.addEventListener('wheel', (e) => { if (!this.view) return; if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.01), px(e)); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2 && this.view[1] - this.view[0] < this.full[1] - this.full[0] - 1) { e.preventDefault(); this.pan(e.deltaX); } }, { passive: false });
  }
  zoom(k, at) { const [a, b] = this.view; const c = this.ux(clamp(at, 0, this.w - RIGHT)); const w = clamp((b - a) * k, 60, this.full[1] - this.full[0]); const f = (c - a) / (b - a); this._to(c - w * f, w); }
  pan(d) { const [a, b] = this.view; this._to(a + (d / (this.w - RIGHT)) * (b - a), b - a); }
  _to(a, w) { a = clamp(a, this.full[0], this.full[1] - w); this.gliding = null; this.view = [a, a + w]; this.leave(); this.paint(); this.on.view?.(this.view); }

  hover(p) {
    if (!this.lines.length || !this.span) return; p = clamp(p, 0, this.w - RIGHT); const main = this.lines[0]; if (!main.x.length) return; const u = this.ux(p); const k = near(main.x, u); const x0 = this.px(main.x[k]); const rows = [];
    this.lines.forEach((l, i) => { const d = this.dots[i]; const j = near(l.x, u); const v = l.y[j]; const ok = l.x.length && Math.abs(l.x[j] - u) < (this.view[1] - this.view[0]) / 24 && v === v; d.hidden = !ok; if (!ok) return; d.style.transform = `translate(${this.px(l.x[j]).toFixed(1)}px, ${this.py(v).toFixed(1)}px)`; rows.push([i, l, l.raw ? l.raw[j] : v]); });
    const event = this.marks.find((m) => Math.abs(this.px(m.x) - p) < 7); this.hair.hidden = !rows.length; this.hair.style.transform = `translateX(${x0.toFixed(1)}px)`; this.tip.hidden = !rows.length; if (!rows.length) return;
    this.tip.replaceChildren(h('b', { class: 'num' }, this.when(event ? event.x : main.x[k])), ...(event ? [h('em', null, event.text)] : []), ...rows.map(([i, l, v]) => h('span', null, h('i', { class: `tone${i}` }), this.lines.length > 1 || this.on.pick ? l.name : null, h('b', { class: 'num' }, this.fmt(v, l)))));
    const w = this.tip.offsetWidth || 120; this.tip.style.transform = `translate(${Math.round(x0 + 14 + w > this.w - RIGHT ? Math.max(4, x0 - 14 - w) : x0 + 14)}px, ${TOP + 22}px)`;
  }
  leave() { this.hair.hidden = this.tip.hidden = true; for (const d of this.dots) d.hidden = true; }

  _size() { const w = this.el.clientWidth; const hh = this.el.clientHeight; if (!w) return; const dpr = Math.min(3, devicePixelRatio || 1); if (w === this.w && hh === this.h && dpr === this.dpr) return; this.w = w; this.h = hh; this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(hh * dpr); if (this.view) this._draw(); }
  paint() { if (!this.raf && this.view) this.raf = requestAnimationFrame(() => { this.raf = 0; this._draw(); }); }
  colours() { const c = getComputedStyle(document.documentElement); const v = (k) => c.getPropertyValue(k).trim(); this.ink = { tone: [0, 1, 2, 3].map((i) => v(`--tone${i}`)), line: v('--line'), text: v('--slate-2'), strong: v('--ink'), paper: v('--dial-paper'), fill: v('--plot-fill'), on: v('--on-cobalt') }; this.font = v('--font'); }
  /** The visible part of a line. Three centuries of months are seven to a pixel: of each column
      only the highest and the lowest are drawn, which looks the same and costs a fifth. */
  _trace(l, main) {
    const [a, b] = this.view; const n = l.x.length; const gap = l.gap || Infinity; const path = new Path2D(); let open = false; let first = null; let end = null; let col = NaN; let lo = 0; let hi = 0; let loAt = 0; let hiAt = 0; let lastY = 0;
    const flush = () => { if (col !== col) return; const x = col + 0.5; if (lo === hi) path.lineTo(x, lo); else if (loAt < hiAt) { path.lineTo(x, lo); path.lineTo(x, hi); } else { path.lineTo(x, hi); path.lineTo(x, lo); } if (lastY !== lo && lastY !== hi) path.lineTo(x, lastY); col = NaN; };
    let i = 0; if (n && l.x[0] < a) { let p = 0; let q = n - 1; while (q - p > 1) { const m = (p + q) >> 1; if (l.x[m] < a) p = m; else q = m; } i = p; }
    const dense = ((Math.min(b, l.x[n - 1]) - Math.max(a, l.x[0])) / Math.max(1, (l.x[n - 1] - l.x[0]) / n)) > (this.w - RIGHT) * 1.6;
    for (; i < n; i++) {
      const v = i === n - 1 && this.last && main ? this.last.at ?? this.last.a : l.y[i]; if (v !== v || (this.log && v <= 0)) { flush(); open = false; continue; } const x = this.px(l.x[i]); const y = this.py(v);
      if (!open || l.x[i] - l.x[i - 1] > gap) { flush(); path.moveTo(x, y); open = true; } else if (!dense) path.lineTo(x, y); else { const c = Math.floor(x); if (c !== col) { flush(); col = c; lo = hi = y; loAt = hiAt = i; } else if (y < lo) { lo = y; loAt = i; } else if (y > hi) { hi = y; hiAt = i; } lastY = y; }
      first ??= x; end = [x, y]; if (l.x[i] > b) break;
    }
    flush(); return { path, first, end };
  }
  _draw() {
    if (!this.w || !this.view || this.gone) return; if (!this.ink) this.colours(); const { g, w, h: hh, dpr, ink, lines, log } = this; const [a, b] = this.view; const pw = w - RIGHT; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
    let lo = Infinity; let hi = -Infinity; for (const l of lines) for (let i = 0; i < l.x.length; i++) { if (l.x[i] < a) continue; if (l.x[i] > b) break; const v = l.y[i]; if (v === v && (!log || v > 0)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    if (!(hi >= lo)) { this.span = null; return; } if (this.zero) lo = Math.min(lo, 0); if (this.floor != null) hi = Math.max(hi, this.floor); if (hi === lo) { hi += Math.abs(hi) * 0.001 || 1; lo -= Math.abs(lo) * 0.001 || 1; } if (log) { const k = (hi / lo) ** 0.06; lo /= k; hi *= k; } else { const k = (hi - lo) * 0.09; if (!(this.zero && lo === 0)) lo -= k; hi += k; } this.span = [lo, hi];
    g.font = `600 11px ${this.font}`; g.textBaseline = 'middle'; g.textAlign = 'left'; const thin = 1 / dpr; const snap = (v) => Math.round(v * dpr) / dpr;
    for (const v of ticks(lo, hi, Math.max(3, Math.floor(hh / 62)), log)) { const y = snap(this.py(v)); g.fillStyle = v === 0 ? ink.text : ink.line; g.fillRect(0, y, pw, thin); g.fillStyle = ink.text; if (y > 6 && y < hh - FOOT + 2) g.fillText(this.fmt(v, lines[0], true), pw + 8, y); }
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; let edge = -99; for (const [x, text] of this.xs(a, b, pw)) { const p = this.px(x); if (p < 0 || p > pw) continue; g.fillStyle = ink.line; g.fillRect(snap(p), TOP, thin, hh - FOOT - TOP); const tw = g.measureText(text).width; const c = clamp(p, tw / 2 + 1, pw - tw / 2); if (c - tw / 2 < edge + 10) continue; edge = c + tw / 2; g.fillStyle = ink.text; g.fillText(text, c, hh - 7); }
    for (const m of this.marks) { const p = this.px(m.x); if (p < 0 || p > pw) continue; g.fillStyle = ink.strong; g.beginPath(); g.moveTo(p - 4, hh - FOOT); g.lineTo(p + 4, hh - FOOT); g.lineTo(p, hh - FOOT - 7); g.fill(); }
    g.save(); g.beginPath(); g.rect(0, 0, pw + 1, hh - FOOT); g.clip(); g.lineJoin = 'round'; g.lineCap = 'round';
    for (let k = lines.length - 1; k >= 0; k--) {
      const l = lines[k]; const { path, first, end } = this._trace(l, k === 0);
      if (!end) continue; if (k === 0 && lines.length === 1) { const f = new Path2D(path); f.lineTo(end[0], hh - FOOT); f.lineTo(first, hh - FOOT); g.fillStyle = ink.fill; g.fill(f); }
      if (k === 0 && lines.length > 1) { g.strokeStyle = ink.paper; g.lineWidth = 4; g.stroke(path); } g.strokeStyle = ink.tone[k]; g.lineWidth = k === 1 ? 1.25 : k ? 1.6 : 2.2; g.stroke(path); l.end = end;
    }
    g.restore();
    if (lines.length === 2 && w > 520) { const head = this.at != null && pw - this.px(this.at) < 78 ? TOP + 24 : TOP + 4; g.font = `650 12px ${this.font}`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.lineWidth = 4; g.lineJoin = 'round'; const placed = []; for (const l of lines) { if (!l.end) continue; let y = clamp(l.end[1] - 11, head, hh - FOOT - 8); for (let q = 0; q < 8 && placed.some((p) => Math.abs(p - y) < 15); q++) y += y > hh / 2 ? -15 : 15; placed.push(y); g.strokeStyle = ink.paper; g.strokeText(l.name, pw - 5, y); g.fillStyle = ink.strong; g.fillText(l.name, pw - 5, y); const tw = g.measureText(l.name).width; g.fillStyle = ink.tone[lines.indexOf(l)]; g.beginPath(); g.arc(pw - 12 - tw, y, 3.5, 0, 7); g.fill(); } }
    if (this.pen && lines[0]?.end) { const [x, y] = lines[0].end; this.dot.hidden = false; this.dot.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; }
    this._point();
  }
}

/** A small line with nothing around it. */
export function spark(canvas, y, { tone = '--cobalt', width = 1.5, base = null, log = false, x: xs = null, gap = Infinity } = {}) {
  const w = canvas.clientWidth; const hh = canvas.clientHeight; if (!w || !y?.length) return; const dpr = Math.min(3, devicePixelRatio || 1); canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); let lo = Infinity; let hi = -Infinity; const f = log ? Math.log : (v) => v; for (const v of y) if (v === v && (!log || v > 0)) { lo = Math.min(lo, f(v)); hi = Math.max(hi, f(v)); } if (base != null) { lo = Math.min(lo, base); hi = Math.max(hi, base); } if (hi === lo) hi = lo + 1;
  const css = getComputedStyle(document.documentElement); const Y = (v) => 2 + (1 - (f(v) - lo) / (hi - lo)) * (hh - 4); if (base != null) { g.fillStyle = css.getPropertyValue('--line').trim(); g.fillRect(0, Math.round(Y(base) * dpr) / dpr, w, 1 / dpr); }
  g.strokeStyle = css.getPropertyValue(tone).trim(); g.lineWidth = width; g.lineJoin = 'round'; g.beginPath(); let open = false; const n = y.length; for (let i = 0; i < n; i++) { const v = y[i]; if (v !== v || (log && v <= 0)) { open = false; continue; } if (xs && i && xs[i] - xs[i - 1] > gap) open = false; const x = 1 + (xs ? (xs[i] - xs[0]) / (xs[n - 1] - xs[0]) : i / Math.max(1, n - 1)) * (w - 2); if (open) g.lineTo(x, Y(v)); else { g.moveTo(x, Y(v)); open = true; } } g.stroke();
}
