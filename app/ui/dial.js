// The world as a tuning scale. The needle stands still, the sheet moves behind it.
//
// Land is engraved: one horizontal line every few pixels, thin by day and heavy by
// night, so the terminator is drawn with nothing but line weight. Everything is on one
// canvas that is only repainted while something moves; the needle and the frame are
// ordinary elements on top.
import { h, calm } from './dom.js';
import { clamp } from '../core/util.js';
import { RAD, mercator, latitude, wrap, sun } from '../core/globe.js';

const TOP = 137; const BOTTOM = -74; const STEP = 0.25; // how data/land.bin was cut
const TAU_COAST = 0.32; // seconds: how fast a flick dies down

let sheet = null; // [{ y, sin, cos, xs: Float32Array }]
const loadLand = () => (sheet ||= fetch(new URL('../../data/land.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error('land'); return r.arrayBuffer(); }).then((buf) => {
  const b = new Uint8Array(buf); let i = 0; const next = () => { let v = 0; let s = 0; let c; do { c = b[i++]; v |= (c & 127) << s; s += 7; } while (c & 128); return v; };
  const rows = [];
  for (let y = TOP - STEP / 2; i < b.length; y -= STEP) {
    const xs = new Float32Array(next() * 2); let x = 0;
    for (let k = 0; k < xs.length; k++) { x += next(); xs[k] = x / 100 - 180; }
    const lat = latitude(y) * RAD; rows.push({ y, sin: Math.sin(lat), cos: Math.cos(lat), xs });
  }
  return rows;
}).catch((e) => { sheet = null; throw e; }));

// Names printed on the scale, west to east, each with its zone.
const CITIES = [['Honolulu', '檀香山', -157.9, 'Pacific/Honolulu'], ['Anchorage', '安克雷奇', -149.9, 'America/Anchorage'], ['Los Angeles', '洛杉矶', -118.2, 'America/Los_Angeles'], ['Denver', '丹佛', -105, 'America/Denver'], ['Mexico City', '墨西哥城', -99.1, 'America/Mexico_City'], ['Chicago', '芝加哥', -87.6, 'America/Chicago'], ['New York', '纽约', -74, 'America/New_York'], ['Buenos Aires', '布宜诺斯艾利斯', -58.4, 'America/Argentina/Buenos_Aires'], ['Rio', '里约', -43.2, 'America/Sao_Paulo'], ['Azores', '亚速尔', -25.7, 'Atlantic/Azores'], ['Dakar', '达喀尔', -17.4, 'Africa/Dakar'], ['London', '伦敦', -0.1, 'Europe/London'], ['Berlin', '柏林', 13.4, 'Europe/Berlin'], ['Helsinki', '赫尔辛基', 24.9, 'Europe/Helsinki'], ['Moscow', '莫斯科', 37.6, 'Europe/Moscow'], ['Dubai', '迪拜', 55.3, 'Asia/Dubai'], ['Karachi', '卡拉奇', 67, 'Asia/Karachi'], ['Delhi', '德里', 77.2, 'Asia/Kolkata'], ['Dhaka', '达卡', 90.4, 'Asia/Dhaka'], ['Bangkok', '曼谷', 100.5, 'Asia/Bangkok'], ['Beijing', '北京', 116.4, 'Asia/Shanghai'], ['Tokyo', '东京', 139.7, 'Asia/Tokyo'], ['Sydney', '悉尼', 151.2, 'Australia/Sydney'], ['Nouméa', '努美阿', 166.5, 'Pacific/Noumea'], ['Auckland', '奥克兰', 174.8, 'Pacific/Auckland']];

export class Dial {
  /** on: { settle(i, by), pass(i), tap(i), drag(on), hush(x) } — i is a place, or -1 for open sea. */
  constructor({ label, on = {}, name, time, zh = false }) {
    this.on = on; this.name = name; this.time = time; this.zh = zh;
    this.canvas = h('canvas', { class: 'dial-sheet', 'aria-hidden': 'true' });
    this.el = h('div', { class: 'dial', tabindex: '0', role: 'group', 'aria-label': label }, this.canvas, h('i', { class: 'dial-needle', 'aria-hidden': 'true' }), h('i', { class: 'dial-lens', 'aria-hidden': 'true' }), this.tip = h('span', { class: 'dial-tip', hidden: true, 'aria-hidden': 'true' }));
    this.g = this.canvas.getContext('2d', { alpha: true });
    this.el.dial = this; // for the tests
    this.cam = { x: 10, y: 45, s: 0 }; this.v = { x: 0, y: 0 };
    this.n = 0; this.px = new Float32Array(0); this.py = new Float32Array(0); this.counts = null; this.at = -1; this.near = -1;
    this.anim = null; this.held = new Map(); this.night = true; this.scale = true; this.pulses = [];
    this._frame = this._frame.bind(this);
    this._hands();
    new ResizeObserver(() => this._size()).observe(this.el);
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; if (this.seen) this.paint(); }).observe(this.el);
    this.lamp = new MutationObserver(() => { this.ink = null; if (this.seen) this.paint(); }); this.lamp.observe(document.documentElement, { attributes: true, attributeFilter: ['data-lamp'] });
    this.clock = setInterval(() => { if (this.seen && this.el.isConnected) this.paint(); }, 30000);
    loadLand().then((rows) => { this.rows = rows; this.paint(); }).catch(() => { /* the dots alone still work */ });
  }
  dispose() { clearInterval(this.clock); this.lamp.disconnect(); }

  // ---- what it shows ------------------------------------------------------------------

  places(lat, lon) { this.n = lat.length; this.px = Float32Array.from(lon); this.py = Float32Array.from(lat, mercator); this.near = -1; this.paint(); }
  /** How many stations each place has under the current filter. */
  show(counts) { this.counts = counts; this.order = Array.from({ length: this.n }, (_, i) => i).filter((i) => counts[i] > 0).sort((a, b) => counts[b] - counts[a]); this.paint(); }
  colours() {
    const c = getComputedStyle(document.documentElement); const v = (k) => c.getPropertyValue(k).trim();
    this.ink = { line: v('--dial-line'), night: v('--dial-night'), dot: v('--cobalt'), paper: v('--dial-paper'), text: v('--ink'), dim: v('--slate-2'), glow: v('--glow') };
    this.font = v('--font');
  }

  // ---- camera ------------------------------------------------------------------------------

  _size() {
    const r = this.el.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(3, devicePixelRatio || 1); this.w = r.width; this.h = r.height; this.band = this.scale ? 40 : 0; this.mapH = this.h - this.band;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr); this.dpr = dpr;
    this.min = Math.max(this.mapH / (TOP - BOTTOM - 28), this.w / 360); this.max = Math.max(46, this.min * 14);
    this.cam.s = clamp(this.cam.s || this.min, this.min, this.max); this._keep(this.cam);
    this.paint(true);
  }
  _keep(c) { const half = this.mapH / 2 / c.s; c.y = clamp(c.y, BOTTOM + 14 + half, Math.max(BOTTOM + 14 + half, TOP - 6 - half)); return c; }
  /** Screen → world and back. The needle is in the middle of the sheet. */
  _at(sx, sy) { return { x: this.cam.x + (sx - this.w / 2) / this.cam.s, y: this.cam.y - (sy - this.mapH / 2) / this.cam.s }; }
  _sx(x) { return this.w / 2 + wrap(x - this.cam.x) * this.cam.s; }
  _sy(y) { return this.mapH / 2 - (y - this.cam.y) * this.cam.s; }

  /** The nearest place that has something, within `reach` pixels. */
  find(x, y, reach = 60, s = this.cam.s) {
    let best = -1; let d2 = (reach / s) ** 2; const c = this.counts; if (!c) return -1;
    for (let i = 0; i < this.n; i++) { if (!c[i]) continue; const dy = this.py[i] - y; if (dy > reach / s || -dy > reach / s) continue; const dx = wrap(this.px[i] - x); const q = dx * dx + dy * dy; if (q < d2) { d2 = q; best = i; } }
    return best;
  }
  /** Under a finger: the busiest place close by, so a cluster gives you its capital. */
  pick(sx, sy, reach = 13) {
    const p = this._at(sx, sy); let best = -1; let score = 0; const c = this.counts; if (!c) return -1; const R = reach / this.cam.s;
    for (let i = 0; i < this.n; i++) { if (!c[i]) continue; const dy = Math.abs(this.py[i] - p.y); if (dy > R) continue; const d = Math.hypot(wrap(this.px[i] - p.x), dy) / R; if (d >= 1) continue; const q = (1.15 - d) * (1 + Math.log2(1 + c[i]) * 0.5); if (q > score) { score = q; best = i; } }
    return best;
  }

  /** Glide somewhere. The scale only changes if another one is asked for (a country, the zoom
      keys): moving across the sheet never makes the picture smaller, not even on the way. */
  fly(to, { ms, then } = {}) {
    this.v.x = this.v.y = 0; const from = { ...this.cam }; const s1 = clamp(to.s || from.s, this.min || 1, this.max || 60);
    const dx = wrap(to.x - from.x); const end = this._keep({ x: from.x + dx, y: to.y, s: s1 }); const dy = end.y - from.y;
    if (calm() || !this.w || !this.seen) { this.cam = end; this.anim = null; this.paint(); then?.(); return; }
    const far = Math.hypot(dx, dy) * Math.min(from.s, s1);
    this.anim = { from, dx, dy, s1, t: 0, ms: ms || clamp(320 + far * 0.4, 380, 1150), then }; this._go();
  }
  tune(i, { s, by = 'pick' } = {}) { if (i < 0) return; this.fly({ x: this.px[i], y: this.py[i], s: s || this.cam.s }, { then: () => this._settle(i, by) }); }
  /** Frame a set of places, e.g. a country, by where its stations are: a far island doesn't
      stretch the view. `top` is the busiest place, `mid` a busy one close to the middle. */
  frame(ids, { most = 14 } = {}) {
    if (!this.w) this._size(); // a page opened in the background hasn't been measured yet
    if (!ids.length || !this.w) return null;
    const n = (i) => this.counts?.[i] || 1; const top = ids.reduce((a, b) => (n(b) > n(a) ? b : a)); const x0 = this.px[top];
    const spread = (v) => { const l = ids.map((i) => [v(i), n(i)]).sort((a, b) => a[0] - b[0]); const sum = l.reduce((a, x) => a + x[1], 0); return [0.04, 0.5, 0.96].map((q) => { let k = 0; return l.find((x) => (k += x[1]) >= sum * q)[0]; }); };
    const dx = (i) => wrap(this.px[i] - x0); const [l, mx, r] = spread(dx); const [b, my, t] = spread((i) => this.py[i]);
    const s = clamp(Math.min((this.w * 0.78) / Math.max(1.5, r - l), (this.mapH * 0.74) / Math.max(1.5, t - b)), this.min, Math.min(this.max, most));
    const off = (i) => Math.hypot(dx(i) - mx, this.py[i] - my) / Math.max(3, r - l, t - b) - Math.log2(1 + n(i)) * 0.03;
    return { x: x0 + mx, y: my, s, top, mid: ids.reduce((a, c) => (off(c) < off(a) ? c : a)) };
  }
  zoom(k, sx = this.w / 2, sy = this.mapH / 2, quick = false) {
    const p = this._at(sx, sy); const s = clamp(this.cam.s * k, this.min, this.max);
    const to = { s, x: p.x - (sx - this.w / 2) / s, y: p.y + (sy - this.mapH / 2) / s };
    if (quick) { this.anim = null; this.cam = this._keep(to); this._go(); } else this.fly(to, { ms: 260, then: () => this._settle(this.find(this.cam.x, this.cam.y, 14), 'zoom') });
  }
  /** The next place in a direction: the scan buttons and the arrow keys. */
  next(dx, dy) {
    let best = -1; let score = Infinity; const c = this.counts; if (!c) return -1; const { x, y } = this.at >= 0 ? { x: this.px[this.at], y: this.py[this.at] } : this.cam;
    for (let i = 0; i < this.n; i++) { if (!c[i] || i === this.at) continue; const ax = wrap(this.px[i] - x); const ay = this.py[i] - y; const on = ax * dx + ay * dy; if (on <= 0.02) continue; const off = Math.abs(ax * dy) + Math.abs(ay * dx); const q = on + off * 2.6 - Math.log2(1 + c[i]) * 0.12; if (q < score) { score = q; best = i; } }
    return best;
  }

  _settle(i, by) { this.at = i; this._mark(i); this.on.settle?.(i, by); }
  _mark(i) { if (i === this.near) return; this.near = i; this.el.classList.toggle('locked', i >= 0); this.on.pass?.(i); }

  // ---- hands ---------------------------------------------------------------------------------

  _hands() {
    const el = this.el; const at = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let moved = 0; let last = null; let spread = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      el.setPointerCapture(e.pointerId); this.held.set(e.pointerId, at(e)); this.anim = null; this.v.x = this.v.y = 0; moved = 0; last = performance.now(); this.tip.hidden = true;
      if (this.held.size === 2) { const [a, b] = [...this.held.values()]; spread = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    });
    el.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (!this.held.has(e.pointerId)) { if (e.pointerType === 'mouse') this._hover(p); return; }
      const q = this.held.get(e.pointerId); const dx = p[0] - q[0]; const dy = p[1] - q[1]; this.held.set(e.pointerId, p);
      if (this.held.size === 2) { const [a, b] = [...this.held.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); this.zoom(d / (spread || d), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, true); spread = d; this.cam.x -= dx / 2 / this.cam.s; this.cam.y += dy / 2 / this.cam.s; moved = 99; this._keep(this.cam); return; }
      moved += Math.abs(dx) + Math.abs(dy); if (moved < 5) return;
      if (!this.dragging) { this.dragging = true; el.classList.add('turning'); this.on.drag?.(true); }
      const now = performance.now(); const dt = Math.max(1, now - last) / 1000; last = now;
      this.cam.x -= dx / this.cam.s; this.cam.y += dy / this.cam.s; this._keep(this.cam);
      const k = 1 - Math.exp(-dt / 0.05); this.v.x += (-dx / this.cam.s / dt - this.v.x) * k; this.v.y += (dy / this.cam.s / dt - this.v.y) * k;
      this._go();
    });
    const up = (e) => {
      if (!this.held.delete(e.pointerId)) return;
      if (this.held.size) return;
      if (!this.dragging && moved < 5 && e.type === 'pointerup') { const i = this.pick(...at(e), e.pointerType === 'mouse' ? 13 : 22); if (i >= 0) { this.on.tap?.(i); } else { const p = this._at(...at(e)); this.fly({ x: p.x, y: p.y }, { then: () => this._settle(this.find(this.cam.x, this.cam.y, 46), 'drag') }); } return; }
      if (performance.now() - last > 90) this.v.x = this.v.y = 0;
      this._coast();
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', () => { this.tip.hidden = true; });
    el.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) this.zoom(2, ...at(e)); });
    // A plain wheel belongs to the page. Sideways it turns the sheet; with Ctrl, ⌘ or a pinch it zooms.
    let rest = 0;
    el.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -60, 60) * 0.011), ...at(e), true); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2) { e.preventDefault(); this.anim = null; this.cam.x += e.deltaX / this.cam.s; this._go(); if (!this.dragging) { this.dragging = true; this.on.drag?.(true); } } else return;
      clearTimeout(rest); rest = setTimeout(() => { this.v.x = this.v.y = 0; this._coast(); }, 170);
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      if (e.target !== el || e.altKey || e.ctrlKey || e.metaKey) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (d) { e.preventDefault(); this.tune(this.next(...d), { by: 'key' }); } else if (e.key === '+' || e.key === '=') this.zoom(1.7); else if (e.key === '-') this.zoom(1 / 1.7); else if ((e.key === 'Enter' || e.key === ' ') && this.at >= 0) { e.preventDefault(); e.stopPropagation(); this.on.tap?.(this.at, 'key'); } else return;
      e.stopPropagation();
    });
  }
  _hover(p) {
    const i = this.pick(...p); this.el.style.cursor = i >= 0 ? 'pointer' : '';
    this.tip.hidden = i < 0; if (i < 0) return;
    if (this.tip.of !== i) { this.tip.of = i; this.tip.textContent = this.name(i, this.counts[i]); }
    const x = this._sx(this.px[i]); const y = this._sy(this.py[i]); this.tip.style.transform = `translate(${Math.round(clamp(x, 60, this.w - 60))}px, ${Math.round(Math.max(30, y))}px) translate(-50%, calc(-100% - 10px))`;
  }
  /** Let go: roll on, and come to rest on a station if there is one. */
  _coast() {
    if (this.dragging) { this.dragging = false; this.el.classList.remove('turning'); }
    const rx = this.cam.x + this.v.x * TAU_COAST; const ry = this._keep({ ...this.cam, y: this.cam.y + this.v.y * TAU_COAST }).y;
    const i = this.find(rx, ry, 74);
    const x = i >= 0 ? this.cam.x + wrap(this.px[i] - rx) + (rx - this.cam.x) : rx; const y = i >= 0 ? this.py[i] : ry;
    const done = () => { this.on.drag?.(false); this._settle(i, 'drag'); };
    if (calm()) { this.cam.x = x; this.cam.y = y; this._keep(this.cam); this.paint(); done(); return; }
    // A damped spring that starts with the speed of the hand.
    const end = this._keep({ x, y, s: this.cam.s }); this.anim = { spring: true, to: end, then: done }; this._go();
  }

  // ---- painting ----------------------------------------------------------------------------------

  paint() { if (!this.raf) this.raf = requestAnimationFrame(this._frame); }
  _go() { this.last = this.last || performance.now(); this.paint(); }

  _frame(now) {
    this.raf = 0; const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; const a = this.anim;
    if (a?.spring) {
      const w = 7.5; const c = this.cam; let rest = true;
      for (const k of ['x', 'y']) { const d = c[k] - a.to[k]; const e = Math.exp(-w * dt); const b = this.v[k] + w * d; c[k] = a.to[k] + (d + b * dt) * e; this.v[k] = (this.v[k] - w * b * dt) * e; if (Math.abs(c[k] - a.to[k]) * c.s > 0.25 || Math.abs(this.v[k]) * c.s > 4) rest = false; }
      if (rest) { c.x = a.to.x; c.y = a.to.y; this.v.x = this.v.y = 0; this.anim = null; a.then?.(); }
    } else if (a) {
      a.t += (dt * 1000) / a.ms; const t = Math.min(1, a.t); const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const s = a.s1 === a.from.s ? a.s1 : a.from.s * (a.s1 / a.from.s) ** e;
      this.cam = this._keep({ x: a.from.x + a.dx * e, y: a.from.y + a.dy * e, s });
      if (t >= 1) { this.cam.x = wrap(this.cam.x); this.anim = null; a.then?.(); }
    }
    if (this.dragging || a?.spring) { // which station passes under the needle, and how far off it is
      const i = this.find(this.cam.x, this.cam.y, 200); const d = i < 0 ? 200 : Math.hypot(wrap(this.px[i] - this.cam.x), this.py[i] - this.cam.y) * this.cam.s;
      this._mark(d < 11 ? i : -1); this.on.hush?.(clamp((d - 5) / 26, 0, 1));
    }
    if (this.w && this.el.isConnected) this._draw();
    if (this.anim || this.pulses.length) this.paint(); else this.last = 0;
  }

  _draw() {
    if (!this.ink) this.colours();
    const { g, w, mapH, cam, ink, dpr } = this; const s = cam.s;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, this.h);
    g.save(); g.beginPath(); g.rect(0, 0, w, mapH); g.clip();
    const left = cam.x - w / 2 / s; const right = cam.x + w / 2 / s; const y0 = cam.y + mapH / 2 / s;
    const S = this.night ? sun() : null; const sinD = S && Math.sin(S.lat * RAD); const cosD = S && Math.cos(S.lat * RAD);
    // half the width of the night at a latitude, for a given height of the sun
    const dark = (row, alt) => { const c = (Math.sin(alt * RAD) - row.sin * sinD) / (row.cos * cosD); return c >= 1 ? 180 : c <= -1 ? 0 : 180 - Math.acos(c) / RAD; };

    if (this.rows) {
      const { rows } = this; let j = 0; while (STEP * 2 ** j * s < 3.3) j++; const skip = 2 ** j; const gap = STEP * skip * s; const fresh = clamp((gap - 3.3) / 1.7, 0, 1);
      const first = Math.max(0, Math.floor((TOP - y0) / STEP / skip) * skip); const pens = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]; const sea = new Path2D(); let edge = [];
      for (let k = first; k < rows.length; k += skip) {
        const row = rows[k]; const y = (y0 - row.y) * s; if (y > mapH + gap) break;
        const thick = (k / skip) % 2 ? fresh : 1; const nights = S ? [dark(row, -0.8), dark(row, -7), dark(row, -14)] : null; const mid = S ? S.lon + 180 : 0;
        if (S) edge.push([y, nights[1]]);
        const xs = row.xs;
        for (let i = 0; i < xs.length; i += 2) for (let m = Math.ceil((left - xs[i + 1]) / 360); xs[i] + m * 360 < right; m++) {
          const a = Math.max(left, xs[i] + m * 360); const b = Math.min(right, xs[i + 1] + m * 360); if (b <= a) continue;
          const t = Math.max(0.8, gap * 0.19) * thick; pens[0].rect((a - left) * s, y - t / 2, (b - a) * s, t);
          if (nights) for (let n = 0; n < 3 && nights[n] > 0; n++) { const nt = gap * (0.27 + n * 0.1) * thick; for (let c = mid + 360 * Math.ceil((a - mid - nights[n]) / 360); c - nights[n] < b; c += 360) { const na = Math.max(a, c - nights[n]); const nb = Math.min(b, c + nights[n]); if (nb > na) pens[n + 1].rect((na - left) * s, y - nt / 2, (nb - na) * s, nt); if (nights[n] >= 180) break; } }
        }
      }
      if (S && edge.length) { // night over the sea: a tint with a soft outline
        edge = [[-2, edge[0][1]], ...edge, [mapH + 2, edge[edge.length - 1][1]]];
        for (let c = S.lon + 180 + 360 * Math.ceil((left - S.lon - 360) / 360); c - 180 < right; c += 360) { edge.forEach(([y, n], i) => sea[i ? 'lineTo' : 'moveTo']((c - n - left) * s, y)); for (let i = edge.length - 1; i >= 0; i--) sea.lineTo((c + edge[i][1] - left) * s, edge[i][0]); sea.closePath(); }
        g.fillStyle = ink.night; g.fill(sea);
      }
      g.fillStyle = ink.line; for (const p of pens) g.fill(p);
    }
    this._dots(left, right);
    g.restore();
    if (this.scale) this._scale(left);
  }

  /** Places close together on screen are drawn as one dot; its size says how many stations it holds. */
  _dots(left, right) {
    const { g, cam, ink, w, mapH, counts } = this; if (!counts || !this.order) return; const s = cam.s;
    const q = 2 ** (Math.round(Math.log2(s) * 2) / 2); const cell = 6.5 / q; const seen = new Map(); const pad = 20 / s;
    for (const i of this.order) {
      const x = left - pad + ((((this.px[i] - left + pad) % 360) + 360) % 360); if (x > right + pad) continue; const y = this.py[i]; const sy = this._sy(y); if (sy < -20 || sy > mapH + 20) continue;
      const k = Math.floor(x / cell) * 4096 + Math.floor((y + 90) / cell); const c = seen.get(k);
      if (c) c.n += counts[i]; else seen.set(k, { i, x: (x - left) * s, y: sy, n: counts[i] });
    }
    const list = [...seen.values()]; const big = clamp(s / this.min, 1, 5); const halo = new Path2D(); const dots = new Path2D();
    const most = 3.3 + (big - 1) * 1.3; // a crowded world view needs smaller dots than a country
    for (const c of list) { c.r = Math.min(most, (1.15 + Math.log2(c.n) * 0.36) * (0.8 + big * 0.2)); halo.moveTo(c.x + c.r + 1.1, c.y); halo.arc(c.x, c.y, c.r + 1.1, 0, 7); dots.moveTo(c.x + c.r, c.y); dots.arc(c.x, c.y, c.r, 0, 7); }
    g.fillStyle = ink.paper; g.fill(halo); g.fillStyle = ink.dot; g.fill(dots);
    for (const p of this.pulses) { const x = left - pad + ((((this.px[p.i] - left + pad) % 360) + 360) % 360); const t = (performance.now() - p.t) / 1500; if (t >= 1 || x > right + pad) continue; g.globalAlpha = 1 - t; g.strokeStyle = ink.dot; g.lineWidth = 1.4; g.beginPath(); g.arc((x - left) * s, this._sy(this.py[p.i]), 3 + 17 * (1 - (1 - t) ** 3), 0, 7); g.stroke(); g.globalAlpha = 1; }
    this.pulses = this.pulses.filter((p) => performance.now() - p.t < 1500);
    // Names, where there is room for them.
    if (s < this.min * 1.7) return;
    g.font = `600 11.5px ${this.font}`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = ink.paper; g.fillStyle = ink.text;
    const taken = [[w / 2 - 24, mapH / 2 - 24, w / 2 + 24, mapH / 2 + 24]]; let left2 = Math.round(w / 48);
    for (const c of list) {
      if (!left2) break; const text = this.name(c.i); const tw = (this.widths ||= new Map()).get(text) || g.measureText(text).width; this.widths.set(text, tw);
      const flip = c.x + c.r + 6 + tw > w - 6; const x = flip ? c.x - c.r - 5 - tw : c.x + c.r + 5; const box = [x - 4, c.y - 9, x + tw + 4, c.y + 9];
      if (box[0] < 2 || box[1] < 2 || box[3] > mapH - 2 || taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box); left2--; g.strokeText(text, x, c.y); g.fillText(text, x, c.y);
    }
  }

  /** The printed scale: cities at their longitude, with the time it is there. */
  _scale(left) {
    const { g, w, mapH, ink, cam } = this; const s = cam.s; const y = mapH;
    g.fillStyle = ink.dim; for (let lon = Math.ceil(left / 5) * 5; (lon - left) * s < w; lon += 5) { const x = (lon - left) * s; const long = lon % 15 === 0; g.globalAlpha = long ? 0.75 : 0.35; g.fillRect(x - 0.5, y, 1, long ? 7 : 4); } g.globalAlpha = 1;
    g.textBaseline = 'alphabetic'; g.textAlign = 'center'; let edge = -99;
    for (let m = Math.floor((left + 180) / 360); m * 360 - 180 < left + w / s; m++) for (const [en, zh, lon, tz] of CITIES) {
      const x = (lon + m * 360 - left) * s; if (x < -40 || x > w + 40) continue; const text = this.zh ? zh : en;
      g.font = `600 10.5px ${this.font}`; const tw = Math.max(30, g.measureText(text).width); if (x - tw / 2 < edge + 9) continue; edge = x + tw / 2;
      g.fillStyle = ink.dim; g.fillText(text, x, y + 20); g.fillStyle = ink.text; g.font = `700 11px ${this.font}`; g.fillText(this.time(tz), x, y + 34);
    }
    g.textAlign = 'start';
  }

  /** Somebody somewhere has just switched on. */
  pulse(i) { if (!this.seen || this.anim || this.dragging || calm() || !this.counts?.[i]) return; this.pulses.push({ i, t: performance.now() }); this.paint(); }
}
