// What a receiver sounds like between two stations: noise with a little flutter, and the
// whistle of a carrier sliding past. It runs through the same path as the music, so the
// needles move with it. Made of oscillators and one second of noise; nothing is downloaded.
export class Hiss {
  constructor(engine) { this.engine = engine; this.x = 0; }

  _build() {
    const { ctx, bus } = this.engine; if (!ctx || this.out) return !!this.out;
    const len = ctx.sampleRate * 1.5; const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; low += (w - low) * 0.12; d[i] = w * 0.35 + low * 1.5; } }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1500; band.Q.value = 0.45;
    const swell = ctx.createGain(); swell.gain.value = 0.8; const slow = ctx.createOscillator(); slow.frequency.value = 0.37; const depth = ctx.createGain(); depth.gain.value = 0.22; slow.connect(depth).connect(swell.gain);
    this.noise = ctx.createGain(); this.noise.gain.value = 0;
    this.tone = ctx.createOscillator(); this.tone.type = 'sine'; this.tone.frequency.value = 900; this.whistle = ctx.createGain(); this.whistle.gain.value = 0;
    this.out = ctx.createGain(); this.out.gain.value = 1;
    src.connect(band).connect(swell).connect(this.noise).connect(this.out); this.tone.connect(this.whistle).connect(this.out); this.out.connect(bus);
    src.start(); slow.start(); this.tone.start(); this.parts = [src, slow, this.tone];
    return true;
  }

  /** 0 is right on a station, 1 is the empty sea between them. */
  set(x, glide = 0.05) {
    if (x === this.x) return;
    if (x > 0 && !this._build()) return;
    this.x = x; if (!this.out) return;
    const t = this.engine.ctx.currentTime;
    this.noise.gain.setTargetAtTime(0.2 * x ** 0.8, t, glide);
    this.whistle.gain.setTargetAtTime(0.012 * Math.sin(Math.PI * Math.min(1, x * 1.15)) ** 2, t, glide);
    this.tone.frequency.setTargetAtTime(240 + 2300 * x, t, 0.04);
    clearTimeout(this.rest); if (x === 0) this.rest = setTimeout(() => this._stop(), 1500);
  }
  _stop() { if (this.x || !this.out) return; for (const p of this.parts) p.stop(); this.out.disconnect(); this.out = null; }
}
