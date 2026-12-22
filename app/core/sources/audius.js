// Audius: artist-uploaded music on an open protocol. Streams are 320 kbps MP3 with CORS.
import { getJSON } from '../http.js';
import { artist, artistKey, albumKey, playlistKey } from '../model.js';
import { knownArtists, namesKnown, titledKnown } from '../trust.js';

const API = 'https://api.audius.co/v1';
const APP = 'bobine';
const url = (path, q = {}) => `${API}/${path}?${new URLSearchParams({ ...q, app_name: APP })}`;
const get = async (path, q, opt) => (await getJSON(url(path, q), opt)).data;

export function audiusVariants(id) {
  return [{ id: 'mp3-320', codec: 'MP3', kbps: 320, lossless: false, mime: 'audio/mpeg', cors: true,
    url: url(`tracks/${encodeURIComponent(id)}/stream`) }];
}

const pic = (o) => o?.['480x480'] || o?.['150x150'] || o?.['1000x1000'] || null;
const open = (t) => t && t.is_streamable !== false && !t.is_stream_gated && !t.is_delete &&
  t.is_available !== false && !t.is_unlisted && t.access?.stream !== false;

function shortLicense(l) {
  if (!l || /all rights reserved/i.test(l)) return null;
  const m = /CC[ -]?(BY[A-Z-]*|0)/i.exec(l);
  if (m) return ('CC ' + m[1]).toUpperCase().replace('CC 0', 'CC0');
  return /public domain/i.test(l) ? 'Public domain' : l.slice(0, 24);
}

export function mapTrack(t) {
  const back = t.album_backlink;
  return {
    kind: 'track', key: `audius:${t.id}`, src: 'audius', id: t.id,
    title: t.title || '—',
    artist: t.user?.name || t.user?.handle || '',
    artistRef: t.user?.id ? { src: 'audius', id: t.user.id } : null,
    album: back?.playlist_name || null,
    duration: t.duration || null,
    art: pic(t.artwork),
    link: t.permalink ? `https://audius.co${t.permalink}` : null,
    license: shortLicense(t.license),
    origin: 'Audius',
    genre: t.genre || null,
    plays: t.play_count || 0,
    bpm: t.bpm ? Math.round(t.bpm) : null,
    date: (t.release_date || t.created_at || '').slice(0, 10) || null,
    desc: t.description || null,
    dl: !!t.is_downloadable && !t.is_download_gated,
    variants: audiusVariants(t.id),
  };
}

export const mapUser = (u) => artist('audius', u.id, u.name || u.handle, {
  art: pic(u.profile_picture), followers: u.follower_count || 0, count: u.track_count || 0, loc: u.location || null,
  bio: u.bio || null, verified: !!u.is_verified, link: `https://audius.co/${u.handle}`, origin: 'Audius', cover: u.cover_photo?.['2000x'] || null,
});

function mapSet(p) {
  const album = !!p.is_album;
  return {
    kind: album ? 'album' : 'playlist',
    key: (album ? albumKey : playlistKey)('audius', p.id), src: 'audius', id: p.id,
    title: p.playlist_name || '—',
    artist: p.user?.name || '', owner: p.user?.name || '',
    artistRef: p.user?.id ? { src: 'audius', id: p.user.id } : null,
    date: (p.release_date || p.created_at || '').slice(0, 10) || null,
    count: p.track_count || p.playlist_contents?.length || null,
    art: pic(p.artwork), link: p.permalink ? `https://audius.co${p.permalink}` : null,
    origin: 'Audius', plays: p.total_play_count || p.favorite_count || 0, desc: p.description || null,
  };
}
const openSet = (p) => p && !p.is_private && !p.is_delete && !p.is_stream_gated && (p.track_count ?? 1) > 0;

/** Accounts that borrow a famous name without Audius having verified them. */
async function genuine() { const known = await knownArtists(); return (u, title = '') => !u || u.is_verified || !(namesKnown(u.name, known) || titledKnown(title, known)); }

export default {
  id: 'audius', name: 'Audius', range: 0,
  types: ['tracks', 'albums', 'artists', 'playlists'],

  async search(q, { signal, page = 0 } = {}) {
    const [d, real] = await Promise.all([get('search/full', { query: q, limit: 50, offset: page * 50 }, { signal }), genuine()]);
    return {
      tracks: (d.tracks || []).filter((t) => open(t) && real(t.user, t.title)).map(mapTrack),
      artists: (d.users || []).filter((u) => u.track_count > 0 && !u.is_deactivated && real(u)).map(mapUser),
      albums: (d.albums || []).filter((p) => openSet(p) && real(p.user, p.playlist_name)).map(mapSet),
      playlists: (d.playlists || []).filter(openSet).map(mapSet),
      more: (d.tracks || []).length >= 50,
    };
  },

  async artist(id, { signal } = {}) {
    const p = `users/${encodeURIComponent(id)}`;
    const [u, tracks, albums, playlists, related] = await Promise.all([
      get(p, {}, { signal }),
      get(`${p}/tracks`, { sort: 'plays', limit: 60 }, { signal }).catch(() => []),
      get(`${p}/albums`, { limit: 30 }, { signal }).catch(() => []),
      get(`${p}/playlists`, { limit: 12 }, { signal }).catch(() => []),
      get(`${p}/related`, { limit: 12 }, { signal }).catch(() => []),
    ]);
    return {
      artist: mapUser(Array.isArray(u) ? u[0] : u),
      tracks: (tracks || []).filter(open).map(mapTrack),
      albums: [...(albums || []), ...(playlists || [])].filter(openSet).map(mapSet),
      related: (related || []).filter((x) => x.track_count > 0).map(mapUser),
    };
  },

  async album(id, { signal } = {}) {
    const [p, tracks] = await Promise.all([
      get(`playlists/${encodeURIComponent(id)}`, {}, { signal }),
      get(`playlists/${encodeURIComponent(id)}/tracks`, { limit: 200 }, { signal }),
    ]);
    const set = Array.isArray(p) ? p[0] : p;
    if (!set) throw new Error('Not found');
    const al = mapSet(set);
    const list = (tracks || []).filter(open).map((t) => ({ ...mapTrack(t), album: al.title }));
    return { album: { ...al, count: list.length }, tracks: list, notes: set.description || null };
  },

  async trending({ genre, time = 'week', signal } = {}) {
    const d = await get('tracks/trending', { limit: 40, time, ...(genre ? { genre } : {}) }, { signal });
    return (d || []).filter(open).map(mapTrack);
  },

  async trendingAlbums({ signal } = {}) {
    const d = await get('playlists/trending', { limit: 24, time: 'month', type: 'album' }, { signal });
    return (d || []).filter(openSet).map(mapSet);
  },

  async suggest(q, { signal } = {}) {
    const [d, real] = await Promise.all([get('search/autocomplete', { query: q, limit: 5 }, { signal, timeout: 4000 }), genuine()]);
    return {
      artists: (d.users || []).filter((u) => u.track_count > 0 && real(u)).slice(0, 3).map(mapUser),
      tracks: (d.tracks || []).filter((t) => open(t) && real(t.user, t.title)).slice(0, 4).map(mapTrack),
    };
  },

  async similar(t, { signal } = {}) {
    const list = await this.trending({ genre: t.genre || undefined, time: 'month', signal });
    return list.filter((x) => x.key !== t.key);
  },

  async resolve(stub) {
    try {
      const d = await get(`tracks/${encodeURIComponent(stub.id)}`, {}, { timeout: 8000 });
      const t = Array.isArray(d) ? d[0] : d;
      if (open(t)) return { ...stub, ...mapTrack(t), stub: false };
    } catch { /* streaming works without metadata */ }
    return { ...stub, variants: audiusVariants(stub.id), stub: false };
  },

  /** audius.co/handle/slug → track, album or artist. */
  async fromUrl(u, { signal } = {}) {
    const d = await get('resolve', { url: u }, { signal });
    const x = Array.isArray(d) ? d[0] : d;
    if (!x) throw new Error('Not found');
    if (x.playlist_name) return { type: 'album', src: 'audius', id: x.id };
    if (x.title) return { type: 'track', track: mapTrack(x) };
    return { type: 'artist', src: 'audius', id: x.id, name: x.name };
  },
  artistKey,
};
