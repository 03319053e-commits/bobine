// Pages live in the address after "#", so back, forward and bookmarks all work.
//   #/            the timeline      #/records?y=1959   one year of it
//   #/find        discover          #q=bach&t=albums   search
//   #/labels      #/label/d:1866    #/markets          #/markets/past?i=US,GB
//   #/markets/funds?k=eq            #/markets/funds/<ISIN>
//   #/news        #/news/past?y=    #/pictorial        #/pictorial/index?i=goodhart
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

/** Charts and news need room to read: there the machine steps aside. It glides, and so does the
    edge of the library; only transforms move, the page itself is laid out once. */
function room(wide) {
  const on = document.body.classList.contains('wide'); if (on === !!wide) return false; const deck = $('#deck'); const lib = $('#library'); const moves = !narrow() && !calm() && shown && !document.body.classList.contains('focus'); const a = moves && deck.getBoundingClientRect(); const x = moves && lib.getBoundingClientRect().left; document.body.classList.toggle('wide', !!wide); bus.dispatchEvent(new CustomEvent('room')); if (!moves) return true;
  const b = deck.getBoundingClientRect(); const x2 = lib.getBoundingClientRect().left; const how = { duration: 460, easing: 'cubic-bezier(.3, .85, .2, 1)' }; for (const el of [deck, lib, $('.now')]) el.getAnimations().forEach((k) => k.id === 'room' && k.cancel());
  deck.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})` }, { transform: 'none' }], { ...how, id: 'room' }); lib.animate([{ transform: `translateX(${x - x2}px)` }, { transform: 'none' }], { ...how, id: 'room' }); $('.now').animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 420, id: 'room' }); return true;
}

/** Where a page lies: the archives stand side by side, and so do the two halves of each. */
const TABS = ['records', 'radio', 'markets', 'news', 'pictorial', 'library'];
function spot(pg) { const { name, args } = pg.route; const half = name === 'labels' ? 1 : !TABS.includes(name) ? -1 : !args?.[0] || name === 'library' ? 0 : ['past', 'index'].includes(args[0]) ? 1 : args[0] === 'funds' && !args[1] ? 2 : -1; return half < 0 ? null : { tab: TABS.indexOf(pg.tab), half, ink: pg.el.querySelector('.mode.on')?.getBoundingClientRect() }; }
/** A page beside the last one comes in from its own side. Between two halves the heading stays and
    only its line moves over; anything else fades in, and so does a page that changes the room. */
function enter(pg, was, host, moved) {
  const now = was && spot(pg); const way = now ? Math.sign(now.tab - was.tab || now.half - was.half) : 0; if (!way || moved) { host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }); return; }
  const half = now.tab === was.tab; const d = way * (narrow() ? 22 : 30); for (const el of half ? [...pg.el.children].filter((x) => !x.classList.contains('air-head')) : [host]) el.animate([{ opacity: 0, transform: `translateX(${d}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  if (half && now.ink && was.ink) pg.el.querySelector('.mode.on').animate([{ transform: `translateX(${was.ink.left - now.ink.left}px) scaleX(${was.ink.width / now.ink.width})` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3, .85, .2, 1)', pseudoElement: '::after' });
}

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
  const same = shown === pg; const was = !same && shown && !calm() ? spot(shown) : null; let moved = false;
  if (!same) { moved = room(pg.wide); host.replaceChildren(pg.el); }
  shown = pg;
  pg.route = route;
  pg.show?.(route, { restore });
  document.body.dataset.page = route.name;
  // Screen readers: a heading for pages that don't show one, and focus that follows the page.
  const h1 = $('#page-name'); h1.textContent = pg.title || 'Bobine'; h1.hidden = !!pg.el.querySelector('h1');
  if (!first && !same && (!held || held === document.body || !held.isConnected)) host.focus({ preventScroll: true });
  const y = restore ? pg.scroll || 0 : same ? null : top();
  if (y != null) box.scrollTop = restore || !narrow() || box.scrollTop > y ? y : box.scrollTop;
  if (!same && !calm()) enter(pg, was, host, moved);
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
/** A page that learns its name after it was shown says so. */
export const named = (el) => { if (shown?.el !== el) return; $('#page-name').textContent = shown.title || 'Bobine'; bus.dispatchEvent(new CustomEvent('name', { detail: shown })); };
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
