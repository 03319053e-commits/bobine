// Colours. css/ink.css has two sets, daylight and lamp; core/ink.js turns either of them to the
// accent somebody chooses, and this puts the result on the page and remembers it.
import { settings, saveSettings } from './store.js';
import { tint } from './core/util.js';
import { recolour } from './core/ink.js';
import { calm } from './ui/dom.js';

const KEY = 'bobine.ink.v1'; const root = document.documentElement;
/** Ready-made accents; the first one is the set as it stands in the stylesheet. */
export const PRESETS = { day: [['', 'cobalt'], ['#b5470b', 'orange'], ['#0e6b52', 'green'], ['#b0213a', 'red'], ['#5a3bb3', 'violet'], ['#3b4252', 'graphite']], night: [['', 'amber'], ['#9db7ff', 'ice'], ['#7fe0a8', 'phosphor'], ['#ff8a7a', 'red'], ['#c9adff', 'violet'], ['#cfd6e4', 'silver']] };

// ---- the two sets ---------------------------------------------------------------------------------------------

let base = null;
/** The two sets as the stylesheet has them. */
function sets() {
  if (base) return base; const day = {}; const night = {}; for (const sheet of document.styleSheets) { if (!/\/ink\.css/.test(sheet.href || '')) continue; for (const r of sheet.cssRules) { const to = r.selectorText === ':root' ? day : /night/.test(r.selectorText || '') ? night : null; if (to) for (const k of r.style) if (k.startsWith('--')) to[k] = r.style.getPropertyValue(k).trim(); } } return (base = { day, night: { ...day, ...night } });
}

// ---- putting it on -------------------------------------------------------------------------------------------

const dusk = matchMedia('(prefers-color-scheme: dark)'); let warm = 0;
/** Is the lamp on? Until somebody touches the switch it follows the system. */
export const lampOn = () => (settings.lamp === 'auto' ? dusk.matches : !!settings.lamp);
dusk.addEventListener?.('change', () => { if (settings.lamp === 'auto') paintWith(); });
const cssOf = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(';');
/** The colours of one set with the chosen accent, or nothing if it is the set itself. */
export const inkOf = (mode) => { const a = settings.ink?.[mode]; const s = sets()[mode]; return a && /^#[\da-f]{6}$/i.test(a) && s['--cobalt'] ? recolour(s, a, mode === 'night') : null; };
function wear() {
  const on = lampOn(); const mode = on ? 'night' : 'day'; const own = inkOf(mode); if (on) root.dataset.lamp = 'night'; else delete root.dataset.lamp; const keep = root.style.getPropertyValue('--top-h'); root.style.cssText = own ? cssOf(own) : ''; if (keep) root.style.setProperty('--top-h', keep); const v = own || sets()[mode];
  tint({ dark: v['--plate'], light: v['--mist'], on: v['--label'] }); const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = v['--mist'] || '#e6ebf4'; try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(['day', 'night'].map((m) => [m, m === mode ? own : inkOf(m)]).filter(([, o]) => o).map(([m, o]) => [m, cssOf(o)])))); } catch { /* full or blocked */ }
  dispatchEvent(new Event('inkchange'));
}
/** Change lamp or accent. The old picture fades into the new one where the browser can do that. */
export function paintWith(patch = {}, { fade = true } = {}) { const was = root.dataset.lamp === 'night'; if (Object.keys(patch).length) saveSettings(patch); const dark = !was && lampOn(); const put = () => { wear(); if (!dark || calm()) return; root.classList.add('warming'); clearTimeout(warm); warm = setTimeout(() => root.classList.remove('warming'), 1100); }; if (!fade || calm() || document.hidden || !document.startViewTransition) { put(); return; } root.classList.add('relamp'); const v = document.startViewTransition(put); v.ready.catch(() => {}); v.finished.catch(() => {}).finally(() => root.classList.remove('relamp')); }
