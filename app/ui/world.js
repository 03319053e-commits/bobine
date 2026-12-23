// Countries, languages and hours: how other places are written, and small clocks that
// show what time it is there. Night has a dark face.
import { h, svgOf, icon } from './dom.js';
import { t, lang } from '../i18n.js';

const books = {};
const book = (type, style = 'long') => (books[`${type}.${lang()}.${style}`] ||= new Intl.DisplayNames([lang() === 'zh' ? 'zh-CN' : 'en-GB'], { type, style, fallback: 'code' }));
const GONE = new Set(['SU', 'YU', 'XC', 'DD', 'AH', 'EA', 'XS', 'XM']); // no longer on the map, or never were
export const landName = (cc) => { if (!cc) return ''; if (cc[0] === '@') return t(`cont_${cc.slice(1)}`); if (GONE.has(cc)) return t(`land_${cc}`); try { return book('region', cc === 'HK' || cc === 'MO' ? 'short' : 'long').of(cc); } catch { return cc; } };
export const langName = (code) => { try { const n = book('language').of(code); return n === code ? code.toUpperCase() : n; } catch { return code; } };
/** 芬兰赫尔辛基 / Helsinki, Finland. `x` has a town and a country, or only one of them. */
export function placeName(x) {
  const zh = lang() === 'zh'; const town = x?.town ? (zh ? x.town.zh || x.town.en : x.town.en) : ''; const land = landName(x?.cc);
  if (!town || !land || town === land) return town || land;
  return zh ? (/^[\u3400-\u9fff]/.test(town) ? land + town : `${land} ${town}`) : `${town}, ${land}`;
}
export const styleNames = (x, n = 3) => (x.styles || []).slice(0, n).map((k) => t(`st_${k}`)).join(lang() === 'zh' ? '、' : ', ');

/** 1977-12-23, 1977-12 or 1977, written out. */
export function dateText(d, { year = true } = {}) {
  const m = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?/.exec(d || ''); if (!m) return d || ''; if (!m[2]) return !year ? '' : lang() === 'zh' ? `${m[1]} 年` : m[1];
  if (lang() === 'zh') return [year ? `${m[1]} 年` : '', `${+m[2]} 月`, m[3] ? `${+m[3]} 日` : ''].filter(Boolean).join(' ');
  return new Intl.DateTimeFormat('en-GB', { ...(year ? { year: 'numeric' } : {}), month: 'short', ...(m[3] ? { day: 'numeric' } : {}), timeZone: 'UTC' }).format(Date.UTC(+m[1], m[2] - 1, m[3] || 1));
}

// ---- time elsewhere ---------------------------------------------------------------------

const formats = new Map(); let minute = 0; let known = new Map();
/** [hour, minute, days from here] in a zone, worked out once a minute. */
export function hourIn(tz) {
  const m = Math.floor(Date.now() / 60000); if (m !== minute) { minute = m; known = new Map(); }
  if (known.has(tz)) return known.get(tz);
  if (!formats.has(tz)) { try { formats.set(tz, new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', hourCycle: 'h23', timeZone: tz })); } catch { formats.set(tz, null); } }
  const f = formats.get(tz); if (!f) return null;
  const p = Object.fromEntries(f.formatToParts(m * 60000).map((x) => [x.type, x.value])); const here = new Date(m * 60000).getDate(); let off = p.day - here; if (off > 1) off = -1; if (off < -1) off = 1;
  const v = [+p.hour, +p.minute, off]; known.set(tz, v); return v;
}
export const timeIn = (tz) => { const v = hourIn(tz); return v ? `${String(v[0]).padStart(2, '0')}:${String(v[1]).padStart(2, '0')}` : ''; };
export const dayWord = (tz) => { const v = hourIn(tz); return !v || !v[2] ? '' : t(v[2] > 0 ? 'tomorrow' : 'yesterday'); };

const FACE = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle class="cf" cx="16" cy="16" r="14.6"/><path class="ct" d="M16 3.2v2.6M16 26.2v2.6M3.2 16h2.6M26.2 16h2.6"/><path class="ch" d="M16 18V9.2"/><path class="cm" d="M16 19V5.4"/><circle class="cd" cx="16" cy="16" r="1.5"/></svg>';
/** A hand from `tail` behind the middle to `tip`. Drawn in place: a turned element would cost every page with fifty clocks a little on every frame. */
const hand = (turn, tail, tip) => { const x = Math.sin(turn * 2 * Math.PI); const y = -Math.cos(turn * 2 * Math.PI); const p = (r) => `${(16 + x * r).toFixed(2)} ${(16 + y * r).toFixed(2)}`; return `M${p(-tail)}L${p(tip)}`; };
function set(el) {
  const v = el.tz && hourIn(el.tz); if (!v) return; const k = v[0] * 60 + v[1]; if (el.at === k) return; el.at = k;
  el.classList.toggle('night', v[0] < 6 || v[0] >= 18);
  el.firstChild.querySelector('.ch').setAttribute('d', hand((k % 720) / 720, 2, 6.8)); el.firstChild.querySelector('.cm').setAttribute('d', hand(v[1] / 60, 3, 10.6));
}
export function clock(tz, cls = '') {
  if (!tz || !hourIn(tz)) return h('span', { class: `clock blank ${cls}` }, icon('radio'));
  const el = h('span', { class: `clock ${cls}` }, svgOf(FACE)); el.tz = tz; set(el); return el;
}
setInterval(() => { if (document.hidden) return; for (const el of document.querySelectorAll('.clock:not(.blank)')) set(el); for (const el of document.querySelectorAll('[data-time]')) { const s = timeIn(el.dataset.time); if (el.textContent !== s) el.textContent = s; } }, 5000);
/** The time as text that keeps itself up to date. */
export const timeText = (tz, cls = '') => h('span', { class: `num ${cls}`, dataset: { time: tz } }, timeIn(tz));
