// Share links: the whole playlist is packed into the URL fragment, so it never
// reaches a server. JSON → deflate-raw → base64url.
import { b64urlEncode, b64urlDecode, genArt } from './util.js';
import { audiusVariants } from './sources/audius.js';
import { jamendoVariants, jamendoCover, ccmixterVariants } from './sources/openverse.js';
import { radioVariants } from './sources/radio.js';

const CODES = { audius: 'a', archive: 'i', jamendo: 'j', ccmixter: 'c', commons: 'w', radio: 'r' };
const SRC_OF = Object.fromEntries(Object.entries(CODES).map(([k, v]) => [v, k]));

export function toStub(t) {
  const code = CODES[t.src];
  if (!code) return null;
  const base = [code, t.id, t.title || '', t.artist || '', Math.round(t.duration || 0)];
  switch (t.src) {
    case 'archive': return [...base, t.file];
    case 'jamendo': return t.albumId ? [...base, t.albumId] : base;
    case 'ccmixter': return [...base, t.variants?.[0]?.url || t.extra || ''];
    case 'radio': {
      const v = t.variants?.[0] || {};
      const extra = t.extra || [v.url, v.codec, v.kbps || 0];
      return [...base, extra];
    }
    default: return base;
  }
}

export function fromStub(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const [code, id, title, artist, dur, extra] = arr;
  const src = SRC_OF[code];
  if (!src || id == null) return null;
  const t = {
    src,
    id: String(id),
    title: title || '—',
    artist: artist || '',
    duration: dur || null,
    stub: true,
    variants: [],
  };
  switch (src) {
    case 'audius':
      t.key = `audius:${t.id}`;
      t.origin = 'Audius';
      t.variants = audiusVariants(t.id);
      break;
    case 'archive':
      t.file = String(extra || '');
      t.key = `archive:${t.id}/${t.file}`;
      t.origin = 'Internet Archive';
      t.art = `https://archive.org/services/img/${encodeURIComponent(t.id)}`;
      t.link = `https://archive.org/details/${encodeURIComponent(t.id)}`;
      break;
    case 'jamendo':
      t.key = `jamendo:${t.id}`;
      t.albumId = extra ? String(extra) : null;
      t.art = jamendoCover(t.albumId);
      t.origin = 'Jamendo';
      t.link = `https://www.jamendo.com/track/${t.id}`;
      t.variants = jamendoVariants(t.id);
      t.stub = false;
      break;
    case 'ccmixter':
      t.key = `ccmixter:${t.id}`;
      t.extra = extra;
      t.origin = 'ccMixter';
      t.variants = ccmixterVariants(extra);
      t.stub = false;
      break;
    case 'commons':
      t.key = `commons:${t.id}`;
      t.origin = 'Wikimedia Commons';
      t.link = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(t.id)}`;
      break;
    case 'radio': {
      const [url, codec, kbps] = Array.isArray(extra) ? extra : [];
      t.key = `radio:${t.id}`;
      t.extra = [url, codec, kbps];
      t.live = true;
      t.duration = null;
      t.origin = 'Radio Browser';
      t.variants = radioVariants(url, codec, kbps);
      t.stub = false;
      break;
    }
  }
  if (!t.art && src !== 'radio') t.art = null;
  return t;
}

async function pipe(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodePayload(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') {
    try { return 'z' + b64urlEncode(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* fall through */ }
  }
  return 'j' + b64urlEncode(bytes);
}

export async function decodePayload(str) {
  const kind = str[0];
  let bytes = b64urlDecode(str.slice(1));
  if (kind === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (kind !== 'j') throw new Error('Unknown payload');
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function reelLink(name, tracks) {
  const payload = await encodePayload({ v: 1, n: name, t: tracks.map(toStub).filter(Boolean) });
  return `${location.origin}${location.pathname}#r=${payload}`;
}

export async function readReelFromHash(hash = location.hash) {
  const m = /^#r=([A-Za-z0-9_-]+)/.exec(hash);
  if (!m) return null;
  const data = await decodePayload(m[1]);
  if (!data || !Array.isArray(data.t)) throw new Error('Bad reel');
  return { name: String(data.n || '').slice(0, 120), tracks: data.t.map(fromStub).filter(Boolean) };
}

export function artFor(track) {
  return track?.art || genArt(track?.key || track?.title || 'x');
}
