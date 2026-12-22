// The meter's other two faces: a phase scope (left against right, turned 45°) and a
// spectrum. Drawn on a small canvas at 30 frames a second, only while selected.
export class Scope {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.mode = 'level'; this.bars = new Float32Array(26); this.next = 0; }

  setMode(m) { this.mode = m; this.c.classList.toggle('on', m !== 'level'); this.style = null; if (m !== 'level') { this.size(); this.g.clearRect(0, 0, this.c.width, this.c.height); } }

  size() {
    const k = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(this.c.clientWidth * k); const h = Math.round(this.c.clientHeight * k);
    if (w && (w !== this.c.width || h !== this.c.height)) { this.c.width = w; this.c.height = h; }
    const cs = getComputedStyle(this.c);
    this.style = { ink: cs.getPropertyValue('--scope-ink').trim() || '#1e3fb8', dim: cs.getPropertyValue('--scope-dim').trim() || 'rgba(30,63,184,.16)', face: cs.getPropertyValue('--scope-face').trim() || 'rgba(255,255,255,.34)' };
  }

  draw(st, now, running) {
    if (now < this.next) return;
    this.next = now + 32;
    if (!this.style || this.c.width !== Math.round(this.c.clientWidth * Math.min(2, window.devicePixelRatio || 1))) this.size();
    const { width: w, height: h } = this.c;
    if (!w) return;
    if (this.mode === 'phase') this.phase(st.samples?.(), w, h, running); else this.spectrum(st.freq?.(), w, h, running);
  }

  phase(ch, w, h, running) {
    const g = this.g; const { ink, dim } = this.style;
    // Fade the old trace instead of wiping it, like phosphor.
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
    const cx = w / 2; const cy = h * 0.46; const R = h * 0.4;
    g.strokeStyle = dim; g.lineWidth = Math.max(1, h / 150);
    g.beginPath(); g.moveTo(cx - R, cy - R); g.lineTo(cx + R, cy + R); g.moveTo(cx + R, cy - R); g.lineTo(cx - R, cy + R); g.moveTo(cx, cy - R * 1.1); g.lineTo(cx, cy + R * 1.1); g.stroke();
    if (!running) return;
    g.strokeStyle = ink; g.lineWidth = Math.max(1, h / 170); g.lineJoin = 'round'; g.globalAlpha = ch ? 0.62 : 1; g.beginPath();
    if (ch) {
      const [L, Rr] = ch; let gain = 0.0001;
      for (let i = 0; i < L.length; i += 4) gain = Math.max(gain, Math.abs(L[i]), Math.abs(Rr[i]));
      this.gain = this.gain ? this.gain + (gain - this.gain) * 0.08 : gain;
      const k = (R * 0.74) / Math.max(this.gain, 0.02);
      for (let i = 0; i < L.length; i++) { const x = cx + (L[i] - Rr[i]) * k; const y = cy - (L[i] + Rr[i]) * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    } else { // this source hides its samples: a plausible, clearly idle figure
      const t = performance.now() / 700;
      for (let i = 0; i <= 90; i++) { const a = (i / 90) * Math.PI * 2; const x = cx + Math.sin(a * 2 + t) * R * 0.22; const y = cy + Math.sin(a * 3 + t * 1.3) * R * 0.6; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    }
    g.stroke(); g.globalAlpha = 1;
  }

  spectrum(bins, w, h, running) {
    const g = this.g; const { ink, dim } = this.style; const n = this.bars.length;
    g.clearRect(0, 0, w, h);
    const gap = w / n; const bw = gap * 0.62; const seg = Math.max(2, Math.round(h / 42)); const top = h * 0.1; const base = h * 0.82;
    // Quiet recordings still deserve a full picture: scale to the recent maximum.
    this.max = Math.max(0.34, (this.max || 0.6) * 0.996);
    for (let i = 0; i < n; i++) {
      let v = 0;
      if (bins) { // log-spaced bands, 40 Hz to 15 kHz
        const lo = Math.floor(40 * (15000 / 40) ** (i / n) / 23.4); const hi = Math.max(lo + 1, Math.floor(40 * (15000 / 40) ** ((i + 1) / n) / 23.4));
        for (let k = lo; k < hi && k < bins.length; k++) v = Math.max(v, bins[k] / 255);
        this.max = Math.max(this.max, v); v *= 0.94 / this.max;
      } else if (running) v = Math.max(0, 0.62 - i * 0.014 + Math.sin(performance.now() / 260 + i * 1.7) * 0.16 + (Math.random() - 0.5) * 0.12);
      this.bars[i] = v > this.bars[i] ? v : Math.max(0, this.bars[i] - 0.045);
      const x = i * gap + (gap - bw) / 2;
      const lit = Math.round((this.bars[i] * (base - top)) / (seg * 1.6));
      for (let s = 0; s * seg * 1.6 < base - top; s++) { g.fillStyle = s < lit ? ink : dim; if (s < lit || s === 0) g.fillRect(x, base - (s + 1) * seg * 1.6, bw, seg); }
    }
  }
}
