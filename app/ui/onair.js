// What a station is playing. Many run on platforms that say so; those are asked again
// when the song should be over. Segmented streams carry the title in the stream itself.
import { h } from './dom.js';
import { t } from '../i18n.js';
import { call } from '../client.js';
import * as player from '../player.js';
import { popover } from './parts.js';

const { engine, bus } = player;
const heard = new Map(); // station → its songs, newest first
let timer = 0; let turn = 0;
const same = (a, b) => a.title.toLowerCase() === b.title.toLowerCase() && a.artist.toLowerCase() === b.artist.toLowerCase();
const junk = (s, x) => !s?.title || /^(unknown|untitled|commercial|advert\w*|werbung|publicidad|spot|jingle|station id|\d+|-)$/i.test(s.title) || /https?:|www\./i.test(s.title) || (!s.artist && s.title.toLowerCase() === x.title.toLowerCase());
export const songsOf = (key) => heard.get(key) || [];

function take(x, list) {
  const l = heard.get(x.key) || []; const before = l[0];
  for (const s of list.filter((k) => !junk(k, x)).reverse()) { const old = l.find((k) => same(k, s)); if (old && (old === l[0] || Math.abs((s.at || 0) - old.at) < 6e5)) { old.ends = s.ends; continue; } l.unshift({ title: s.title, artist: s.artist || '', at: s.at || Date.now(), ends: s.ends || null }); }
  l.sort((a, b) => b.at - a.at); l.length = Math.min(l.length, 12); heard.set(x.key, l); if (heard.size > 40) heard.delete(heard.keys().next().value);
  if (l[0] && l[0] !== before) player.nowSong(l[0]);
}
async function ask() {
  clearTimeout(timer); const my = ++turn; const x = player.current(); if (x?.src !== 'radio' || !engine.wantPlay || !engine.variant?.url) return;
  const r = await call('airNow', { streams: [engine.variant, ...(x.variants || [])].filter((v) => v?.url).map((v) => [v.url, !!v.tells]) }).catch(() => undefined); if (my !== turn) return;
  if (r === null) return; // this one doesn't tell
  if (!r) { timer = setTimeout(ask, 45000); return; }
  take(x, r.list); const left = r.list[0]?.ends ? r.list[0].ends - Date.now() + 4000 : 0;
  timer = setTimeout(ask, document.hidden ? 60000 : Math.min(60000, Math.max(12000, left || 20000)));
}
/** Songs heard on this station, each a search away. */
export function songList(anchor) {
  const x = player.current(); if (!x) return;
  popover(anchor, (pop) => pop.append(h('p', { class: 'panel-title' }, t('songsTitle')), h('ol', { class: 'cues songs' }, songsOf(x.key).map((s) => h('li', null, h('a', { class: 'cue', href: `#q=${encodeURIComponent(`${s.artist} ${s.title}`.trim())}`, title: t('songFind', { q: s.title }) }, h('span', { class: 'num' }, new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })), h('span', null, h('b', null, s.title), s.artist ? h('small', null, s.artist) : null))))), h('p', { class: 'panel-note' }, t('songsNote'))), { cls: 'panel', role: 'dialog', label: t('songsTitle') });
}
export function initOnAir() {
  let key = null;
  bus.addEventListener('track', () => {
    const x = player.current(); if (x?.key === key) return; key = x?.key; clearTimeout(timer); turn++; if (x?.src !== 'radio') return; const [s] = songsOf(x.key); if (s && Date.now() - s.at < 3e5) x.song = s;
    // The station's own page and picture, asked for only when it is played.
    if (!x.link) setTimeout(() => { if (player.current()?.key !== x.key) return; call('airDetail', { id: x.id }).then((d) => { const c = player.current(); if (!d || c?.key !== x.key) return; c.link = d.link; c.art ||= d.art; player.nowSong(c.song); }).catch(() => {}); }, 2500);
  });
  bus.addEventListener('state', (e) => { if (e.detail === 'playing') { clearTimeout(timer); timer = setTimeout(ask, 600); } else if (e.detail === 'paused' || e.detail === 'error') { clearTimeout(timer); turn++; } });
  engine.addEventListener('song', ({ detail }) => { const x = player.current(); if (x?.live) take(x, [{ ...detail, at: null, ends: null }]); });
}
