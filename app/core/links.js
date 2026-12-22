// Recognise links. Forum posts, federated posts, pasted addresses and artists'
// official pages all go through here and come out as something playable, an
// album, a file to import, or nothing.
//
// Commercial platforms are only ever played through their own official embedded
// player, picture and all. We never pull audio out of them.
import { AUDIO_EXT, MIME_BY_EXT, extOf } from './formats.js';
import { albumKey, ORIGINS } from './model.js';
import { jamendoVariants } from './sources/openverse.js';

const clean = (s) => decodeURIComponent(s || '').replace(/[?#].*$/, '');

/** url → { type, … } or null. */
export function recognise(input) {
  const raw = String(input || '').trim();
  if (/^magnet:\?/i.test(raw)) return { type: 'magnet', url: raw };
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.host.replace(/^(www|m)\./, '').toLowerCase();
  const path = u.pathname;
  const seg = path.split('/').filter(Boolean);
  const q = u.searchParams;

  if (host === 'youtu.be' && seg[0]) return { type: 'embed', provider: 'youtube', id: seg[0], start: parseInt(q.get('t'), 10) || 0 };
  if (/^(music\.)?youtube(-nocookie)?\.com$/.test(host)) {
    const id = q.get('v') || (/^(shorts|embed|live|v)$/.test(seg[0]) ? seg[1] : null);
    const list = q.get('list');
    if (id && id !== 'videoseries') return { type: 'embed', provider: 'youtube', id, list: list || null, start: parseInt(q.get('t'), 10) || 0 };
    if (list) return { type: 'embed', provider: 'youtube', id: null, list };
    if (seg[0] === 'channel' && /^UC/.test(seg[1] || '')) return { type: 'embed', provider: 'youtube', id: null, list: 'UU' + seg[1].slice(2), channel: seg[1] };
    return null;
  }
  if (host === 'soundcloud.com' && seg.length >= 2 && !/^(discover|search|you|charts|stream)$/.test(seg[0])) return { type: 'embed', provider: 'soundcloud', id: `${seg.slice(0, seg[1] === 'sets' ? 3 : 2).join('/')}` };
  if (host === 'mixcloud.com' && seg.length >= 2 && !/^(genres|discover|search|live)$/.test(seg[0])) return { type: 'embed', provider: 'mixcloud', id: `/${seg[0]}/${seg[1]}/` };
  if (host === 'vimeo.com' && /^\d+$/.test(seg[0] || '')) return { type: 'embed', provider: 'vimeo', id: seg[0] };
  if (host === 'open.spotify.com') { const s = seg[0]?.startsWith('intl-') ? seg.slice(1) : seg; if (/^(track|album|playlist|episode|show|artist)$/.test(s[0]) && s[1]) return { type: 'embed', provider: 'spotify', id: `${s[0]}/${s[1]}` }; }
  if (host === 'bandcamp.com' && seg[0] === 'EmbeddedPlayer') return { type: 'embed', provider: 'bandcamp', id: raw };

  if (host === 'archive.org' && /^(details|embed)$/.test(seg[0]) && seg[1]) return { type: 'album', src: 'archive', id: decodeURIComponent(seg[1]) };
  if (host === 'archive.org' && seg[0] === 'download' && seg[1] && !AUDIO_EXT.test(path) && !/\.torrent$/.test(path)) return { type: 'album', src: 'archive', id: decodeURIComponent(seg[1]) };
  if (host === 'audius.co' && seg.length >= 1 && !/^(trending|explore|feed|search)$/.test(seg[0])) return { type: 'audius', url: `https://audius.co/${seg.join('/')}`, deep: seg.length };
  if (host === 'hearthis.at' || host === 'hearthis.app') {
    if (seg[0] === 'set' && seg[1]) return { type: 'album', src: 'hearthis', id: seg[1] };
    if (seg.length >= 2 && !/^(categories|search|page)$/.test(seg[0])) return { type: 'stub', src: 'hearthis', id: `${seg[0]}/${seg[1]}` };
    if (seg.length === 1) return { type: 'artist', src: 'hearthis', id: seg[0], name: seg[0] };
  }
  if (host === 'wavlake.com' && seg[1]) { if (seg[0] === 'track') return { type: 'stub', src: 'wavlake', id: seg[1] }; if (seg[0] === 'album') return { type: 'album', src: 'wavlake', id: seg[1] }; }
  if (host === 'jamendo.com' && seg[0] === 'track' && seg[1]) return { type: 'stub', src: 'jamendo', id: seg[1] };
  if (host === 'commons.wikimedia.org' && /^File:/.test(clean(seg[1]))) return { type: 'stub', src: 'commons', id: clean(seg[1]).slice(5).replace(/_/g, ' ') };
  if (host === 'loc.gov' && /jukebox-\d+/.test(path)) return { type: 'stub', src: 'loc', id: /jukebox-\d+/.exec(path)[0] };
  const pt = /^\/(?:w|videos\/(?:watch|embed))\/([0-9a-zA-Z-]{20,36})/.exec(path);
  if (pt) return { type: 'stub', src: 'peertube', id: `${u.host}/${pt[1]}` };

  if (/\.torrent$/i.test(path)) return { type: 'torrent', url: raw };
  if (/\.(m3u8?|pls|xspf)$/i.test(path)) return { type: 'list', url: raw, ext: extOf(path) };
  if (AUDIO_EXT.test(path)) return { type: 'file', url: raw, ext: extOf(path) };
  if (/\.(rss|xml|atom)$/i.test(path) || /\/(feed|rss|podcast)\/?$/i.test(path)) return { type: 'feed', url: raw };
  return { type: 'page', url: raw, host };
}

export const EMBED_NAMES = { youtube: 'YouTube', soundcloud: 'SoundCloud', mixcloud: 'Mixcloud', vimeo: 'Vimeo', spotify: 'Spotify', bandcamp: 'Bandcamp' };

export function embedTrack(e, meta = {}) {
  const name = EMBED_NAMES[e.provider];
  return {
    kind: meta.kind || 'track', key: `${e.provider}:${e.id || e.list}`, src: e.provider, id: String(e.id || e.list),
    title: meta.title || name, untitled: !meta.title || undefined, artist: meta.artist || '', artistRef: meta.artistRef || null, album: null, duration: meta.duration || null,
    art: meta.art || (e.provider === 'youtube' && e.id ? `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg` : null),
    link: meta.link || null, license: null, origin: name, date: meta.date || null, plays: meta.plays || 0,
    variants: [{ id: 'embed', codec: name, url: '', mime: '', cors: false, embed: { provider: e.provider, id: e.id || null, list: e.list || null, start: e.start || 0 } }],
  };
}

const nameFromFile = (u) => { try { return decodeURIComponent(u.split('/').pop().replace(/[?#].*$/, '')).replace(/\.[a-z0-9]+$/i, '').replace(/[_+]+/g, ' ').trim(); } catch { return u; } };

export function fileTrack(url, meta = {}) {
  const ext = extOf(new URL(url).pathname);
  const codec = { mp3: 'MP3', flac: 'FLAC', ogg: 'OGG', oga: 'OGG', opus: 'OPUS', m4a: 'AAC', aac: 'AAC', wav: 'WAV', aif: 'AIFF', aiff: 'AIFF', mp4: 'MP4', webm: 'WEBM', weba: 'WEBM' }[ext] || 'AUDIO';
  return {
    kind: meta.kind || 'track', key: `link:${url}`, src: 'link', id: url, title: meta.title || nameFromFile(url), artist: meta.artist || '', album: meta.album || null,
    duration: meta.duration || null, art: meta.art || null, link: meta.link || url, license: meta.license || null, origin: meta.origin || new URL(url).host.replace(/^www\./, ''),
    date: meta.date || null, desc: meta.desc || null, chapters: meta.chapters || null, plays: 0,
    // Plain http can't load inside an https page; try the secure address.
    variants: [{ id: 'file', codec, lossless: /FLAC|WAV|AIFF/.test(codec), kbps: meta.kbps || null, url: url.replace(/^http:/, 'https:'), mime: meta.mime || MIME_BY_EXT[ext] || '', cors: meta.cors ?? true }],
  };
}

/** Turn a recognised link into a Track or Album we can show, or null for ordinary web pages. */
export function mediaFrom(url, meta = {}) {
  const r = typeof url === 'string' ? recognise(url) : url;
  if (!r) return null;
  if (r.type === 'embed') return embedTrack(r, { link: typeof url === 'string' ? url : null, ...meta });
  if (r.type === 'file') return fileTrack(r.url, meta);
  if (r.type === 'album') return { kind: 'album', key: albumKey(r.src, r.id), src: r.src, id: r.id, title: meta.title || r.id, artist: meta.artist || '', art: r.src === 'archive' ? `https://archive.org/services/img/${encodeURIComponent(r.id)}` : meta.art || null, link: url, origin: ORIGINS[r.src] };
  if (r.type === 'stub') {
    const jam = r.src === 'jamendo';
    return { kind: r.src === 'peertube' ? 'video' : 'track', key: `${r.src}:${r.id}`, src: r.src, id: r.id, title: meta.title || r.id, artist: meta.artist || '', duration: meta.duration || null,
      art: meta.art || null, link: typeof url === 'string' ? url : null, origin: r.src === 'peertube' ? r.id.split('/')[0] : ORIGINS[r.src], license: null, plays: 0, stub: !jam, variants: jam ? jamendoVariants(r.id) : [] };
  }
  return null;
}

/** Every http(s) address inside a piece of text or markdown. */
export const urlsIn = (text) => [...new Set(String(text || '').match(/https?:\/\/[^\s<>"')\]]+/g) || [])].map((u) => u.replace(/[.,;:!?]+$/, ''));
