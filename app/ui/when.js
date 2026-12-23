// One year for the whole house: turn the records to 1929 and the broadcasts and the markets
// are at 1929 too. It starts somewhere new every day.
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { hashStr, clamp } from '../core/util.js';

const GOOD = [...Array.from({ length: 22 }, (_, i) => 1903 + i), 1934, 1937, 1938, 1939, ...Array.from({ length: 30 }, (_, i) => 1968 + i)]; // plenty to hear in all of these
let year = 0;
export const theYear = () => year || GOOD[hashStr(new Date().toISOString().slice(0, 10)) % GOOD.length];
export const setYear = (y) => { year = y; };
/** A year out of an address, which can say anything. */
export const asYear = (v, first) => { const y = Math.round(Number(v)); return y ? clamp(y, first, new Date().getFullYear()) : theYear(); };

/** The two or three ways into an archive, written as its heading. */
export const twins = (name, list, on) => h('nav', { class: 'modes', 'aria-label': name }, list.map(([k, u, text]) => h('a', { href: u, class: `mode${k === on ? ' on' : ''}`, 'aria-current': k === on ? 'page' : null }, text)));
/** The same year in another archive. */
export const door = (href, title, text, art = 'fwd') => h('a', { class: 'door', href }, h('b', null, title), h('span', null, text), icon(art));
export const doors = (...list) => h('nav', { class: 'doors', 'aria-label': t('sameYear') }, list.filter(Boolean));
