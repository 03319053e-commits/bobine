// Composers: a shelf of upcoming birthdays, the full list by period, and their names
// written as notes. Spelling a name on the staff is an old game: Bach signed the Art of
// Fugue with B flat, A, C, B natural, and Ravel and Debussy spelled HAYDN by the table
// used here (A to G, then H starts again at A).
import { h, svgOf } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import { boxArt, artistHref, shelf, section, grid, waitingTiles, message } from './parts.js';
import * as player from '../player.js';

const PITCH = [440, 493.88, 523.25, 587.33, 659.26, 349.23, 392]; // A4 B4 C5 D5 E5 F4 G4
const LINE = [3, 4, 5, 6, 7, 1, 2]; // steps above the bottom line of the staff
const FLAT = '♭'; const NATURAL = '♮';

/** [{ step, hz, sign? }] for a surname. */
export function motif(name) {
  if (name === 'Bach') return [{ step: 4, hz: 466.16, sign: FLAT }, { step: 3, hz: 440 }, { step: 5, hz: 523.25 }, { step: 4, hz: 493.88, sign: NATURAL }];
  const last = name.replace(/^(Clara|Richard|Carl|Scott|Fernando|de)\s/, '');
  return [...last.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase()].slice(0, 12).map((c) => { const n = (c.charCodeAt(0) - 65) % 7; return { step: LINE[n], hz: PITCH[n] }; });
}

export function stave(name) {
  const notes = motif(name); const gap = Math.min(40, 176 / notes.length); const x0 = (200 - gap * notes.length) / 2;
  const heads = notes.map((n, i) => {
    const x = x0 + gap * (i + 0.5) + (n.sign ? 3 : 0); const y = 50 - n.step * 5; const up = n.step < 4;
    return `<g class="note"><ellipse cx="${x.toFixed(1)}" cy="${y}" rx="5.7" ry="4.3" transform="rotate(-22 ${x.toFixed(1)} ${y})"/><path d="M${(up ? x + 5 : x - 5).toFixed(1)} ${y}v${up ? -27 : 27}"/>${n.sign ? `<text x="${(x - 15).toFixed(1)}" y="${y + 5.5}">${n.sign}</text>` : ''}</g>`;
  }).join('');
  return svgOf(`<svg class="stave" viewBox="0 0 200 72" aria-hidden="true"><path class="lines" d="${[10, 20, 30, 40, 50].map((y) => `M0 ${y}H200`).join('')}"/>${heads}</svg>`);
}

/** Play the name, softly, next to whatever is playing. */
export function playMotif(name, el) {
  player.engine.unlock();
  const c = player.engine.ctx; if (!c) return;
  const out = c.createGain(); out.gain.value = 0.16 * player.engine.volume; out.connect(c.destination);
  let at = c.currentTime + 0.06;
  const notes = motif(name); const each = notes.length > 7 ? 0.26 : 0.38;
  notes.forEach((n, i) => {
    for (const [k, g, d] of [[1, 1, 1.5], [2, 0.36, 0.8], [4, 0.1, 0.3]]) {
      const o = c.createOscillator(); const v = c.createGain(); o.frequency.value = n.hz * k; o.connect(v).connect(out);
      v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(g, at + 0.008); v.gain.exponentialRampToValueAtTime(0.0008, at + d); o.start(at); o.stop(at + d + 0.05);
    }
    el?.querySelectorAll('.note')[i]?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)', offset: 0.3 }, { transform: 'translateY(0)' }], { duration: 320, delay: (at - c.currentTime) * 1000, easing: 'ease-out' });
    at += each;
  });
  setTimeout(() => out.disconnect(), (at - c.currentTime + 2) * 1000);
}

export const composerName = (c) => (lang() === 'zh' && c.zh ? c.zh : c.name);

export function composerTile(c, now = new Date()) {
  const zh = lang() === 'zh' && c.zh;
  const label = boxArt({ key: c.name, date: c.born || String(c.from) }, false).find((x) => x?.classList.contains('box-label'));
  label.querySelector('i').replaceWith(stave(c.short));
  const box = h('div', { class: 'box-art staved' }, label);
  return h('article', { class: 'tile box composer', dataset: { key: c.name } }, box,
    h('a', { class: 'tile-hit', href: artistHref({ name: c.name, refs: [] }), 'aria-label': `${composerName(c)}, ${c.from}–${c.to}` }),
    h('p', { class: 'tile-title' }, composerName(c)), h('p', { class: 'tile-sub' }, zh ? c.name : `${c.from}–${c.to}`),
    h('p', { class: 'tile-meta' }, zh ? h('span', { class: 'num' }, `${c.from}–${c.to}`) : null, isToday(c, now) ? h('span', { class: 'badge lossless' }, t('today')) : null));
}

const isToday = (c, now) => { const m = /-(\d\d)-(\d\d)$/.exec(c.born || ''); return !!m && Number(m[1]) === now.getMonth() + 1 && Number(m[2]) === now.getDate(); };
/** Whose birthday is next? Today's come first. */
export function byBirthday(list, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const wait = (c) => { const [, m, d] = c.born.split('-').map(Number); let x = new Date(today.getFullYear(), m - 1, d); if (x < today) x = new Date(today.getFullYear() + 1, m - 1, d); return Math.round((x - today) / 864e5); };
  return list.filter((c) => c.born).map((c) => ({ c, days: wait(c) })).sort((a, b) => a.days - b.days);
}

export function birthdayNote(list, now = new Date()) {
  const next = byBirthday(list, now); const on = next.filter((x) => !x.days).map((x) => x.c);
  const day = ([, m, d]) => new Intl.DateTimeFormat(lang() === 'zh' ? 'zh-CN' : 'en-GB', { month: 'long', day: 'numeric' }).format(new Date(2000, m - 1, d));
  const first = on.length ? on.map((c) => t('bornToday', { name: composerName(c), n: now.getFullYear() - c.from })).join(' ') : t('bornNext', { name: composerName(next[0].c), day: day(next[0].c.born.split('-').map(Number)) });
  return `${first}${lang() === 'zh' ? '' : ' '}${t('staveNote')}`;
}

const ERAS = [['early', 0, 1610], ['baroque', 1610, 1710], ['classical', 1710, 1780], ['romantic', 1780, 1860], ['modern', 1860, 2000]];
/** Everybody, by period. */
export function composersPage() {
  const el = h('div', { class: 'page composers' }); let list = null;
  const page = { el, tab: 'discover', title: t('composers') };
  const draw = () => {
    page.title = t('composers');
    el.replaceChildren(h('header', { class: 'plain-head' }, h('h1', { class: 'hero-name' }, t('composers')), h('p', { class: 'sec-note' }, `${t('composersNote')}${lang() === 'zh' ? '' : ' '}${t('staveNote')}`)),
      ...(list ? ERAS.map(([id, a, b]) => section(t(`era_${id}`), grid(list.filter((c) => c.from >= a && c.from < b), (c) => composerTile(c)))) : [waitingTiles(10)]));
  };
  draw();
  const load = () => call('discover', { section: 'composers' }).then((l) => { list = l; draw(); }).catch(() => el.append(message(t('loadFailedShort'), { label: t('retry'), run: load })));
  load();
  page.relabel = draw;
  return page;
}
export const birthdayShelf = (list) => shelf(byBirthday(list).slice(0, 18).map((x) => x.c), (c) => composerTile(c));
