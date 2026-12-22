// Cross-language search. Open catalogues are mostly labelled in English, so a
// query in Chinese, Japanese or Korean is also looked up under its usual Latin
// name: 巴赫 → Johann Sebastian Bach. Names come from Wikidata, everyday music
// words from a built-in list.
import { getJSON } from './http.js';
import { hasCJK, ZH_TERMS } from './text.js';

const MUSICAL = /sing|music|compos|band|rapper|pianist|violin|cellist|guitar|conductor|orchestra|duo|trio|quartet|quintet|\bdj\b|songwriter|record|album|song|genre|producer|vocal|idol|group|opera|symphon|instrument|drummer|bassist|saxophon|trumpet|jazz|rock|pop|folk|label|festival|soundtrack/i;

export async function translate(q, { signal } = {}) {
  if (!hasCJK(q)) return null;
  const words = q.trim().split(/\s+/);
  if (words.every((w) => ZH_TERMS[w] || !hasCJK(w))) return words.map((w) => ZH_TERMS[w] || w).join(' ');
  const language = /[\u3040-\u30ff]/.test(q) ? 'ja' : /[\uac00-\ud7af]/.test(q) ? 'ko' : 'zh';
  const p = new URLSearchParams({ action: 'wbsearchentities', search: q.trim(), language, uselang: 'en', type: 'item', limit: '8', format: 'json', origin: '*' });
  const j = await getJSON(`https://www.wikidata.org/w/api.php?${p}`, { signal, timeout: 5000 });
  const hit = (j.search || []).find((e) => e.label && !hasCJK(e.label) && MUSICAL.test(e.description || ''));
  if (hit) return hit.label;
  // "周杰伦 钢琴" → translate the parts we know.
  const parts = words.map((w) => ZH_TERMS[w]).filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}
