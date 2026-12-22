// hearthis.at: a German host for musicians, DJs and labels, with an open API,
// ready-made waveforms and tracklists for many mixes.
import { getJSON } from '../http.js';
import { artist, albumKey, playlistKey, licenseFromCode } from '../model.js';
import { stripHtml } from '../text.js';
import { chaptersFrom } from '../formats.js';
import { knownArtists, titledKnown } from '../trust.js';

const API = 'https://api-v2.hearthis.at/';
const get = (p, opt) => getJSON(API + p, opt);
const list = (x) => (Array.isArray(x) ? x : []);

export function mapTrack(t) {
  if (!t?.stream_url || t.private === '1') return null;
  const user = t.user?.permalink || '';
  const duration = Number(t.duration) || null;
  const desc = stripHtml(t.description, { lines: true });
  const kbps = t.stream_quality ? 320 : 192;
  return {
    kind: duration > 1200 ? 'show' : 'track',
    key: `hearthis:${user}/${t.permalink}`, src: 'hearthis', id: `${user}/${t.permalink}`,
    title: t.title || '—', artist: t.user?.username || '', artistRef: user ? { src: 'hearthis', id: user } : null,
    duration, art: t.artwork_url || t.thumb || null, link: t.permalink_url || null,
    license: licenseFromCode(t.license) || null, origin: 'hearthis.at',
    genre: t.genre || null, bpm: Number(t.bpm) || null, plays: Number(t.playback_count) || 0,
    date: (t.release_date || '').slice(0, 10) || null, desc: desc || null, chapters: chaptersFrom(desc, duration),
    wave: t.waveform_data_json ? { type: 'json', url: t.waveform_data_json } : null, dl: t.downloadable === '1',
    variants: [{ id: `mp3-${kbps}`, codec: 'MP3', kbps, url: t.stream_url, mime: 'audio/mpeg', cors: true }],
  };
}
const mapUser = (u) => artist('hearthis', u.permalink, u.username, { art: /dummy\/user/.test(u.avatar_url || '') ? null : u.avatar_url, followers: Number(u.followers_count) || 0,
  count: Number(u.track_count) || 0, loc: u.geo || null, bio: stripHtml(u.description, { lines: true }) || null, link: u.permalink_url, origin: 'hearthis.at' });
const mapSet = (s) => ({ kind: 'playlist', key: playlistKey('hearthis', s.permalink), src: 'hearthis', id: s.permalink, title: s.title, owner: s.user?.username || '', artist: s.user?.username || '',
  artistRef: s.user?.permalink ? { src: 'hearthis', id: s.user.permalink } : null, count: Number(s.track_count) || null, art: s.artwork_url || s.thumb || null, link: s.permalink_url, origin: 'hearthis.at', desc: s.description || null });

export default {
  id: 'hearthis', name: 'hearthis.at', range: 1, types: ['tracks', 'shows', 'artists', 'playlists'],
  async search(q, { signal, page = 0 } = {}) {
    const t = encodeURIComponent(q);
    const p = `page=${page + 1}&count=40&t=${t}`;
    const known = await knownArtists();
    const [tracks, users, sets] = await Promise.all([
      get(`search?type=tracks&${p}`, { signal }),
      page ? [] : get(`search?type=user&page=1&count=12&t=${t}`, { signal }).catch(() => []),
      page ? [] : get(`search?type=playlists&page=1&count=16&t=${t}`, { signal }).catch(() => []),
    ]);
    const all = list(tracks).map(mapTrack).filter(Boolean);
    return {
      tracks: all.filter((x) => x.kind === 'track' && !titledKnown(x.title, known)), shows: all.filter((x) => x.kind === 'show'),
      artists: list(users).filter((u) => Number(u.track_count) > 0).map(mapUser),
      playlists: list(sets).filter((s) => Number(s.track_count) > 0).map(mapSet),
      more: list(tracks).length >= 40,
    };
  },
  async artist(id, { signal } = {}) {
    const [u, tracks, sets] = await Promise.all([get(`${id}/`, { signal }), get(`${id}/?type=tracks&page=1&count=60`, { signal }), get(`${id}/?type=playlists&page=1&count=20`, { signal }).catch(() => [])]);
    return { artist: mapUser(u), tracks: list(tracks).map(mapTrack).filter(Boolean), albums: list(sets).filter((s) => Number(s.track_count) > 0).map(mapSet) };
  },
  async album(id, { signal } = {}) {
    const tracks = list(await get(`set/${id}/`, { signal })).map(mapTrack).filter(Boolean);
    if (!tracks.length) throw new Error('Not found');
    const found = list(await get(`${tracks[0].artistRef.id}/?type=playlists&page=1&count=50`, { signal }).catch(() => [])).find((s) => s.permalink === id);
    return { album: found ? { ...mapSet(found), count: tracks.length } : { kind: 'playlist', key: playlistKey('hearthis', id), src: 'hearthis', id, title: 'hearthis.at', artist: tracks[0].artist, art: tracks[0].art, count: tracks.length, origin: 'hearthis.at', link: `https://hearthis.at/set/${id}/` }, tracks };
  },
  async popular({ signal } = {}) { return list(await get('feed/?type=popular&page=1&count=40', { signal })).map(mapTrack).filter(Boolean); },
  async category(c, { signal } = {}) { return list(await get(`categories/${c}/?page=1&count=40`, { signal })).map(mapTrack).filter(Boolean); },
  async similar(t, { signal } = {}) { return list(await get(`${t.id}/related/`, { signal })).map(mapTrack).filter((x) => x && x.key !== t.key); },
  async resolve(stub) {
    const t = mapTrack(await get(`${stub.id}/`, { fresh: true }));
    if (!t) throw new Error('Not available');
    return { ...t, stub: false };
  },
  albumKey,
};
