// open.audio, the Funkwhale project's own server. House rules require openly
// licensed uploads and it mirrors the Free Music Archive. We still only list
// tracks that carry an explicit licence.
import { getJSON } from '../http.js';
import { artist, albumKey, licenseFromCode } from '../model.js';
import { norm } from '../text.js';
import { uniqBy } from '../util.js';

const HOST = 'https://open.audio';
const get = (p, opt) => getJSON(`${HOST}/api/v2/${p}`, opt);
const cover = (c) => (c?.uuid ? `${HOST}/api/v2/attachments/${c.uuid}/proxy?next=medium_square_crop` : null);
const credit = (x) => (x.artist_credit || []).map((a) => a.credit + (a.joinphrase || '')).join('').trim();
const firstArtist = (x) => x.artist_credit?.[0]?.artist?.id;

function map(t) {
  const up = t.uploads?.[0];
  if (!up || !t.license || !t.is_playable) return null;
  const mime = up.mimetype || 'audio/mpeg';
  const codec = /flac/.test(mime) ? 'FLAC' : /ogg/.test(mime) ? 'OGG' : /opus/.test(mime) ? 'OPUS' : /mp4|m4a|aac/.test(mime) ? 'AAC' : 'MP3';
  const id = /listen\/([0-9a-f-]+)/.exec(t.listen_url)?.[1];
  const aid = firstArtist(t);
  return {
    kind: 'track', key: `funkwhale:${id}`, src: 'funkwhale', id, title: t.title, artist: credit(t), artistRef: aid ? { src: 'funkwhale', id: String(aid) } : null,
    album: t.album?.title || null, albumRef: t.album ? { src: 'funkwhale', id: String(t.album.id) } : null, trackNo: t.position || null,
    duration: up.duration || null, art: cover(t.cover) || cover(t.album?.cover), link: `${HOST}/library/tracks/${t.id}`,
    license: licenseFromCode(t.license), origin: 'open.audio', genre: t.tags?.[0] || null, date: t.album?.release_date || null, plays: t.downloads_count || 0, dl: true,
    variants: [{ id: codec.toLowerCase(), codec, kbps: up.bitrate ? Math.round(up.bitrate / 1000) : null, lossless: codec === 'FLAC', url: `${HOST}/api/v2/listen/${id}/`, mime, cors: true }],
  };
}
function albumsIn(tracks, raw) {
  const by = new Map(raw.map((t) => [String(t.album?.id), t.album]));
  const out = [];
  for (const t of uniqBy(tracks.filter((x) => x.albumRef), (x) => x.albumRef.id)) {
    const a = by.get(t.albumRef.id);
    out.push({ kind: 'album', key: albumKey('funkwhale', t.albumRef.id), src: 'funkwhale', id: t.albumRef.id, title: t.album, artist: credit(a) || t.artist, artistRef: t.artistRef,
      date: a?.release_date || null, art: cover(a?.cover) || t.art, link: `${HOST}/library/albums/${t.albumRef.id}`, license: t.license, origin: 'open.audio',
      count: a?.tracks_count || tracks.filter((x) => x.albumRef?.id === t.albumRef.id).length, lossless: t.variants[0].lossless });
  }
  return out;
}
const list = async (q, opt) => {
  const j = await get(`tracks/?${new URLSearchParams({ playable: 'true', page_size: 100, ...q })}`, { timeout: 16000, ...opt });
  const raw = j.results || [];
  return { raw, tracks: raw.map(map).filter(Boolean), more: !!j.next, total: j.count };
};

export default {
  id: 'funkwhale', name: 'open.audio', range: 0, types: ['tracks', 'albums', 'artists'],
  async search(q, { signal, page = 0 } = {}) {
    const { raw, tracks, more } = await list({ q, page: page + 1 }, { signal });
    const artists = uniqBy(tracks.filter((t) => t.artistRef && norm(t.artist).includes(norm(q))), (t) => t.artistRef.id)
      .map((t) => artist('funkwhale', t.artistRef.id, t.artist, { art: t.art, count: tracks.filter((x) => x.artistRef?.id === t.artistRef.id).length, origin: 'open.audio' }));
    return { tracks, albums: albumsIn(tracks, raw), artists, more };
  },
  async artist(id, { signal } = {}) {
    const { raw, tracks } = await list({ artist: id }, { signal });
    if (!tracks.length) throw new Error('Not found');
    return { artist: artist('funkwhale', id, tracks[0].artist, { art: tracks[0].art, count: tracks.length, origin: 'open.audio', link: `${HOST}/library/artists/${id}` }), tracks, albums: albumsIn(tracks, raw) };
  },
  async album(id, { signal } = {}) {
    const { raw, tracks } = await list({ album: id }, { signal });
    if (!tracks.length) throw new Error('Not found');
    tracks.sort((a, b) => (a.trackNo || 0) - (b.trackNo || 0));
    return { album: { ...albumsIn(tracks, raw)[0], count: tracks.length }, tracks };
  },
  async similar(t, { signal } = {}) { return (await list({ q: t.genre || t.artist }, { signal })).tracks.filter((x) => x.key !== t.key); },
  resolve: async (stub) => ({ ...stub, kind: 'track', origin: 'open.audio', stub: false,
    variants: stub.variants?.length ? stub.variants : [{ id: 'mp3', codec: 'MP3', kbps: null, url: `${HOST}/api/v2/listen/${stub.id}/`, mime: 'audio/mpeg', cors: true }] }),
};
