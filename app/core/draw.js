// What the picture paper falls open at. Seven entries a day, each from another field, the same
// seven for everybody; after as many days as there are sevens the whole lot is shuffled anew.
import { rng, hashStr } from './util.js';

export const SEVEN = 7;
/** Days are counted in the reader's own calendar: "2026-12-26" → a number that goes up by one each midnight. */
export const dayNo = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5);
export const isoOf = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
export const today = (now = new Date()) => isoOf(Math.floor((now.getTime() - now.getTimezoneOffset() * 6e4) / 864e5));

const shuffle = (l, r) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Good enough to stand across the page: broad, and large enough for it. */
export const broad = (x) => x.w >= 1200 && x.w / x.h >= 1.25;

/** The pool dealt into sevens. No field twice in one of them, and each has a picture to open with. */
export function deal(pool, seed) {
  const n = Math.floor(pool.length / SEVEN); if (!n) return [pool.slice()];
  for (let go = 0; go < 40; go++) {
    const r = rng(hashStr(`${seed}/${go}`)); const hands = Array.from({ length: n }, () => []); const fits = (h, x) => h.length < SEVEN && !h.some((y) => y.f === x.f); const left = [];
    const mixed = shuffle(pool, r); const first = mixed.filter(broad).slice(0, n); first.forEach((x, i) => hands[i].push(x)); const taken = new Set(first); for (const x of mixed) if (!taken.has(x)) left.push(x);
    // The crowded fields first: they have the fewest places to go.
    const many = {}; for (const x of left) many[x.f] = (many[x.f] || 0) + 1; left.sort((a, b) => many[b.f] - many[a.f] || (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
    for (const x of left) { let best = null; for (const h of hands) if (fits(h, x) && (!best || h.length < best.length || (h.length === best.length && r() < 0.35))) best = h; best?.push(x); }
    if (hands.every((h) => h.length === SEVEN)) return shuffle(hands, r);
  }
  return Array.from({ length: n }, (_, i) => pool.slice(i * SEVEN, (i + 1) * SEVEN)); // can't happen with a pool of any breadth, but a page must open
}
let last = null;
/** The seven of one day. */
export function drawFor(pool, iso) { const n = dayNo(iso); const days = Math.max(1, Math.floor(pool.length / SEVEN)); const round = Math.floor(n / days); const key = `${pool.length}:${round}`; if (last?.key !== key || last.pool !== pool) last = { key, pool, hands: deal(pool, `round ${round}`) }; return last.hands[((n % days) + days) % days]; }
/** Seven at random, those not seen for longest first. `seen` is a list of ids, the latest last. */
export function drawAny(pool, seen = [], random = Math.random) {
  const age = new Map(seen.map((id, i) => [id, i])); const l = shuffle(pool, random).sort((a, b) => (age.has(a.id) ? 1 + age.get(a.id) : 0) - (age.has(b.id) ? 1 + age.get(b.id) : 0)); const out = []; const take = (x) => { if (x && out.length < SEVEN && !out.includes(x) && !out.some((y) => y.f === x.f)) out.push(x); };
  take(l.find(broad)); for (const x of l) take(x); return out;
}

// ---- which goes where ---------------------------------------------------------------------------------

/** Seven entries → { lead, tall, round, row: [3], band }, by the shape of their pictures. */
export function arrange(seven, seed = 0) {
  const r = rng(seed); const rest = seven.slice(); const ratio = (x) => x.w / x.h; const pull = (score) => { if (!rest.length) return null; let b = 0; for (let i = 1; i < rest.length; i++) if (score(rest[i]) > score(rest[b])) b = i; return rest.splice(b, 1)[0]; };
  const lead = pull((x) => (broad(x) ? 10 : 0) + Math.min(x.w, 3000) / 3000 - Math.abs(ratio(x) - 1.6)); const small = (x) => x.w < 800;
  const band = pull((x) => (small(x) ? -5 : x.w < 1200 ? -1.5 : 0) + Math.min(ratio(x), 2.2)); const tall = pull((x) => (small(x) ? -3 : 0) - ratio(x)); const round = pull((x) => (small(x) ? -3 : 0) - Math.abs(ratio(x) - 1.15) * 2); return { lead, band, tall, round, row: rest, mirrored: r() < 0.5, order: Math.floor(r() * 3) };
}
/** Pictures side by side at one height, none of them cut: how many go into each row, so that the
    shapes of a row (width by height) add up to about what is wanted there. `want` is one number, or
    a few that take turns: large pictures first, then smaller ones; never more than `most` in a row. Every way of dividing is weighed. */
export function justify(shapes, want, most = 4) {
  const n = shapes.length; const turns = [want].flat(); const k = turns.length; const sum = [0]; for (const x of shapes) sum.push(sum[sum.length - 1] + x);
  const best = Array.from({ length: n + 1 }, () => Array(k).fill(null)); best[0][0] = { cost: 0 }; // best[j][p]: the first j pictures laid, and row p is next
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= Math.max(0, j - most); i--) for (let p = 0; p < k; p++) {
    const b = best[i][p]; if (!b) continue; const c = b.cost + Math.log((sum[j] - sum[i]) / turns[p]) ** 2; const q = (p + 1) % k; if (!best[j][q] || c < best[j][q].cost - 1e-9) best[j][q] = { cost: c, i, p };
  }
  const out = []; let at = best[n].reduce((a, b) => (b && (!a || b.cost < a.cost) ? b : a), null); for (let j = n; j > 0; at = best[at.i][at.p]) { out.unshift(j - at.i); j = at.i; } return out;
}
