// The little bit of DOM machinery the interface needs.

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

/** h('button', { class: 'x', onclick: fn }, 'text', node, [more]). Text is always inserted as text. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    // Addresses come from strangers' servers; only let ordinary ones become links.
    if (k === 'href' && !/^(https?:|#|magnet:|blob:)/i.test(v)) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (typeof v !== 'string' && typeof v !== 'number' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  fill(el, kids);
  return el;
}
/** Replace what is inside, skipping empty values. */
export const put = (el, ...kids) => { el.replaceChildren(); return fill(el, kids); };
/** The same for a row of buttons: whoever stands on one of them with the keyboard still does afterwards. */
export function again(el, ...kids) { const at = [...el.querySelectorAll('button')].indexOf(document.activeElement); put(el, ...kids); if (at >= 0) { const l = el.querySelectorAll('button'); l[Math.min(at, l.length - 1)]?.focus({ preventScroll: true }); } return el; }
export function fill(el, kids) { for (const k of kids.flat(3)) if (k != null && k !== false && k !== '') el.append(k); return el; }

// ---- icons: one hand, 16 × 16, round caps -------------------------------------

const P = {
  plus: '<path d="M8 3v10M3 8h10"/>', minus: '<path d="M3 8h10"/>', x: '<path d="M4 4l8 8M12 4l-8 8"/>', dots: '<path class="f" d="M3.4 9.3a1.3 1.3 0 100-2.6 1.3 1.3 0 000 2.6zM8 9.3a1.3 1.3 0 100-2.6 1.3 1.3 0 000 2.6zM12.6 9.3a1.3 1.3 0 100-2.6 1.3 1.3 0 000 2.6z"/>',
  drag: '<path d="M3 5h10M3 8h10M3 11h10"/>', play: '<path class="f" d="M5 2.8l8.4 5.2L5 13.2z"/>', pause: '<path class="f" d="M4 3h3v10H4zM9 3h3v10H9z"/>', next: '<path class="f" d="M2.5 3.4l6 4.6-6 4.6zM8 3.4l6 4.6-6 4.6z"/>',
  heart: '<path d="M8 13.2S2.4 9.9 2.4 6.1A2.9 2.9 0 018 4.9a2.9 2.9 0 015.6 1.2c0 3.8-5.6 7.1-5.6 7.1z"/>', share: '<path d="M6.5 9.5l3-3M5 8.2L3.6 9.6a2.4 2.4 0 003.4 3.4l1.4-1.4M11 7.8l1.4-1.4a2.4 2.4 0 00-3.4-3.4L7.6 4.4"/>',
  back: '<path d="M10 3L5 8l5 5"/>', fwd: '<path d="M6 3l5 5-5 5"/>', down: '<path d="M3.5 6l4.5 4.5L12.5 6"/>', check: '<path d="M3 8.5l3.2 3.2L13 5"/>', search: '<circle cx="7" cy="7" r="4.4"/><path d="M10.4 10.4L14 14"/>',
  shuffle: '<path d="M2 4.5h2.2c3.6 0 3.6 7 7.4 7H14M2 11.5h2.2c1.2 0 2-.8 2.7-1.9M9 6.4c.7-1.1 1.5-1.9 2.6-1.9H14M12.2 2.7L14 4.5l-1.8 1.8M12.2 9.7l1.8 1.8-1.8 1.8"/>',
  repeat: '<path d="M3 7V6a2 2 0 012-2h7.6M10.8 2.2L12.6 4l-1.8 1.8M13 9v1a2 2 0 01-2 2H3.4M5.2 13.8L3.4 12l1.8-1.8"/>', one: '<path d="M3 7V6a2 2 0 012-2h7.6M10.8 2.2L12.6 4l-1.8 1.8M13 9v1a2 2 0 01-2 2H3.4M5.2 13.8L3.4 12l1.8-1.8M7.3 7.1l1-.6v3.2"/>',
  clock: '<circle cx="8" cy="8" r="5.6"/><path d="M8 4.8V8l2.2 1.5"/>', faders: '<path d="M4 2.5v11M8 2.5v11M12 2.5v11"/><path class="f" d="M2.4 8.6h3.2v2.2H2.4zM6.4 4.4h3.2v2.2H6.4zM10.4 9.8h3.2V12h-3.2z"/>',
  reel: '<circle cx="8" cy="8" r="5.8"/><circle cx="8" cy="8" r="1.2"/><circle cx="8" cy="4.6" r="1.1"/><circle cx="5" cy="9.7" r="1.1"/><circle cx="11" cy="9.7" r="1.1"/>', out: '<path d="M6.5 3.5H3.8v8.7h8.7V9.5M9.2 3.2h3.6v3.6M12.6 3.4L7.4 8.6"/>',
  open: '<path d="M2.4 12.4V4h3.7l1.4 1.6h6.1v1.6M2.4 12.4L4.6 7.2h10l-2.2 5.2z"/>', user: '<circle cx="8" cy="5.6" r="2.6"/><path d="M3 13.4c.6-2.6 2.6-3.8 5-3.8s4.4 1.2 5 3.8"/>', box: '<path d="M2.8 2.8h10.4v10.4H2.8zM5 2.8v10.4"/>',
  list: '<path d="M2.5 4h7M2.5 8h7M2.5 12h4.5M11.5 8.5v4.3"/><circle cx="10.3" cy="12.7" r="1.3"/>', film: '<path d="M2.4 3.6h11.2v8.8H2.4zM5 3.6v8.8M11 3.6v8.8M2.4 8H5M11 8h2.6"/>', gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.9v1.9M8 12.2v1.9M1.9 8h1.9M12.2 8h1.9M3.7 3.7L5 5M11 11l1.3 1.3M12.3 3.7L11 5M5 11l-1.3 1.3"/>',
  save: '<path d="M8 2.5v7.5M4.9 7.2L8 10.3l3.1-3.1M3 13.2h10"/>', radio: '<path d="M4.7 4.7a4.7 4.7 0 000 6.6M11.3 4.7a4.7 4.7 0 010 6.6M2.7 2.7a7.5 7.5 0 000 10.6M13.3 2.7a7.5 7.5 0 010 10.6"/><circle class="f" cx="8" cy="8" r="1.3"/>', chat: '<path d="M2.5 3.3h11v7.4H7.3L4.6 13v-2.3H2.5z"/>',
  similar: '<circle cx="5.6" cy="8" r="3.4"/><circle cx="10.4" cy="8" r="3.4"/>', trash: '<path d="M3 4.3h10M6.3 4.3V2.8h3.4v1.5M4.3 4.3l.6 9h6.2l.6-9"/>', info: '<circle cx="8" cy="8" r="5.7"/><path d="M8 7.3v3.6M8 5.2v.1"/>', size: '<path d="M9.5 3h3.5v3.5M6.5 13H3V9.5M13 3L9 7M3 13l4-4"/>', sun: '<circle cx="8" cy="8" r="2.7"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1"/>',
};
export const svg = (name) => `<svg viewBox="0 0 16 16" aria-hidden="true">${P[name]}</svg>`;
const tpl = {};
export function icon(name) { if (!tpl[name]) { tpl[name] = document.createElement('template'); tpl[name].innerHTML = svg(name); } return tpl[name].content.firstChild.cloneNode(true); }

/** Our own drawings only: the text goes in as markup. */
export const svgOf = (text) => { const x = document.createElement('template'); x.innerHTML = text; return x.content.firstChild; };
export const iconBtn = (name, label, props = {}) => h('button', { type: 'button', 'aria-label': label, title: label, ...props, class: `icon-btn ${props.class || ''}` }, icon(name));
export const quiet = (label, props = {}, ico = null) => h('button', { type: 'button', ...props, class: `btn-quiet ${props.class || ''}` }, ico && icon(ico), h('span', null, label));
export const btn = (label, props = {}, ico = null) => h('button', { type: 'button', ...props, class: `btn ${props.class || ''}` }, ico && icon(ico), h('span', null, label));

/** Bring a list's children in line with `items`, reusing nodes. With `freeze`, rows already
 *  on screen keep their places and new ones are added below, so nothing jumps under a finger. */
export function sync(box, items, keyOf, make, { freeze = false } = {}) {
  const have = new Map();
  for (const el of box.children) have.set(el.dataset.key, el);
  let want = items;
  if (freeze) {
    const fresh = new Map(items.map((x) => [String(keyOf(x)), x]));
    const kept = [...box.children].map((el) => fresh.get(el.dataset.key) || el.item).filter(Boolean);
    const seen = new Set(kept.map((x) => String(keyOf(x))));
    want = [...kept, ...items.filter((x) => !seen.has(String(keyOf(x))))];
  }
  let at = box.firstChild;
  for (const it of want) {
    const k = String(keyOf(it));
    let el = have.get(k);
    if (el) { have.delete(k); el.item = it; } else { el = make(it); el.dataset.key = k; el.item = it; }
    if (el === at) at = at.nextSibling; else box.insertBefore(el, at);
  }
  for (const el of have.values()) el.remove();
  return want;
}
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const narrow = () => matchMedia('(max-width: 900px)').matches;
