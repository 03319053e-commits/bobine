// Audio variants: what the browser can play, how to rank them, how to label them.
//
// A variant looks like:
// { id, codec: 'FLAC'|'MP3'|'OGG'|'OPUS'|'AAC'|'WAV'|..., kbps, est, vbr,
//   lossless, bits, rate, url, mime, cors, live }

export const PREFS = ['eco', 'high', 'lossless'];

const probe = typeof document !== 'undefined' ? document.createElement('audio') : null;
const playCache = new Map();

export function canPlay(v) {
  const mime = typeof v === 'string' ? v : v?.mime;
  if (!mime || !probe) return true;
  if (!playCache.has(mime)) {
    let ok = probe.canPlayType(mime) !== '';
    // Some browsers answer '' for codec-qualified ogg strings while still playing them.
    if (!ok && mime.startsWith('audio/ogg')) ok = probe.canPlayType('audio/ogg') !== '';
    playCache.set(mime, ok);
  }
  return playCache.get(mime);
}

function losslessScore(v) {
  return (v.bits || 16) * 1e6 + (v.rate || 44100);
}

/** All variants, best first for the given preference. Unplayable ones go last. */
export function rankVariants(variants, pref = 'high') {
  const list = [...(variants || [])];
  const playable = list.filter((v) => canPlay(v));
  const rest = list.filter((v) => !canPlay(v));
  const lossless = playable.filter((v) => v.lossless).sort((a, b) => losslessScore(b) - losslessScore(a));
  const lossy = playable.filter((v) => !v.lossless);
  // A server-side transcode can't sound better than the lossy file it was made
  // from, so `q` caps its effective quality; originals win ties.
  const quality = (v) => v.q ?? v.kbps ?? 128;
  const lossyDesc = [...lossy].sort((a, b) => (quality(b) - quality(a)) || ((a.derived ? 1 : 0) - (b.derived ? 1 : 0)));
  const lossyAsc = [...lossy].sort((a, b) => (a.kbps || 128) - (b.kbps || 128));
  let ordered;
  if (pref === 'lossless') ordered = [...lossless, ...lossyDesc];
  else if (pref === 'eco') ordered = [...lossyAsc, ...[...lossless].reverse()];
  else ordered = [...lossyDesc, ...lossless];
  return [...ordered, ...rest];
}

export function pickVariant(variants, pref) {
  return rankVariants(variants, pref)[0] || null;
}

export function hasLossless(track) {
  if (track?.kind === 'album') return !!track.lossless;
  return (track?.variants || []).some((v) => v.lossless && canPlay(v));
}

export function bestVariant(track) {
  return rankVariants(track?.variants, 'lossless')[0] || null;
}

function kbpsText(v) {
  if (!v.kbps) return '';
  if (v.kbps >= 1000) return `${v.est ? '≈' : ''}${(v.kbps / 1000).toFixed(1)} Mbps`;
  return `${v.est ? '≈' : ''}${Math.round(v.kbps)}k`;
}

/** Short badge text, e.g. "FLAC 24", "MP3 320", "OGG ≈112k". */
export function badgeText(v) {
  if (!v) return '';
  if (v.lossless) {
    if (v.bits && v.bits !== 16) return `${v.codec} ${v.bits}`;
    if (v.rate && v.rate > 48000) return `${v.codec} ${Math.round(v.rate / 1000)}k`;
    return v.codec;
  }
  if (v.vbr && !v.kbps) return `${v.codec} VBR`;
  if (v.kbps) return `${v.codec} ${v.est || v.vbr ? '≈' : ''}${Math.round(v.kbps)}`;
  return v.codec;
}

/** Longer description for the now-playing panel. */
export function detailText(v) {
  if (!v) return '';
  const parts = [v.codec];
  if (v.lossless) {
    if (v.bits) parts.push(`${v.bits} bit`);
    if (v.rate) parts.push(`${(v.rate / 1000).toFixed(v.rate % 1000 ? 1 : 0)} kHz`);
    if (v.kbps) parts.push(kbpsText(v));
  } else {
    if (v.vbr) parts.push('VBR');
    if (v.kbps) parts.push(kbpsText(v));
  }
  if (v.live) parts.push('LIVE');
  return parts.join(' ');
}
