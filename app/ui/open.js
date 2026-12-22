// Bring your own: links, playlists, feeds, torrents, magnet links and files.
import { $, h, icon, btn } from './dom.js';
import { t } from '../i18n.js';
import { call } from '../client.js';
import { AUDIO_EXT, MIME_BY_EXT, extOf, parseM3U, parsePLS, parseXSPF, parseTorrent, parseFeed } from '../core/formats.js';
import { torrentAlbum } from '../core/torrents.js';
import { naturalCompare } from '../core/util.js';
import { readTags } from '../audio/tags.js';
import { importAll } from '../store.js';
import * as player from '../player.js';
import { toast, hush, hints } from './parts.js';
import { openBox } from './album.js';
import { go } from './router.js';

const enc = encodeURIComponent;
const VIDEO = /\.(mp4|m4v|webm|mkv|mov)$/i;
const status = (text, busy = false) => { const el = $('#open-status'); el.textContent = text; el.classList.toggle('busy', busy); };
const done = () => { const d = $('#open'); if (d.open) d.close(); status(''); $('#open-url').value = ''; };

let ctrl = null;
/** Anything that looks like an address: figure out what it is and put it on the machine. */
export async function openUrl(raw) {
  const url = raw.trim();
  if (!url) return;
  ctrl?.abort(); ctrl = new AbortController();
  const { signal } = ctrl;
  const quietly = !$('#open').open;
  const say = (m, busy) => { if (quietly) toast(m); else status(m, busy); };
  say(t('opening'), true);
  try {
    const r = await call('open', { url: /^[\w-]+(\.[\w-]+)+(\/|$)/.test(url) ? `https://${url}` : url }, { signal });
    if (r.type === 'magnet') { await openMagnetLink(r.uri, say, signal); return; }
    take(r); done(); if (quietly) hush();
  } catch (e) {
    if (e.name === 'AbortError') return;
    console.warn('open', e);
    say({ unknown: t('openUnknown'), blocked: t('openBlocked'), empty: t('openEmpty') }[e.message] || t('openFailed'));
  }
}

function take(r) {
  player.engine.unlock();
  if (r.type === 'track') { player.playList([r.track], 0); return; }
  if (r.type === 'album') { go(`#/album/${enc(r.src)}/${enc(r.id)}`); return; }
  if (r.type === 'artist') { go(`#/artist/${enc(r.name || r.id)}?r=${enc(`${r.src}:${r.id}`)}`); return; }
  if (r.type === 'feed') { const u = `#/album/feed/${enc(r.album.id)}`; hints.set(u, r.album); go(u); return; }
  if (!r.tracks.length) throw new Error('empty');
  openBox({ album: r.album || { kind: 'album', key: `album:list:${r.name}`, src: 'list', id: r.name, title: r.name || t('openedList'), artist: '', art: r.tracks.find((x) => x.art)?.art || null, origin: '' }, tracks: r.tracks, magnet: r.magnet, notes: r.notes });
}

async function openMagnetLink(uri, say, signal) {
  say(t('findingPeers', { n: 0 }), true);
  try {
    const { openMagnet } = await import('../audio/torrent.js');
    const r = await openMagnet(uri, { signal, onStatus: ({ peers }) => say(t('findingPeers', { n: peers }), true) });
    if (!r.tracks.length) { say(t('openEmpty')); return; }
    take(r); done(); hush();
  } catch (e) { if (e.name !== 'AbortError') say(t(e.message === 'unsupported' ? 'noP2P' : 'noPeers')); }
}

const listFrom = (text) => (/^\s*#EXTM3U|^\s*#EXTINF/m.test(text) ? parseM3U(text, null) : /^\s*\[playlist\]/im.test(text) ? parsePLS(text) : /<playlist[\s>]/i.test(text) ? parseXSPF(text) : null);

/** Dropped or chosen files: audio, .torrent, playlists, feeds, or a Bobine backup. */
export async function openFiles(files, folder = '') {
  const list = [...files]; if (!list.length) return;
  player.engine.unlock();
  const audio = []; let other = 0;
  for (const f of list) {
    const name = f.name.toLowerCase();
    try {
      if (/\.torrent$/.test(name)) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const shape = await parseTorrent(bytes); const box = await torrentAlbum(shape);
        const { keepTorrentFile } = await import('../audio/torrent.js'); keepTorrentFile(shape.hash, bytes);
        if (!box.tracks.length) { toast(t('openEmpty')); continue; }
        openBox(box); other++;
      } else if (/\.(m3u8?|pls|xspf)$/.test(name)) {
        const rows = listFrom(await f.text()); const { rowsToTracks } = await import('../core/api.js');
        const tracks = rowsToTracks(rows || []); if (!tracks.length) { toast(t('openEmpty')); continue; }
        openBox({ album: { kind: 'album', key: `album:list:${f.name}`, src: 'list', id: f.name, title: f.name.replace(/\.\w+$/, ''), artist: '', art: tracks.find((x) => x.art)?.art || null, origin: '' }, tracks }); other++;
      } else if (/\.json$/.test(name)) {
        const d = JSON.parse(await f.text()); if (d?.app !== 'bobine') { toast(t('notBackup')); continue; }
        toast(t('imported', { n: importAll(d) })); go('#/library'); other++;
      } else if (/\.(xml|rss)$/.test(name)) {
        const feed = parseFeed(await f.text(), ''); if (!feed?.items.length) { toast(t('openEmpty')); continue; }
        const { feedAlbum } = await import('../core/api.js'); const r = feedAlbum(feed, feed.link || f.name); openBox(r); other++;
      } else if (/^(audio|video)\//.test(f.type) || AUDIO_EXT.test(name) || VIDEO.test(name)) audio.push(f);
    } catch (e) { console.warn('file', f.name, e); toast(t('openFailed')); }
  }
  if (!audio.length) { if (!other) toast(t('openNothing')); done(); return; }
  audio.sort((a, b) => naturalCompare(a.webkitRelativePath || a.name, b.webkitRelativePath || b.name));
  const tracks = [];
  for (const f of audio.slice(0, 500)) tracks.push(await localTrack(f));
  const albums = new Set(tracks.map((x) => x.album).filter(Boolean));
  done();
  if (tracks.length === 1) { player.playList(tracks, 0); return; }
  tracks.sort((a, b) => naturalCompare(a.album || '\uffff', b.album || '\uffff') || (a.trackNo || 0) - (b.trackNo || 0));
  openBox({ album: { kind: 'album', key: `album:local:${Date.now()}`, src: 'local', id: folder || 'local', title: albums.size === 1 ? [...albums][0] : folder || t('localFiles'), artist: albums.size === 1 ? tracks[0].artist : '', art: tracks.find((x) => x.art)?.art || null, origin: t('thisDevice'), lossless: tracks.some((x) => x.variants[0].lossless) }, tracks });
  player.playList(tracks, 0);
}

async function localTrack(f) {
  const tags = await readTags(f); const ext = extOf(f.name) || 'mp3'; const film = f.type.startsWith('video/') || VIDEO.test(f.name);
  const codec = { mp3: 'MP3', flac: 'FLAC', ogg: 'OGG', oga: 'OGG', opus: 'OPUS', m4a: 'AAC', aac: 'AAC', wav: 'WAV', aif: 'AIFF', aiff: 'AIFF', mp4: 'MP4', webm: 'WEBM' }[ext] || ext.toUpperCase();
  const lossless = /FLAC|WAV|AIFF/.test(codec);
  return { kind: film ? 'video' : 'track', key: `local:${f.name}:${f.size}`, src: 'local', id: f.name, title: tags.title || f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '), artist: tags.artist || '', album: tags.album || null, trackNo: parseInt(tags.track, 10) || null, date: tags.date?.slice(0, 4) || null, duration: tags.duration || null,
    art: tags.art ? URL.createObjectURL(tags.art) : null, link: null, license: null, origin: t('thisDevice'), plays: 0,
    variants: [{ id: 'file', codec, lossless, bits: tags.bits || null, rate: tags.rate || null, kbps: null, size: f.size, url: URL.createObjectURL(f), mime: f.type || MIME_BY_EXT[ext] || '', cors: true, film }] };
}

/** Folders can be dropped too. */
async function filesFrom(dt) {
  const entries = [...(dt.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some((e) => e.isDirectory)) return { files: [...dt.files], folder: '' };
  const out = [];
  const walk = async (e) => {
    if (out.length > 600) return;
    if (e.isFile) { const f = await new Promise((r) => e.file(r, () => r(null))); if (f) out.push(f); return; }
    const rd = e.createReader(); for (;;) { const batch = await new Promise((r) => rd.readEntries(r, () => r([]))); if (!batch.length) break; for (const x of batch) await walk(x); }
  };
  for (const e of entries) await walk(e);
  return { files: out, folder: entries.length === 1 ? entries[0].name : '' };
}

/** A bookmark that gathers the audio links on whatever page you are on and opens them here. */
function bookmarklet() {
  const home = location.href.split('#')[0];
  const code = `(()=>{const s=new Map,a=(u,n)=>{try{u=new URL(u,location.href).href}catch{return}/^https?:/.test(u)&&!s.has(u)&&s.set(u,(n||'').trim().slice(0,120))};document.querySelectorAll('a[href]').forEach(e=>/\\.(mp3|flac|ogg|oga|opus|m4a|wav|aac)([?#]|$)/i.test(e.href)&&a(e.href,e.textContent));document.querySelectorAll('audio[src],audio source[src],video[src],video source[src]').forEach(e=>a(e.src,e.title));if(!s.size)return alert('Bobine: no audio links');const j=JSON.stringify({v:1,n:document.title,t:[...s].map(([u,n])=>['u',u,n||decodeURIComponent(u.split('/').pop()),'',0])});open('${home}#r=j'+btoa(String.fromCharCode(...new TextEncoder().encode(j))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,''))})()`;
  return `javascript:${encodeURIComponent(code)}`;
}

export function drawOpen() {
  const url = h('input', { id: 'open-url', class: 'field', type: 'text', inputMode: 'url', autocomplete: 'off', spellcheck: false, placeholder: t('openPlaceholder'), 'aria-label': t('openPlaceholder'), autofocus: true });
  const pick = h('input', { type: 'file', multiple: true, hidden: true, accept: 'audio/*,video/*,.flac,.opus,.torrent,.m3u,.m3u8,.pls,.xspf,.rss,.xml,.json', onchange: (e) => { openFiles(e.target.files); e.target.value = ''; } });
  const mark = h('a', { class: 'chip', draggable: true, onclick: (e) => { e.preventDefault(); e.stopPropagation(); status(t('bookmarkHint')); } }, icon('reel'), t('bookmarkName'));
  mark.setAttribute('href', bookmarklet()); // the one deliberate javascript: address, meant for the bookmarks bar
  $('#open').replaceChildren(h('div', { class: 'sheet-body' }, h('h2', null, t('openPanel')),
    h('form', { class: 'open-form', onsubmit: (e) => { e.preventDefault(); openUrl(url.value); } }, url, h('button', { type: 'submit', class: 'btn' }, t('open'))),
    h('p', { class: 'open-status', id: 'open-status', role: 'status' }),
    h('button', { type: 'button', class: 'drop', onclick: () => pick.click() }, h('i', { class: 'spin-reel static', 'aria-hidden': 'true' }), h('span', null, h('b', null, t('dropTitle')), h('small', null, t('dropNote')))), pick,
    h('dl', { class: 'openable' }, [['openLinks', 'openLinksNote'], ['openTorrents', 'openTorrentsNote'], ['openPlatforms', 'openPlatformsNote']].map(([a, b]) => [h('dt', null, t(a)), h('dd', null, t(b))])),
    h('p', { class: 'bookmark' }, mark, h('span', null, t('bookmarkNote'))),
    h('form', { method: 'dialog', class: 'sheet-foot' }, btn(t('close'), { type: 'submit', class: 'ghost' }))));
}

export function initOpen() {
  drawOpen();
  const dlg = $('#open');
  $('#open-btn').addEventListener('click', () => { status(''); dlg.showModal(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => ctrl?.abort());
  // drop anywhere
  const veil = $('#veil'); let depth = 0;
  const wants = (e) => [...(e.dataTransfer?.types || [])].some((x) => x === 'Files' || x === 'text/uri-list');
  addEventListener('dragenter', (e) => { if (!wants(e) || e.target.closest?.('.drag')) return; e.preventDefault(); depth++; veil.hidden = false; });
  addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) veil.hidden = true; });
  addEventListener('dragover', (e) => { if (wants(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  addEventListener('drop', async (e) => {
    if (!wants(e)) return; e.preventDefault(); depth = 0; veil.hidden = true;
    if (e.dataTransfer.types.includes('Files')) { const { files, folder } = await filesFrom(e.dataTransfer); openFiles(files, folder); return; }
    const u = e.dataTransfer.getData('text/uri-list').split('\n').find((x) => x && !x.startsWith('#')); if (u && !u.startsWith(location.href.split('#')[0])) openUrl(u);
  });
  addEventListener('paste', (e) => {
    if (e.target.closest?.('input, textarea')) return;
    const files = e.clipboardData?.files; if (files?.length) { openFiles(files); return; }
    const x = e.clipboardData?.getData('text/plain')?.trim(); if (x && /^(https?:\/\/|magnet:\?)\S+$/.test(x)) openUrl(x);
  });
}
