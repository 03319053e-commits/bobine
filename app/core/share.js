// Share links: a whole playlist packed into the address after the "#", so it never
// reaches a server. JSON → deflate-raw → base64url. Links made by the first
// version of Bobine still open.
import { b64urlEncode, b64urlDecode, httpsOnly } from './util.js';
import { ORIGINS } from './model.js';
import { audiusVariants } from './sources/audius.js';
import { jamendoVariants, jamendoCover, ccmixterVariants } from './sources/openverse.js';
import { radioVariants } from './sources/radio.js';
import { embedTrack, fileTrack } from './links.js';
import { MIME_BY_EXT, extOf } from './formats.js';

const CODES = { audius: 'a', archive: 'i', jamendo: 'j', ccmixter: 'c', commons: 'w', radio: 'r', hearthis: 'h', wavlake: 'v', funkwhale: 'f', loc: 'l', peertube: 'p', podcast: 'd', archivevideo: 'k', commonsvideo: 'n', link: 'u' };
const SRC_OF = Object.fromEntries(Object.entries(CODES).map(([k, v]) => [v, k]));
const EMBEDS = ['youtube', 'soundcloud', 'mixcloud', 'vimeo', 'spotify', 'bandcamp'];

export const shareable = (t) => !!CODES[t.src] || EMBEDS.includes(t.src);

export function toStub(t) {
  const v = t.variants?.[0] || {};
  const base = (code, id = t.id) => [code, id, t.title || '', t.artist || '', Math.round(t.duration || 0)];
  if (EMBEDS.includes(t.src)) return [...base('e', v.embed?.id || t.id), [t.src, v.embed?.list || 0, t.kind === 'show' ? 1 : 0]];
  const code = CODES[t.src];
  if (!code) return null;
  switch (t.src) {
    case 'archive': return t.past ? [...base(code), t.file || '', t.past, t.date || 0] : [...base(code), t.file];
    case 'jamendo': return t.albumId ? [...base(code), t.albumId] : base(code);
    case 'ccmixter': return [...base(code), v.url || t.extra || ''];
    case 'radio': return [...base(code), t.extra || [v.url, v.codec, v.kbps || 0]];
    case 'podcast': return [...base(code), v.url];
    case 'link': return t.art && !t.art.startsWith('data:') && t.art.length < 200 ? [...base(code), t.art] : base(code);
    default: return base(code);
  }
}

export function fromStub(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const [code, id, title, artist, dur, extra] = arr;
  if (id == null) return null;
  if (code === 'e') {
    const [provider, list, show] = Array.isArray(extra) ? extra : [];
    if (!EMBEDS.includes(provider)) return null;
    // Only ever build players from ids; a shared link can't smuggle in an address.
    if (provider === 'bandcamp' && !/^https:\/\/bandcamp\.com\/EmbeddedPlayer\//.test(id)) return null;
    return embedTrack({ provider, id: list && id === list ? null : String(id), list: list || null }, { title, artist, duration: dur || null, kind: show ? 'show' : 'track' });
  }
  const src = SRC_OF[code];
  if (!src) return null;
  if (src === 'link') {
    const url = httpsOnly(String(id));
    if (!url || !/^https:\/\/[^\s]+$/.test(url)) return null;
    return fileTrack(url, { title, artist, duration: dur || null, art: typeof extra === 'string' ? httpsOnly(extra) : null });
  }
  const kind = src === 'radio' ? 'station' : src === 'podcast' ? 'show' : /peertube|video/.test(src) ? 'video' : 'track';
  const t = { kind, src, id: String(id), key: `${src}:${id}`, title: title || '—', artist: artist || '', album: null, duration: dur || null, art: null, link: null, license: null, origin: ORIGINS[src], stub: true, variants: [] };
  switch (src) {
    case 'audius': t.variants = audiusVariants(t.id); break;
    case 'archive':
      t.file = String(extra || ''); t.key = t.file ? `archive:${t.id}/${t.file}` : `archive:${t.id}`;
      t.art = `https://archive.org/services/img/${encodeURIComponent(t.id)}`; t.link = `https://archive.org/details/${encodeURIComponent(t.id)}`;
      t.albumRef = { src: 'archive', id: t.id };
      if (/^[a-z]{2,9}$/.test(arr[6] || '')) Object.assign(t, { kind: 'show', past: arr[6], date: /^\d{4}(-\d\d){0,2}$/.test(arr[7] || '') ? arr[7] : null, art: null, albumRef: null }); // an old broadcast
      break;
    case 'jamendo': t.albumId = extra ? String(extra) : null; t.art = jamendoCover(t.albumId); t.link = `https://www.jamendo.com/track/${t.id}`; t.variants = jamendoVariants(t.id); t.stub = false; break;
    case 'ccmixter': t.extra = extra; t.variants = ccmixterVariants(extra); t.stub = false; break;
    case 'commons': t.link = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(t.id)}`; break;
    case 'commonsvideo': t.key = `commons-video:${t.id}`; break;
    case 'archivevideo': t.key = `archive-video:${t.id}`; t.art = `https://archive.org/services/img/${encodeURIComponent(t.id)}`; break;
    case 'radio': { const [u, codec, kbps] = Array.isArray(extra) ? extra : []; t.extra = [u, codec, kbps]; t.live = true; t.duration = null; t.variants = radioVariants(u, codec, kbps); break; } // still a stub: the list of stations knows more
    case 'podcast': { const u = httpsOnly(extra); if (u) { const ext = extOf(new URL(u).pathname) || 'mp3'; t.variants = [{ id: ext, codec: ext === 'm4a' ? 'AAC' : ext.toUpperCase(), kbps: null, url: u, mime: MIME_BY_EXT[ext] || 'audio/mpeg', cors: false }]; t.stub = false; } break; }
    case 'funkwhale': t.variants = [{ id: 'mp3', codec: 'MP3', kbps: null, url: `https://open.audio/api/v2/listen/${t.id}/`, mime: 'audio/mpeg', cors: true }]; t.stub = false; break;
    case 'peertube': t.origin = t.id.split('/')[0]; t.link = `https://${t.origin}/w/${t.id.split('/')[1]}`; break;
    default: break;
  }
  return t;
}

const MAX = 6e6; // a playlist of thousands of tracks is far smaller; a "zip bomb" isn't
async function pipe(bytes, transform) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > MAX) { reader.cancel(); throw new Error('Too large'); } parts.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export async function encodePayload(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') {
    try { return 'z' + b64urlEncode(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* fall through */ }
  }
  return 'j' + b64urlEncode(bytes);
}
export async function decodePayload(str) {
  let bytes = b64urlDecode(str.slice(1));
  if (str[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (str[0] !== 'j') throw new Error('Unknown payload');
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function reelPayload(name, tracks) { return encodePayload({ v: 1, n: name, t: tracks.map(toStub).filter(Boolean) }); }
export async function readReel(payload) {
  const data = await decodePayload(payload);
  if (!data || !Array.isArray(data.t)) throw new Error('Bad playlist link');
  return { name: String(data.n || '').slice(0, 120), tracks: data.t.slice(0, 2000).map(fromStub).filter(Boolean) };
}
