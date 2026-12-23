// Pages live in the address after "#", so back, forward and bookmarks all work.
//   #/            the timeline      #/records?y=1959   one year of it
//   #/find        discover          #q=bach&t=albums   search
//   #/labels      #/label/d:1866    #/markets          #/markets/past?i=US,GB
//   #/artist/Name?r=audius:id       #/album/archive/id
//   #/queue   #/library/likes       #/playlist/id      #/opened/n
//   #r=…          a shared playlist (links from version 1 still open)
import { $, narrow, calm } from './dom.js';
import { closeMenu } from './parts.js';

const KEEP = 14;
const pages = new Map();   // key → { el, title, tab, scroll, … }, newest last
const makers = {};
let shown = null;
let n = 0;
export const bus = new EventTarget();
export const define = (name, make) => { makers[name] = make; };

export function parse(hash) {
  const raw = hash.replace(/^#/, '');
  if (!raw || raw === '/') return { name: 'records', key: 'records' };
  if (raw.startsWith('r=')) { const [, payload, at] = /^r=([^&]+)(?:&t=(\d+))?/.exec(raw) || []; return { name: 'shared', payload, at: Number(at) || 0, key: `shared:${payload}` }; }
  if (raw.startsWith('q=')) {
    const p = new URLSearchParams(raw.replace(/\+/g, '%2B'));
    const q = p.get('q') || '';
    return q.trim() ? { name: 'search', q: q.trim(), type: p.get('t') || 'all', key: `search:${q.trim().toLowerCase()}` } : { name: 'discover', key: 'discover' };
  }
  const [path, query = ''] = raw.split('?');
  if (path === '/find') return { name: 'discover', key: 'discover' };
  const seg = path.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (makers[seg[0]]) return { name: seg[0], args: seg.slice(1), query: new URLSearchParams(query), hash: `#${raw}`, key: ['library', 'records', 'labels'].includes(seg[0]) ? seg[0] : `${seg[0]}:${path}` };
  return { name: 'records', key: 'records' };
}

/** On a wide screen the library column scrolls; on a phone the whole page does. */
export const scroller = () => (narrow() ? document.scrollingElement : $('#library'));
const top = () => (narrow() ? $('#library').offsetTop : 0);

function show(route, { restore = false } = {}) {
  closeMenu();
  const host = $('#view');
  const box = scroller();
  const first = !shown; const held = document.activeElement;
  if (shown) { shown.scroll = box.scrollTop; shown.hide?.(); }
  let pg = pages.get(route.key);
  if (pg) { pages.delete(route.key); pages.set(route.key, pg); } else {
    pg = makers[route.name](route);
    pg.key = route.key;
    pages.set(route.key, pg);
    for (const [k, p] of pages) { if (pages.size <= KEEP) break; if (p !== shown) { p.dispose?.(); pages.delete(k); } }
  }
  const same = shown === pg;
  shown = pg;
  if (!same) host.replaceChildren(pg.el);
  pg.route = route;
  pg.show?.(route, { restore });
  document.body.dataset.page = route.name;
  // Screen readers: a heading for pages that don't show one, and focus that follows the page.
  const h1 = $('#page-name'); h1.textContent = pg.title || 'Bobine'; h1.hidden = !!pg.el.querySelector('h1');
  if (!first && !same && (!held || held === document.body || !held.isConnected)) host.focus({ preventScroll: true });
  const y = restore ? pg.scroll || 0 : same ? null : top();
  if (y != null) box.scrollTop = restore || !narrow() || box.scrollTop > y ? y : box.scrollTop;
  if (!same && !calm()) host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' });
  bus.dispatchEvent(new CustomEvent('page', { detail: pg }));
}

export function go(hash, { replace = false } = {}) {
  const url = hash === '#/' || hash === '#' || !hash ? location.pathname + location.search : hash;
  if (replace) history.replaceState({ n }, '', url); else if (location.hash !== hash || (hash === '#/' && location.hash)) history.pushState({ n: ++n }, '', url);
  show(parse(hash || '#/'));
}
/** Change the address without leaving the page, e.g. another tab inside it. */
export const note = (hash) => history.replaceState({ n }, '', hash);
export const current = () => shown;
export const forget = (key) => { const p = pages.get(key); if (p && p !== shown) { p.dispose?.(); pages.delete(key); } };
/** Rebuild everything, e.g. after a language change. */
export function refresh() {
  for (const [k, p] of pages) if (p !== shown) { p.dispose?.(); pages.delete(k); }
  if (!shown) return;
  if (shown.relabel) { shown.relabel(); return; }
  const r = shown.route; const y = scroller().scrollTop;
  shown.dispose?.(); pages.delete(shown.key); shown = null;
  show(r); scroller().scrollTop = y;
}

export function start() {
  history.scrollRestoration = 'manual';
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); if (a.classList.contains('skip')) { $('#view').focus(); return; }
    go(a.getAttribute('href'));
  });
  addEventListener('popstate', (e) => show(parse(location.hash), { restore: !!e.state }));
  history.replaceState({ n }, '', location.href);
  show(parse(location.hash));
}
