// One year for the whole house: turn the records to 1929 and the broadcasts and the markets
// are at 1929 too. It starts somewhere new every day.
import { h, icon, calm } from './dom.js';
import { t } from '../i18n.js';
import { hashStr, clamp } from '../core/util.js';

const GOOD = [...Array.from({ length: 22 }, (_, i) => 1903 + i), 1934, 1937, 1938, 1939, ...Array.from({ length: 30 }, (_, i) => 1968 + i)]; // plenty to hear in all of these
let year = 0;
export const theYear = () => year || GOOD[hashStr(new Date().toISOString().slice(0, 10)) % GOOD.length];
export const setYear = (y) => { year = y; };
/** A year out of an address, which can say anything. */
export const asYear = (v, first) => { const y = Math.round(Number(v)); return y ? clamp(y, first, new Date().getFullYear()) : theYear(); };

/** Four digits on drums, like the counter of the machine: the last one turns all the time and
    carries the others along. el.turn(1929) for a year, el.turn(1226) with a dot for a day. */
export function drums(tag, { dot = false } = {}) {
  const cells = Array.from({ length: 4 }, () => h('i', null, h('i'))); const said = h('span', { class: 'vh' }); const el = h(tag, { class: 'year-big num' }, said, h('span', { class: `drums${dot ? ' dot' : ''}`, 'aria-hidden': 'true' }, cells)); let at = 0; let goal = 0; let raf = 0; let prev = 0;
  const put = () => cells.forEach((c, i) => { const p = 10 ** (3 - i); const d = (Math.floor(at / p) % 10) + Math.max(0, (at % p) - p + 1); c.firstChild.style.transform = `translateY(${((-d / 11) * 100).toFixed(2)}%)`; });
  const step = (now) => { at += (goal - at) * (1 - Math.exp(-(prev ? Math.min(60, now - prev) : 16) / 80)); prev = now; if (Math.abs(goal - at) < 0.006) at = goal; put(); raf = at === goal ? 0 : requestAnimationFrame(step); if (!raf) prev = 0; };
  el.turn = (y, text = String(y)) => { said.textContent = text; if (y === goal) return; const first = !goal; goal = y; if (first || calm() || !el.isConnected) { cancelAnimationFrame(raf); raf = prev = 0; at = y; put(); } else raf ||= requestAnimationFrame(step); }; el.reads = () => goal; el.wind = (from) => { if (calm() || !from) return; at = from; put(); raf ||= requestAnimationFrame(step); }; return el;
}
/** The two or three ways into an archive, written as its heading. */
export const twins = (name, list, on) => h('nav', { class: 'modes', 'aria-label': name }, list.map(([k, u, text]) => h('a', { href: u, class: `mode${k === on ? ' on' : ''}`, 'aria-current': k === on ? 'page' : null }, text)));
/** The same year in another archive. */
export const door = (href, title, text, art = 'fwd') => h('a', { class: 'door', href }, h('b', null, title), h('span', null, text), icon(art));
export const doors = (...list) => h('nav', { class: 'doors', 'aria-label': t('sameYear') }, list.filter(Boolean));
