// Audius: artist-uploaded music on an open protocol. Streams are 320 kbps MP3
// served with CORS, so the level meter can read the real signal.
import { fetchJSON } from '../util.js';

const API = 'https://api.audius.co/v1';
const APP = 'bobine';

export function audiusVariants(id) {
  return [{
    id: 'mp3-320',
    codec: 'MP3',
    kbps: 320,
    lossless: false,
    url: `${API}/tracks/${encodeURIComponent(id)}/stream?app_name=${APP}`,
    mime: 'audio/mpeg',
    cors: true,
  }];
}

function shortLicense(l) {
  if (!l || /all rights reserved/i.test(l)) return null;
  const m = /CC[ -]?(BY[A-Z-]*|0)/i.exec(l);
  if (m) return ('CC ' + m[1]).toUpperCase().replace('CC 0', 'CC0');
  return /public domain/i.test(l) ? 'Public domain' : l.slice(0, 24);
}

const playable = (t) => t && t.is_streamable !== false && !t.is_stream_gated &&
  !t.is_delete && t.is_available !== false && t.access?.stream !== false;

function map(t) {
  return {
    key: `audius:${t.id}`,
    src: 'audius',
    id: t.id,
    title: t.title || '—',
    artist: t.user?.name || t.user?.handle || '',
    album: null,
    duration: t.duration || null,
    art: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
    link: t.permalink ? `https://audius.co${t.permalink}` : null,
    license: shortLicense(t.license),
    origin: 'Audius',
    variants: audiusVariants(t.id),
  };
}

export async function search(q, { signal } = {}) {
  const url = `${API}/tracks/search?query=${encodeURIComponent(q)}&limit=30&app_name=${APP}`;
  const j = await fetchJSON(url, { signal });
  return (j.data || []).filter(playable).map(map);
}

export async function trending({ signal } = {}) {
  const url = `${API}/tracks/trending?limit=24&time=week&app_name=${APP}`;
  const j = await fetchJSON(url, { signal });
  return (j.data || []).filter(playable).map(map);
}

/** Fill in artwork and metadata for a track restored from a share link. */
export async function resolve(stub) {
  try {
    const j = await fetchJSON(`${API}/tracks/${encodeURIComponent(stub.id)}?app_name=${APP}`, { timeout: 8000 });
    if (j.data && playable(j.data)) return { ...stub, ...map(j.data), stub: false };
  } catch { /* keep the stub; streaming works without metadata */ }
  return { ...stub, variants: audiusVariants(stub.id), stub: false };
}
