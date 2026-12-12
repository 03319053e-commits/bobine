// Openverse (WordPress) indexes Creative Commons audio. We use it for Jamendo
// and ccMixter. Jamendo serves every track as FLAC, Ogg Vorbis and two MP3s.
import { fetchJSON, HttpError, httpsOnly } from '../util.js';

const API = 'https://api.openverse.org/v1/audio/';

export function jamendoVariants(trackId) {
  const u = (f) => `https://prod-1.storage.jamendo.com/?trackid=${encodeURIComponent(trackId)}&format=${f}`;
  return [
    { id: 'flac', codec: 'FLAC', lossless: true, bits: 16, rate: 44100, url: u('flac'), mime: 'audio/flac', cors: true },
    { id: 'mp32', codec: 'MP3', vbr: true, kbps: 210, est: true, url: u('mp32'), mime: 'audio/mpeg', cors: false },
    { id: 'ogg', codec: 'OGG', kbps: 112, est: true, url: u('ogg'), mime: 'audio/ogg; codecs="vorbis"', cors: true },
    { id: 'mp31', codec: 'MP3', kbps: 96, url: u('mp31'), mime: 'audio/mpeg', cors: false },
  ];
}

export const jamendoCover = (albumId) =>
  albumId ? `https://usercontent.jamendo.com?type=album&id=${albumId}&width=300` : null;

export function ccmixterVariants(url, kbps) {
  const u = httpsOnly(url);
  if (!u) return [];
  return [{ id: 'mp3', codec: 'MP3', kbps: kbps || null, est: !kbps, url: u, mime: 'audio/mpeg', cors: false }];
}

function licenseOf(r) {
  if (!r.license) return null;
  if (r.license === 'cc0') return 'CC0';
  if (r.license === 'pdm') return 'Public domain';
  return `CC ${r.license.toUpperCase()}${r.license_version ? ' ' + r.license_version : ''}`;
}

function map(r) {
  const duration = r.duration ? r.duration / 1000 : null;
  const base = {
    title: r.title || '—',
    artist: r.creator || '',
    album: r.audio_set?.title || null,
    duration,
    link: r.foreign_landing_url || null,
    license: licenseOf(r),
  };
  if (r.source === 'jamendo' || r.provider === 'jamendo') {
    const tid = /trackid=(\d+)/.exec(r.url || '')?.[1];
    if (!tid) return null;
    const albumId = /\/album\/(\d+)/.exec(r.audio_set?.foreign_landing_url || '')?.[1] ||
      /[?&]id=(\d+)/.exec(r.audio_set?.url || '')?.[1] || null;
    return {
      ...base,
      key: `jamendo:${tid}`,
      src: 'jamendo',
      id: tid,
      albumId,
      art: httpsOnly(r.audio_set?.url) || jamendoCover(albumId),
      origin: 'Jamendo',
      variants: jamendoVariants(tid),
    };
  }
  if (r.source === 'ccmixter' || r.provider === 'ccmixter') {
    const variants = ccmixterVariants(r.url, r.bit_rate ? Math.round(r.bit_rate / 1000) : null);
    if (!variants.length) return null;
    return {
      ...base,
      key: `ccmixter:${r.id}`,
      src: 'ccmixter',
      id: r.id,
      art: null,
      origin: 'ccMixter',
      variants,
    };
  }
  return null;
}

export class RateLimitError extends Error {}

export async function search(q, { signal } = {}) {
  const url = `${API}?q=${encodeURIComponent(q.slice(0, 200))}&source=jamendo,ccmixter&page_size=20&mature=false`;
  try {
    const j = await fetchJSON(url, { signal });
    return (j.results || []).map(map).filter(Boolean);
  } catch (e) {
    if (e instanceof HttpError && e.status === 429) throw new RateLimitError('rate limited');
    throw e;
  }
}

export function resolveJamendo(stub) {
  return {
    ...stub,
    art: stub.art || jamendoCover(stub.albumId),
    origin: 'Jamendo',
    link: stub.link || `https://www.jamendo.com/track/${stub.id}`,
    variants: jamendoVariants(stub.id),
    stub: false,
  };
}
