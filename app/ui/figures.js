// How numbers, dates and instruments are written on the markets pages, and the rows of small
// switches under their charts.
import { h } from './dom.js';
import { t, lang } from '../i18n.js';
import { settings, saveSettings } from '../store.js';
import { THINGS } from '../core/quotes.js';
import { pad2 } from '../core/util.js';
import { landName } from './world.js';
import { download } from './library.js';

export const zh = () => lang() === 'zh'; export const loc = () => (zh() ? 'zh-CN' : 'en-GB');
const kept = new Map(); const fmt = (o) => { const k = loc() + JSON.stringify(o); let f = kept.get(k); if (!f) kept.set(k, f = new Intl.DateTimeFormat(loc(), o)); return f; };
const numbers = new Map(); const nf = (o) => { const k = loc() + JSON.stringify(o); let f = numbers.get(k); if (!f) numbers.set(k, f = new Intl.NumberFormat(loc(), o)); return f; };
const GONE = { DEM: ['德国马克', 'German mark'], FRF: ['法国法郎', 'French franc'], ITL: ['意大利里拉', 'Italian lira'], FIM: ['芬兰马克', 'Finnish markka'], ESP: ['西班牙比塞塔', 'Spanish peseta'] }; // currencies browsers have forgotten
export const cur = (c) => { if (GONE[c]) return GONE[c][zh() ? 0 : 1]; try { return new Intl.DisplayNames([loc()], { type: 'currency' }).of(c); } catch { return c; } };
export const num = (v, d) => (v == null || v !== v ? '–' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
/** As many decimals as a number of that size needs. */
export const tidy = (v) => { if (v == null || v !== v) return '–'; const a = Math.abs(v); return nf({ maximumFractionDigits: a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 4 : 7 }).format(v); };
export const short = (v) => (v == null || v !== v ? '–' : nf({ notation: 'compact', maximumSignificantDigits: 3 }).format(v));
export const signed = (v, d = 2, unit = '') => (v == null || v !== v ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), d)}${unit}`);
const SHORT = { AUD: '澳元', CAD: '加元', CHF: '瑞郎', PLN: '兹罗提', BRL: '雷亚尔', MXN: '墨西哥比索', TRY: '里拉', ZAR: '兰特', SGD: '新加坡元', INR: '印度卢比' }; // what they are called in the papers
const brief = (c) => SHORT[c] || cur(c);
export const nameOf = (id) => { const [g] = THINGS[id]; return g === 'fx' ? (zh() ? `${brief(id.slice(0, 3))}/${brief(id.slice(3))}` : `${id.slice(0, 3)}/${id.slice(3)}`) : t(`q_${id}`); };
export const subOf = (id) => { const [g, , , , cc] = THINGS[id]; return g === 'fx' ? (zh() ? `${id.slice(0, 3)}/${id.slice(3)}` : [id.slice(0, 3), id.slice(3)].filter((c) => c !== 'USD').map(cur).join(', ')) : g === 'goods' ? t(`qu_${id}`) : landName(cc); };

// ---- time --------------------------------------------------------------------------------

export const clockOf = (s) => { const d = new Date(s * 1000); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
/** "3 hours ago" */
export const ago = (s) => { const m = Math.max(1, Math.round((Date.now() / 1000 - s) / 60)); const [n, u] = m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day']; const w = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' }).format(-n, u); return zh() ? w.replace(/(\d)(?=\p{Script=Han})/u, '$1 ') : w; };
export const dayOf = (s, year) => fmt({ month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }).format(new Date(s * 1000));
/** Months are counted as year × 12 + month − 1. */
export const monthText = (m) => { const y = Math.floor(m / 12); return zh() ? `${y} 年 ${(m % 12) + 1} 月` : new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m % 12, 1)); };
const HOUR = 3600; const DAY = 86400; const STEPS = [60, 120, 300, 600, 900, 1800, HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY];
/** Marks for an axis of seconds, in the reader's own time: minutes, hours, days, months or years, whatever leaves room to read them. */
export function timeTicks(a, b, w) {
  const room = (zh() ? 74 : 66) * ((b - a) / w); const step = STEPS.find((s) => s >= room); const out = [];
  if (step) { const off = new Date(a * 1000).getTimezoneOffset() * 60; for (let x = Math.ceil((a - off) / step) * step + off; x <= b; x += step) { const d = new Date(x * 1000); out.push([x, step < DAY && (d.getHours() || d.getMinutes()) ? clockOf(x) : dayOf(x)]); } return out; }
  const months = [1, 2, 3, 6, 12, 24, 60, 120].find((m) => m * 30 * DAY >= room) || 240; const d = new Date(a * 1000); let y = d.getFullYear(); let m = Math.ceil((d.getMonth() + 1) / months) * months; if (months >= 12) { m = 0; y = Math.ceil((y + 1) / (months / 12)) * (months / 12); }
  for (;;) { const x = new Date(y, m, 1).getTime() / 1000; if (x > b) break; const q = new Date(x * 1000); out.push([x, months >= 12 || !q.getMonth() ? String(q.getFullYear()) : fmt({ month: 'short' }).format(q)]); m += months; } return out;
}
export function yearTicks(a, b, w) {
  const ys = (b - a) / 12; if ((ys * 12 * 62) / w < 9) { const s = [1, 2, 3, 6].find((k) => ((ys * 12) / k) * 62 < w) || 6; const out = []; for (let m = Math.ceil(a / s) * s; m <= b; m += s) out.push([m, m % 12 ? (zh() ? `${(m % 12) + 1} 月` : new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(Date.UTC(2000, m % 12, 1))) : String(m / 12)]); return out; }
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => (ys / s) * 46 < w) || 100; const out = []; for (let y = Math.ceil(a / 12 / step) * step; y * 12 <= b; y += step) out.push([y * 12, String(y)]); return out;
}

// ---- switches ------------------------------------------------------------------------------

/** Which layers are on, remembered per chart. */
export const layers = (where, usual) => new Set(settings.layers?.[where] || usual);
/** A row of small switches. list: [[key, label, title]] */
export function switches(where, usual, list, on) {
  const now = layers(where, usual);
  return list.map(([k, label, title]) => h('button', { type: 'button', class: `sw${now.has(k) ? ' on' : ''}`, 'aria-pressed': String(now.has(k)), title, onclick: (e) => { if (now.has(k)) now.delete(k); else now.add(k); e.currentTarget.classList.toggle('on', now.has(k)); e.currentTarget.setAttribute('aria-pressed', String(now.has(k))); saveSettings({ layers: { ...settings.layers, [where]: [...now] } }); on(now); } }, h('i', { 'aria-hidden': 'true' }), label));
}
/** Several choices of which one is on. */
export const choice = (label, list, on, run) => h('div', { class: 'seg spans', role: 'group', 'aria-label': label }, list.map(([k, text]) => h('button', { type: 'button', class: k === on ? 'on' : '', 'aria-pressed': String(k === on), onclick: () => run(k) }, text)));
/** Hands over a table as a file. */
export function csv(name, head, rows) { const cell = (v) => { const s = v == null || v !== v ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; download(name, `\ufeff${[head, ...rows].map((r) => r.map(cell).join(',')).join('\n')}`, 'text/csv'); }
