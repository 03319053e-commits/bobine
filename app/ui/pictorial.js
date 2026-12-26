// The fifth archive is a picture paper, made anew every day by the reader's own browser. Its upper
// half is the news in pictures, its lower half falls open at seven entries from seven fields.
// Colour is for photographs of today; everything from the archives is printed in one ink and
// shows its own colours when somebody points at it or has it in the middle of the screen.
import { h, btn, iconBtn, quiet, icon, calm } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import { plate, plates, filePage } from '../core/plates.js';
import { today, dayNo, isoOf, drawFor, drawAny, arrange, justify } from '../core/draw.js';
import { hashStr } from '../core/util.js';
import { message, sharePage } from './parts.js';
import { note, scroller, bus } from './router.js';
import { drums, twins } from './when.js';
import { GROUPS, FIELDS, groupOf } from './fields.js';
import { headline, dayText } from './brief.js';
import { zh, loc, clockOf, dayOf, ago } from './figures.js';

const FIRST = '2003-01-01'; // before that Wikipedia's chronicle has no days of its own
const modes = (on) => twins(t('pictorial'), [['now', '#/pictorial', t('tab_issue')], ['index', '#/pictorial/index', t('tab_leaves')]], on);
const tongue = (l) => (l === 'zh' ? 'zh-CN' : 'en'); const abroad = { target: '_blank', rel: 'noopener' };
const remember = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } } };

let pool = null; let words = '';
/** All entries in the language of the page. */
const leaves = () => { if (words !== lang()) { pool = null; words = lang(); } return (pool ||= call('mzIdeas', { lang: lang() }).then((l) => { l.forEach((x, i) => { x.no = i + 1; }); return l; }).catch((e) => { pool = null; throw e; })); };

// ---- pictures ---------------------------------------------------------------------------------------

const eye = matchMedia('(hover: none)').matches && 'IntersectionObserver' in window ? new IntersectionObserver((l) => { for (const e of l) bloom(e.target, e.isIntersecting); }, { rootMargin: '-40% 0px -46% 0px' }) : null;
/** The colours of a picture from the archives, or its one ink again. */
function bloom(el, on) {
  if (!on) { el.querySelector('.true')?.classList.remove('in'); return; } const big = el.querySelector('.big'); if (!big?.complete || !big.naturalWidth) return; let c = el.querySelector('.true');
  if (!c) { c = h('img', { class: 'true', alt: '', decoding: 'async', referrerPolicy: 'no-referrer' }); c.src = big.currentSrc || big.src; el.append(c); c.decode?.().catch(() => {}).then(() => requestAnimationFrame(() => c.classList.add('in'))); } else c.classList.add('in');
}
const ratioOf = (p, lo = 0.5, hi = 2.4) => Math.min(hi, Math.max(lo, p.w / p.h || 1.5));
/** One picture in its frame. A press photograph stays as the paper sent it. */
function frame(p, { sizes = '100vw', lo, hi, alt = p.cap || '', tone = true, most = 1280, now = false } = {}) {
  const img = h('img', { class: 'big', alt, decoding: 'async', loading: now ? 'eager' : 'lazy', referrerPolicy: 'no-referrer' }); const press = p.kind === 'press'; const el = h('span', { class: press || !tone ? 'shot' : 'shot duo', style: { 'aspect-ratio': (press ? p.w / p.h : ratioOf(p, lo, hi)).toFixed(4), ...(p.at ? { '--at': p.at.split(/\s+/).map((v) => `${v}%`).join(' ') } : {}) } });
  const ground = h('span', { class: 'ground' }, p.small ? h('img', { class: 'small', alt: '', src: p.small, decoding: 'async', loading: now ? 'eager' : 'lazy' }) : null, img); el.append(ground); img.addEventListener('load', () => img.classList.add('in'), { once: true });
  let tries = press ? 2 : 0; img.addEventListener('error', () => {
    if (tries++ < 2) { const { src, srcset } = img; img.removeAttribute('srcset'); img.removeAttribute('src'); setTimeout(() => { img.srcset = srcset; img.src = src; }, 1500 * tries); return; } // Commons may ask to come back later
    img.remove(); if (!p.small) { el.classList.add('lost'); if (alt) ground.append(h('span', { class: 'lost-words' }, alt)); }
  });
  if (press) img.src = p.u; else { img.sizes = sizes; img.srcset = plates(p.path, p.w, most); img.src = plate(p.path, 960, p.w); if (tone) { if (eye) eye.observe(el); else { el.addEventListener('pointerenter', () => bloom(el, true)); el.addEventListener('pointerleave', () => bloom(el, false)); } } } return el;
}
/** Who took it and under which terms. Pictures from Commons lead to their page there. */
function credit(p, cls = 'by') {
  if (p.kind === 'press') return p.by ? h('p', { class: cls }, t('shotBy', { by: p.by })) : null; const by = p.by || t('unknownMaker'); const lic = zh() && /^public domain$/i.test(p.lic) ? '公有领域' : p.lic; const text = p.kind === 'file' ? t('shotFile', { cap: p.cap, by, lic }) : p.kind === 'wiki' ? t(p.y ? 'shotYear' : 'shotWiki', { by, lic, y: p.y }) : t('leafPicture', { cap: p.cap, by, lic }); return h('p', { class: cls }, h('a', { href: filePage(p.path), ...abroad }, text));
}

// ---- the news -----------------------------------------------------------------------------------------

const when = (x) => (x.day ? dayOf(x.at) : ago(x.at));
/** Lines from Wikipedia say so, beside the paper that reported them. */
const viaWiki = (x) => h('a', { href: x.wiki, ...abroad }, x.l === 'zh' ? '维基百科' : 'Wikipedia');
/** One story: its picture, the headline and a few lines, and where they come from. */
function tale(x, { lead = false, sizes, now } = {}) {
  const a = { href: x.url, ...abroad, lang: tongue(x.l) }; const text = h('div', { class: 'tale-text' }, h('h3', null, h('a', a, x.title)), x.text ? h('p', { class: 'tale-sum', lang: tongue(x.l) }, x.text) : null, h('p', { class: 'tale-src' }, h('b', null, x.src), h('span', { class: 'num' }, when(x)), x.wiki ? viaWiki(x) : null, x.also.length ? h('span', null, `${t('alsoIn')} `, x.also.map((q, i) => [i ? (zh() ? '、' : ', ') : null, h('a', { href: q.url, ...abroad }, q.src)])) : null));
  const pic = h('a', { ...a, class: 'tale-pic', tabindex: '-1', 'aria-label': t('readAtSrc', { src: x.src }) }, frame(x.pic, { sizes, now, lo: 0.8, hi: 2 })); const by = credit(x.pic) || h('p', { class: 'by' }); return lead ? [h('div', { class: 'lead-pic' }, pic, by), text] : h('article', { class: 'tale' }, pic, by, text);
}
const ratioShown = (p) => (p.kind === 'press' ? p.w / p.h : ratioOf(p, 0.8, 2));
const blank = () => h('div', { class: 'front-wait', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));

// ---- the entries ----------------------------------------------------------------------------------------

const asPic = (x) => ({ kind: 'leaf', path: x.path, w: x.w, h: x.h, by: x.by, lic: x.lic, at: x.at, cap: x.cap, small: `data/plates/t/${x.id}.webp` });
/** The small copy that is kept here, for places where a picture is a sign and not a view. */
const thumb = (x) => h('span', { class: 'duo shot tiny' }, h('span', { class: 'ground' }, h('img', { class: 'small', alt: '', src: `data/plates/t/${x.id}.webp`, loading: 'lazy', decoding: 'async', ...(x.at ? { style: { 'object-position': x.at.split(/\s+/).map((v) => `${v}%`).join(' ') } } : {}) })));
const tag = (x) => h('a', { class: 'dymo tag', href: `#/pictorial/index?f=${x.f}` }, h('span', { class: 'dymo-text' }, t(`f_${x.f}`)));
/** One entry in one of its forms: tall, round, plain or band. */
function leaf(x, form, open, o = {}) {
  const p = asPic(x); const pic = frame(p, form === 'round' ? { lo: 1, hi: 1, ...o } : o); const el = h('article', { class: `leaf leaf-${form}` }, h('div', { class: 'leaf-pic' }, pic, form === 'round' ? null : tag(x)), h('div', { class: 'leaf-text' }, form === 'round' ? tag(x) : null, h('h3', null, h('button', { type: 'button', onclick: () => open(x, pic) }, x.title)), h('p', { class: 'leaf-what' }, x.text), h('p', { class: 'leaf-line' }, x.line), credit(p))); pic.addEventListener('click', () => open(x, pic)); return el;
}

// ---- today and every other day ------------------------------------------------------------------------------

export function pictorialPage() {
  const el = h('div', { class: 'page pict' }); const E = {}; let iso = ''; let issue = null; let ac = null; let visible = false; let seven = null; let all = null; let size = 0; let asked = 0; let turnNo = 0; let following = true;
  const live = () => iso === today(); const hash = () => (live() ? '#/pictorial' : `#/pictorial?d=${iso}`); const nameOfDay = () => new Intl.DateTimeFormat(loc(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  function build() {
    E.date = drums('h2', { dot: 1 }); E.name = h('b'); E.no = h('span', { class: 'num' }); E.at = h('span', { class: 'mast-at num', role: 'status' }); E.prev = iconBtn('back', t('earlier'), { onclick: () => to(dayNo(iso) - 1) }); E.next = iconBtn('fwd', t('later'), { onclick: () => to(dayNo(iso) + 1) }); E.pick = h('input', { type: 'date', class: 'mast-pick', min: FIRST, 'aria-label': t('pickDay'), title: t('pickDay'), onchange: (e) => { if (e.target.value) to(dayNo(e.target.value)); } });
    E.back = h('a', { class: 'mast-today', href: '#/pictorial' }, t('toToday')); E.mast = h('div', { class: 'mast' }, h('div', { class: 'mast-date' }, E.date, E.pick), h('p', { class: 'mast-name' }, E.name, E.no), h('div', { class: 'mast-tools' }, E.prev, E.next, E.back, E.at)); E.lead = h('div', { class: 'front' }, E.mast, blank()); E.rows = h('div', { class: 'tales' }); E.brief = h('div'); E.note = h('p', { class: 'foot-note' }); E.leaves = h('div', { class: 'leaves' });
    E.jump = h('button', { type: 'button', class: 'jump', hidden: true, onclick: () => bring(E.leaves, !calm()) });
    el.replaceChildren(h('header', { class: 'air-head' }, modes('now'), E.jump, h('div', { class: 'sec-tools' }, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), `${t('pictorial')} ${iso}`) }))), E.lead, E.rows, E.brief, E.note, E.leaves);
  }
  function dress() { const [y, m, d] = iso.split('-').map(Number); E.date.turn(zh() ? m * 100 + d : d * 100 + m, dayText(y * 10000 + m * 100 + d, true)); E.name.textContent = nameOfDay(); E.no.textContent = t('issueNo', { y, n: dayNo(iso) - dayNo(`${y}-01-01`) + 1 }); E.next.disabled = live(); E.prev.disabled = iso <= FIRST; E.back.hidden = live(); E.pick.max = today(); E.pick.value = iso; E.note.textContent = t(live() ? 'frontNote' : 'pastNote'); }

  // ---- the upper half --------------------------------------------------------------------------------------------

  /** How wide the pictures of a row are together, row by row. It depends on the room, and is set again only when a step is passed, not with every point. */
  const steps = () => { const w = el.clientWidth; return w >= 1400 ? '3.6 5' : w >= 860 ? '3 4.5 4.5' : w >= 600 ? '3' : '1.5 3'; };
  function lay() {
    size = steps(); const w = el.clientWidth; const rest = issue.front.slice(1); let i = 0;
    E.rows.replaceChildren(...justify(rest.map((x) => ratioShown(x.pic)), size.split(' ').map(Number), w < 600 ? 2 : 4).map((n) => { const row = rest.slice(i, i += n).map((x) => [x, ratioShown(x.pic)]); const sum = Math.max(1.5, row.reduce((s, [, r]) => s + r, 0)); return h('div', { class: `tale-row${n === 1 ? ' one' : n > 2 ? ' many' : ''}`, style: { 'grid-template-columns': row.map(([, r]) => `minmax(0, ${r.toFixed(3)}fr)`).join(' ') } }, row.map(([x, r]) => tale(x, { sizes: `${Math.ceil(w * r / sum)}px` }))); }));
  }
  function draw() {
    if (!issue) return; const { front, brief } = issue; E.note.hidden = !front.length && !brief.length; E.note.textContent = t(live() ? 'frontNote' : issue.kept ? 'keptNote' : 'pastNote'); E.at.replaceChildren(live() && front.length ? t('refreshed', { t: clockOf(issue.at / 1000) }) : '');
    if (!front.length) { E.lead.replaceChildren(E.mast, h('div', { class: 'front-none' }, message(t(live() ? 'noFront' : 'noFrontPast'), { label: t('retry'), run: () => ask(true) }))); E.rows.replaceChildren(); } else { const lead = tale(front[0], { lead: true, sizes: '(min-width: 900px) 46vw, 100vw', now: true }); E.lead.style.setProperty('--r', ratioShown(front[0].pic).toFixed(4)); E.lead.replaceChildren(E.mast, ...lead); lay(); }
    E.brief.replaceChildren(...(brief.length ? [h('section', { class: 'brief-list' }, h('h2', { class: 'sec-title' }, t('briefly')), h('ol', { class: 'heads two' }, brief.map((x) => (x.day ? line(x) : headline(x)))))] : []));
  }
  const line = (x) => h('li', { class: 'head-row' }, h('a', { href: x.url, ...abroad, lang: tongue(x.l) }, x.title, x.text && x.title.length < 40 ? h('span', { class: 'head-more' }, x.text) : null), h('span', { class: 'head-src' }, h('span', null, h('b', null, x.src), x.wiki ? viaWiki(x) : null), h('span', { class: 'num' }, when(x))));
  /** A newer page takes the place of the old one at once if nobody has begun to read. */
  function take(p, keep) { if (!p || p.iso !== iso || p.lang !== lang()) return; const mark = (q) => q?.front.map((x) => x.id + (x.pic.u || x.pic.path)).join('|'); if (keep && p.front.length) remember.set('bobine.issue.v1', p); if (issue?.front.length && (!p.front.length || mark(issue) === mark(p))) { issue.at = p.at; E.at.replaceChildren(t('refreshed', { t: clockOf(p.at / 1000) })); return; }
    if (issue?.front.length && live() && scroller().scrollTop > 60) { E.at.replaceChildren(h('button', { type: 'button', class: 'linkish', onclick: () => { issue = p; draw(); } }, t('freshPage'))); return; } const first = !issue; issue = p; draw(); if (!first && !calm()) for (const x of [E.lead.querySelector('.lead-pic'), E.rows]) x?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }); }
  function ask(again) {
    ac?.abort(); const mine = ac = new AbortController(); const day = iso; asked = Date.now(); if (!issue || again) { if (!issue?.front.length) { E.lead.replaceChildren(E.mast, blank()); E.rows.replaceChildren(); E.brief.replaceChildren(); } }
    call(live() ? 'mzToday' : 'mzDay', { lang: lang(), iso: day }, { signal: mine.signal, onPart: (p) => { if (!mine.signal.aborted) take(p, false); } }).then((p) => { if (!mine.signal.aborted) take(p, p.iso === today()); }).catch((e) => { if (e?.name !== 'AbortError' && !mine.signal.aborted && !issue) { issue = { iso: day, lang: lang(), at: Date.now(), front: [], brief: [] }; draw(); issue = null; } });
  }
  function to(n) { const next = isoOf(Math.max(dayNo(FIRST), Math.min(n, dayNo(today())))); if (next === iso) return; const way = Math.sign(dayNo(next) - dayNo(iso)); iso = next; following = live(); issue = null; dress(); if (visible) note(hash()); seven = null; ask(); fall(); if (!calm()) for (const x of [...E.lead.children].slice(1)) x.animate([{ opacity: 0, transform: `translateX(${way * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }

  // ---- the lower half -------------------------------------------------------------------------------------------------

  /** Seven entries on the page. The first one lies across it, the others find their places by the shape of their pictures. */
  function spread() {
    const a = arrange(seven, hashStr(seven.map((x) => x.id).join())); const open = (x, from) => openLeaf(x, from, { all, near: seven }); const L = a.lead; const p = asPic(L); const pic = frame(p, { sizes: '(min-width: 900px) 62vw, 100vw', most: 1920, lo: 1.2, hi: 2.2 }); pic.addEventListener('click', () => open(L, pic)); E.no2 = drums('span'); E.no2.turn(L.no, String(L.no)); const again = (cls) => btn(t('again'), { class: cls, onclick: shuffle }, 'shuffle');
    const hinge = h('section', { class: 'hinge' }, h('div', { class: 'hinge-pic' }, pic), h('div', { class: 'hinge-text' }, h('header', { class: 'hinge-head' }, h('h2', null, t('fallsOpen')), E.no2, again('hinge-go')), h('div', { class: 'hinge-body' }, tag(L), h('h3', null, h('button', { type: 'button', onclick: () => open(L, pic) }, L.title)), h('p', { class: 'leaf-what' }, L.text), h('p', { class: 'leaf-line' }, L.line), credit(p))));
    const A = h('div', { class: `leaf-a${a.mirrored ? ' mirrored' : ''}` }, leaf(a.tall, 'tall', open, { sizes: '(min-width: 900px) 24vw, 50vw', lo: 0.62, hi: 1.05 }), leaf(a.round, 'round', open, { sizes: '(min-width: 900px) 20vw, 50vw' })); const B = h('div', { class: 'leaf-b', style: { '--cols': a.row.map((x) => `minmax(0, ${ratioOf(x, 1.15, 1.5).toFixed(3)}fr)`).join(' ') } }, a.row.map((x) => leaf(x, 'plain', open, { sizes: '(min-width: 900px) 26vw, 92vw', lo: 1.15, hi: 1.5 }))); const C = h('div', { class: 'leaf-c' }, leaf(a.band, 'band', open, { sizes: '(min-width: 900px) 72vw, 100vw', lo: 2.35, hi: 2.8, most: 1920 }));
    E.jump.hidden = false; E.jump.setAttribute('aria-label', `${t('fallsOpen')} ${L.title}`); E.jump.replaceChildren(thumb(L), h('span', null, t('fallsOpen')), h('b', null, L.title), icon('down'));
    E.leaves.replaceChildren(hinge, ...[[A, B, C], [B, C, A], [C, A, B]][a.order], h('footer', { class: 'leaf-end' }, h('p', { class: 'foot-note' }, t('fallsNote')), again('')));
  }
  async function fall() {
    if (!all) { try { all = await leaves(); } catch { E.leaves.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: fall })); return; } } const mine = remember.get('bobine.plates.v1') || []; seven = drawFor(all, iso); spread(); if (live()) remember.set('bobine.plates.v1', [...mine.filter((id) => !seven.some((x) => x.id === id)), ...seven.map((x) => x.id)]);
  }
  /** To the top of `x`, under the head of the page. */
  function bring(x, slowly) { const box = scroller(); const y = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top; box.scrollTo({ top: box.scrollTop + x.getBoundingClientRect().top - y - (document.querySelector('.lib-top')?.offsetHeight || 0), behavior: slowly ? 'smooth' : 'instant' }); }
  /** Seven others, those not seen for longest: the tape runs on to another place. */
  async function shuffle() {
    const my = ++turnNo; const seen = remember.get('bobine.plates.v1') || []; const next = drawAny(all, seen); remember.set('bobine.plates.v1', [...seen.filter((id) => !next.some((x) => x.id === id)), ...next.map((x) => x.id)].slice(-all.length)); const from = E.no2.reads(); bus.dispatchEvent(new CustomEvent('kick', { detail: 'next' })); const old = [...E.leaves.children]; const box = scroller(); const top = E.leaves.firstChild.getBoundingClientRect().top; const y = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top;
    if (!calm()) await Promise.all(old.filter((x) => { const b = x.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight; }).map((x, i) => x.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-90px)' }], { duration: 170, delay: i * 25, easing: 'cubic-bezier(.5, 0, .9, .5)', fill: 'forwards' }).finished.catch(() => {}))); if (my !== turnNo) return; seven = next; spread(); if (top < y) bring(E.leaves); E.no2.wind(from);
    if (!calm()) [...E.leaves.children].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateX(120px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: Math.min(i, 3) * 45, easing: 'cubic-bezier(.16, .84, .3, 1)', fill: 'backwards' }));
  }

  // ---- being shown ---------------------------------------------------------------------------------------------------------

  const watch = new ResizeObserver(() => { if (issue?.front.length && el.clientWidth && steps() !== size) lay(); }); watch.observe(el);
  /** A page left open keeps up: with the news every quarter of an hour, with the calendar at midnight. */
  const awake = () => { if (document.hidden || !visible) return; if (following && !live()) { iso = today(); issue = null; dress(); ask(); fall(); } else if (live() && Date.now() - asked > 15 * 60e3) ask(); }; document.addEventListener('visibilitychange', awake);
  build();
  return {
    el, tab: 'pictorial', wide: true, get title() { return t('pictorial'); },
    show(route) {
      visible = true; const d = route.query?.get('d'); const day = d && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) ? isoOf(Math.max(dayNo(FIRST), Math.min(dayNo(d), dayNo(today())))) : today(); following = !d; const fresh = day !== iso; iso = day; dress();
      if (fresh) { issue = null; seven = null; fall(); const kept = live() ? remember.get('bobine.issue.v1') : null; if (kept?.iso === iso && kept.lang === lang() && Date.now() - kept.at < 12 * 36e5) { issue = kept; draw(); } ask(); } else if (live() && Date.now() - asked > 10 * 60e3) ask();
    },
    hide() { visible = false; }, dispose() { visible = false; ac?.abort(); watch.disconnect(); document.removeEventListener('visibilitychange', awake); }, relabel() { const day = iso; issue = null; all = null; build(); iso = day; dress(); if (visible) { ask(); fall(); } else iso = ''; },
  };
}

// ---- one entry, to read ---------------------------------------------------------------------------------------------------------

/** The entry in full, with the beginning of the article it belongs to. It grows out of the picture that was pressed; the arrows leaf through `near`. */
export function openLeaf(first, from, { all, near = all, onturn } = {}) {
  let x = first; let ac = null; const shut = () => dlg.close(); const body = h('div', { class: 'read-page' }); const dlg = h('dialog', { class: 'sheet read-sheet' }, body); const step = (d) => { const i = near.indexOf(x); if (i < 0) turn(near[0], d); else turn(near[(i + d + near.length) % near.length], d); };
  function fill() {
    ac?.abort(); const mine = ac = new AbortController(); const p = asPic(x); const more = h('div', { class: 'read-more' }, h('i', { class: 'read-wait', 'aria-hidden': 'true' })); const [wl, wt] = x.wiki; dlg.setAttribute('aria-label', x.title); const go = x.see.map((id) => all.find((q) => q.id === id)).filter(Boolean);
    const text = h('div', { class: 'read-text', tabindex: '0', autofocus: true }, h('div', { class: 'read-in' }, tag(x), h('h2', null, x.title), h('p', { class: 'leaf-what' }, x.text), h('p', { class: 'leaf-line' }, x.line), h('section', null, h('h3', null, t(zh() && wl === 'en' ? 'leafMoreEn' : 'leafMore')), more, h('a', { class: 'btn-quiet', href: `https://${wl}.wikipedia.org/wiki/${encodeURIComponent(wt.replace(/ /g, '_'))}`, ...abroad }, h('span', null, t('readOn')), icon('out'))), go.length ? h('section', null, h('h3', null, t('goesOn')), h('div', { class: 'read-see' }, go.map((q) => h('button', { type: 'button', onclick: () => turn(q, 1) }, thumb(q), h('span', null, h('b', null, q.title), h('small', null, t(`f_${q.f}`))))))) : null));
    text.querySelector('.tag').addEventListener('click', shut); body.replaceChildren(h('figure', { class: 'read-pic' }, frame(p, { tone: false, now: true, sizes: '(min-width: 900px) 520px, 100vw', lo: 0.3, hi: 4 }), h('figcaption', null, credit(p))), text, h('div', { class: 'read-tools' }, iconBtn('back', t('prevLeaf'), { onclick: () => step(-1) }), iconBtn('fwd', t('nextLeaf'), { onclick: () => step(1) }), iconBtn('share', t('shareLeaf'), { onclick: () => sharePage(`#/pictorial/index?i=${x.id}`, x.title) }), iconBtn('x', t('close'), { onclick: shut })));
    body.style.setProperty('--r', (x.w / x.h).toFixed(4)); call('mzWiki', { lang: wl, title: wt }, { signal: mine.signal }).then((w) => { if (mine.signal.aborted) return; more.replaceChildren(...(w?.text.length ? w.text.slice(0, 3).map((s) => h('p', { lang: tongue(wl) }, s)) : [h('p', { class: 'dim' }, t('noExtract'))])); }).catch((e) => { if (e?.name !== 'AbortError' && !mine.signal.aborted) more.replaceChildren(h('p', { class: 'dim' }, t('noExtract'))); });
  }
  function turn(q, way) { x = q; fill(); onturn?.(q); body.querySelector('.read-text').scrollTop = 0; dlg.scrollTop = 0; if (!calm()) for (const k of [body.children[0], body.querySelector('.read-in')]) k.animate([{ opacity: 0, transform: `translateX(${way * 34}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' }); body.querySelector(way < 0 ? '.read-tools .icon-btn' : '.read-tools .icon-btn:nth-child(2)').focus({ preventScroll: true }); }
  dlg.addEventListener('close', () => { ac?.abort(); dlg.remove(); onturn?.(null); (from?.closest('button') || from?.closest('article')?.querySelector('h3 button') || from)?.focus?.({ preventScroll: true }); }); dlg.addEventListener('click', (e) => { if (e.target === dlg) shut(); }); dlg.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); } });
  fill(); document.body.append(dlg); dlg.showModal(); dlg.scrollTop = 0; if (from && !calm()) { const a = from.getBoundingClientRect(); const b = dlg.getBoundingClientRect(); dlg.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${Math.min(1, a.width / b.width).toFixed(3)})`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' }); } return dlg;
}

// ---- the index ---------------------------------------------------------------------------------------------------------------------

/** All entries as a contact sheet, by field. */
export function leavesPage() {
  const el = h('div', { class: 'page pict index' }); const E = {}; let all = null; let visible = false; let group = ''; let field = ''; let q = ''; let dlg = null;
  const hash = () => { const p = new URLSearchParams(); if (field) p.set('f', field); else if (group) p.set('g', group); if (q) p.set('q', q); const s = p.toString(); return `#/pictorial/index${s ? `?${s}` : ''}`; };
  function build() {
    E.q = h('input', { type: 'search', class: 'news-q', autocomplete: 'off', spellcheck: false, enterkeyhint: 'search', placeholder: t('findLeaf'), 'aria-label': t('findLeaf'), oninput: () => { q = E.q.value.trim(); if (visible) note(hash()); draw(); } }); E.chips = h('div', { class: 'chips scroll styles', role: 'group', 'aria-label': t('allFields') }); E.count = h('p', { class: 'found', role: 'status' }); E.body = h('div', { class: 'sheets' });
    el.replaceChildren(h('header', { class: 'air-head' }, modes('index'), h('div', { class: 'sec-tools' }, iconBtn('share', t('shareLink'), { onclick: () => sharePage(hash(), t('leavesTitle')) }))), h('form', { class: 'news-find', role: 'search', onsubmit: (e) => { e.preventDefault(); E.q.blur(); } }, icon('search'), E.q), E.chips, E.count, E.body, h('p', { class: 'foot-note' }, t('leavesNote')));
  }
  const pick = (g, f = '') => { group = g; field = f; if (visible) note(hash()); draw(); };
  function chips() { const g = field ? groupOf(field) : group; const chip = (on, text, run) => h('button', { type: 'button', class: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: run }, text); E.chips.replaceChildren(chip(!g, t('allFields'), () => pick('')), ...Object.keys(GROUPS).map((k) => chip(g === k, t(`fg_${k}`), () => pick(k)))); E.chips.querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
  function draw() {
    chips(); if (!all) return; const w = q.toLowerCase().split(/\s+/).filter(Boolean); const own = field ? [field] : group ? GROUPS[group] : FIELDS; const hit = (x) => w.every((k) => x.find.includes(k)); const list = own.map((f) => [f, all.filter((x) => x.f === f && hit(x))]).filter(([, l]) => l.length); const n = list.reduce((s, [, l]) => s + l.length, 0); E.count.textContent = t('leavesN', { n }); const flat = list.flatMap(([, l]) => l);
    E.body.replaceChildren(...(n ? list.map(([f, l]) => h('section', { class: 'sheet-f', style: { '--n': l.length } }, h('header', null, h('h2', { class: 'dymo tag' }, h('span', { class: 'dymo-text' }, t(`f_${f}`))), h('span', { class: 'num' }, String(l.length))), h('div', { class: 'tiles' }, l.map((x) => { const b = h('button', { type: 'button', class: 'leaf-tile', title: x.line, onclick: () => read(x, b.firstChild, flat) }, h('span', { class: 'shot duo' }, h('span', { class: 'ground' }, h('img', { class: 'small', alt: '', src: `data/plates/t/${x.id}.webp`, loading: 'lazy', decoding: 'async', ...(x.at ? { style: { 'object-position': x.at.split(/\s+/).map((v) => `${v}%`).join(' ') } } : {}) }))), h('span', { class: 'tile-name' }, x.title)); return b; })))) : [message(t('noLeaf', { q }), { label: t('clearSearch'), run: () => { q = E.q.value = ''; pick(''); } })]));
  }
  function read(x, from, near) { note(`#/pictorial/index?i=${x.id}`); dlg = openLeaf(x, from, { all, near, onturn: (y) => { if (visible) note(y ? `#/pictorial/index?i=${y.id}` : hash()); } }); }
  build();
  return {
    el, tab: 'pictorial', wide: true, get title() { return t('leavesTitle'); },
    async show(route) { visible = true; const p = route.query; const id = p?.get('i'); if (!id) { field = FIELDS.includes(p?.get('f')) ? p.get('f') : ''; group = GROUPS[p?.get('g')] ? p.get('g') : ''; q = (p?.get('q') || '').slice(0, 60); E.q.value = q; } chips(); if (!all) { try { all = await leaves(); } catch { E.body.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run: () => this.show(route) })); return; } for (const x of all) x.find = `${x.title} ${x.text} ${x.line} ${x.cap} ${x.wiki[1]} ${x.id} ${t(`f_${x.f}`)}`.toLowerCase(); } draw(); const x = id && all.find((y) => y.id === id); if (x && visible) read(x, null, all); },
    hide() { visible = false; if (dlg?.open) dlg.close(); }, relabel() { all = null; build(); if (visible) this.show({ query: new URLSearchParams(hash().split('?')[1]) }); },
  };
}
