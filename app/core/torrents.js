// A .torrent as an album. If it names web seeds we stream those files straight
// over HTTPS; only torrents without them need the peer-to-peer engine.
import { AUDIO_EXT, MIME_BY_EXT, extOf, seedUrl } from './formats.js';
import { naturalCompare } from './util.js';

const CODEC = { mp3: 'MP3', flac: 'FLAC', ogg: 'OGG', oga: 'OGG', opus: 'OPUS', m4a: 'AAC', aac: 'AAC', wav: 'WAV', aif: 'AIFF', aiff: 'AIFF', mp4: 'MP4', webm: 'WEBM', weba: 'WEBM' };

export function torrentTracks(t, { magnet = null, fileUrl = null } = {}) {
  const seeds = (t.seeds || []).filter((s) => /^https:/.test(s)).concat((t.seeds || []).filter((s) => /^http:/.test(s) && !/\.us\.archive\.org/.test(s)).map((s) => s.replace(/^http:/, 'https:')));
  const files = t.files.map((f, index) => ({ ...f, index })).filter((f) => AUDIO_EXT.test(f.path[f.path.length - 1]));
  // The same song in several formats counts as one track.
  const by = new Map();
  for (const f of files) {
    const stem = f.path.join('/').replace(/\.[a-z0-9]+$/i, '').replace(/_(64kb|vbr|128kb)$/i, '');
    if (!by.has(stem)) by.set(stem, []);
    by.get(stem).push(f);
  }
  return [...by.entries()].sort((a, b) => naturalCompare(a[0], b[0])).map(([stem, list], n) => {
    const variants = list.flatMap((f) => {
      const ext = extOf(f.path[f.path.length - 1]);
      const codec = CODEC[ext] || ext.toUpperCase();
      const base = { codec, lossless: /FLAC|WAV|AIFF/.test(codec), kbps: null, mime: MIME_BY_EXT[ext] || '', cors: true, size: f.length };
      const web = seeds.slice(0, 2).map((s, i) => ({ ...base, id: `${ext}-web${i || ''}`, url: seedUrl(s, t, f) }));
      return [...web, { ...base, id: `${ext}-p2p`, url: '', torrent: { hash: t.hash, index: f.index, magnet, file: fileUrl } }];
    });
    const file = list[0].path[list[0].path.length - 1];
    const label = file.replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ').trim();
    const m = /^(?:(\d{1,3})[\s.\-_]+)?(.*)$/.exec(label);
    return { kind: 'track', key: `torrent:${t.hash}/${stem}`, src: 'torrent', id: `${t.hash}/${list[0].index}`, title: m[2] || label, artist: '', album: t.name, trackNo: Number(m[1]) || n + 1, duration: null, art: null,
      link: fileUrl, license: null, origin: 'Torrent', plays: 0, variants };
  });
}

export async function torrentAlbum(t, fileUrl = null) {
  const magnet = `magnet:?xt=urn:btih:${t.hash}&dn=${encodeURIComponent(t.name)}${t.trackers.map((x) => `&tr=${encodeURIComponent(x)}`).join('')}${(t.seeds || []).map((x) => `&ws=${encodeURIComponent(x)}`).join('')}`;
  const tracks = torrentTracks(t, { magnet, fileUrl });
  return { album: { kind: 'album', key: `album:torrent:${t.hash}`, src: 'torrent', id: t.hash, title: t.name, artist: '', art: null, origin: 'Torrent', count: tracks.length, link: null }, tracks, magnet,
    webseeded: (t.seeds || []).some((s) => /^https:/.test(s)), notes: t.comment || null };
}
