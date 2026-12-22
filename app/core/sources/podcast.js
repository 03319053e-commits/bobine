// Radio shows, mixes and music podcasts, through Apple's public podcast directory.
// Episodes play from the publisher's own server.
import { getJSON } from '../http.js';
import { hasCJK, stripHtml } from '../text.js';
import { albumKey } from '../model.js';
import { chaptersFrom, MIME_BY_EXT, extOf } from '../formats.js';
import { knownArtists, trustEpisode } from '../trust.js';

const API = 'https://itunes.apple.com/';
const MUSIC = new Set(['1310', '1523', '1524', '1525']); // Music and its sub-genres
const musical = (x) => (x.genres || []).some((g) => MUSIC.has(String(g.id ?? g))) || (x.genreIds || []).some((g) => MUSIC.has(String(g)));

function mapEpisode(e) {
  if (!e.episodeUrl) return null;
  const url = e.episodeUrl.replace(/^http:/, 'https:');
  const ext = (e.episodeFileExtension || extOf(url) || 'mp3').toLowerCase();
  const duration = e.trackTimeMillis ? e.trackTimeMillis / 1000 : null;
  const desc = stripHtml(e.description, { lines: true });
  return {
    kind: 'show', key: `podcast:${e.trackId}`, src: 'podcast', id: String(e.trackId), title: e.trackName, artist: e.collectionName || '',
    album: null, albumRef: e.collectionId ? { src: 'podcast', id: String(e.collectionId) } : null, artistRef: null, duration,
    art: e.artworkUrl600 || e.artworkUrl160 || null, link: e.trackViewUrl || null, license: null, origin: 'Podcast', date: (e.releaseDate || '').slice(0, 10) || null,
    genre: e.genres?.[0]?.name || null, desc: desc || null, chapters: chaptersFrom(desc, duration), plays: 0,
    variants: [{ id: ext, codec: ext === 'm4a' ? 'AAC' : ext.toUpperCase(), kbps: null, url, mime: MIME_BY_EXT[ext] || 'audio/mpeg', cors: false }],
  };
}
const mapShow = (p) => ({ kind: 'album', key: albumKey('podcast', p.collectionId), src: 'podcast', id: String(p.collectionId), title: p.collectionName, artist: p.artistName || '', artistRef: null,
  count: p.trackCount || null, art: p.artworkUrl600 || null, link: p.collectionViewUrl, origin: 'Podcast', sub: 'podcast', date: (p.releaseDate || '').slice(0, 10) || null });

export default {
  id: 'podcast', name: 'Podcasts', range: 1, types: ['shows'],
  async search(q, { signal, page = 0 } = {}) {
    if (page) return {};
    const store = hasCJK(q) ? 'cn' : 'us';
    const j = await getJSON(`${API}search?${new URLSearchParams({ term: q, media: 'podcast', entity: 'podcastEpisode', limit: '60', country: store })}`, { signal });
    const known = await knownArtists();
    return { shows: (j.results || []).filter(musical).map(mapEpisode).filter((e) => e && trustEpisode(e, known)) };
  },
  async album(id, { signal } = {}) {
    const j = await getJSON(`${API}lookup?id=${id}&entity=podcastEpisode&limit=100`, { signal });
    const p = (j.results || []).find((x) => x.kind === 'podcast' || x.wrapperType === 'track');
    const tracks = (j.results || []).map(mapEpisode).filter(Boolean);
    if (!p) throw new Error('Not found');
    return { album: { ...mapShow(p), count: tracks.length }, tracks };
  },
  async resolve(stub) {
    if (stub.variants?.length) return { ...stub, stub: false };
    const j = await getJSON(`${API}lookup?id=${stub.id}&entity=podcastEpisode`);
    const e = (j.results || []).map(mapEpisode).find(Boolean);
    if (!e) throw new Error('Not found');
    return { ...e, stub: false };
  },
};
