// The usual arithmetic of a price chart. Everything takes a list of closes, oldest first, and
// gives a list of the same length: NaN where there isn't enough history yet. A hole in the
// closes (NaN) keeps the last value, so that one missing month doesn't break a century.

const blank = (n) => new Float64Array(n).fill(NaN);
/** Mean of the last n. */
export function sma(y, n) {
  const out = blank(y.length); const q = []; let sum = 0;
  for (let i = 0; i < y.length; i++) { const v = y[i]; if (v === v) { q.push(v); sum += v; if (q.length > n) sum -= q.shift(); } if (q.length === n) out[i] = sum / n; }
  return out;
}
/** Exponential mean; starts from the plain mean of the first n, as chart programs do. */
export function ema(y, n) {
  const out = blank(y.length); const a = 2 / (n + 1); let e = NaN; let sum = 0; let k = 0;
  for (let i = 0; i < y.length; i++) { const v = y[i]; if (v === v) { if (k < n) { sum += v; if (++k === n) e = sum / n; } else e += a * (v - e); } out[i] = e; }
  return out;
}
/** dif = fast − slow, dea = its own mean, hist = the difference between the two. */
export function macd(y, fast = 12, slow = 26, sign = 9) {
  const a = ema(y, fast); const b = ema(y, slow); const dif = a.map((v, i) => v - b[i]); const dea = ema(dif, sign); return { dif, dea, hist: dif.map((v, i) => v - dea[i]) };
}
/** Bollinger: the mean of n, and k standard deviations either side of it. */
export function boll(y, n = 20, k = 2) {
  const mid = sma(y, n); const lo = blank(y.length); const hi = blank(y.length); const q = [];
  for (let i = 0; i < y.length; i++) { const v = y[i]; if (v === v) { q.push(v); if (q.length > n) q.shift(); } if (mid[i] !== mid[i]) continue; let s = 0; for (const x of q) s += (x - mid[i]) ** 2; const d = Math.sqrt(s / n) * k; lo[i] = mid[i] - d; hi[i] = mid[i] + d; }
  return { mid, lo, hi };
}
/** Wilder's relative strength, 0 to 100. */
export function rsi(y, n = 14) {
  const out = blank(y.length); let up = 0; let down = 0; let k = 0; let last = NaN;
  for (let i = 0; i < y.length; i++) {
    const v = y[i]; if (v === v && last === last) { const d = v - last; const u = d > 0 ? d : 0; const w = d < 0 ? -d : 0; if (k < n) { up += u / n; down += w / n; k++; } else { up += (u - up) / n; down += (w - down) / n; } }
    if (v === v) last = v; if (k >= n) out[i] = up + down ? (100 * up) / (up + down) : 50;
  }
  return out;
}
/** How far below its highest point so far, as a share: −0.3 is thirty per cent down. */
export function drawdown(y) { let top = 0; return Float64Array.from(y, (v) => { if (v !== v) return NaN; if (v > top) top = v; return top ? v / top - 1 : 0; }); }
