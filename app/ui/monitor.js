// The studio monitor: a small screen for films, and for the official players of
// platforms that only allow their own (their picture always stays in view).
import { $ } from './dom.js';
import { t } from '../i18n.js';
import { createEmbed } from '../audio/embeds.js';
import * as player from '../player.js';
import { toast } from './parts.js';

const { engine } = player;
let mode = null; // null | 'film' | 'embed'
let wanted = false;

function set(m) {
  mode = m;
  const el = $('#monitor');
  el.hidden = !m;
  document.body.classList.toggle('has-monitor', !!m);
  el.dataset.mode = m || '';
  $('#film').hidden = m !== 'film';
  $('#embed').hidden = m !== 'embed';
  player.bus.dispatchEvent(new CustomEvent('picture'));
}
export const pictureOn = () => mode === 'film';

/** Films play as sound only until somebody asks to see them. */
export function showPicture(on) {
  wanted = on;
  if (!on) { if (mode === 'film') set(null); return; }
  const x = player.current();
  const shows = (k) => k.film && !k.hls && k.codec !== 'OGV';
  if (engine.variant && shows(engine.variant)) { set('film'); return; }
  const v = x?.variants?.find(shows);
  if (v) { player.chooseVariant(v); set('film'); } else toast(t('noPicture'));
}

export function initMonitor() {
  engine.addFilm($('#film'));
  engine.setEmbedFactory(async (embed, hooks, opts) => { set('embed'); $('#embed-note').textContent = t('embedNote', { name: { youtube: 'YouTube', soundcloud: 'SoundCloud', mixcloud: 'Mixcloud', vimeo: 'Vimeo', spotify: 'Spotify', bandcamp: 'Bandcamp' }[embed.provider] }); return createEmbed(embed, $('#embed'), hooks, opts); });
  engine.addEventListener('embedclosed', () => { $('#embed').replaceChildren(); if (mode === 'embed') set(null); });
  player.bus.addEventListener('variant', () => {
    const v = engine.variant;
    if (mode === 'film' && !v?.film) set(null);
    else if (wanted && v?.film && mode !== 'film') set('film');
  });
  $('#monitor-close').addEventListener('click', () => { if (mode === 'film') { wanted = false; set(null); } else engine.closeExternal(); });
  $('#monitor-size').addEventListener('click', () => { const el = $('#monitor'); el.classList.toggle('big'); });
}
