// Queue pane.
import { h, $, fmtTime } from '../util.js';
import { t } from '../i18n.js';
import { settings, playlists } from '../store.js';
import * as app from '../app.js';
import { trackRow, makeSortable, markPlaying, toast, totalDuration } from './common.js';

const REPEAT = ['off', 'all', 'one'];
const REPEAT_SVG = (mode) => `<svg viewBox="0 0 20 20"><path d="M4 9V7.5A2.5 2.5 0 0 1 6.5 5H15m-2.5-2.5L15 5l-2.5 2.5M16 11v1.5a2.5 2.5 0 0 1-2.5 2.5H5m2.5 2.5L5 15l2.5-2.5"/>${mode === 'one' ? '<text x="10" y="12.6" text-anchor="middle">1</text>' : ''}</svg>`;

export function renderQueue() {
  const pane = $('#pane-queue');
  const { items, index } = app.queue;
  $('#queue-count').textContent = items.length ? String(items.length) : '';
  pane.replaceChildren();
  if (!items.length) {
    pane.append(h('p', { class: 'empty' }, t('queueEmpty')));
    return;
  }
  const rep = settings.repeat || 'off';
  const repLabel = { off: t('repeatOff'), all: t('repeatAll'), one: t('repeatOne') }[rep];
  pane.append(h('div', { class: 'pane-bar' },
    h('span', { class: 'pane-meta' },
      h('span', null, t('tracksN', { n: items.length })),
      h('span', null, t('totalDuration', { d: fmtTime(totalDuration(items)) }))),
    h('div', { class: 'pane-actions' },
      h('button', {
        type: 'button',
        class: 'btn-quiet repeat repeat-' + rep,
        'aria-pressed': String(rep !== 'off'),
        onclick: () => app.setRepeat(REPEAT[(REPEAT.indexOf(rep) + 1) % 3]),
      }, h('span', { class: 'repeat-icon', 'aria-hidden': 'true', html: REPEAT_SVG(rep) }), repLabel),
      h('button', {
        type: 'button',
        class: 'btn-quiet',
        onclick: () => {
          const d = new Date();
          const name = t('queueName', { date: `${d.getMonth() + 1}/${d.getDate()}` });
          playlists.create(name, app.queue.items);
          toast(t('added', { name }));
        },
      }, t('saveAsPlaylist')),
      h('button', { type: 'button', class: 'btn-quiet', onclick: () => app.clearQueue() }, t('clear')),
    ),
  ));
  const list = h('ol', { class: 'rows queue-rows' });
  items.forEach((tr, i) => {
    const row = trackRow(tr, {
      sortable: true,
      onPlay: () => app.playAt(i),
      onRemove: () => app.removeAt(i),
    });
    if (i === index) row.classList.add('current');
    list.append(row);
  });
  makeSortable(list, (from, to) => app.moveItem(from, to));
  pane.append(list);
  markPlaying();
}

export function initQueue() {
  app.bus.addEventListener('queue', renderQueue);
  renderQueue();
}
