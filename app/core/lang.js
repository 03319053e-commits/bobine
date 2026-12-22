// Cross-language search. Open catalogues are mostly labelled in English, so a
// query in Chinese, Japanese or Korean is also looked up under its usual Latin
// name: 肖邦夜曲 → "Chopin Nocturne". Composers, works and everyday music words come
// from built-in lists, everybody else from Wikidata.
import { getJSON } from './http.js';
import { hasCJK, norm, ZH_TERMS } from './text.js';
import { composerIn, formOf, workOf, ZH_COMPOSERS, ZH_WORKS } from './composers.js';

const MUSICAL = /sing|music|compos|band|rapper|pianist|violin|cellist|guitar|conductor|orchestra|duo|trio|quartet|quintet|\bdj\b|songwriter|record|album|song|genre|producer|vocal|idol|group|opera|symphon|instrument|drummer|bassist|saxophon|trumpet|jazz|rock|pop|folk|label|festival|soundtrack/i;

const word = (w) => (hasCJK(w) ? ZH_TERMS[w] || ZH_COMPOSERS[w] || ZH_WORKS[w.replace(/[“”"《》]/g, '')] || formOf(w) : w);

/** What the built-in lists know, or null if a word is beyond them. */
export function translateLocal(q) {
  if (!hasCJK(q)) return null;
  const text = q.trim();
  const whole = word(text.replace(/\s+/g, ''));
  if (whole) return whole;
  const c = composerIn(text);
  if (c) {
    const rest = c.rest.split(' ').filter(Boolean).map((w) => workOf(c.composer, w) || word(w)).filter(Boolean).join(' ');
    // "Bach" + "Bach Cello Suite" says Bach once.
    const own = ` ${norm(c.composer.short)} `;
    return ` ${norm(rest)} `.startsWith(own) ? rest : `${c.composer.short} ${rest}`.trim();
  }
  const words = text.split(/\s+/).map(word);
  return words.every(Boolean) ? words.join(' ') : null;
}

export async function translate(q, { signal } = {}) {
  if (!hasCJK(q)) return null;
  const here = translateLocal(q);
  if (here) return here;
  const language = /[\u3040-\u30ff]/.test(q) ? 'ja' : /[\uac00-\ud7af]/.test(q) ? 'ko' : 'zh';
  const p = new URLSearchParams({ action: 'wbsearchentities', search: q.trim(), language, uselang: 'en', type: 'item', limit: '8', format: 'json', origin: '*' });
  const j = await getJSON(`https://www.wikidata.org/w/api.php?${p}`, { signal, timeout: 5000 });
  const hit = (j.search || []).find((e) => e.label && !hasCJK(e.label) && MUSICAL.test(e.description || ''));
  if (hit) return hit.label;
  // "周杰伦 钢琴" → translate the parts we know.
  const parts = q.trim().split(/\s+/).filter(hasCJK).map(word).filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}
