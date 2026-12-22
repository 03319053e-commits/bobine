// Merging results from many places into one list: score, de-duplicate, group.
import { norm, coreTitle, matchScore } from './text.js';

const pop = (n) => Math.min(9, Math.log10((n || 0) + 1) * 1.9);

/** Higher is better. `i`/`n`: position in the source's own ranking, which knows things we don't. */
export function scoreItem(item, queries, i, n) {
  let m = 0;
  for (const { q, w } of queries) {
    const s = item.kind === 'artist' ? matchScore(q, item.name) : matchScore(q, item.title, item.artist || item.owner, `${item.album || ''} ${item.genre || ''} ${item.place || ''} ${item.city || ''} ${(item.tags || []).join(' ')}`);
    m = Math.max(m, s * w);
  }
  let v = m * 62 + (n > 1 ? 13 * (1 - i / n) : 13) + pop(item.plays);
  if (item.kind === 'artist') v += pop(item.followers) + (item.role === 'band' ? 8 : 0) + Math.min(5, (item.count || 0) / 4);
  if (item.lossless || item.variants?.some((x) => x.lossless)) v += 2;
  if (item.duration && item.duration < 60 && item.kind === 'track') v -= item.duration < 40 ? 13 : 8;
  if (item.art) v += 1.5;
  if (item.variants?.[0]?.embed) v -= 7; // official players work, but without meters, gapless or tone
  return { score: v, match: m };
}

const first = (s) => norm(String(s || '').split(/,| feat| ft\.| & | x | with /i)[0]);
/** Same recording? Same core title, same lead artist, within a few seconds of the same length. */
export function dupKeys(t) {
  const title = coreTitle(t.title);
  const who = first(t.artist);
  if (!title || title.length < 3 || !who || !t.duration || t.live) return null;
  const b = Math.round(t.duration / 3);
  return [b, b - 1, b + 1].map((k) => `${title}|${who}|${k}`);
}

export class Pool {
  constructor() { this.items = new Map(); this.dups = new Map(); this.sorted = null; this.cap = 1; }

  /** For a genre word like "ambient", hundreds of things are called exactly that; an
   *  exact title says little, so let popularity and source order decide instead. */
  setCap(cap) { if (cap !== this.cap) { this.cap = cap; this.sorted = null; } }
  weight(e) { return e.s.score - Math.max(0, e.s.match - this.cap) * 62; }
  exact() { let n = 0; for (const e of this.items.values()) if (e.s.match >= 0.97) n++; return n; }

  get size() { return this.items.size; }

  add(item, s) {
    const have = this.items.get(item.key);
    if (have) { if (s.score > have.s.score) have.s = s; this.sorted = null; return false; }
    const keys = item.kind === 'track' ? dupKeys(item) : null;
    if (keys) {
      const twin = keys.map((k) => this.dups.get(k)).find(Boolean);
      const e = twin && this.items.get(twin);
      if (e && e.item.src !== item.src) {
        // Keep the better one in front and remember the other as a second source.
        const keep = s.score > e.s.score + 4 ? item : e.item;
        const other = keep === item ? e.item : item;
        const alts = [...(e.item.alts || []), { key: other.key, src: other.src, origin: other.origin, track: { ...other, alts: undefined } }].filter((a) => a.key !== keep.key).slice(0, 4);
        if (keep === item) { this.items.delete(e.item.key); this.items.set(item.key, { item: { ...item, alts }, s }); for (const k of keys) this.dups.set(k, item.key); } else e.item = { ...e.item, alts };
        this.sorted = null;
        return false;
      }
      this.dups.set(keys[0], item.key);
    }
    this.items.set(item.key, { item, s });
    this.sorted = null;
    return true;
  }

  list(n = Infinity) {
    this.sorted ??= this.order();
    return (n === Infinity ? this.sorted : this.sorted.slice(0, n)).map((e) => e.item);
  }

  order() {
    const all = [...this.items.values()].map((e) => ({ e, w: this.weight(e) })).sort((a, b) => b.w - a.w);
    if (this.cap >= 1) return all.map((x) => x.e);
    // A broad word should show a broad choice: each further item by one maker steps back a little.
    const seen = new Map();
    for (const x of all) { const who = first(x.e.item.artist || x.e.item.owner); if (!who) continue; const n = seen.get(who) || 0; seen.set(who, n + 1); x.w -= Math.min(24, n * 7); }
    return all.sort((a, b) => b.w - a.w).map((x) => x.e);
  }

  best() { this.list(1); return this.sorted[0] || null; }
}

/** Artists from different places under the same name become one entry with several refs. */
export class ArtistPool extends Pool {
  add(a, s) {
    const key = `name:${norm(a.name) || a.key}`;
    const e = this.items.get(key);
    if (!e) { this.items.set(key, { item: { ...a, key, origins: [a.origin].filter(Boolean) }, s: { ...s } }); this.sorted = null; return true; }
    const it = e.item;
    const ref = a.refs[0];
    if (!it.refs.some((r) => r.src === ref.src && r.id === ref.id)) {
      const lead = (a.followers || 0) > (it.followers || 0) ? a : it;
      e.item = { ...it, name: lead.name, art: (lead.art || it.art || a.art), refs: [...it.refs, ref], followers: Math.max(it.followers || 0, a.followers || 0), count: (it.count || 0) + (a.count || 0),
        plays: Math.max(it.plays || 0, a.plays || 0), role: it.role || a.role, verified: it.verified || a.verified, origins: [...new Set([...it.origins, a.origin].filter(Boolean))] };
      e.s = { score: Math.max(e.s.score, s.score) + 3, match: Math.max(e.s.match, s.match) };
      this.sorted = null;
    }
    return false;
  }
}
