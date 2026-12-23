// Charts on paper: one time axis, a big pane for the price and small ones under it, all read
// with the same hair-line. One canvas, drawn only when something changes; what follows the
// pointer are ordinary elements on top, moved by transform.
//
//   chart.set({ key, from, to, full, snap, panes, shades, pins, base })
//     key     the same key glides from the old picture to the new one, another key starts afresh
//     snap    (x) → the nearest x there is something to read at
//     panes   [{ key, size, log, zero, even, much: how wide the numbers on top are, fmt(v, axis), guides, read(x) → [[ink, name, text], …], marks }]
//     marks   { k: 'line', id, name, x, y, ink, w, by, gap, step, dash, fill, tail }   by: a factor, only on log panes
//             { k: 'bars', x, y, wide, ink(i) → 0…3, own }                             own: with its own height scale
//             { k: 'candles', x, o, h, l, c, wide }      x is when a candle closes
//             { k: 'band', x, lo, hi }
//     pins    [{ x, text, hit, on(needle) }]    base { x, v, text }    shades [[from, to], …]
import { h, calm } from './dom.js';
import { clamp } from '../core/util.js';

const RIGHT = 60; const HEAD = 25; const FOOT = 27; const LOW = 80;
const soft = (cls, tag = 'i') => h(tag, { class: cls, hidden: true, 'aria-hidden': 'true' });

/** Round values for a scale. */
export function ticks(min, max, n, log) {
  const out = []; if (!(max > min)) return [min];
  if (log && max / min > 6) { const a = Math.floor(Math.log10(min)); const b = Math.ceil(Math.log10(max)); const wide = Math.log10(max / min); const steps = wide > 2.6 ? [1] : wide > 1.5 ? [1, 3] : [1, 2, 5]; for (let k = a; k <= b; k++) for (const s of steps) { const v = s * 10 ** k; if (v >= min && v <= max) out.push(v); } const skip = Math.ceil(out.length / n); return out.filter((_, i) => i % skip === 0); }
  const raw = (max - min) / n; const p = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 2.5, 5, 10].find((s) => s * p >= raw) * p; for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v); return out;
}
/** The first place in a sorted list that isn't before v. */
export const place = (a, v) => { let lo = 0; let hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
/** The place nearest to v. */
export const nearest = (a, v) => { const i = place(a, v); return i && (i === a.length || v - a[i - 1] <= a[i] - v) ? i - 1 : i; };

export class Chart {
  constructor({ cls = '', label, xs, when, on = {}, tall = 0.5 }) {
    Object.assign(this, { xs, when, on, tall }); this.panes = []; this.view = null; this.raf = 0;
    this.canvas = h('canvas', { 'aria-hidden': 'true' }); this.g = this.canvas.getContext('2d'); this.hair = soft('ch-hair'); this.level = soft('ch-level'); this.xTag = soft('ch-tag ch-x num', 'b'); this.yTag = soft('ch-tag ch-y num', 'b');
    this.flag = h('b', { class: 'num' }); this.needle = h('i', { class: 'ch-needle', hidden: true, 'aria-hidden': 'true' }, this.flag); this.dots = Array.from({ length: 4 }, (_, i) => soft(`ch-dot ink${i}`)); this.lit = Array.from({ length: 6 }, () => soft('ch-lit')); this.pen = soft('ch-pen'); this.last = soft('ch-tag ch-y ch-last num', 'b'); this.heads = h('div', { class: 'ch-heads', 'aria-hidden': 'true' });
    this.el = h('div', { class: `chart blank ${cls}`, role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 1, 'aria-valuenow': 0 }, this.canvas, this.heads, this.level, this.hair, ...this.lit, this.needle, ...this.dots, this.pen, this.last, this.xTag, this.yTag); this.el.chart = this;
    this.ro = new ResizeObserver(() => this._size()); this.ro.observe(this.el); this.onInk = () => { this.ink = null; this.paint(); }; addEventListener('inkchange', this.onInk); this._hands();
  }
  dispose() { this.ro.disconnect(); removeEventListener('inkchange', this.onInk); cancelAnimationFrame(this.raf); this.gone = true; }

  // ---- what to draw ------------------------------------------------------------------------------

  set(m) {
    if (!this.m) this.el.classList.remove('blank'); const old = this.m; const same = !!old && old.key === m.key && !!this.view && !calm(); this.m = m; m.shades ||= []; m.pins ||= []; m.full ||= [m.from, m.to]; const before = this.panes; this.panes = m.panes;
    for (const p of m.panes) {
      const was = same ? before.find((q) => q.key === p.key) : null; p.span = was && !was.log === !p.log ? was.span : null; p.size ||= LOW;
      for (const k of p.marks) {
        if (k.k === 'line') { k.q = p.log ? Float64Array.from(k.y, (v) => (v > 0 ? Math.log(v) : NaN)) : k.y; k.goal = p.log ? Math.log(k.by || 1) : 0; const line = p.log && was?.marks.find((x) => x.k === 'line' && x.id === k.id); k.off = line ? line.off : k.goal; }
        if (k.tail) { const v = k.q || k.c; k.tail = { at: v[v.length - 1] }; }
      }
    }
    this._heads(); this._layout(); if (same) this.goal = [m.from, m.to]; else { this.view = [m.from, m.to]; this.goal = null; this.pull = calm() ? 1 : 0; }
    this.over = null; this.hair.hidden = this.level.hidden = this.xTag.hidden = this.yTag.hidden = true; for (const d of this.dots) d.hidden = true; this._read(); this.run();
  }
  /** The same panes with newer numbers in them. */
  swap(panes, from, to) { panes.forEach((p, i) => { const q = this.panes[i]; if (!q || q.key !== p.key) return; q.read = p.read; p.marks.forEach((k, j) => { const o = q.marks[j]; const tail = o.tail; Object.assign(o, k); if (k.k === 'line') { o.q = p.log ? Float64Array.from(k.y, (v) => (v > 0 ? Math.log(v) : NaN)) : k.y; o.off ??= 0; o.goal ??= 0; } if (k.tail) o.tail = tail || true; }); }); this.nudge(from, to); }
  nudge(from, to) { this.m.from = from; this.m.to = to; if (this.view && !this.moved) { if (calm() || document.hidden) this.view = [from, to]; else this.goal = [from, to]; } this.run(); if (!this.over) this._read(); }
  /** Look at another stretch of time. */
  look(a, b, glide = true) { const f = this.m.full; const w = clamp(b - a, this.least || 1, f[1] - f[0]); a = clamp(a, f[0], f[1] - w); this.leave(); if (glide && !calm()) this.goal = [a, a + w]; else { this.view = [a, a + w]; this.goal = null; } this.run(); }
  /** The needle, and what is written on its flag. */
  point(x, text) { this.at = x; this.flag.textContent = text; this.needle.hidden = false; this.el.setAttribute('aria-valuenow', String(Math.round(x))); this._point(); this._one(); this._read(); this._lit(); }
  /** The occasions the needle stands on, brighter than the rest. */
  _lit() { const on = this.m && this.view && this.w && this.panes[0]?.span ? this.m.pins.filter((q) => q.on?.(this.at)).slice(0, this.lit.length) : []; this.lit.forEach((e, i) => { const x = on[i] ? this.px(on[i].x) : -1; e.hidden = x < 0 || x > this.pw; if (!e.hidden) e.style.transform = `translate(${x.toFixed(1)}px, ${this.panes[0].y1 + 3}px)`; }); }
  _point() { if (this.at == null || !this.w || !this.view) return; const x = this.px(this.at); const on = x >= -1 && x <= this.pw + 1; this.needle.style.visibility = on ? '' : 'hidden'; this.needle.style.transform = `translateX(${x.toFixed(1)}px)`; const half = (this.flagW ||= this.flag.offsetWidth / 2 || 30); this.flag.style.transform = `translateX(${(clamp(x, half, this.w - half) - x).toFixed(1)}px) translateX(-50%)`; }

  /** Where the hair-line stands on the needle, the needle's own flag is enough. */
  _one() { if (this.over != null) this.hair.hidden = this.xTag.hidden = this.on.pick && this.at != null && Math.abs(this.px(this.at) - this.px(this.over)) < 1.5; }

  // ---- frames --------------------------------------------------------------------------------------

  run() { if (this.raf || this.gone || !this.view) return; let prev = 0; const step = (now) => { this.raf = 0; if (this.gone) return; const dt = prev ? Math.min(80, now - prev) : 16; prev = now; const more = this._advance(dt); this._draw(); if (more) this.raf = requestAnimationFrame(step); }; this.raf = requestAnimationFrame(step); }
  paint() { this.run(); }
  /** Everything that is under way goes a part of the way that is left. It can change its mind at any time. */
  _advance(dt) {
    const f = calm() ? 1 : 1 - Math.exp(-dt / 78); let more = false; if (!this.w) return false; if (this.pull < 1) { this.pull += (1.02 - this.pull) * (1 - Math.exp(-dt / 130)); if (this.pull >= 1) this.pull = 1; else more = true; }
    if (this.goal) { const v = this.view; const g = this.goal; const px = this.pw / (g[1] - g[0]); v[0] += (g[0] - v[0]) * f; v[1] += (g[1] - v[1]) * f; if (Math.max(Math.abs(g[0] - v[0]), Math.abs(g[1] - v[1])) * px < 0.35) { this.view = g; this.goal = null; } else more = true; }
    for (const p of this.panes) {
      for (const k of p.marks) {
        if (k.off !== k.goal) { k.off += (k.goal - k.off) * f; if (Math.abs(k.goal - k.off) < 0.002) k.off = k.goal; else more = true; }
        if (k.tail) { const to = (k.q || k.c)[(k.q || k.c).length - 1]; const d = to - k.tail.at; k.tail.at += d * f; if (Math.abs(d) < 1e-3 * (p.span ? p.span[1] - p.span[0] : 1)) k.tail.at = to; else more = true; }
      }
      const want = this._want(p); if (!want) { p.span = null; continue; } if (!p.span) { p.span = want; continue; } const wide = want[1] - want[0]; p.span = [p.span[0] + (want[0] - p.span[0]) * f, p.span[1] + (want[1] - p.span[1]) * f]; if (Math.max(Math.abs(want[0] - p.span[0]), Math.abs(want[1] - p.span[1])) < wide * 0.0025) p.span = want; else more = true;
    }
    return more;
  }
  /** The lowest and the highest that can be seen, with a little air. */
  _want(p) {
    const [a, b] = this.goal || this.view; let lo = Infinity; let hi = -Infinity; const see = (v) => { if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; } };
    for (const k of p.marks) {
      if (k.own) { see(0); see(1); continue; } const n = k.x.length; const off = k.goal || 0;
      for (let i = place(k.x, a); i < n && k.x[i] <= b + (k.wide || 0); i++) { if (k.k === 'line') see(k.q[i] + off); else if (k.k === 'bars') see(k.y[i]); else if (k.k === 'band') { see(k.lo[i]); see(k.hi[i]); } else { see(k.l[i]); see(k.h[i]); } }
    }
    if (!(hi >= lo)) return null; if (p.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } if (p.even) { hi = Math.max(-lo, hi); lo = -hi; } if (p.box) return p.box; if (hi === lo) { const d = Math.abs(hi) * 0.001 || 1; hi += d; lo -= d; }
    const air = hi - lo; return [p.zero && lo === 0 ? 0 : lo - air * 0.07, p.zero && hi === 0 ? 0 : hi + air * (p.own ? 0.02 : 0.08)];
  }

  get pw() { return this.w - RIGHT; }
  px(x) { return ((x - this.view[0]) / (this.view[1] - this.view[0])) * this.pw; }
  ux(p) { return this.view[0] + (p / this.pw) * (this.view[1] - this.view[0]); }
  _y(p, q) { return p.y1 - ((q - p.span[0]) / (p.span[1] - p.span[0])) * (p.y1 - p.y0); }
  value(p, y) { const q = p.span[0] + ((p.y1 - y) / (p.y1 - p.y0)) * (p.span[1] - p.span[0]); return p.log ? Math.exp(q) : q; }

  // ---- hands ----------------------------------------------------------------------------------------

  _hands() {
    const el = this.el; const at = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; const held = new Map(); let wide = 0; let mid = 0; let from = 0; let sure = false; // a finger that comes down may only want to scroll the page
    const pick = (e, done) => this.on.pick(this.ux(clamp(at(e)[0], 0, this.pw)), done);
    el.addEventListener('pointerdown', (e) => { if (e.button || !this.view) return; held.set(e.pointerId, at(e)[0]); if (held.size === 2) { const [a, b] = [...held.values()]; wide = Math.abs(a - b); mid = (a + b) / 2; } from = at(e)[0]; sure = e.pointerType === 'mouse'; if (sure) el.setPointerCapture(e.pointerId); this.hover(...at(e)); if (sure && this.on.pick && held.size === 1) pick(e, false); });
    el.addEventListener('pointermove', (e) => {
      if (!this.view) return; const [x, y] = at(e); const was = held.get(e.pointerId); if (was != null) held.set(e.pointerId, x);
      if (held.size === 2) { const [a, b] = [...held.values()]; const d = Math.abs(a - b); if (wide > 20 && d > 20) this.zoom(wide / d, (a + b) / 2, false); this.pan(mid - (a + b) / 2); mid = (a + b) / 2; wide = d; return; }
      if (e.pointerType !== 'touch' || held.size) this.hover(x, y); if (held.size !== 1) return; if (!sure && Math.abs(x - from) > 6) { sure = true; el.setPointerCapture(e.pointerId); } if (!sure) return; if (this.on.pick) pick(e, false); else if (e.pointerType === 'mouse' && was != null) this.pan(was - x);
    });
    const up = (e) => { if (!held.delete(e.pointerId)) return; if (this.on.pick && !held.size && (sure || e.type === 'pointerup')) pick(e, true); if (e.pointerType !== 'mouse') this.leave(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { if (!held.size) this.leave(); }); el.addEventListener('blur', () => this.leave());
    el.addEventListener('wheel', (e) => { if (!this.view) return; if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.01), at(e)[0]); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2 && this.zoomed) { e.preventDefault(); this.pan(e.deltaX); } }, { passive: false });
    if (!this.on.pick) el.addEventListener('dblclick', () => { if (this.moved) { this.moved = false; this.look(this.m.from, this.m.to); } });
    el.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !this.view) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (e.key === '+' || e.key === '=' || e.key === '-') { e.preventDefault(); this.zoom(e.key === '-' ? 1.5 : 1 / 1.5, this.at != null && this.on.pick ? this.px(this.at) : this.pw); return; } if (!d) return; e.preventDefault();
      if (this.on.step) { this.on.step(d * (e.shiftKey ? 12 : 1)); return; } const now = this.over ?? this.m.to; const next = this.m.next?.(now, d * (e.shiftKey ? 10 : 1)) ?? now; const x = this.px(next); if (x < 0 || x > this.pw) this.look(next - (this.view[1] - this.view[0]) / 2, next + (this.view[1] - this.view[0]) / 2, false); this.hover(this.px(next), null);
    });
  }
  get zoomed() { return this.view[1] - this.view[0] < (this.m.full[1] - this.m.full[0]) * 0.999; }
  zoom(k, at, glide = true) { const [a, b] = this.goal || this.view; const c = a + (clamp(at, 0, this.pw) / this.pw) * (b - a); const w = clamp((b - a) * k, this.least || 1, this.m.full[1] - this.m.full[0]); const f = (c - a) / (b - a); this._to(c - w * f, w, glide); }
  pan(d) { const [a, b] = this.goal || this.view; this._to(a + (d / this.pw) * (b - a), b - a, false); }
  _to(a, w, glide) { const f = this.m.full; a = clamp(a, f[0], f[1] - w); if (glide && !calm()) this.goal = [a, a + w]; else { this.goal = null; this.view = [a, a + w]; } this.moved = true; this.leave(); this.run(); this.on.view?.([a, a + w]); }

  /** The hair-line, the level under the pointer and what every pane has to say about that moment. */
  hover(p, y) {
    if (!this.m || !this.view || !this.panes[0]?.span) return; const x = this.m.snap ? this.m.snap(this.ux(clamp(p, 0, this.pw))) : this.ux(p); if (x == null) return; const at = this.px(x); if (at < -1 || at > this.pw + 1) return; this.over = x;
    this.hair.hidden = false; this.hair.style.transform = `translateX(${at.toFixed(1)}px)`; const text = this.when(x); this.xTag.hidden = false; if (this.xTag.textContent !== text) this.xTag.textContent = text; const half = this.xTag.offsetWidth / 2; this.xTag.style.transform = `translateX(${(clamp(at, half, this.w - half) - half).toFixed(1)}px)`; this._one(); this._dots(x);
    const pane = y == null ? null : this.panes.find((q) => q.span && !q.own && y >= q.y0 - 2 && y <= q.y1 + 2); this.level.hidden = this.yTag.hidden = !pane; if (pane) { const v = clamp(y, pane.y0, pane.y1); this.level.style.transform = this.yTag.style.transform = `translateY(${v.toFixed(1)}px)`; this.yTag.textContent = pane.fmt(this.value(pane, v), true); }
    this._read(); const said = `${text}: ${(this.panes[0].read?.(x) || []).map(([, n, v]) => `${n} ${v}`).join(', ')}`; if (document.activeElement === this.el) this.el.setAttribute('aria-valuetext', said); this.on.hover?.(x);
  }
  leave() { if (this.over == null) return; this.over = null; this.hair.hidden = this.level.hidden = this.xTag.hidden = this.yTag.hidden = true; for (const d of this.dots) d.hidden = true; this._read(); this.on.hover?.(null); }
  _dots(x) { const p = this.panes[0]; const lines = p.marks.filter((k) => k.k === 'line' && k.id); const near = (this.view[1] - this.view[0]) / 24; this.dots.forEach((d, i) => { const k = lines[i]; if (!k) { d.hidden = true; return; } const j = nearest(k.x, x); const v = k.q[j]; const ok = k.x.length && Math.abs(k.x[j] - x) < near && v === v; d.hidden = !ok; if (ok) { d.className = `ch-dot ink${k.ink}`; d.style.transform = `translate(${this.px(k.x[j]).toFixed(1)}px, ${this._y(p, v + k.off).toFixed(1)}px)`; } }); }
  _heads() { this.heads.replaceChildren(...this.panes.map((p) => (p.head = h('div', { class: 'ch-head' }, p.name ? h('b', null, p.name) : null, p.say = h('span', { class: 'ch-say' }))))); }
  /** The numbers on top of each pane: under the hair-line, or else at the needle, or the newest. */
  _read() {
    if (!this.m) return; const x = this.over ?? (this.on.pick ? this.at : null) ?? this.m.to; for (const p of this.panes) { if (!p.read || !p.say) continue; const list = p.read(x) || []; const have = p.say.children; while (have.length > list.length) p.say.lastChild.remove(); list.forEach(([ink, name, text], i) => { let el = have[i]; if (!el) { el = h('span', null, h('i'), h('em'), h('b', { class: 'num' })); p.say.append(el); } const c = ink == null ? 'none' : `ink${ink}`; if (el.firstChild.className !== c) el.firstChild.className = c; if (el.children[1].textContent !== name) el.children[1].textContent = name; if (el.lastChild.textContent !== text) el.lastChild.textContent = text; }); }
  }

  // ---- paper and ink ----------------------------------------------------------------------------------

  _size() { const w = this.el.clientWidth; if (!w) return; const dpr = Math.min(3, devicePixelRatio || 1); if (w === this.w && dpr === this.dpr) return; this.w = w; this.dpr = dpr; this.canvas.dataset.stale = '1'; this._layout(); if (this.view) { this._advance(1e4); this._draw(); } }
  _layout() {
    if (!this.w || !this.m) return; const main = Math.round(clamp(this.w * this.tall, 220, 400)); let y = 0; this.panes.forEach((p, i) => { const two = !i && p.much > this.w - 20; const s = (i ? p.size : main) + (two ? 18 : 0); p.top = y; p.y0 = y + HEAD + (two ? 18 : 0); p.head?.classList.toggle('two', !!two); p.y1 = y + s - (i < this.panes.length - 1 ? 7 : 3); y += s; if (p.head) p.head.style.transform = `translateY(${p.top}px)`; }); const hh = y + FOOT;
    if (hh !== this.h || this.canvas.dataset.stale) { if (this.h && hh !== this.h && this.view && this.w > 560 && !calm()) this.el.animate([{ height: `${this.h}px` }, { height: `${hh}px` }], { duration: 280, easing: 'cubic-bezier(.3, .85, .2, 1)' }); this.h = hh; delete this.canvas.dataset.stale; this.el.style.height = `${hh}px`; this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(hh * this.dpr); this.canvas.style.height = `${hh}px`; if (this.view && !this.raf) this._draw(); }
  }
  colours() { const c = getComputedStyle(document.documentElement); const v = (k) => c.getPropertyValue(k).trim(); this.ink = { tone: [0, 1, 2, 3].map((i) => v(`--tone${i}`)), line: v('--line'), text: v('--slate-2'), strong: v('--ink'), paper: v('--dial-paper'), fill: v('--plot-fill'), shade: v('--shade'), accent: v('--cobalt'), on: v('--on-cobalt') }; this.font = v('--font'); }

  /** The visible part of a line, as a path. */
  _trace(p, l) {
    const [a, b] = this.view; const n = l.x.length; const gap = l.gap || Infinity; const path = new Path2D(); let open = false; let first = null; let end = null; const { q, off, x } = l; const S = (p.y1 - p.y0) / (p.span[1] - p.span[0]); const Y = p.y1 + p.span[0] * S; const X = this.pw / (b - a); let prev = 0;
    for (let i = Math.max(0, place(x, a) - 1); i < n; i++) {
      const v = l.tail && i === n - 1 ? l.tail.at : q[i]; if (v !== v) { open = false; continue; } const cx = (x[i] - a) * X; const y = Y - (v + off) * S; if (!open || x[i] - x[i - 1] > gap) { path.moveTo(cx, y); open = true; } else { if (l.step) path.lineTo(cx, prev); path.lineTo(cx, y); } prev = y; first ??= cx; end = [cx, y]; if (x[i] > b) break;
    }
    return { path, first, end };
  }
  /** Three centuries of months are seven to a pixel. A line like that is laid down column by column,
      each from the lowest to the highest point in it: it looks the same as a stroke and costs a tenth. */
  _pack(p, l, halo = 0) {
    const { g, dpr } = this; const [a, b] = this.view; const n = l.x.length; const gap = l.gap || Infinity; const { q, off, x } = l; const S = (p.y1 - p.y0) / (p.span[1] - p.span[0]); const Y = p.y1 + p.span[0] * S; const X = (this.pw / (b - a)) * dpr; const w = (l.w || 1.6) / 2 + halo; const u = 1 / dpr; let col = NaN; let lo = 0; let hi = 0; let last = 0; let end = null; const put = () => { if (col === col) g.fillRect(col * u - halo, lo - w, u + 2 * halo, hi - lo + 2 * w); };
    for (let i = Math.max(0, place(x, a) - 1); i < n; i++) {
      const v = l.tail && i === n - 1 ? l.tail.at : q[i]; if (v !== v) { put(); col = NaN; continue; } const cx = (x[i] - a) * X; const y = Y - (v + off) * S; const c = Math.floor(cx);
      if (col !== col || x[i] - x[i - 1] > gap) { put(); col = c; lo = hi = y; } else if (c === col) { if (y < lo) lo = y; else if (y > hi) hi = y; } else {
        const k = c - col; const d = l.step ? 0 : (y - last) / k; let m = last + d / 2; if (m < lo) lo = m; else if (m > hi) hi = m; put(); for (let j = 1; j < k; j++) { const e = m + d; col++; lo = Math.min(m, e); hi = Math.max(m, e); put(); m = e; } col = c; lo = Math.min(m, y); hi = Math.max(m, y);
      }
      last = y; end = [cx * u, y]; if (x[i] > b) break;
    }
    put(); return end;
  }
  _isDense(l) { const [a, b] = this.view; const { x } = l; const n = x.length; return n > 2 && !l.fill && !l.dash && (Math.min(b, x[n - 1]) - Math.max(a, x[0])) / Math.max(1e-9, (x[n - 1] - x[0]) / n) > this.pw * 1.3; }
  _bars(p, k) {
    const { g, ink } = this; const [a, b] = this.view; const X = this.pw / (b - a); const n = k.x.length; const w = k.wide * X; let top = 1; if (k.own) { top = 0; for (let i = place(k.x, a); i < n && k.x[i] <= b + k.wide; i++) if (k.y[i] > top) top = k.y[i]; k.top = top; if (!top) return; }
    const y0 = k.own ? p.y1 : this._y(p, 0); const at = (v) => (k.own ? p.y1 - (v / top) * (p.y1 - p.y0) * 0.97 : this._y(p, v)); const thin = w > 4 ? 1 : w > 2.2 ? 0.6 : 0; const heaps = [[], [], [], []]; const rect = (x, wd, y, c) => heaps[c].push(x, Math.min(y, y0), wd, Math.max(0.75, Math.abs(y - y0))); g.globalAlpha = k.alpha ?? 0.72;
    if (w >= 1.4) for (let i = place(k.x, a); i < n && k.x[i] <= b + k.wide; i++) { const v = k.y[i]; if (v !== v || !v) continue; rect((k.x[i] - a) * X - w + thin / 2, Math.max(1, w - thin), at(v), k.ink(i)); } else { let col = NaN; let best = 0; let c = 0; const put = () => { if (col === col && best) rect(col, 1, at(best), c); }; for (let i = place(k.x, a); i < n && k.x[i] <= b; i++) { const v = k.y[i]; if (v !== v) continue; const q = Math.floor((k.x[i] - a) * X); if (q !== col) { put(); col = q; best = 0; } if (Math.abs(v) >= Math.abs(best)) { best = v; c = k.ink(i); } } put(); } heaps.forEach((h2, c) => { if (!h2.length) return; g.fillStyle = ink.tone[c]; for (let i = 0; i < h2.length; i += 4) g.fillRect(h2[i], h2[i + 1], h2[i + 2], h2[i + 3]); }); g.globalAlpha = 1;
  }
  _candles(p, k) {
    const { g, ink } = this; const [a, b] = this.view; const X = this.pw / (b - a); const n = k.x.length; const w = k.wide * X; const i0 = place(k.x, a);
    if (w < 3) { const f = new Path2D(); let col = NaN; let lo = 0; let hi = 0; const put = () => { if (col === col) f.rect(col, hi, 1, Math.max(1, lo - hi)); }; for (let i = i0; i < n && k.x[i] <= b + k.wide; i++) { const q = Math.floor((k.x[i] - a) * X); const y1 = this._y(p, k.l[i]); const y2 = this._y(p, k.h[i]); if (q !== col) { put(); col = q; lo = y1; hi = y2; } else { lo = Math.max(lo, y1); hi = Math.min(hi, y2); } } put(); g.globalAlpha = 0.5; g.fillStyle = ink.tone[2]; g.fill(f); g.globalAlpha = 1; return; }
    const body = Math.max(1.5, Math.min(13, w * 0.68)); for (let i = i0; i < n && k.x[i] <= b + k.wide; i++) {
      const c = i === n - 1 && k.tail ? k.tail.at : k.c[i]; const o = k.o[i]; const x = (k.x[i] - k.wide / 2 - a) * X; if (x < -body || x > this.pw + body) continue; const up = c >= o; const y1 = this._y(p, Math.max(o, c)); const y2 = this._y(p, Math.min(o, c)); const tone = up ? ink.tone[0] : ink.tone[1]; g.fillStyle = tone; const wick = Math.max(1, Math.min(1.5, body / 5));
      g.fillRect(x - wick / 2, this._y(p, Math.max(k.h[i], c)), wick, this._y(p, Math.min(k.l[i], c)) - this._y(p, Math.max(k.h[i], c))); const hgt = Math.max(1, y2 - y1); g.fillRect(x - body / 2, y1, body, hgt); if (!up && body >= 4 && hgt > 3) { g.fillStyle = ink.paper; g.fillRect(x - body / 2 + 1, y1 + 1, body - 2, hgt - 2); }
    }
  }
  _band(p, k) { const { g, ink } = this; const [a, b] = this.view; const X = this.pw / (b - a); const n = k.x.length; const up = []; const down = []; for (let i = Math.max(0, place(k.x, a) - 1); i < n; i++) { if (k.lo[i] === k.lo[i]) { const x = (k.x[i] - a) * X; up.push([x, this._y(p, k.hi[i])]); down.push([x, this._y(p, k.lo[i])]); } if (k.x[i] > b) break; } if (up.length < 2) return; const f = new Path2D(); up.forEach(([x, y], i) => (i ? f.lineTo(x, y) : f.moveTo(x, y))); const edge = new Path2D(f); down.forEach(([x, y], i) => (i ? edge.lineTo(x, y) : edge.moveTo(x, y))); for (const [x, y] of down.reverse()) f.lineTo(x, y); g.fillStyle = ink.fill; g.fill(f); g.strokeStyle = ink.tone[3]; g.globalAlpha = 0.6; g.lineWidth = 1; g.stroke(edge); g.globalAlpha = 1; }

  _draw() {
    if (!this.w || !this.view || this.gone || !this.h) return; if (!this.ink) this.colours(); const { g, w, h: hh, dpr, ink, m, panes, pw } = this; const [a, b] = this.view; const X = pw / (b - a); const thin = 1 / dpr; const snap = (v) => Math.round(v * dpr) / dpr; const foot = hh - FOOT;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh); g.font = `600 11px ${this.font}`; g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = ink.shade; g.globalAlpha = clamp((X * 12) / 7, 0.4, 1); for (const [s, e] of m.shades) if (e > a && s < b) { const x = Math.max(0, (s - a) * X); g.fillRect(x, 0, Math.max(1, Math.min(pw, (e - a) * X) - x), foot); } g.globalAlpha = 1;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; let edge = -99; for (const [x, text] of this.xs(a, b, pw)) { const p = (x - a) * X; if (p < 0 || p > pw) continue; g.fillStyle = ink.line; g.fillRect(snap(p), HEAD - 4, thin, foot - HEAD + 4); const tw = g.measureText(text).width; const c = clamp(p, tw / 2 + 1, pw - tw / 2); if (c - tw / 2 < edge + 12) continue; edge = c + tw / 2; g.fillStyle = ink.text; g.fillText(text, c, hh - 9); }
    const mark = panes[0].marks.find((k) => k.tail); const free = mark && panes[0].span ? this._y(panes[0], mark.tail.at + (mark.off || 0)) : -99; // no label under the tag with the newest price
    panes.forEach((p, n) => {
      if (n) { g.fillStyle = ink.line; g.fillRect(0, snap(p.top), w, thin); } if (!p.span) return; const val = (q) => (p.log ? Math.exp(q) : q); g.textAlign = 'left'; g.textBaseline = 'middle';
      if (!p.own) for (const v of p.guides || ticks(val(p.span[0]), val(p.span[1]), n ? 2 : Math.max(3, Math.floor((p.y1 - p.y0) / 58)), p.log)) { const y = snap(this._y(p, p.log ? Math.log(v) : v)); if (y < p.y0 - 3 || y > p.y1 + 1) continue; g.fillStyle = v === 0 && n ? ink.text : ink.line; g.fillRect(0, y, pw, thin); g.fillStyle = ink.text; if ((y < p.y1 - 2 || !n) && (n || Math.abs(y - free) > 15)) g.fillText(p.fmt(v, true), pw + 8, clamp(y, p.top + 8, p.y1 - 3)); }
      g.save(); g.beginPath(); g.rect(0, p.y0 - 5, (pw + 1) * this.pull, p.y1 - p.y0 + 7); g.clip();
      for (const k of p.marks) if (k.k === 'band') this._band(p, k); for (const k of p.marks) if (k.k === 'bars') this._bars(p, k); for (const k of p.marks) if (k.k === 'candles') this._candles(p, k); const lines = p.marks.filter((k) => k.k === 'line');
      for (let i = lines.length - 1; i >= 0; i--) { const l = lines[i]; if (this._isDense(l)) { if (l.over) { g.fillStyle = ink.paper; this._pack(p, l, 1); } g.fillStyle = ink.tone[l.ink]; l.end = this._pack(p, l); continue; } const { path, first, end } = this._trace(p, l); l.end = end; if (!end) continue; if (l.fill) { const f = new Path2D(path); f.lineTo(end[0], p.y1 + 3); f.lineTo(first, p.y1 + 3); g.fillStyle = ink.fill; g.fill(f); } if (l.over) { g.strokeStyle = ink.paper; g.lineWidth = (l.w || 1.6) + 2; g.stroke(path); } g.strokeStyle = ink.tone[l.ink]; g.lineWidth = l.w || 1.6; if (l.dash) g.setLineDash(l.dash); g.stroke(path); g.setLineDash([]); }
      g.restore(); for (const k of p.marks) if (k.own && k.top && k.unit) { const x = Math.max(4, (k.x[0] - k.wide - a) * X + 3); if (x < pw - 60 && (k.x[k.x.length - 1] - a) * X > 40) { g.fillStyle = ink.text; g.strokeStyle = ink.paper; g.lineWidth = 3.5; g.strokeText(k.unit, x, p.y0 + 5); g.fillText(k.unit, x, p.y0 + 5); } }
    });
    const p0 = panes[0]; const low = p0.y1 + 3; for (const pin of m.pins) { const x = (pin.x - a) * X; if (x < 0 || x > pw * this.pull) continue; g.fillStyle = pin.hit ? ink.tone[2] : ink.strong; if (pin.hit) { g.fillRect(x - 1, low - 9, 2, 9); continue; } const s = 4; g.beginPath(); g.moveTo(x - s, low); g.lineTo(x + s, low); g.lineTo(x, low - s * 1.8); g.fill(); }
    if (m.base && p0.span && m.base.x >= a && m.base.x <= b) { const x = (m.base.x - a) * X; const y = this._y(p0, p0.log ? Math.log(m.base.v) : m.base.v); g.setLineDash([2, 4]); g.strokeStyle = ink.text; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(pw, y); g.stroke(); g.setLineDash([]); g.fillStyle = ink.paper; g.strokeStyle = ink.strong; g.lineWidth = 1.75; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.stroke(); }
    if (p0.names && w > 460 && this.pull === 1) { // names stand at the ends of the lines, in the order of the lines, and make room for each other
      g.font = `650 12px ${this.font}`; g.textAlign = 'right'; g.textBaseline = 'middle'; const put = p0.marks.filter((l) => l.k === 'line' && l.id && l.end).map((l) => ({ l, y: clamp(l.end[1] - 12, p0.y0 + 8, p0.y1 - 12) })).sort((q, r) => q.y - r.y); for (let i = 1; i < put.length; i++) put[i].y = Math.max(put[i].y, put[i - 1].y + 16); for (let i = put.length - 1, top = p0.y1 - 10; i >= 0; i--) { put[i].y = Math.min(put[i].y, top); top = put[i].y - 16; }
      for (const { l, y } of put) { const x = Math.min(l.end[0], pw) - 5; g.lineWidth = 4; g.strokeStyle = ink.paper; g.strokeText(l.name, x, y); g.fillStyle = ink.strong; g.fillText(l.name, x, y); const tw = g.measureText(l.name).width; g.fillStyle = ink.tone[l.ink]; g.beginPath(); g.arc(x - 8 - tw, y, 3.5, 0, 7); g.fill(); }
    }
    const tail = mark; this.pen.hidden = this.last.hidden = !tail || !p0.span; if (tail && p0.span) { const y = this._y(p0, tail.tail.at + (tail.off || 0)); const x = Math.min(pw, (tail.x[tail.x.length - 1] - (tail.k === 'candles' ? tail.wide / 2 : 0) - a) * X); const seen = x >= 0 && x <= pw + 1; this.pen.hidden = !seen || tail.k === 'candles' || this.pull < 1; this.pen.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; this.last.style.transform = `translateY(${clamp(y, p0.y0, p0.y1).toFixed(1)}px)`; const text = p0.fmt(tail.tail.at, true); if (this.last.textContent !== text) this.last.textContent = text; }
    this._point(); this._lit(); this.on.drawn?.(this.view);
  }
}

/** The whole length of a line in a narrow strip, with a window on the part that is being looked at. */
export class Strip {
  constructor({ label, on, least = 1 }) {
    this.on = on; this.least = least; this.canvas = h('canvas', { 'aria-hidden': 'true' }); this.win = h('i', { class: 'st-win' }, h('i', { class: 'st-l' }), h('i', { class: 'st-r' })); this.el = h('div', { class: 'strip', role: 'group', 'aria-label': label }, this.canvas, this.win); this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(this.el); this.onInk = () => this.draw(true); addEventListener('inkchange', this.onInk); this._hands();
  }
  dispose() { this.ro.disconnect(); removeEventListener('inkchange', this.onInk); }
  set({ x, y, log, full, gap }) { Object.assign(this, { x, y, log, full, gap }); this.draw(true); }
  draw(force) { const w = this.el.clientWidth; if (!w || !this.x) return; if (w !== this.w || force) { this.w = w; spark(this.canvas, this.y, { x: this.x, log: this.log, gap: this.gap, tone: '--tone0', width: 1.1, span: this.full, fill: true }); } this.see(this.view || this.full); }
  see([a, b]) { this.view = [a, b]; if (!this.w || !this.full) return; const [s, e] = this.full; const k = this.w / (e - s); const l = clamp((a - s) * k, 0, this.w); const r = clamp((b - s) * k, l + 6, this.w); this.win.style.transform = `translateX(${l.toFixed(1)}px)`; this.win.style.width = `${(r - l).toFixed(1)}px`; this.el.classList.toggle('whole', r - l > this.w - 2); }
  _hands() {
    let how = null; let x0 = 0; let v0 = null; const ux = (e) => { const r = this.el.getBoundingClientRect(); return this.full[0] + clamp((e.clientX - r.left) / r.width, 0, 1) * (this.full[1] - this.full[0]); };
    this.el.addEventListener('pointerdown', (e) => { if (e.button || !this.full) return; const c = e.target.className; x0 = ux(e); v0 = this.view.slice(); how = c === 'st-l' ? 'l' : c === 'st-r' ? 'r' : e.target === this.win ? 'm' : 'new'; if (how === 'new') { const w = v0[1] - v0[0]; if (w >= (this.full[1] - this.full[0]) * 0.98) how = 'draw'; else { v0 = [x0 - w / 2, x0 + w / 2]; how = 'm'; this._go(v0); } } this.el.setPointerCapture(e.pointerId); e.preventDefault(); });
    this.el.addEventListener('pointermove', (e) => { if (!how) return; const u = ux(e); const d = u - x0; if (how === 'l') this._go([Math.min(v0[0] + d, v0[1] - this.least), v0[1]]); else if (how === 'r') this._go([v0[0], Math.max(v0[1] + d, v0[0] + this.least)]); else if (how === 'draw') { if (Math.abs(d) > this.least) this._go([Math.min(x0, u), Math.max(x0, u)]); } else this._go([v0[0] + d, v0[1] + d], true); }); const up = () => { how = null; }; this.el.addEventListener('pointerup', up); this.el.addEventListener('pointercancel', up);
  }
  _go([a, b], whole) { const [s, e] = this.full; if (whole) { const w = b - a; a = clamp(a, s, e - w); b = a + w; } else { a = clamp(a, s, e); b = clamp(b, s, e); } this.see([a, b]); this.on([a, b]); }
}

/** A small line with nothing around it. */
export function spark(canvas, y, { tone = '--cobalt', width = 1.5, base = null, log = false, x: xs = null, gap = Infinity, span = null, fill = false } = {}) {
  const w = canvas.clientWidth; const hh = canvas.clientHeight; if (!w || !y?.length) return; const dpr = Math.min(3, devicePixelRatio || 1); canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); let lo = Infinity; let hi = -Infinity; const f = log ? Math.log : (v) => v; for (const v of y) if (v === v && (!log || v > 0)) { lo = Math.min(lo, f(v)); hi = Math.max(hi, f(v)); } if (base != null) { lo = Math.min(lo, base); hi = Math.max(hi, base); } if (hi === lo) hi = lo + 1;
  const css = getComputedStyle(document.documentElement); const Y = (v) => 2 + (1 - (f(v) - lo) / (hi - lo)) * (hh - 4); if (base != null) { g.fillStyle = css.getPropertyValue('--line').trim(); g.fillRect(0, Math.round(Y(base) * dpr) / dpr, w, 1 / dpr); }
  const n = y.length; const s = span || (xs ? [xs[0], xs[n - 1]] : null); g.strokeStyle = css.getPropertyValue(tone).trim(); g.lineWidth = width; g.lineJoin = 'round'; const line = new Path2D(); const area = new Path2D(); let open = false; let x = 0; const shut = () => { if (open) area.lineTo(x, hh); }; for (let i = 0; i < n; i++) { const v = y[i]; if (v !== v || (log && v <= 0)) { shut(); open = false; continue; } if (xs && i && xs[i] - xs[i - 1] > gap) { shut(); open = false; } x = 1 + (xs ? (xs[i] - s[0]) / (s[1] - s[0]) : i / Math.max(1, n - 1)) * (w - 2); if (open) { line.lineTo(x, Y(v)); area.lineTo(x, Y(v)); } else { line.moveTo(x, Y(v)); area.moveTo(x, hh); area.lineTo(x, Y(v)); open = true; } } shut(); if (fill) { g.fillStyle = css.getPropertyValue('--plot-fill').trim(); g.fill(area); } g.stroke(line);
}
