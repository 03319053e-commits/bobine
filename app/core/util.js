// Pure helpers shared by the page and the search worker. Nothing here touches the DOM.

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const pad2 = (n) => String(n).padStart(2, '0');
export const sleep = (ms, signal) => new Promise((res, rej) => {
  const id = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(id); rej(signal.reason); }, { once: true });
});

export function fmtTime(s) {
  if (!Number.isFinite(s) || s < 0) return '–:––';
  s = Math.floor(s);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return hh ? `${hh}:${pad2(mm)}:${pad2(ss)}` : `${mm}:${pad2(ss)}`;
}

/** Parse "05:14", "1:02:03" or "314.5" into seconds. */
export function parseLength(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;
    return parts.reduce((acc, n) => acc * 60 + n, 0);
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export function hashStr(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function asText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  return String(v);
}

export function httpsOnly(url) {
  if (!url) return null;
  if (url.startsWith('https://')) return url;
  if (url.startsWith('http://')) return 'https://' + url.slice(7);
  if (url.startsWith('//')) return 'https:' + url;
  return null;
}

export const hostOf = (url) => { try { return new URL(url).host.replace(/^www\./, ''); } catch { return ''; } };

/** Natural compare for file names like d1t2 vs d1t10. */
export const naturalCompare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

export function uniqBy(list, keyOf) {
  const seen = new Set();
  return list.filter((x) => {
    const k = keyOf(x);
    if (k == null || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function shuffled(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function b64urlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const artCache = new Map(); let ink = { dark: '#1E3FB8', light: '#E9EEFA', on: '#F5F7FB' };
/** The colours for covers drawn from now on. */
export function tint(c) { if (c.dark === ink.dark && c.light === ink.light) return; ink = { ...ink, ...c }; artCache.clear(); }
/** Deterministic cover for tracks without artwork: wound tape seen edge-on. */
export function genArt(seed) {
  if (artCache.has(seed)) return artCache.get(seed);
  const r = rng(hashStr(seed || 'bobine'));
  const dark = r() < 0.45;
  const bg = dark ? ink.dark : ink.light;
  const fg = dark ? ink.on : ink.dark;
  const cx = (15 + r() * 70).toFixed(1);
  const cy = (15 + r() * 70).toFixed(1);
  let rings = '';
  let rad = 4 + r() * 10;
  while (rad < 140) {
    const w = 0.8 + r() * 4.5;
    rings += `<circle cx="${cx}" cy="${cy}" r="${rad.toFixed(1)}" fill="none" stroke="${fg}" stroke-width="${w.toFixed(1)}" opacity="${(0.35 + r() * 0.65).toFixed(2)}"/>`;
    rad += w + 2.5 + r() * 9;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>${rings}</svg>`;
  const uri = 'data:image/svg+xml,' + encodeURIComponent(svg);
  artCache.set(seed, uri);
  if (artCache.size > 600) artCache.delete(artCache.keys().next().value);
  return uri;
}
