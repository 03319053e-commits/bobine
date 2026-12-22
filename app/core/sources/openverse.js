// Openverse indexes Creative Commons audio; we use it for Jamendo and ccMixter.
// Jamendo serves every track as FLAC, Ogg Vorbis and two MP3s.
import { getJSON } from '../http.js';
import { httpsOnly, uniqBy } from '../util.js';
import { norm } from '../text.js';
import { artist, albumKey, licenseFromCode } from '../model.js';

const API = 'https://api.openverse.org/v1/audio/';

export function jamendoVariants(id) {
  const u = (f) => `https://prod-1.storage.jamendo.com/?trackid=${encodeURIComponent(id)}&format=${f}`;
  return [
    { id: 'flac', codec: 'FLAC', lossless: true, bits: 16, rate: 44100, url: u('flac'), mime: 'audio/flac', cors: true },
    { id: 'mp32', codec: 'MP3', vbr: true, kbps: 210, est: true, url: u('mp32'), mime: 'audio/mpeg', cors: false },
    { id: 'ogg', codec: 'OGG', kbps: 112, est: true, url: u('ogg'), mime: 'audio/ogg; codecs="vorbis"', cors: true },
    { id: 'mp31', codec: 'MP3', kbps: 96, url: u('mp31'), mime: 'audio/mpeg', cors: false },
  ];
}
export const jamendoCover = (albumId, w = 300) => (albumId ? `https://usercontent.jamendo.com?type=album&id=${albumId}&width=${w}` : null);

export function ccmixterVariants(url, kbps) {
  const u = httpsOnly(url);
  return u ? [{ id: 'mp3', codec: 'MP3', kbps: kbps || null, est: !kbps, url: u, mime: 'audio/mpeg', cors: false }] : [];
}

function map(r) {
  const src = r.source || r.provider;
  const base = {
    kind: 'track', title: r.title || '—', artist: r.creator || '', duration: r.duration ? r.duration / 1000 : null,
    link: r.foreign_landing_url || null, license: licenseFromCode(r.license, r.license_version),
    genre: r.genres?.[0] || null, dl: true,
    desc: null,
  };
  if (src === 'jamendo') {
    const tid = /trackid=(\d+)/.exec(r.url || '')?.[1];
    if (!tid) return null;
    const set = r.audio_set || {};
    const albumId = /\/album\/(\d+)/.exec(set.foreign_landing_url || '')?.[1] || null;
    return {
      ...base, key: `jamendo:${tid}`, src: 'jamendo', id: tid, albumId, origin: 'Jamendo',
      album: set.title || null,
      artistRef: r.creator ? { src: 'jamendo', id: r.creator } : null,
      albumRef: albumId ? { src: 'jamendo', id: `${albumId}~${r.creator || ''}` } : null,
      art: jamendoCover(albumId), variants: jamendoVariants(tid),
    };
  }
  if (src === 'ccmixter') {
    const variants = ccmixterVariants(r.url, r.bit_rate ? Math.round(r.bit_rate / 1000) : null);
    if (!variants.length) return null;
    return { ...base, key: `ccmixter:${r.id}`, src: 'ccmixter', id: r.id, art: null, origin: 'ccMixter',
      artistRef: r.creator ? { src: 'ccmixter', id: r.creator } : null, variants };
  }
  return null;
}

function albumsIn(tracks) {
  const by = new Map();
  for (const t of tracks) {
    if (!t.albumId) continue;
    const e = by.get(t.albumId);
    if (e) { e.count++; continue; }
    by.set(t.albumId, { kind: 'album', key: albumKey('jamendo', t.albumRef.id), src: 'jamendo', id: t.albumRef.id, title: t.album || t.title,
      artist: t.artist, artistRef: t.artistRef, art: t.art, link: `https://www.jamendo.com/album/${t.albumId}`, license: t.license,
      lossless: true, formats: ['Flac', 'MP3', 'Ogg Vorbis'], origin: 'Jamendo', count: 1, partial: true });
  }
  return [...by.values()];
}

const page1 = (q, page, signal) => getJSON(`${API}?${new URLSearchParams({ ...q, page_size: 20, page: page + 1, mature: 'false' })}`, { signal });

async function byCreator(name, src, { signal, pages = 3 } = {}) {
  const tracks = [];
  for (let p = 0; p < pages; p++) {
    let j;
    try { j = await page1({ creator: name, source: src }, p, signal); } catch (e) { if (p === 0) throw e; break; }
    tracks.push(...(j.results || []).map(map).filter(Boolean));
    if ((p + 1) >= j.page_count) break;
  }
  return uniqBy(tracks.filter((t) => norm(t.artist) === norm(name)), (t) => t.key);
}

export default {
  id: 'openverse', name: 'Jamendo + ccMixter', range: 0,
  types: ['tracks', 'albums', 'artists'],

  async search(q, { signal, page = 0 } = {}) {
    const j = await page1({ q: q.slice(0, 200), source: 'jamendo,ccmixter' }, page, signal);
    const tracks = (j.results || []).map(map).filter(Boolean);
    const artists = [];
    const seen = new Map();
    for (const t of tracks) if (t.artistRef) seen.set(t.artist, { n: (seen.get(t.artist)?.n || 0) + 1, t });
    for (const [name, e] of seen) if (norm(name).includes(norm(q))) artists.push(artist(e.t.src, name, name, { art: e.t.art, count: e.n, origin: e.t.origin }));
    return { tracks, albums: albumsIn(tracks), artists, total: { tracks: j.result_count }, more: page + 1 < (j.page_count || 1) };
  },

  async artist(id, { signal, src = 'jamendo' } = {}) {
    const tracks = await byCreator(id, src, { signal });
    return { artist: artist(src, id, id, { art: tracks.find((t) => t.art)?.art || null, count: tracks.length, origin: src === 'jamendo' ? 'Jamendo' : 'ccMixter' }), tracks, albums: albumsIn(tracks) };
  },

  async album(id, { signal } = {}) {
    const [albumId, ...rest] = id.split('~');
    const tracks = (await byCreator(rest.join('~'), 'jamendo', { signal, pages: 6 })).filter((t) => t.albumId === albumId);
    if (!tracks.length) throw new Error('Not found');
    tracks.sort((a, b) => Number(a.id) - Number(b.id));
    return { album: { ...albumsIn(tracks)[0], count: tracks.length, art: jamendoCover(albumId, 600) }, tracks };
  },

  async similar(t, { signal } = {}) {
    const j = await page1({ q: t.genre || t.artist, source: 'jamendo' }, 0, signal);
    return (j.results || []).map(map).filter((x) => x && x.key !== t.key);
  },

  resolve: async (stub) => (stub.src === 'ccmixter'
    ? { ...stub, kind: 'track', variants: ccmixterVariants(stub.extra), origin: 'ccMixter', stub: false }
    : { ...stub, kind: 'track', art: stub.art || jamendoCover(stub.albumId), origin: 'Jamendo', link: stub.link || `https://www.jamendo.com/track/${stub.id}`, variants: jamendoVariants(stub.id), stub: false }),
};
