// Puts the machine together.
import { $, $$, narrow } from './ui/dom.js';
import { t, setLang, detect, lang, applyStatic } from './i18n.js';
import { settings, saveSettings, initStore, likes, bus as store } from './store.js';
import { PREFS } from './core/quality.js';
import { Deck } from './deck/deck.js';
import { paintWith, lampOn } from './theme.js';
import * as player from './player.js';
import * as router from './ui/router.js';
import { bindActions, toast, toggleLike, markPlaying, markLikes, closeMenu } from './ui/parts.js';
import { initNow, relabelNow, renderLike, repaintWave } from './ui/now.js';
import { initMonitor } from './ui/monitor.js';
import { initSearch, searchPage } from './ui/search.js';
import { discover, sampleTracks } from './ui/discover.js';
import { artistPage } from './ui/artist.js';
import { albumPage, flyCover } from './ui/album.js';
import { libraryPage, playlistPage, queuePage } from './ui/library.js';
import { initOpen, openUrl, drawOpen } from './ui/open.js';
import { initSettings, drawSettings } from './ui/settings.js';
import { composersPage } from './ui/composers.js';
import { radioPage } from './ui/radio.js';
import { pastPage, channelPage, keepPage } from './ui/past.js';
import { recordsPage } from './ui/records.js';
import { labelsPage, labelPage } from './ui/labels.js';
import { marketsPage } from './ui/markets.js';
import { marketsPastPage } from './ui/longrun.js';
import { fundsPage } from './ui/funds.js';
import { fundPage } from './ui/fund.js';
import { newsPage, newsPastPage } from './ui/news.js';
import { pictorialPage, leavesPage } from './ui/pictorial.js';

const { engine, bus } = player;
setLang(detect(settings.lang));
applyStatic();

// ---- the machine ---------------------------------------------------------------------

const METERS = ['level', 'phase', 'spectrum'];
const deck = new Deck($('#deck'), {
  onTransport(a) { engine.unlock(); if (a === 'play') player.play(); else if (a === 'pause') player.pause(); else { deck.kick(a); player[a](); } },
  onQuality(i) { player.setQuality(PREFS[i]); if (!engine.variant) toast(t(`speed${i}`)); },
  onVolume(v) { engine.setVolume(v); },
  onScrub(d) { player.seekBy(d); },
  onLamp() { setLamp(!lampOn()); },
  onMeter() { nextMeter(); },
});
function nextMeter() { const m = METERS[(METERS.indexOf(settings.meter) + 1) % METERS.length]; saveSettings({ meter: m }); deck.setScope(m); }
const setLamp = (on) => paintWith({ lamp: on });
/** After the colours have changed: the parts that are painted by hand. */
addEventListener('inkchange', () => { deck.setLamp(lampOn()); deck.setScope(settings.meter); repaintWave(); });
function deckWords() {
  deck.setLabels({ prev: t('prev'), pause: t('pause'), play: t('play'), next: t('next'), speed: t('speed'), speeds: [t('speed0'), t('speed1'), t('speed2')], volume: t('volume'), reel: t('reelScrub'), lamp: t('lamp'),
    meters: { level: t('meter_level'), phase: t('meter_phase'), spectrum: t('meter_spectrum') }, meterNext: t('meterNext'), meterSim: t('meterSim') });
}
deck.attach(() => {
  const x = player.current();
  return { t: engine.currentTime, d: engine.duration, live: !!x?.live, rate: engine.rate, state: x ? engine.state : 'idle', get level() { return engine.level(); }, samples: () => { engine.level(); return engine.samples(); }, freq: () => engine.frequencies() };
});
deck.setQuality(Math.max(0, PREFS.indexOf(settings.quality)));
deck.setVolume(settings.volume);
engine.setVolume(settings.volume);
engine.setTone(settings.tone); engine.setMono(settings.mono); engine.setRate(settings.rate, settings.keepPitch);
deckWords(); paintWith({}, { fade: false });

let vt = 0;
engine.addEventListener('volume', ({ detail: v }) => { deck.setVolume(engine.muted ? 0 : v); clearTimeout(vt); vt = setTimeout(() => saveSettings({ volume: v }), 300); });
bus.addEventListener('quality', (e) => deck.setQuality(PREFS.indexOf(e.detail)));
bus.addEventListener('variant', () => { if (engine.variant) deck.setLive(engine.analysable || !engine.playing); });
bus.addEventListener('state', (e) => { deck.wake(); if (e.detail === 'playing') deck.setLive(engine.analysable); });
let onReel = null;
bus.addEventListener('track', () => {
  const x = player.current(); deck.wake();
  if (x && x.key !== onReel) { if (onReel) deck.splice(); onReel = x.key; }
  // The paper label on the reels: a concert's date, a year, the town of a station, or the maker's name.
  deck.setSticker(x?.live && x.cc ? (x.town?.en && /^[\w .'-]{2,9}$/.test(x.town.en) ? x.town.en : `FM ${x.cc}`) : x?.date?.length >= 10 && (x.genre === 'live' || x.past) ? x.date.slice(2).replace(/-/g, '.') : x?.date?.slice(0, 4));
});
bus.addEventListener('wantcontent', () => { engine.unlock(); player.playList(sampleTracks(), 0); });

// ---- pages -----------------------------------------------------------------------------

for (const [name, make] of Object.entries({ records: recordsPage, labels: labelsPage, label: labelPage, markets: (r) => (r.args[0] === 'past' ? marketsPastPage : r.args[0] !== 'funds' ? marketsPage : r.args[1] ? fundPage : fundsPage)(r), news: (r) => (r.args[0] === 'past' ? newsPastPage : newsPage)(r), pictorial: (r) => (r.args[0] === 'index' ? leavesPage : pictorialPage)(r), discover, search: searchPage, artist: artistPage, album: albumPage, opened: albumPage, library: libraryPage, playlist: playlistPage, shared: playlistPage, queue: queuePage, composers: composersPage, radio: (r) => ({ past: pastPage, channel: channelPage, station: keepPage }[r.args[0]] || radioPage)(r) })) router.define(name, make);

let lastSearch = null; const titled = (pg) => { if (!player.current()) document.title = pg.title ? `${pg.title} — Bobine` : 'Bobine'; }; router.bus.addEventListener('name', ({ detail }) => titled(detail));
function ink() { const on = $('#tabs [aria-current]'); const i = $('#tab-ink'); if (!on) { i.style.opacity = 0; return; } i.style.opacity = 1; i.style.width = '100px'; i.style.transform = `translateX(${on.offsetLeft}px) scaleX(${on.offsetWidth / 100})`; const box = $('#tabs'); if (box.scrollWidth > box.clientWidth + 1 && !on.classList.contains('aside')) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2; }
router.bus.addEventListener('page', ({ detail: pg }) => {
  if (pg.route.name === 'search') lastSearch = location.hash;
  for (const a of $$('#tabs a')) if (a.dataset.tab === pg.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  const looking = ['search', 'discover'].includes(pg.route.name); $('.lib-top').classList.toggle('finding', looking); if (looking) $('#find-btn').setAttribute('aria-current', 'page'); else $('#find-btn').removeAttribute('aria-current');
  ink();
  titled(pg);
  if (pg.route.name !== 'search') { const q = $('#q'); if (document.activeElement !== q) q.value = ''; }
  if (cover) { const from = cover; cover = null; flyCover(from, pg); }
});
/** Search waits behind the magnifier. It goes back to the last results, or to the page of ideas. */
function find() { const at = router.current()?.route.name; if (at !== 'search' && at !== 'discover') router.go(lastSearch || '#/find'); if (narrow()) $('#library').scrollIntoView(); $('#q').focus(); $('#q').select(); }
$('#find-btn').addEventListener('click', find);
addEventListener('resize', ink); router.bus.addEventListener('room', () => repaintWave()); router.bus.addEventListener('kick', (e) => deck.kick(e.detail));
document.fonts?.ready.then(ink);
$('#tabs').addEventListener('scroll', (e) => e.target.classList.toggle('pushed', e.target.scrollLeft > 2), { passive: true });
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--top-h', `${Math.round(e.target.offsetHeight)}px`)).observe($('.lib-top'));

// remember which cover was pressed, so it can travel to the next page
let cover = null;
document.addEventListener('click', (e) => { const el = e.target.closest?.('.tile.box, .best'); cover = el && e.target.closest('a') ? el.querySelector('.box-art') : null; }, true);

const count = () => { const n = player.queue.items.length; $('#queue-count').textContent = n ? String(n) : ''; };
bus.addEventListener('queue', () => { count(); markPlaying(); });
store.addEventListener('likes', ({ detail }) => { if (detail?.key) markLikes(detail.key, detail.on); renderLike(); });

function setLanguage(l) {
  saveSettings({ lang: l }); setLang(l);
  applyStatic(); deckWords(); relabelNow(); drawOpen(); router.refresh(); ink();
  if ($('#settings').open) drawSettings({ setLanguage, setLamp });
}

// ---- keys --------------------------------------------------------------------------------

const focusMode = (on = !document.body.classList.contains('focus')) => { document.body.classList.toggle('focus', on); if (on) toast(t('focusOn')); repaintWave(); };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || e.isComposing) return;
  const el = document.activeElement;
  if (el?.matches?.('input:not([type=range]), textarea, [contenteditable]') || $('dialog[open]')) return;
  const onControl = el && el !== document.body && el.matches('button, a, input, [role=slider], [role=button], [role=radio]');
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const x = player.current();
  const does = {
    ' ': () => player.togglePlay(), ArrowRight: () => (e.shiftKey ? (deck.kick('next'), player.next()) : player.seekBy(10)), ArrowLeft: () => (e.shiftKey ? (deck.kick('prev'), player.prev()) : player.seekBy(-10)),
    ArrowUp: () => engine.setVolume(engine.volume + 0.05), ArrowDown: () => engine.setVolume(engine.volume - 0.05), '/': find,
    l: () => x && toggleLike(x), s: () => { player.setShuffle(!settings.shuffle); toast(t(settings.shuffle ? 'shuffleOn' : 'shuffleOff')); }, r: () => { player.setRepeat({ off: 'all', all: 'one', one: 'off' }[settings.repeat]); toast(t(`rep_${settings.repeat}`)); }, b: () => player.markLoop(),
    m: () => { engine.setMuted(!engine.muted); toast(t(engine.muted ? 'muted' : 'unmuted')); }, v: nextMeter, n: () => setLamp(!lampOn()), f: () => focusMode(), Escape: () => { if (document.body.classList.contains('focus')) focusMode(false); else closeMenu(); },
    1: () => player.setQuality('eco'), 2: () => player.setQuality('high'), 3: () => player.setQuality('lossless'), '?': () => $('#settings-btn').click(),
  }[k];
  if (!does) return;
  if (onControl && (k === ' ' || k === 'Enter' || (k.startsWith('Arrow') && (el.matches('[role=slider], input, [role=radio]') || k === 'ArrowUp' || k === 'ArrowDown')))) return;
  if ((k === 'ArrowUp' || k === 'ArrowDown') && el !== document.body) return;
  e.preventDefault(); does();
});
$('.deck-wrap').addEventListener('dblclick', (e) => { if (e.target.closest('.d-reel, .d-base, .deck-wrap') && !e.target.closest('.d-ctl *, .d-meter')) focusMode(); });

// The first touch anywhere unlocks sound (Safari needs this for plays that start later).
const once = () => { engine.unlock(); removeEventListener('pointerdown', once, true); removeEventListener('keydown', once, true); };
addEventListener('pointerdown', once, true); addEventListener('keydown', once, true);

// ---- go ------------------------------------------------------------------------------------

(async () => {
  await initStore();
  initMonitor(); initNow(); initSearch(openUrl); initOpen(); initSettings({ setLanguage, setLamp });
  bindActions($('#library'));
  if (!location.hash.startsWith('#r=')) player.restore();
  router.start();
  count();
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === '127.0.0.1') navigator.serviceWorker?.register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).pathname }).catch((e) => console.warn('service worker', e));
})();
window.bobine = { player, deck, router, settings, likes };
