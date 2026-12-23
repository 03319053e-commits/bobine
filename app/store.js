// Everything the listener keeps: settings, playlists, likes, history, the last
// queue and tapes saved for offline. It all stays in this browser. Settings sit in
// localStorage so the first paint already knows them; the rest is in IndexedDB.
import { uid } from './core/util.js';

export const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

// ---- settings --------------------------------------------------------------

const SET_KEY = 'bobine.settings.v1';
const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const DEFAULTS = {
  lang: null, quality: 'high', volume: 0.8, muted: false, repeat: 'off', shuffle: false, autoplay: true,
  range: 1, sources: {}, losslessOnly: false,
  lamp: 'auto', ink: {}, meter: 'level', rate: 1, keepPitch: true, tone: { low: 0, mid: 0, high: 0 }, gapless: true, fade: 0, mono: false, clicks: false, hiss: true,
};
const saved = readLS(SET_KEY, {});
export const settings = { ...DEFAULTS, ...saved, sources: { ...(saved.sources || {}) }, tone: { ...DEFAULTS.tone, ...(saved.tone || {}) } };
if (saved.lamp === false && !saved.ink) settings.lamp = 'auto'; // before there were colours to choose, "off" only meant that nobody had touched it
// Version 1 always wrote an explicit "true" for its five sources; keep only what was switched off.
for (const [k, v] of Object.entries(settings.sources)) if (v !== false) delete settings.sources[k];
export function saveSettings(patch) {
  Object.assign(settings, patch);
  try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  emit('settings', patch);
}

// ---- database --------------------------------------------------------------

let db = null;
const mem = { playlists: [], likes: [], follows: [], history: [], stats: { px: 0, plays: 0, secs: 0 }, queue: null, recent: [], tapes: [] };

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('bobine', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  });
}
const tx = (store, mode = 'readonly') => db.transaction(store, mode).objectStore(store);

const pending = new Map();
function put(key, delay = 250) {
  if (!db) { try { if (key !== 'tapes') localStorage.setItem(`bobine.${key}.v2`, JSON.stringify(mem[key])); } catch { /* full */ } return; }
  clearTimeout(pending.get(key));
  pending.set(key, setTimeout(() => { pending.delete(key); try { tx('kv', 'readwrite').put(mem[key], key); } catch (e) { console.warn('save', e); } }, delay));
}
/** Write whatever is waiting, e.g. when the page is being closed. */
export function flush() { for (const [key, id] of pending) { clearTimeout(id); pending.delete(key); try { tx('kv', 'readwrite').put(mem[key], key); } catch { /* closing */ } } }

export async function initStore() {
  try {
    db = await openDB();
    const os = tx('kv');
    const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
    keys.forEach((k, i) => { if (k in mem && vals[i] != null) mem[k] = vals[i]; });
    if (!keys.includes('playlists')) { // first run of version 2: bring the old playlists along
      const old = readLS('bobine.playlists.v1', []);
      if (Array.isArray(old) && old.length) { mem.playlists = old; put('playlists', 0); }
      const q = readLS('bobine.queue.v1', null);
      if (q?.items) mem.queue = q;
    }
    navigator.storage?.persisted?.().catch(() => {});
  } catch (e) {
    console.warn('IndexedDB unavailable, keeping data in localStorage', e);
    db = null;
    for (const k of Object.keys(mem)) mem[k] = readLS(`bobine.${k}.v2`, mem[k]);
    if (!mem.playlists.length) mem.playlists = readLS('bobine.playlists.v1', []);
  }
}

/** Keep what a track needs to play again; drop what belongs to a search, and addresses that don't last. */
export function storable(t) {
  const { alts, via, desc, plays, picture, ...rest } = t;
  return { ...rest, variants: (t.variants || []).filter((v) => !v.url?.startsWith('blob:')).map(({ direct, ...v }) => v) };
}
const keepable = (t) => t.src !== 'local' || mem.tapes.some((x) => x.key === t.key);

// ---- playlists -------------------------------------------------------------

const changed = (r) => { r.updated = Date.now(); put('playlists'); emit('playlists'); };
export const playlists = {
  all: () => mem.playlists,
  get: (id) => mem.playlists.find((r) => r.id === id),
  create(name, tracks = [], extra = {}) {
    const r = { id: uid(), name, created: Date.now(), updated: Date.now(), tracks: tracks.filter(keepable).map(storable), ...extra };
    mem.playlists.unshift(r); put('playlists'); emit('playlists');
    return r;
  },
  rename(id, name) { const r = this.get(id); if (r && name) { r.name = name; changed(r); } },
  remove(id) { const r = this.get(id); mem.playlists = mem.playlists.filter((x) => x.id !== id); put('playlists'); emit('playlists'); return r; },
  restore(r) { mem.playlists.unshift(r); put('playlists'); emit('playlists'); },
  add(id, tracks) { const r = this.get(id); if (r) { r.tracks.push(...tracks.filter(keepable).map(storable)); changed(r); } },
  removeAt(id, i) { const r = this.get(id); if (r) { const [t] = r.tracks.splice(i, 1); changed(r); return t; } return null; },
  insertAt(id, i, t) { const r = this.get(id); if (r) { r.tracks.splice(i, 0, t); changed(r); } },
  move(id, from, to) { const r = this.get(id); if (r && from !== to) { const [t] = r.tracks.splice(from, 1); r.tracks.splice(to, 0, t); changed(r); } },
};

// ---- likes and follows -------------------------------------------------------

const slim = (x) => { const { alts, via, tracks, ...rest } = x; return rest; };
export const likes = {
  all: () => mem.likes,
  has: (key) => mem.likes.some((t) => t.key === key),
  toggle(t) {
    const on = !this.has(t.key);
    mem.likes = on ? [{ ...storable(t), likedAt: Date.now() }, ...mem.likes] : mem.likes.filter((x) => x.key !== t.key);
    put('likes'); emit('likes', { key: t.key, on });
    return on;
  },
};
export const follows = {
  all: () => mem.follows,
  has: (key) => mem.follows.some((x) => x.key === key),
  toggle(x) {
    const on = !this.has(x.key);
    mem.follows = on ? [{ ...slim(x), at: Date.now() }, ...mem.follows] : mem.follows.filter((y) => y.key !== x.key);
    put('follows'); emit('follows', { key: x.key, on });
    return on;
  },
};

// ---- history, statistics, queue, recent searches ----------------------------

export const history = {
  all: () => mem.history,
  add(t) {
    if (t.src === 'local') return;
    mem.history = [{ ...storable(t), at: Date.now() }, ...mem.history.filter((x) => x.key !== t.key)].slice(0, 300);
    put('history'); emit('history');
  },
  clear() { mem.history = []; put('history'); emit('history'); },
};
export const stats = {
  get: () => mem.stats,
  /** Tape run past the heads: seconds × inches per second. */
  run(secs, ips) { mem.stats.secs += secs; mem.stats.px += secs * ips; put('stats', 4000); },
  play() { mem.stats.plays++; put('stats', 4000); },
};
// The position goes to localStorage as well: that write finishes even while the page is closing.
const POS_KEY = 'bobine.position.v2';
export const queueStore = {
  load() { const q = mem.queue; const p = readLS(POS_KEY, null); if (q?.items && p && q.items[p.i]?.key === p.k) { q.index = p.i; q.position = p.t; } return q; },
  place(key, index, t) { try { localStorage.setItem(POS_KEY, JSON.stringify({ k: key, i: index, t: Math.floor(t || 0) })); } catch { /* private mode */ } },
  save(items, index, position) { mem.queue = { items: items.filter(keepable).slice(0, 1000).map(storable), index, position: Math.floor(position || 0) }; put('queue', 600); },
};
export const recent = {
  all: () => mem.recent,
  add(q) { mem.recent = [q, ...mem.recent.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12); put('recent'); },
  remove(q) { mem.recent = mem.recent.filter((x) => x !== q); put('recent'); },
};

// ---- offline tapes -----------------------------------------------------------

export const tapes = {
  all: () => mem.tapes,
  has: (key) => mem.tapes.some((x) => x.key === key),
  available: () => !!db,
  async save(track, variant, blob) {
    await req(tx('blobs', 'readwrite').put(blob, track.key));
    mem.tapes = [{ ...storable(track), key: track.key, tape: { size: blob.size, type: blob.type, codec: variant?.codec, kbps: variant?.kbps || null, lossless: !!variant?.lossless, bits: variant?.bits || null }, at: Date.now() }, ...mem.tapes.filter((x) => x.key !== track.key)];
    put('tapes', 0); emit('tapes');
    navigator.storage?.persist?.().catch(() => {});
  },
  async blob(key) { return db ? req(tx('blobs').get(key)) : null; },
  async remove(key) { if (db) await req(tx('blobs', 'readwrite').delete(key)); mem.tapes = mem.tapes.filter((x) => x.key !== key); put('tapes', 0); emit('tapes'); },
  size: () => mem.tapes.reduce((s, x) => s + (x.tape?.size || 0), 0),
};

/** Whole library as one file, for backup or moving to another browser. */
export const exportAll = () => ({ app: 'bobine', v: 2, at: new Date().toISOString(), playlists: mem.playlists, likes: mem.likes, follows: mem.follows });
export function importAll(d) {
  let n = 0;
  const ids = new Set(mem.playlists.map((p) => p.id));
  for (const p of d.playlists || []) if (p?.name && Array.isArray(p.tracks) && !ids.has(p.id)) { mem.playlists.push(p); n++; }
  const add = (list, more) => { const have = new Set(list.map((x) => x.key)); const fresh = (more || []).filter((x) => x?.key && !have.has(x.key)); n += fresh.length; return [...list, ...fresh]; };
  mem.likes = add(mem.likes, d.likes); mem.follows = add(mem.follows, d.follows);
  for (const k of ['playlists', 'likes', 'follows']) put(k, 0);
  emit('playlists'); emit('likes', {}); emit('follows', {});
  return n;
}
