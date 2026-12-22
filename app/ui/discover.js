// The start page: shelves that change every day. Each one loads when it is about
// to scroll into view, so opening the page costs almost nothing.
import { h, btn, iconBtn, quiet } from './dom.js';
import { t, lang } from '../i18n.js';
import { call } from '../client.js';
import { history as heardList } from '../store.js';
import * as player from '../player.js';
import { fromStub } from '../core/share.js';
import { fmtTime, pad2 } from '../core/util.js';
import { rows, shelf, section, message, waiting, waitingTiles, total, openPicker, shareTracks, markPlaying } from './parts.js';
import { go } from './router.js';
import { birthdayShelf, birthdayNote } from './composers.js';

// The sample playlist, in share-link form: one 24-bit file, one 320k MP3, a 1977 soundboard, live radio.
const SAMPLE = [
  ['i', 'OpenGoldbergVariations', 'Aria', 'Kimiko Ishizaka', 300, 'Kimiko Ishizaka - J.S. Bach- -Open- Goldberg Variations, BWV 988 (Piano) - 01 Aria.flac'],
  ['a', '82oW3', 'Water Dungeon', 'RAC', 161],
  ['i', 'gd77-05-08.sbd.hicks.4982.sbeok.shnf', 'Scarlet Begonias-> Fire On The Mountain', 'Grateful Dead', 1555, 'gd77-05-08eaton-d2t04.shn'],
  ['r', '766a0b33-3936-458b-ab92-db8500dccaf9', 'Radio Swiss Jazz', 'Switzerland, jazz', 0, ['https://stream.srg-ssr.ch/srgssr/rsj/aac/192', 'AAC', 192]],
  ['i', 'OpenGoldbergVariations', 'Variatio 1 a 1 Clav.', 'Kimiko Ishizaka', 115, 'Kimiko Ishizaka - J.S. Bach- -Open- Goldberg Variations, BWV 988 (Piano) - 02 Variatio 1 a 1 Clav..flac'],
];
export const sampleTracks = () => SAMPLE.map(fromStub).filter(Boolean);

const GENRES = ['', 'Electronic', 'Hip-Hop/Rap', 'Ambient', 'Jazz', 'Classical', 'House', 'Techno', 'Lo-Fi', 'Rock', 'Folk', 'Experimental', 'Soundtrack'];
const TAGS = ['jazz', 'classical', 'chill', 'electronic', 'indie', 'news', 'soul', 'folk', 'latin', 'oldies', 'screen'];
const WORDS = ['Grateful Dead', '巴赫', 'lofi', 'jazz', 'ambient', 'field recording', 'Chopin', 'synthwave'];

const chips = (list, on, pick, name) => {
  const box = h('div', { class: 'chips scroll', role: 'group' });
  const draw = () => box.replaceChildren(...list.map((v) => h('button', { type: 'button', class: `chip${v === on ? ' on' : ''}`, 'aria-pressed': String(v === on), onclick: () => { if (on === v) return; on = v; draw(); pick(v); } }, name(v))));
  draw();
  return box;
};

/** A section that fetches once it is near the screen. */
function lazy(sec, slot, load, ghosts) {
  const run = async () => {
    slot.replaceChildren(ghosts());
    try { const el = await load(); slot.replaceChildren(el); markPlaying(); } catch (e) { if (e?.name !== 'AbortError') slot.replaceChildren(message(t('loadFailedShort'), { label: t('retry'), run })); }
  };
  sec.run = run;
  slot.replaceChildren(ghosts());
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); } }, { rootMargin: '500px 0px' });
  io.observe(sec);
  return sec;
}
const part = (title, load, { ghosts = waitingTiles, tools, note, cls } = {}) => { const slot = h('div', { class: 'slot' }); return lazy(section(title, slot, { tools, note, class: cls }), slot, () => load(slot), ghosts); };
const albums = (list) => (list.length ? shelf(list) : message(t('nothingHere')));

export function discover() {
  const el = h('div', { class: 'page discover' });
  const build = () => {
    const now = new Date(); const mm = now.getMonth() + 1; const dd = now.getDate();
    const day = new Intl.DateTimeFormat(lang() === 'zh' ? 'zh-CN' : 'en-GB', { month: 'long', day: 'numeric' }).format(now);
    const heard = heardList.all().slice(0, 14);
    const sample = sampleTracks();

    let genre = '';
    const trendSlot = h('div', { class: 'slot' });
    const trend = async () => { const g = genre; const list = await call('discover', { section: 'trending', arg: g }); if (g !== genre) throw new DOMException('', 'AbortError'); return h('div', { class: 'cols' }, rows(list.slice(0, 12), { tracks: () => list, album: false, origin: false })); };
    const trendSec = lazy(section(t('trending'), h('div', null, chips(GENRES, '', (g) => { genre = g; trendSec.run(); }, (g) => (g ? t(`g_${g}`) : t('allGenres'))), trendSlot)), trendSlot, trend, () => waiting(6));

    let tag = 'jazz';
    const radioSlot = h('div', { class: 'slot' });
    const radio = async () => { const k = tag; const list = await call('discover', { section: 'radio', arg: k }); if (k !== tag) throw new DOMException('', 'AbortError'); return h('div', { class: 'cols' }, rows(list.slice(0, 10), { tracks: () => list, origin: false })); };
    const radioSec = lazy(section(t('radios'), h('div', null, chips(TAGS, tag, (g) => { tag = g; radioSec.run(); }, (g) => t(`st_${g}`)), radioSlot), { tools: h('a', { class: 'btn-quiet', href: '#/radio' }, h('span', null, t('openDial'))) }), radioSlot, radio, () => waiting(5));

    el.replaceChildren(
      h('div', { class: 'hello' }, h('p', { class: 'hello-text' }, t('intro')), h('div', { class: 'chips' }, WORDS.map((w) => h('a', { class: 'chip', href: `#q=${encodeURIComponent(w)}` }, w)))),
      ...(heard.length >= 4 ? [section(t('keepListening'), h('div', { class: 'cols' }, rows(heard.slice(0, 6), { album: false })), { tools: quiet(t('allHistory'), { onclick: () => go('#/library/history') }) })] : []),
      part(t('onThisDay', { day }), async () => {
        const list = await call('discover', { section: 'today', arg: `${pad2(mm)}-${pad2(dd)}` });
        const seen = new Set(); // one tape per concert, the most popular
        const nights = list.filter((a) => { const k = `${a.artist}|${a.date}`; return !seen.has(k) && seen.add(k); }).slice(0, 30).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        return albums(nights);
      }, { note: t('onThisDayNote') }),
      part(t('nagraTitle'), async () => albums((await call('discover', { section: 'nagra' })).slice(0, 40)), { note: t('nagraNote') }),
      trendSec,
      part(t('indieTitle'), async () => { const list = await call('discover', { section: 'indie' }); return albums(list); }, { note: t('indieNote') }),
      part(t('birthdays'), async (slot) => { const list = await call('discover', { section: 'composers' }); const note = slot.parentElement.querySelector('.sec-note'); if (note) note.textContent = birthdayNote(list); return birthdayShelf(list); }, { note: t('staveNote'), tools: h('a', { class: 'btn-quiet', href: '#/composers' }, h('span', null, t('allComposers'))) }),
      part(t('oldTitle', { year: now.getFullYear() - 101 }), async () => albums(await call('discover', { section: 'old78', arg: 1 + Math.floor(Math.random() * 40) })), { note: t('oldNote') }),
      part(t('netlabelTitle'), async () => albums(await call('discover', { section: 'netlabels', arg: 1 + Math.floor(Math.random() * 6) })), { note: t('netlabelNote') }),
      radioSec,
      part(t('mixesTitle'), async () => { const list = await call('discover', { section: 'mixes' }); return h('div', { class: 'cols' }, rows(list.slice(0, 10), { tracks: () => list, origin: false })); }, { ghosts: () => waiting(5), note: t('mixesNote') }),
      section(t('sampleReel'), h('div', null, rows(sample, { tracks: sampleTracks }), h('p', { class: 'foot-note num' }, t('totalDuration', { d: fmtTime(total(sample)) }))), {
        note: t('sampleDesc'), tools: [btn(t('playAll'), { class: 'small', onclick: () => { player.engine.unlock(); player.playList(sampleTracks(), 0); } }), iconBtn('plus', t('addToPlaylist'), { onclick: (e) => openPicker(e.currentTarget, sampleTracks()) }), iconBtn('share', t('shareLink'), { onclick: () => shareTracks(t('sampleReel'), sampleTracks()) })] }),
    );
  };
  build();
  return { el, tab: 'discover', title: '', relabel: build };
}
