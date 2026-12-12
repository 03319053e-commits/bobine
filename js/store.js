// Local persistence: settings, playlists and the last queue. Everything stays in
// this browser's localStorage.
import { uid } from './util.js';

const KEYS = {
  settings: 'bobine.settings.v1',
  reels: 'bobine.playlists.v1',
  queue: 'bobine.queue.v1',
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

const DEFAULT_SETTINGS = {
  lang: null,
  quality: 'high',
  volume: 0.8,
  sources: { audius: true, archive: true, openverse: true, commons: true, radio: true },
  losslessOnly: false,
  repeat: 'off',
};

const saved = read(KEYS.settings, {});
export const settings = {
  ...DEFAULT_SETTINGS,
  ...saved,
  sources: { ...DEFAULT_SETTINGS.sources, ...(saved.sources || {}) },
};

export function saveSettings(patch) {
  Object.assign(settings, patch);
  write(KEYS.settings, settings);
  emit('settings', settings);
}

/** Strip runtime-only fields before storing a track. */
export function storable(t) {
  const { kind, trackNo, clicks, ...rest } = t;
  return rest;
}

// ---- playlists -------------------------------------------------------------

let reels = read(KEYS.reels, []);
if (!Array.isArray(reels)) reels = [];

function persistReels() {
  write(KEYS.reels, reels);
  emit('reels', reels);
}

export const playlists = {
  all: () => reels,
  get: (id) => reels.find((r) => r.id === id),
  create(name, tracks = []) {
    const r = { id: uid(), name: name || 'Playlist', created: Date.now(), updated: Date.now(), tracks: tracks.map(storable) };
    reels.unshift(r);
    persistReels();
    return r;
  },
  rename(id, name) {
    const r = this.get(id);
    if (!r || !name) return;
    r.name = name;
    r.updated = Date.now();
    persistReels();
  },
  remove(id) {
    reels = reels.filter((r) => r.id !== id);
    persistReels();
  },
  addTracks(id, tracks) {
    const r = this.get(id);
    if (!r) return;
    r.tracks.push(...tracks.map(storable));
    r.updated = Date.now();
    persistReels();
  },
  removeTrack(id, index) {
    const r = this.get(id);
    if (!r) return;
    r.tracks.splice(index, 1);
    r.updated = Date.now();
    persistReels();
  },
  moveTrack(id, from, to) {
    const r = this.get(id);
    if (!r || from === to) return;
    const [t] = r.tracks.splice(from, 1);
    r.tracks.splice(to, 0, t);
    r.updated = Date.now();
    persistReels();
  },
  replaceTrack(id, key, track) {
    const r = this.get(id);
    if (!r) return;
    let changed = false;
    r.tracks = r.tracks.map((t) => (t.key === key ? ((changed = true), storable(track)) : t));
    if (changed) write(KEYS.reels, reels);
  },
};

// ---- queue -----------------------------------------------------------------

export function saveQueue(items, index, position) {
  write(KEYS.queue, { items: items.map(storable), index, position: Math.floor(position || 0) });
}

export function loadQueue() {
  const q = read(KEYS.queue, null);
  if (!q || !Array.isArray(q.items)) return null;
  return q;
}
