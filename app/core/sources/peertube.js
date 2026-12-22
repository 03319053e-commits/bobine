// PeerTube: thousands of independent video servers, searched together through
// Sepia Search. We play the sound, preferring the audio-only file most servers
// make. Only videos with a stated open licence are listed.
import { getJSON } from '../http.js';
import { artist } from '../model.js';
import { chaptersFrom } from '../formats.js';
import { stripHtml } from '../text.js';
import { knownArtists, titledKnown, isRip } from '../trust.js';

const SEPIA = 'https://sepiasearch.org/api/v1/search/';
const LICENCE = { 1: 'CC BY', 2: 'CC BY-SA', 3: 'CC BY-ND', 4: 'CC BY-NC', 5: 'CC BY-NC-SA', 6: 'CC BY-NC-ND', 7: 'Public domain' };

function map(v) {
  const host = v.channel?.host || (v.url && new URL(v.url).host);
  if (!host || v.nsfw || v.isLive) return null;
  return {
    kind: 'video', key: `peertube:${host}/${v.uuid}`, src: 'peertube', id: `${host}/${v.uuid}`, stub: true,
    title: v.name, artist: v.channel?.displayName || v.account?.displayName || host,
    artistRef: v.channel ? { src: 'peertube', id: `${v.channel.name}@${host}` } : null,
    duration: v.duration || null, art: v.previewUrl || v.thumbnailUrl || (v.thumbnailPath ? `https://${host}${v.thumbnailPath}` : null), link: v.url || `https://${host}/w/${v.uuid}`,
    license: LICENCE[v.licence?.id] || null, origin: host, date: (v.publishedAt || '').slice(0, 10) || null, plays: v.views || 0,
    desc: v.description || null, variants: [],
  };
}
const licensed = Object.keys(LICENCE).map((k) => `licenceOneOf=${k}`).join('&');

export function filesToVariants(v) {
  const sp = v.streamingPlaylists?.[0];
  const all = [...(v.files || []), ...(sp?.files || [])].filter((f) => f.fileUrl);
  const sound = all.filter((f) => f.resolution.id === 0 || f.hasVideo === false);
  const film = all.filter((f) => f.resolution.id > 0 && f.hasAudio !== false).sort((a, b) => a.resolution.id - b.resolution.id);
  const kbps = (f) => (f.size && v.duration ? Math.round((f.size * 8) / v.duration / 1000) : null);
  const out = sound.slice(0, 1).map((f) => ({ id: 'audio', codec: 'AAC', kbps: kbps(f), est: true, url: f.fileUrl, mime: 'audio/mp4', cors: true, magnet: f.magnetUri || null }));
  if (film.length) out.push({ id: `film-${film[0].resolution.id}`, codec: 'MP4', kbps: null, height: film[0].resolution.id, url: film[0].fileUrl, mime: 'video/mp4', cors: true, film: true, magnet: film[0].magnetUri || null });
  if (sp?.playlistUrl) out.push({ id: 'hls', codec: 'HLS', kbps: null, url: sp.playlistUrl, mime: 'application/vnd.apple.mpegurl', cors: true, film: true, hls: true });
  const picture = (film.find((f) => f.resolution.id >= 360) || film[film.length - 1])?.fileUrl || null;
  const torrent = (sound[0] || film[0])?.torrentUrl || null;
  return { variants: out, picture, torrent };
}

export default {
  id: 'peertube', name: 'PeerTube', range: 2, types: ['videos', 'artists'],
  async search(q, { signal, page = 0 } = {}) {
    const e = encodeURIComponent(q);
    const known = await knownArtists();
    const [v, c] = await Promise.all([
      getJSON(`${SEPIA}videos?search=${e}&categoryOneOf=1&${licensed}&nsfw=false&isLive=false&count=40&start=${page * 40}&sort=-match`, { signal }),
      page ? null : getJSON(`${SEPIA}video-channels?search=${e}&count=8&sort=-match`, { signal }).catch(() => null),
    ]);
    return {
      videos: (v.data || []).map(map).filter((x) => x && !titledKnown(x.title, known) && !isRip(x.title)),
      artists: (c?.data || []).filter((x) => x.videosCount > 0).map((x) => artist('peertube', `${x.name}@${x.host}`, x.displayName || x.name, {
        art: x.avatars?.slice(-1)[0]?.url || null, followers: x.followersCount || 0, count: x.videosCount, link: x.url, origin: x.host, bio: x.description || null })),
      more: (page + 1) * 40 < (v.total || 0),
    };
  },
  async artist(id, { signal } = {}) {
    const [name, host] = id.split('@');
    const [c, v] = await Promise.all([
      getJSON(`https://${host}/api/v1/video-channels/${encodeURIComponent(name)}`, { signal }),
      getJSON(`https://${host}/api/v1/video-channels/${encodeURIComponent(name)}/videos?count=60&sort=-publishedAt&nsfw=false`, { signal }),
    ]);
    const pic = c.avatars?.slice(-1)[0]; // servers list small to large
    return { artist: artist('peertube', id, c.displayName || name, { art: pic ? (pic.fileUrl || pic.url || `https://${host}${pic.path}`) : null, followers: c.followersCount || 0, count: v.total, link: c.url, origin: host, bio: c.description || null }),
      tracks: (v.data || []).map((x) => map({ ...x, channel: { ...(x.channel || c), host } })).filter(Boolean), albums: [] };
  },
  async resolve(stub) {
    const [host, uuid] = stub.id.split('/');
    const v = await getJSON(`https://${host}/api/v1/videos/${uuid}`, { timeout: 14000 });
    const { variants, picture, torrent } = filesToVariants(v);
    if (!variants.length) throw new Error('No playable file');
    const desc = stripHtml(v.description, { lines: true });
    return { ...stub, kind: 'video', title: v.name || stub.title, artist: stub.artist || v.channel?.displayName, duration: v.duration, stub: false, origin: host, variants, picture, torrent,
      art: stub.art || (v.previewPath ? `https://${host}${v.previewPath}` : null), link: v.url || `https://${host}/w/${uuid}`, license: LICENCE[v.licence?.id] || stub.license || null,
      desc: desc || null, chapters: chaptersFrom(desc, v.duration), dl: v.downloadEnabled !== false };
  },
};
