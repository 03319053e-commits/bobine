// Settings, shortcuts and credits, in one sheet.
import { $, h, btn, quiet } from './dom.js';
import { t, lang } from '../i18n.js';
import { settings, saveSettings, tapes, exportAll } from '../store.js';
import * as player from '../player.js';
import { slider, toggle } from './now.js';
import { download } from './library.js';
import { PRESETS, paintWith, lampOn } from '../theme.js';

const seg = (label, list, on, run) => { const box = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }); const draw = (v) => box.replaceChildren(...list.map(([k, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === v), class: k === v ? 'on' : '', onclick: () => { draw(k); run(k); } }, l))); draw(on); const el = h('div', { class: 'panel-row' }, h('span', null, label), box); el.set = draw; return el; };
/** Reels in every colour there is. The last one takes any colour at all. */
function inks(mode, light) {
  const usual = { day: '#1e3fb8', night: '#ff9d3c' }[mode]; const box = h('div', { class: `swatches for-${mode}`, role: 'radiogroup', 'aria-label': t(`ink_${mode}`) }); const put = (v, fade) => { paintWith({ ink: { ...settings.ink, [mode]: v }, ...(lampOn() === (mode === 'night') ? {} : { lamp: mode === 'night' }) }, { fade }); light.set(settings.lamp); }; let wait = 0;
  const draw = () => { const now = settings.ink?.[mode] || ''; const own = now && !PRESETS[mode].some(([v]) => v === now); const pick = h('input', { type: 'color', value: now || usual, 'aria-label': t('ink_own'), oninput: () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => { put(pick.value, false); cell.style.setProperty('--a', pick.value); cell.classList.add('own-on', 'on'); for (const b of box.querySelectorAll('button')) { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); } }); } }); const cell = h('label', { class: `swatch own${own ? ' on own-on' : ''}`, title: t('ink_own'), style: { '--a': own ? now : usual } }, pick);
    box.replaceChildren(...PRESETS[mode].map(([v, name]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(now === v), class: `swatch${now === v ? ' on' : ''}`, title: t(`ink_${name}`), 'aria-label': t(`ink_${name}`), style: { '--a': v || usual }, onclick: () => { put(v, true); draw(); } })), cell); }; draw(); return h('div', { class: 'panel-row inks' }, h('span', null, t(`ink_${mode}`)), box);
}
const KEYS = [['Space', 'k_space'], ['← →', 'k_seek'], ['Shift ← →', 'k_skip'], ['↑ ↓', 'k_vol'], ['/', 'k_find'], ['L', 'k_like'], ['S', 'k_shuffle'], ['R', 'k_repeat'], ['B', 'k_loop'], ['M', 'k_mute'], ['V', 'k_meter'], ['N', 'k_lamp'], ['F', 'k_focus'], ['1 2 3', 'k_quality'], ['?', 'k_help']];

export function drawSettings({ setLanguage, setLamp }) {
  const light = seg(t('lighting'), [['auto', t('lampAuto')], [false, t('day')], [true, t('night')]], settings.lamp, setLamp);
  $('#settings').replaceChildren(h('div', { class: 'sheet-body' }, h('h2', null, t('settings')),
    h('section', null, seg(t('language'), [['zh', '中文'], ['en', 'English']], lang(), setLanguage), light),
    h('section', null, h('h3', null, t('colours')), inks('day', light), inks('night', light), h('p', null, t('coloursNote'))),
    h('section', null, h('h3', null, t('playback')), toggle(t('gapless'), settings.gapless, (v) => saveSettings({ gapless: v }), { note: t('gaplessNote') }), toggle(t('autoplay'), settings.autoplay, (v) => player.setAutoplay(v), { note: t('autoplayNote') }), toggle(t('hissName'), settings.hiss, (v) => saveSettings({ hiss: v }), { note: t('hissNote') }), slider(t('fade'), 0, 12, 1, settings.fade, (v) => (v ? t('secs', { n: v }) : t('off')), (v) => saveSettings({ fade: v }))),
    h('section', null, h('h3', null, t('data')), h('p', null, t('dataNote')), h('p', { class: 'acts' }, quiet(t('backup'), { onclick: () => download(`bobine-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportAll())) }, 'save'), quiet(t('import'), { onclick: () => { $('#settings').close(); $('#open-btn').click(); } }, 'open')), tapes.all().length ? h('p', { class: 'dim' }, t('tapesNote', { mb: (tapes.size() / 1048576).toFixed(1) })) : null),
    h('section', null, h('h3', null, t('shortcuts')), h('dl', { class: 'keys' }, KEYS.map(([k, l]) => [h('dt', null, k.split(' ').map((x) => h('kbd', null, x))), h('dd', null, t(l))]))),
    h('section', { class: 'credits' }, h('h3', null, t('about')), h('p', null, t('aboutP1')), h('p', null, t('aboutP2')), h('p', null, t('aboutP3')), h('p', { class: 'links' }, h('a', { href: 'https://github.com/03319053e-commits/bobine', target: '_blank', rel: 'noopener' }, t('sourceCode')), h('a', { href: 'https://github.com/03319053e-commits/bobine/blob/main/README.md#sources', target: '_blank', rel: 'noopener' }, t('credits')))),
    h('form', { method: 'dialog', class: 'sheet-foot' }, btn(t('close'), { type: 'submit' }))));
}
export function initSettings(o) {
  const dlg = $('#settings');
  $('#settings-btn').addEventListener('click', () => { drawSettings(o); dlg.showModal(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}
