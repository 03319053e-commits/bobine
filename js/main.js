// Entry point: wires the deck, the library panes and the playback controller.
import { $, $$ } from './util.js';
import { t, setLang, detectLang, getLang, applyStatic } from './i18n.js';
import { settings, saveSettings } from './store.js';
import { PREFS, badgeText } from './quality.js';
import { Deck } from './deck.js';
import * as app from './app.js';
import { readReelFromHash } from './share.js';
import { initSearch, renderFilters, renderResults, sampleTracks } from './ui/search.js';
import { initQueue, renderQueue } from './ui/queue.js';
import { initReels, renderReels, showShared } from './ui/reels.js';
import { initNow, renderNow } from './ui/now.js';
import { toast, closeMenu, markPlaying } from './ui/common.js';

setLang(detectLang(settings.lang));

// ---- deck -------------------------------------------------------------------

const deck = new Deck($('#deck'), {
  onTransport(action) {
    app.engine.unlock();
    if (action === 'play') app.play();
    else if (action === 'pause') app.pause();
    else if (action === 'next') { deck.kick('next'); app.next(); }
    else if (action === 'prev') { deck.kick('prev'); app.prev(); }
  },
  onQuality(i) { app.setQuality(PREFS[i]); },
  onVolume(v) { app.engine.setVolume(v); },
  onScrub(delta) { app.seekBy(delta); },
});

deck.attach(() => ({
  t: app.engine.currentTime,
  d: app.engine.duration,
  live: !!app.current()?.live,
  state: app.current() ? app.engine.state : 'idle',
  level: app.engine.level(),
}));

function deckLabels() {
  deck.setLabels({
    prev: t('prev'), pause: t('pause'), play: t('playBtn'), next: t('next'),
    speed: t('speed'), speeds: [t('speed0'), t('speed1'), t('speed2')],
    volume: t('volume'), reel: t('reelScrub'),
    meterLive: t('meterLive'), meterSim: t('meterSim'),
  });
}

deck.setQuality(Math.max(0, PREFS.indexOf(settings.quality)));
deck.setVolume(settings.volume);
app.engine.setVolume(settings.volume);
deckLabels();

let volTimer = 0;
app.engine.addEventListener('volume', (e) => {
  deck.setVolume(e.detail);
  clearTimeout(volTimer);
  volTimer = setTimeout(() => saveSettings({ volume: e.detail }), 300);
});
app.bus.addEventListener('quality', (e) => deck.setQuality(PREFS.indexOf(e.detail)));
app.bus.addEventListener('variant', () => {
  const v = app.engine.variant;
  if (!v) return;
  deck.setMeterMode(app.engine.analysable ? 'live' : 'sim');
});
app.bus.addEventListener('state', (e) => {
  if (e.detail === 'playing') deck.setMeterMode(app.engine.analysable ? 'live' : 'sim');
  markPlaying();
});
app.bus.addEventListener('wantcontent', () => {
  // Nothing loaded yet: the play lever starts the sample playlist.
  app.engine.unlock();
  app.playList(sampleTracks(), 0);
});

// ---- tabs -------------------------------------------------------------------

const TABS = ['search', 'queue', 'reels'];
function selectTab(name, focus = false) {
  for (const n of TABS) {
    const tab = $(`#tab-${n}`);
    const on = n === name;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(`#pane-${n}`).hidden = !on;
    if (on && focus) tab.focus();
  }
  moveInk();
  closeMenu();
}
function moveInk() {
  const tab = $('.tabs [aria-selected="true"]');
  const ink = $('#tab-ink');
  if (!tab) return;
  ink.style.width = `${tab.offsetWidth}px`;
  ink.style.transform = `translateX(${tab.offsetLeft}px)`;
}
for (const tab of $$('.tabs [role="tab"]')) {
  tab.addEventListener('click', () => selectTab(tab.dataset.tab));
  tab.addEventListener('keydown', (e) => {
    const i = TABS.indexOf(tab.dataset.tab);
    if (e.key === 'ArrowRight') selectTab(TABS[(i + 1) % 3], true);
    if (e.key === 'ArrowLeft') selectTab(TABS[(i + 2) % 3], true);
  });
}
addEventListener('resize', moveInk);
document.fonts?.ready.then(moveInk);

// Tabs stick right under the search bar, whose height depends on the layout.
new ResizeObserver(([entry]) => {
  $('#library').style.setProperty('--lib-top-h', `${Math.round(entry.target.getBoundingClientRect().height)}px`);
}).observe($('.lib-top'));

// ---- language & about ---------------------------------------------------------

$('#lang-btn').addEventListener('click', () => {
  const next = getLang() === 'zh' ? 'en' : 'zh';
  saveSettings({ lang: next });
  setLang(next);
  deckLabels();
  renderFilters();
  renderResults();
  renderQueue();
  renderReels();
  renderNow();
  moveInk();
});

$('#about-btn').addEventListener('click', () => $('#about').showModal());
$('#about').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---- keyboard ---------------------------------------------------------------

addEventListener('keydown', (e) => {
  const el = document.activeElement;
  const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  const onControl = el && el !== document.body && (el.tagName === 'BUTTON' || el.getAttribute?.('role') === 'slider' || el.getAttribute?.('role') === 'button' || el.getAttribute?.('role') === 'tab');
  switch (e.key) {
    case ' ':
      if (onControl) return;
      e.preventDefault();
      app.togglePlay();
      break;
    case 'ArrowRight':
      if (onControl) return;
      e.preventDefault();
      if (e.shiftKey) { deck.kick('next'); app.next(); } else app.seekBy(10);
      break;
    case 'ArrowLeft':
      if (onControl) return;
      e.preventDefault();
      if (e.shiftKey) { deck.kick('prev'); app.prev(); } else app.seekBy(-10);
      break;
    case 'ArrowUp':
    case 'ArrowDown':
      if (el !== document.body) return;
      e.preventDefault();
      app.engine.setVolume(app.engine.volume + (e.key === 'ArrowUp' ? 0.05 : -0.05));
      break;
    case '/':
      e.preventDefault();
      selectTab('search');
      $('#q').focus();
      break;
  }
});

// First interaction anywhere unlocks audio (needed by Safari for later async plays).
const unlockOnce = () => {
  app.engine.unlock();
  removeEventListener('pointerdown', unlockOnce, true);
  removeEventListener('keydown', unlockOnce, true);
};
addEventListener('pointerdown', unlockOnce, true);
addEventListener('keydown', unlockOnce, true);

// ---- boot -------------------------------------------------------------------

applyStatic();
initNow();
initQueue();
initReels();
initSearch();
selectTab('search');

app.bus.addEventListener('quality', (e) => {
  const v = app.engine.variant;
  if (!v) toast(t('speed' + PREFS.indexOf(e.detail)));
});

async function openSharedFromHash() {
  if (!location.hash.startsWith('#r=')) return false;
  try {
    const reel = await readReelFromHash();
    if (!reel || !reel.tracks.length) throw new Error('empty');
    showShared(reel);
    selectTab('reels');
    app.cueList(reel.tracks.map((x) => ({ ...x })), 0);
    return true;
  } catch (e) {
    console.warn(e);
    toast(t('badLink'));
    return false;
  }
}

addEventListener('hashchange', () => { openSharedFromHash(); });

(async () => {
  const shared = await openSharedFromHash();
  if (!shared) app.restore();
})();

// Expose a tiny handle for debugging in the console.
window.bobine = { app, deck, badgeText };
