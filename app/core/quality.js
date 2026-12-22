// Audio variants: what the browser can play, how to rank them, how to label them.

export const PREFS = ['eco', 'high', 'lossless'];

const probe = typeof document !== 'undefined' ? document.createElement('audio') : null;
const playCache = new Map();
export function canPlay(v) {
  if (v?.embed || v?.torrent) return true;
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

const losslessScore = (v) => (v.bits || 16) * 1e6 + (v.rate || 44100);

/** All variants, best first for the given preference. Unplayable ones go last. */
export function rankVariants(variants, pref = 'high') {
  const list = [...(variants || [])];
  const playable = list.filter(canPlay);
  const rest = list.filter((v) => !canPlay(v));
  const lossless = playable.filter((v) => v.lossless).sort((a, b) => losslessScore(b) - losslessScore(a));
  const lossy = playable.filter((v) => !v.lossless);
  // A server-side transcode can't sound better than the lossy file it was made
  // from, so `q` caps its effective quality; originals win ties.
  const quality = (v) => v.q ?? v.kbps ?? (v.film ? 100 : 128);
  const lossyDesc = [...lossy].sort((a, b) => (quality(b) - quality(a)) || ((a.derived ? 1 : 0) - (b.derived ? 1 : 0)));
  const lossyAsc = [...lossy].sort((a, b) => (a.film ? 1 : 0) - (b.film ? 1 : 0) || (a.kbps || 128) - (b.kbps || 128));
  let ordered;
  if (pref === 'lossless') ordered = [...lossless, ...lossyDesc];
  else if (pref === 'eco') ordered = [...lossyAsc, ...[...lossless].reverse()];
  else ordered = [...lossyDesc, ...lossless];
  // Peer-to-peer copies are a last resort when the same file is on a server.
  ordered.sort((a, b) => (a.torrent ? 1 : 0) - (b.torrent ? 1 : 0));
  return [...ordered, ...rest];
}

export const hasLossless = (t) => (t?.kind === 'album' ? !!t.lossless : (t?.variants || []).some((v) => v.lossless && canPlay(v)));
export const bestVariant = (t) => rankVariants(t?.variants, 'lossless')[0] || null;

const kbpsText = (v) => (!v.kbps ? '' : v.kbps >= 1000 ? `${v.est ? '≈' : ''}${(v.kbps / 1000).toFixed(1)} Mbps` : `${v.est ? '≈' : ''}${Math.round(v.kbps)}k`);

/** Short badge text, e.g. "FLAC 24", "MP3 320", "OGG ≈112". */
export function badgeText(v) {
  if (!v) return '';
  if (v.embed) return v.codec;
  if (v.torrent) return `${v.codec} P2P`;
  if (v.film && v.height) return `${v.codec} ${v.height}p`;
  if (v.lossless) {
    if (v.bits && v.bits !== 16) return `${v.codec} ${v.bits}`;
    if (v.rate && v.rate > 48000) return `${v.codec} ${Math.round(v.rate / 1000)}k`;
    return v.codec;
  }
  if (v.vbr && !v.kbps) return `${v.codec} VBR`;
  if (v.kbps) return `${v.codec} ${v.est || v.vbr ? '≈' : ''}${Math.round(v.kbps)}`;
  return v.codec;
}

/** Longer description for tooltips. */
export function detailText(v) {
  if (!v) return '';
  const parts = [v.codec];
  if (v.lossless) { if (v.bits) parts.push(`${v.bits} bit`); if (v.rate) parts.push(`${(v.rate / 1000).toFixed(v.rate % 1000 ? 1 : 0)} kHz`); } else if (v.vbr) parts.push('VBR');
  if (v.kbps) parts.push(kbpsText(v));
  if (v.size) parts.push(`${(v.size / 1048576).toFixed(1)} MB`);
  return parts.join(' ');
}
