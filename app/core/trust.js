// Which uploads do we believe?
//
// Anyone can put a commercial album on an open archive and tick "public domain". A
// licence only means something when it comes from somebody who could grant it, so
// community uploads have to pass three tests before they show up in a search:
//   1. not from a collection that is known for rips;
//   2. not titled like a rip;
//   3. not credited to an artist who is plainly under contract (data/known.json,
//      made from ListenBrainz's open listening statistics).
// Curated collections (concert archives that bands agreed to, netlabels) skip this.
import { norm, hasCJK } from './text.js';

let load = null;
export function knownArtists() {
  load ??= fetch(new URL('../../data/known.json', import.meta.url)).then((r) => r.json()).then((j) => new Set(j.names)).catch(() => { load = null; return new Set(); });
  return load;
}

const RIP = /\b(cd|vinyl|lp|dvd|web|tape|cassette|hi-?res|dsd|sacd)[ -]?rip(s|ped)?\b|\bfull[ -]album\b|\bdiscograph|\bgreatest hits\b|\b(320|256)\s?kbps\b|\[(flac|album|cat[ .#]?\s?\w|\d{2}[- ]?bit)|\[\s*album\s*\]|\b(deluxe|expanded|anniversary|remastered) (edition|version)\b|\b(16|24)[ -]?bit\b.*\b\d{2,3}(\.\d)?\s?k?hz\b|专辑合集|無損|无损合集|全集打包/i;
export const isRip = (title) => RIP.test(String(title || ''));

/** "Radiohead, Nigel Godrich" or "Jay 周杰伦": does it name somebody on the list? */
export function namesKnown(who, known) {
  for (const part of String(who || '').split(/\s*(?:[,;/&|]| feat\.? | ft\.? | and | with | x )\s*/i)) {
    const n = norm(part);
    if (!n) continue;
    if (known.has(n)) return true;
    if (hasCJK(n) && n.split(' ').some((w) => w.length > 1 && hasCJK(w) && known.has(w))) return true;
  }
  return false;
}

const OWN_TAKE = /\b(cover(s|ed)?|tribute|remix|rmx|bootleg|mashup|karaoke|version|plays?|played|playing|piano|guitar|8[- ]?bit|parody|reaction|review|talk|interview|documentary|podcast|lesson|tutorial)\b|翻唱|致敬|钢琴|吉他/i;
/** "Radiohead - Creep", unless it says it is somebody's own take on it. */
export function titledKnown(title, known) {
  const m = /^(.{2,60}?)\s+[-–—]\s+/.exec(String(title || ''));
  return !!m && !OWN_TAKE.test(title) && namesKnown(m[1], known);
}

const RIP_COLLECTIONS = /^(hifidelity|the-vinyl-box|folksoundomy|roiocollection|cratediggers|emiliosunforgottenmusic|vinyl|cdbbsarchive|unlockedrecordings|bootleg)/;
const CURATED = new Set(['etree', 'netlabels', 'freemusicarchive']);

/** One search result of the Internet Archive. `lastFree`: last year whose recordings are out of copyright. */
export function trustItem(d, known, lastFree) {
  const cols = [].concat(d.collection || []);
  if (cols.some((c) => CURATED.has(c))) return true;
  const year = Number(String(d.date || '').slice(0, 4)) || 0;
  if (cols.includes('78rpm')) return year > 0 && year <= lastFree;
  if (cols.some((c) => RIP_COLLECTIONS.test(c))) return false;
  // The public-domain *mark* is for works that are old. On anything newer it is a guess.
  if (/publicdomain\/mark/.test(String(d.licenseurl || '')) && !(year && year <= lastFree)) return false;
  const title = [].concat(d.title || []).join(' ');
  return !isRip(title) && !namesKnown([].concat(d.creator || []).join(', '), known) && !titledKnown(title, known);
}
