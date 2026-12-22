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

const RIP = /\b(cd|vinyl|lp|dvd|web|tape|cassette|hi-?res|dsd|sacd)[ -]?rip(s|ped)?\b|\bfull[ -]album\b|\bdiscograph|\bgreatest hits\b|\b(320|256)\s?kbps\b|\[(flac|album(?! version)|cat[ .#]?\s?\w|\d{2}[- ]?bit)|\[\s*album\s*\]|\b(deluxe|expanded|anniversary|remastered) (edition|version)\b|\b(16|24)[ -]?bit\b.*\b\d{2,3}(\.\d)?\s?k?hz\b|专辑合集|無損|无损合集|全集打包/i;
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

/** "周̤̮杰̤̮伦̤̮": marks stacked on Chinese characters are there to slip past filters like this one. */
const MASK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}](?:[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20df\ufe20-\ufe2f]|[\u200b-\u200f\u2060-\u2064\ufeff](?=[\p{Script=Han}]))/gu;
export function isMasked(s) { const m = String(s || '').match(MASK); return !!m && (m.length > 2 || m.some((x) => !/[\u200b-\u200f\u2060-\u2064\ufeff]/.test(x))); }

const pieces = (title) => String(title || '').replace(/\s+[-–—]\s+|[－_~～《》〈〉「」『』【】|｜:：()（）[\]]|(?<=[\u3040-\u9fff\uac00-\ud7af])\s*[-–—]|[-–—]\s*(?=[\u3040-\u9fff\uac00-\ud7af])/g, ',');
const longNames = new WeakMap();
/** Is somebody on the list named anywhere in this title? 周杰伦-晴天, 晴天 - 周杰伦, 《晴天》周杰伦, 林俊杰江南. */
export function mentionsKnown(title, known) {
  if (namesKnown(pieces(title), known)) return true;
  if (!hasCJK(title)) return false;
  if (!longNames.has(known)) longNames.set(known, [...known].filter((n) => n.length > 2 && !n.includes(' ') && hasCJK(n)));
  const s = norm(title);
  return longNames.get(known).some((n) => s.includes(n));
}

const OWN_TAKE = /\b(cover(s|ed)?|tribute|remix|rmx|bootleg|mashup|karaoke|version|plays?|played|playing|piano|guitar|8[- ]?bit|parody|reaction|review|talk|interview|documentary|podcast|lesson|tutorial)\b|翻唱|致敬|钢琴|吉他/i;
/** "Radiohead - Creep", unless it says it is somebody's own take on it. */
export function titledKnown(title, known) {
  if (hasCJK(title)) return !OWN_TAKE.test(title) && namesKnown(pieces(title), known);
  const m = /^(.{2,60}?)(?:\s+[-–—]|:)\s+/.exec(String(title || ''));
  return !!m && !OWN_TAKE.test(title) && namesKnown(m[1], known);
}

// Podcast directories are open to anybody as well. Real shows talk, or mix; what gets
// re-uploaded is single songs, in shows with names like "1000 hits of 2026".
const DUMP = /(抖音|快手|网红|全网|单曲|热门|流行|经典|怀旧|车载|粤语|华语|古风|伤感|无损|劲爆|百听不厌|好听|dj).{0,10}(歌曲?|音乐|金曲|老歌|神曲|舞曲|热歌|情歌|榜)|\d{2,4}\s*首|千首|(歌曲|伴奏|音乐)大全|成名曲|\btop\s?\d{2,3}\s?(songs|hits)\b/i;
const COMPILED = /音[乐樂]集|精[选選]|合集|合[辑輯]|金曲|全集|歌曲集|[连連]播|串[烧燒]|伴奏|[专專][辑輯]|\d+\s*首|full album|greatest|best of/i;
const TALK = /访谈|對談|对谈|专访|專訪|乐评|樂評|赏析|賞析|解析|解读|解讀|播客|第\s?\d+\s?[期集]|\b(interview|review|news|episode|ep\.?\s?\d+|talk)\b/i;
export function trustEpisode(e, known) {
  if (isMasked(e.title) || isMasked(e.artist) || isRip(e.title)) return false;
  const show = String(e.artist || '');
  const named = mentionsKnown(e.title, known) && !TALK.test(e.title);
  const song = !(e.duration > 600);
  if (song) return !DUMP.test(show) && (!named || OWN_TAKE.test(e.title));
  if (named && (COMPILED.test(e.title) || DUMP.test(show))) return false;
  // A show that simply carries a star's name: 宫崎骏＆久石让.
  return !(hasCJK(show) && show.split(/\s*[&＆×、和]\s*/).every((p) => p.length < 7) && namesKnown(show.replace(/[＆×和]/g, '&'), known));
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
