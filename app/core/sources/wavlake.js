// Wavlake: independent artists publishing over open podcast feeds; free to stream.
import { getJSON } from '../http.js';
import { artist, albumKey } from '../model.js';

const API = 'https://wavlake.com/api/v1/content/';
const get = (p, opt) => getJSON(API + p, opt);
const mapTrack = (t) => (t.mediaUrl ? {
  kind: 'track', key: `wavlake:${t.id}`, src: 'wavlake', id: t.id, title: t.title, artist: t.artist || '',
  artistRef: t.artistId ? { src: 'wavlake', id: t.artistId } : null, album: t.albumTitle || null, albumRef: t.albumId ? { src: 'wavlake', id: t.albumId } : null,
  duration: Number(t.duration) || null, art: t.albumArtUrl || t.artistArtUrl || null, link: t.url || `https://wavlake.com/track/${t.id}`, license: null,
  origin: 'Wavlake', date: (t.releaseDate || '').slice(0, 10) || null, plays: Math.round(Number(t.msatTotal || 0) / 1e6),
  variants: [{ id: 'mp3', codec: 'MP3', kbps: 128, est: true, url: t.mediaUrl, mime: 'audio/mpeg', cors: true }],
} : null);
const mapAlbum = (a) => ({ kind: 'album', key: albumKey('wavlake', a.id), src: 'wavlake', id: a.id, title: a.title || a.name, artist: a.artist || '',
  artistRef: a.artistId ? { src: 'wavlake', id: a.artistId } : null, date: (a.releaseDate || '').slice(0, 10) || null, art: a.albumArtUrl || null, link: a.url || `https://wavlake.com/album/${a.id}`, origin: 'Wavlake' });
const mapArtist = (a) => artist('wavlake', a.id, a.name || a.title, { art: a.artistArtUrl || a.albumArtUrl || null, link: a.url || null, origin: 'Wavlake', bio: a.bio || null });

export default {
  id: 'wavlake', name: 'Wavlake', range: 1, types: ['tracks', 'albums', 'artists'],
  async search(q, { signal, page = 0 } = {}) {
    if (page) return {};
    const d = await get(`search?term=${encodeURIComponent(q)}`, { signal });
    const of = (k) => (Array.isArray(d) ? d : []).filter((x) => x.type === k);
    return { tracks: of('track').map(mapTrack).filter(Boolean), albums: of('album').map(mapAlbum), artists: of('artist').map(mapArtist) };
  },
  async artist(id, { signal } = {}) {
    const a = await get(`artist/${id}`, { signal });
    const albums = (a.albums || []).map((x) => ({ ...mapAlbum(x), artist: a.name, artistRef: { src: 'wavlake', id } }));
    const first = await Promise.all(albums.slice(0, 4).map((x) => get(`album/${x.id}`, { signal }).catch(() => null)));
    return { artist: { ...mapArtist(a), count: albums.length }, albums, tracks: first.flatMap((x) => (x?.tracks || []).map(mapTrack)).filter(Boolean).slice(0, 40) };
  },
  async album(id, { signal } = {}) {
    const a = await get(`album/${id}`, { signal });
    const tracks = (a.tracks || []).slice().sort((x, y) => (x.order || 0) - (y.order || 0)).map((t) => mapTrack({ ...t, albumTitle: a.title, artist: t.artist || a.artist })).filter(Boolean);
    return { album: { ...mapAlbum(a), count: tracks.length }, tracks };
  },
  async top({ signal } = {}) { const d = await get('rankings?sort=sats&days=30&limit=40', { signal }); return (Array.isArray(d) ? d : []).map(mapTrack).filter(Boolean); },
  async resolve(stub) {
    const d = await get(`track/${stub.id}`);
    const t = mapTrack(Array.isArray(d) ? d[0] : d);
    if (!t) throw new Error('Not found');
    return { ...t, stub: false };
  },
};
