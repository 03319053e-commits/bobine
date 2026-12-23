// The radio page's questions, answered in the worker: which stations match, what is on
// the map, what is playing now, and what was broadcast in a given year. Both files are
// loaded the first time they are needed and then stay in memory.
import { getJSON, isAbort } from './http.js';
import { pad2, httpsOnly } from './util.js';
import { unpack, styleBit, styleList, STYLES, continentOf, fromDirectory, MIME, turnsAway, relayed } from './stations.js';
import { directory } from './sources/radio.js';

const file = (name) => fetch(new URL(`../../data/${name}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
const flat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const land = (cc) => { try { return (cc && en.of(cc)) || ''; } catch { return ''; } };

// ---- live stations ------------------------------------------------------------------------

let live = null; let known = null;
const stations = () => (live ||= file('radio.json').then((j) => {
  const all = unpack(j); known = new Map(all.stations.map((s) => [s.id, s]));
  // Far from China, stations that only a slow relay carries come after the ones that will play well.
  const abroad = !/^(Asia\/(Shanghai|Urumqi|Chongqing|Harbin|Kashgar)|PRC)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone); const near = (l) => l.sort((a, b) => a.far - b.far);
  for (const s of all.stations) s.far = abroad && s.streams.every((v) => relayed(v.url));
  if (abroad) { near(all.stations); for (const p of all.places) near(p.list); }
  for (const s of all.stations) s.words = flat(`${s.name} ${s.place && !s.soft ? `${s.place.en} ${s.place.zh}` : ''}`);
  return all;
}).catch((e) => { live = null; throw e; }));

/** One station as something the player can play. */
export function stationTrack(s) {
  const p = s.place;
  return {
    kind: 'station', key: `radio:${s.id}`, src: 'radio', id: s.id, title: s.name, artist: [p && !s.soft ? p.en : null, land(s.cc)].filter(Boolean).join(', '),
    town: p && !s.soft ? { i: p.i, en: p.en, zh: p.zh } : null, cc: s.cc || null, tz: s.zone || null, langs: s.langs, styles: styleList(s.style), album: null, duration: null, live: true,
    art: httpsOnly(s.art) || null, link: s.home || null, license: null, origin: 'Radio Browser', plays: s.plays, ...(s.far ? { far: true } : {}),
    variants: s.streams.map((v, i) => ({ id: i ? `live${i + 1}` : 'live', codec: v.codec, kbps: v.kbps, lossless: v.codec === 'FLAC', url: v.url, mime: v.hls ? '' : MIME[v.codec] || '', cors: v.cors, ...(v.hls ? { hls: true } : {}), ...(v.tells ? { tells: true } : {}), live: true })),
  };
}
/** Stations saved or shared long ago: what we know about them today. */
export async function stationInfo(id) { await stations(); const s = known.get(id); return s ? stationTrack(s) : null; }
/** The same without waiting, if the list happens to be here. */
export const heard = (id) => { const s = known?.get(id); return s ? stationTrack(s) : null; };
/** A station by its id: from the list, or else from the directory itself. */
export async function airStation({ id }, _e, signal) { const s = await stationInfo(id); if (s) return s; const [r] = await directory(`/json/stations/byuuid/${encodeURIComponent(id)}`, { signal }); return r && /^https:/.test(r.url_resolved || '') ? stationTrack(fromDirectory(r)) : null; }

const clocks = new Map();
const hourIn = (tz, at) => { if (!clocks.has(tz)) clocks.set(tz, new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz })); return +clocks.get(tz).format(at); };
/** Times of day, by the clock on the station's own wall. */
export const PARTS = { dawn: [5, 9], day: [9, 17], evening: [17, 22], night: [22, 5] };
const during = ([a, b], h) => (a < b ? h >= a && h < b : h >= a || h < b);

/** f: { style, land ('FI' or '@EU'), lang, part, loss, q } → a test for each of them. */
function tests(f, now = Date.now()) {
  const bit = f.style ? styleBit(f.style) : 0; const words = flat(f.q).split(/\s+/).filter(Boolean); const hours = new Map();
  const at = (tz) => { if (!hours.has(tz)) hours.set(tz, hourIn(tz, now)); return hours.get(tz); };
  return {
    style: bit ? (s) => (s.style & bit) !== 0 : null,
    land: f.land ? (f.land[0] === '@' ? (s) => continentOf(s.cc) === f.land.slice(1) : (s) => s.cc === f.land) : null,
    lang: f.lang ? (s) => s.langs.includes(f.lang) : null,
    part: f.part ? (s) => !!s.zone && during(PARTS[f.part], at(s.zone)) : null,
    loss: f.loss ? (s) => s.streams.some((v) => v.codec === 'FLAC') : null,
    q: words.length ? (s) => words.every((w) => s.words.includes(w)) : null,
  };
}
const all = (t, skip) => { const l = Object.entries(t).filter(([k, x]) => x && k !== skip).map(([, x]) => x); return (s) => l.every((x) => x(s)); };

let found = { key: '', list: [] };
const pick = async (f) => { const { stations: s } = await stations(); const key = JSON.stringify([f.style, f.land, f.lang, f.part, f.loss, f.q]); if (found.key !== key || f.part) found = { key, list: s.filter(all(tests(f))) }; return found.list; };

/** Everything the page needs once: where the places are. */
export async function airOpen() {
  const a = await stations(); const n = a.places.length;
  return { made: a.made, listed: a.total, total: a.stations.length, lands: new Set(a.stations.map((s) => s.cc)).size, lat: Float32Array.from(a.places, (p) => p.lat), lon: Float32Array.from(a.places, (p) => p.lon), names: a.places.map((p) => [p.en, p.zh === p.en ? 0 : p.zh, p.cc, p.tz]), n };
}
/** Stations that match, the most played first, and how many each place has. */
export async function airFind({ f = {}, n = 40 }) {
  const list = await pick(f); const { places } = await stations(); const counts = new Uint16Array(places.length); let off = 0;
  for (const s of list) if (s.place) counts[s.place.i]++; else off++;
  return { total: list.length, off, counts, list: list.slice(0, n).map(stationTrack) };
}
export async function airPage({ f = {}, from = 0, n = 40 }) { return (await pick(f)).slice(from, from + n).map(stationTrack); }
/** The stations of one place: the ones that match, and how many others there are. */
export async function airPlace({ f = {}, i }) { const { places } = await stations(); const ok = all(tests(f)); const p = places[i]; if (!p) return { list: [], others: 0 }; const list = p.list.filter(ok); return { list: list.map(stationTrack), others: p.list.length - list.length }; }
/** How many stations each choice would leave, given the other choices. */
export async function airFacets({ f = {} }) {
  const { stations: s } = await stations(); const t = tests(f); const out = { style: {}, land: {}, lang: {}, cont: {} }; const a = all(t, 'style'); const b = all(t, 'land'); const c = all(t, 'lang');
  for (const x of s) {
    if (a(x)) STYLES.forEach((k, i) => { if (x.style & (1 << i)) out.style[k] = (out.style[k] || 0) + 1; });
    if (b(x) && x.cc) { out.land[x.cc] = (out.land[x.cc] || 0) + 1; const k = continentOf(x.cc); if (k) out.cont[k] = (out.cont[k] || 0) + 1; }
    if (c(x)) for (const l of x.langs) out.lang[l] = (out.lang[l] || 0) + 1;
  }
  return out;
}
/** Somewhere you wouldn't have gone: any place counts the same, however many stations it has. */
export async function airRandom({ f = {} }) {
  const every = await pick(f); const good = every.filter((s) => !s.far); const list = good.length ? good : every; if (!list.length) return null; const by = new Map(); for (const s of list) { const k = s.place ? s.place.i : `c${s.cc}`; if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  const spots = [...by.values()]; const spot = spots[Math.floor(Math.random() * spots.length)]; return stationTrack(spot[Math.floor(Math.random() * Math.min(5, spot.length))]);
}

// The rest of the directory: stations too quiet for the snapshot, asked for as you go.
const TAG = { public: 'public radio', city: 'traffic', hiphop: 'hip hop', chill: 'chillout', screen: 'anime', campus: 'community radio', faith: 'christian', stories: 'comedy', airwaves: 'scanner' };
const lname = new Intl.DisplayNames(['en'], { type: 'language' });
export async function airMore({ f = {}, from = 0 }, _e, signal) {
  const p = new URLSearchParams({ hidebroken: 'true', is_https: 'true', order: 'clickcount', reverse: 'true', limit: '100', offset: String(from) });
  if (f.q) p.set('name', f.q); if (f.style) p.set('tag', TAG[f.style] || f.style); if (f.lang) p.set('language', lname.of(f.lang).toLowerCase()); if (f.land && f.land[0] !== '@') p.set('countrycode', f.land);
  const rows = await directory(`/json/stations/search?${p}`, { signal }); await stations().catch(() => null);
  const seen = new Set(); const list = [];
  for (const r of rows) { if (r.lastcheckok !== 1 || !/^https:/.test(r.url_resolved || '') || turnsAway(r.url_resolved) || /H\.264|FLV/.test(r.codec || '') || known?.has(r.stationuuid)) continue; const k = r.url_resolved.replace(/[?#].*$/, ''); if (seen.has(k)) continue; seen.add(k); list.push(stationTrack(fromDirectory(r))); }
  return { list, more: rows.length >= 100, next: from + 100 };
}

// ---- what is on right now ------------------------------------------------------------------------

// Radio France numbers its channels.
const FRANCE = { franceinter: 1, franceinfo: 2, francemusique: 4, franceculture: 5, mouv: 6, fip: 7, fiprock: 64, fipjazz: 65, fipgroove: 66, fipworld: 69, fipnouveautes: 70, fipreggae: 71, fipelectro: 74, fipmetal: 77, francemusiqueeasyclassique: 401, francemusiqueclassiqueplus: 402, francemusiqueconcertsradiofrance: 403, francemusiqueocoramonde: 404, francemusiquelajazz: 405, francemusiquelacontemporaine: 406, francemusiquelabo: 407, francemusiquebaroque: 408, francemusiqueopera: 409 };
/** Many stations run on the same few platforms, and those say what is playing. */
export function songSource(url, tells = false) {
  let m;
  if ((m = /^https:\/\/stream[\w-]*\.zeno\.fm\/([a-z0-9]{8,})/i.exec(url))) return { kind: 'zeno', url: `https://api.zeno.fm/mounts/metadata/subscribe/${m[1]}` };
  if ((m = /^https:\/\/(?:[\w-]+\.)*stream\.laut\.fm\/([\w-]+)/i.exec(url))) return { kind: 'laut', url: `https://api.laut.fm/station/${m[1]}/current_song` };
  if ((m = /radio\.co\/(s[0-9a-f]{8,})\//i.exec(url))) return { kind: 'radioco', url: `https://public.radio.co/stations/${m[1]}/status` };
  if ((m = /^(https:\/\/[^/]+)\/listen\/([^/]+)\/[^/]+/i.exec(url)) && !/radioking/.test(url)) return { kind: 'azura', url: `${m[1]}/api/nowplaying/${m[2]}` };
  if ((m = /streamtheworld\.com(?::\d+)?\/(?:api\/livestream-redirect\/)?([A-Z0-9_]{4,}?)(?:_SC|\.mp3|\.aac|[/?]|$)/i.exec(url))) return { kind: 'triton', url: `https://np.tritondigital.com/public/nowplaying?mountName=${m[1].toUpperCase()}&numberToFetch=4&eventType=track` };
  if ((m = /live365\.com\/([ab]\d{4,})/i.exec(url))) return { kind: 'live365', url: `https://api.live365.com/station/${m[1]}` };
  if ((m = /radiofrance\.fr\/([a-z]+)[-/]/i.exec(url)) && FRANCE[m[1]]) return { kind: 'france', url: `https://api.radiofrance.fr/livemeta/pull/${FRANCE[m[1]]}` };
  if (/^https:\/\/[^/]*\bkexp/i.test(url)) return { kind: 'kexp', url: 'https://api.kexp.org/v2/plays/?limit=8' };
  if ((m = /ntslive\.net\/stream(2?)(?:$|\?)/i.exec(url))) return { kind: 'nts', url: 'https://www.nts.live/api/v2/live', path: m[1] || '1' };
  if ((m = /stream\.radiojar\.com\/([a-z0-9_]+)/i.exec(url))) return { kind: 'jar', url: `https://www.radiojar.com/api/stations/${m[1]}/now_playing/` };
  if (tells) { const u = new URL(url); return { kind: 'icecast', url: `${u.origin}/status-json.xsl`, path: u.pathname }; }
  return null;
}
const split = (s) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); const m = /^(.{2,90}?)\s+[-–—]\s+(.{2,140})$/.exec(x); return m ? { artist: m[1], title: m[2] } : x ? { artist: '', title: x } : null; };
const tidy = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
/** → the current song and the ones before it: [{ title, artist, at, ends }] */
export function readSongs(kind, j, path = '') {
  const one = (title, artist, at, ends) => (tidy(title) ? { title: tidy(title), artist: tidy(artist), at: at || null, ends: ends || null } : null);
  switch (kind) {
    case 'laut': return [one(j.title, j.artist?.name, Date.parse(j.started_at), Date.parse(j.ends_at))];
    case 'radioco': return [j.current_track, ...(j.history || []).slice(0, 6)].map((x) => { const s = split(x?.title); return s && one(s.title, s.artist, Date.parse(x.start_time)); });
    case 'azura': return [j.now_playing, ...(j.song_history || []).slice(0, 6)].map((x) => x?.song && one(x.song.title || x.song.text, x.song.artist, x.played_at * 1000, x.duration ? (x.played_at + x.duration) * 1000 : null));
    case 'live365': return [j['current-track'], ...(j['last-played'] || []).slice(0, 6)].map((x) => x && one(x.title, x.artist, Date.parse(String(x.start || '').replace(' ', 'T')), Date.parse(String(x.end || '').replace(' ', 'T'))));
    case 'jar': return [one(j.title, j.artist)];
    case 'kexp': return (j.results || []).filter((x) => x.play_type === 'trackplay').map((x) => one(x.song, x.artist, Date.parse(x.airdate)));
    case 'nts': { const x = (j.results || []).find((c) => c.channel_name === path)?.now; return [x && one(x.broadcast_title, '', Date.parse(x.start_timestamp), Date.parse(x.end_timestamp))]; }
    case 'france': { // songs where there are songs, programmes elsewhere
      const now = Date.now() / 1000; const l = Object.values(j.steps || {}).filter((x) => x.start <= now + 3 && x.embedType !== 'blank').sort((a, b) => b.start - a.start); const songs = l.filter((x) => x.embedType === 'song');
      return (songs[0]?.end > now - 90 ? songs : l).slice(0, 7).map((x) => one(x.title, x.embedType === 'song' ? x.highlightedArtists?.[0] || x.authors : x.titleConcept, x.start * 1000, x.end * 1000));
    }
    case 'icecast': { const m = [].concat(j.icestats?.source || []).find((x) => { try { return new URL(x.listenurl).pathname === path; } catch { return false; } }); const s = m && (m.artist ? { title: m.title, artist: m.artist } : split(m.title || m.yp_currently_playing)); return [s && one(s.title, s.artist)]; }
    case 'triton': return [...String(j).matchAll(/<nowplaying-info [^>]*timestamp="(\d+)"[\s\S]*?<\/nowplaying-info>/g)].map((m) => { const g = (k) => new RegExp(`name="${k}"><!\\[CDATA\\[([\\s\\S]*?)\\]\\]>`).exec(m[0])?.[1]; const at = +g('cue_time_start') || m[1] * 1000; const d = +g('cue_time_duration'); return one(g('cue_title'), g('track_artist_name'), at, d ? at + d : null); });
    default: return [];
  }
}
/** `streams` are the addresses of one station, [[url, tells]]: any of them may lead to the answer. */
export async function airNow({ streams = [] }, _e, signal) {
  const src = streams.map(([url, tells]) => songSource(url, tells)).find(Boolean); if (!src) return null;
  if (src.kind === 'zeno') { // a stream of events; the first one is enough
    const ctrl = new AbortController(); const stop = () => ctrl.abort(); signal?.addEventListener('abort', stop, { once: true }); const timer = setTimeout(stop, 8000);
    try {
      const r = await fetch(src.url, { signal: ctrl.signal, credentials: 'omit' }); const rd = r.body.getReader(); const dec = new TextDecoder(); let text = '';
      while (text.length < 6000) { const { value, done } = await rd.read(); if (done) break; text += dec.decode(value, { stream: true }); const m = /"streamTitle"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text); if (m) { const s = split(JSON.parse(m[1])); return { list: s ? [{ ...s, at: null, ends: null }] : [] }; } }
      return { list: [] };
    } catch (e) { if (isAbort(e) && signal?.aborted) throw e; return null; } finally { clearTimeout(timer); ctrl.abort(); }
  }
  const j = src.kind === 'triton' ? await fetch(src.url, { signal, credentials: 'omit' }).then((r) => (r.ok ? r.text() : '')) : await getJSON(src.url, { signal, timeout: 9000 });
  return { list: readSongs(src.kind, j, src.path).filter(Boolean) };
}
/** Who has just switched on what, somewhere in the world. */
export async function airPulse(_a, _e, signal) {
  await stations(); const rows = await directory('/json/stations/lastclick?limit=60&hidebroken=true', { signal }); const out = [];
  for (const r of rows) { const s = known.get(r.stationuuid); if (s?.place && !out.some((x) => x.id === s.id)) out.push({ id: s.id, i: s.place.i, track: stationTrack(s) }); }
  return out;
}
/** The station's own page and picture, when it is played. */
export async function airDetail({ id }, _e, signal) { const [r] = await directory(`/json/stations/byuuid/${encodeURIComponent(id)}`, { signal }); return r ? { link: /^https?:/.test(r.homepage || '') ? r.homepage : null, art: httpsOnly(r.favicon) || null, votes: r.votes || 0 } : null; }

// ---- the past ---------------------------------------------------------------------------------------

let old = null;
const ARCHIVE = 'https://archive.org'; const enc = encodeURIComponent;
const down = (item, name) => `${ARCHIVE}/download/${enc(item)}/${name.split('/').map(enc).join('/')}`;
const past = () => (old ||= file('airwaves.json').then((j) => {
  const places = j.places.map(([e, zh, cc, lat, lon, z], i) => ({ i, en: e, zh: zh || e, cc, lat, lon, tz: j.zones[z] || null })); const c = j.rec; const list = []; let item = '';
  for (let i = 0; i < c.title.length; i++) { item = c.item[i] || item; list.push({ i, item, file: c.file[i], title: c.title[i], date: c.date[i], secs: c.secs[i], set: j.sets[c.set[i]], kind: j.kinds[c.kind[i]], lang: c.lang[i], place: c.place[i] >= 0 ? places[c.place[i]] : null }); }
  for (const r of list) r.words = flat(`${r.title} ${r.place ? `${r.place.en} ${r.place.zh}` : ''} ${r.date}`);
  return { ...j, places, list };
}).catch((e) => { old = null; throw e; }));

/** One recording as something the player can play. No request is needed: the file's address is known. */
function pastTrack(r) {
  const p = r.place;
  return {
    kind: 'show', key: `archive:${r.item}/${r.file}`, src: 'archive', id: r.item, file: r.file, title: r.title, artist: [p?.en, p && land(p.cc)].filter(Boolean).join(', '), album: r.set.name, town: p ? { i: p.i, en: p.en, zh: p.zh } : null, cc: p?.cc || null, langs: r.lang ? [r.lang] : [], past: r.kind,
    duration: r.secs, date: r.date, art: null, link: `${ARCHIVE}/details/${enc(r.item)}`, license: r.set.lic, origin: 'Internet Archive', dl: true,
    variants: [{ id: 'mp3', codec: 'MP3', kbps: null, lossless: false, url: down(r.item, r.file), mime: 'audio/mpeg', cors: true }],
  };
}

/** An old broadcast that was shared: everything the list knows about it. */
export async function pastInfo({ id, file: name }) { const same = (r) => r.item === id && r.file === name; const r = (await past()).list.find(same) || (await channels()).flatMap((c) => (c.clock ? c.parts : [])).find((p) => same(p.r))?.r; return r ? pastTrack(r) : null; }

// Channels that repeat like a tape loop: everybody who tunes in hears the same moment.
const LOOPS = [
  { id: 'mercury', set: 'otrr', pick: (r) => r.item === 'OrsonWelles-MercuryTheater-1938Recordings' },
  { id: 'warnews', set: 'nara', pick: (r) => r.set.id === 'nara' },
  { id: 'command', set: 'afrs', pick: (r) => r.item === 'CommandPerformance' },
  { id: 'bands', set: 'afrs', pick: (r) => r.item === 'AfrsG.i.Jive' || r.item === 'AfrsOneNightStand' },
  { id: 'jubilee', set: 'afrs', pick: (r) => r.item === 'AfrsJubilee' },
  { id: 'scifi', set: 'otrr', pick: (r) => r.item === 'Dimension-X' || r.item === 'OTRR_X_Minus_One_Singles' },
  { id: 'coldwar', set: 'sraa', pick: (r) => r.set.id === 'sraa' && r.date >= '1945' && r.date < '1992' && (r.kind === 'world' || r.kind === 'event') },
  { id: 'gravity', set: 'om', pick: (r) => r.set.id === 'om' && /^Ode to Gravity/i.test(r.title) },
  { id: 'internet', set: 'itr', pick: (r) => r.set.id === 'itr' },
  { id: 'waves', set: 'sraa', pick: (r) => r.set.id === 'sraa' && r.kind === 'music' },
  { id: 'signals', set: 'sraa', pick: (r) => r.set.id === 'sraa' && r.kind === 'signal' },
  { id: 'pirates', set: 'sraa', pick: (r) => r.set.id === 'sraa' && r.kind === 'pirate' },
];
/** → [{ id, year, clock, place, parts: [{ at, secs, …}] }]: `at` is minutes on the station's clock, or seconds into the loop. */
async function channels() {
  const j = await past(); if (j.channels) return j.channels;
  const set = (id) => j.sets.find((s) => s.id === id);
  j.channels = [
    ...j.clocks.map((c) => ({ id: c.id, clock: true, year: c.date.slice(0, 4), date: c.date, place: j.places[c.place], set: j.sets[c.set], parts: c.parts.map(([at, secs, title, name]) => ({ at: at * 60, secs, r: { item: c.item, file: name, title, date: at >= 1440 ? c.date.replace(/\d\d$/, (d) => pad2(+d + 1)) : c.date, secs, set: j.sets[c.set], kind: 'world', lang: 'en', place: j.places[c.place] } })) })),
    ...LOOPS.map((l) => { let at = 0; const parts = j.list.filter(l.pick).map((r) => { const p = { at, secs: r.secs, r }; at += r.secs; return p; }); const spots = new Set(parts.map((p) => p.r.place)); const ys = parts.map((p) => p.r.date.slice(0, 4)).sort(); const a = ys[0]; const b = ys[ys.length - 1]; return { id: l.id, clock: false, year: a === b ? a : `${a}–${a?.slice(0, 2) === b?.slice(0, 2) ? b.slice(2) : b}`, date: null, place: spots.size === 1 ? parts[0]?.r.place : null, set: set(l.set), parts, length: at }; }),
  ].filter((c) => c.parts.length);
  return j.channels;
}
/** What a channel is playing at a moment. A day of 1944 follows the listener's own clock. */
export function onNow(c, now = Date.now(), local = new Date(now)) {
  if (!c.clock) { let t = Math.floor(now / 1000) % c.length; for (let k = 0; k < c.parts.length; k++) { if (t < c.parts[k].secs) return { k, at: t }; t -= c.parts[k].secs; } return { k: 0, at: 0 }; }
  const s = local.getHours() * 3600 + local.getMinutes() * 60 + local.getSeconds(); const first = c.parts[0].at;
  // Two days on tape: before the first evening's sign-on, the second night is still running.
  const t = s >= first ? s : s + 86400; let k = -1; for (let i = 0; i < c.parts.length; i++) if (c.parts[i].at <= t) k = i;
  const p = c.parts[k]; if (!p || t - p.at >= p.secs) { const nx = c.parts[k + 1]; return { k: nx ? k + 1 : 0, at: 0, off: true, until: nx ? nx.at % 86400 : first }; }
  return { k, at: t - p.at };
}
const head = (c) => ({ id: c.id, clock: c.clock, year: c.year, date: c.date, town: c.place ? { en: c.place.en, zh: c.place.zh, cc: c.place.cc } : null, set: c.set, count: c.parts.length, secs: c.parts.reduce((a, p) => a + p.secs, 0) });

export async function pastOpen() {
  const j = await past(); const ch = await channels(); const years = {}; for (const r of j.list) { const y = r.date.slice(0, 4); years[y] = (years[y] || 0) + 1; }
  return { made: j.made, total: j.list.length, hours: Math.round(j.list.reduce((a, r) => a + r.secs, 0) / 3600), years, sets: j.sets, kinds: j.kinds, lat: Float32Array.from(j.places, (p) => p.lat), lon: Float32Array.from(j.places, (p) => p.lon), names: j.places.map((p) => [p.en, p.zh === p.en ? 0 : p.zh, p.cc, p.tz]),
    channels: ch.map((c) => { const o = onNow(c); return { ...head(c), now: { ...o, title: c.parts[o.k].r.title, secs: c.parts[o.k].secs } }; }), stations: j.stations.map((s) => ({ ...s, town: j.places[s.place] ? { en: j.places[s.place].en, zh: j.places[s.place].zh, cc: j.places[s.place].cc } : null, langs: s.langs.split(' ') })) };
}
export async function pastNow() { return (await channels()).map((c) => { const o = onNow(c); return { id: c.id, ...o, title: c.parts[o.k].r.title, secs: c.parts[o.k].secs }; }); }
export async function pastChannel({ id }) { const c = (await channels()).find((x) => x.id === id); if (!c) throw new Error('Not found'); const o = onNow(c); return { ...head(c), now: o, parts: c.parts.map((p) => p.at), tracks: c.parts.map((p) => ({ ...pastTrack(p.r), album: null })) }; }

/** g: { from, to, land, lang, kind, q, day ('12-23') } */
function pastTests(g) {
  const words = flat(g.q).split(/\s+/).filter(Boolean);
  return {
    year: g.from ? (r) => { const y = +r.date.slice(0, 4); return y >= g.from && y <= (g.to || g.from); } : null, day: g.day ? (r) => r.date.slice(5) === g.day : null,
    land: g.land ? (g.land[0] === '@' ? (r) => !!r.place && continentOf(r.place.cc) === g.land.slice(1) : (r) => r.place?.cc === g.land) : null,
    lang: g.lang ? (r) => r.lang === g.lang : null, kind: g.kind ? (r) => r.kind === g.kind : null, q: words.length ? (r) => words.every((w) => r.words.includes(w)) : null,
  };
}
export async function pastFind({ g = {}, from = 0, n = 60 }) {
  const j = await past(); const t = pastTests(g); const ok = all(t); const list = j.list.filter(ok); const counts = new Uint16Array(j.places.length); const years = {}; const anyYear = all(t, 'year');
  for (const r of list) if (r.place) counts[r.place.i]++;
  for (const r of j.list) if (anyYear(r)) { const y = r.date.slice(0, 4); years[y] = (years[y] || 0) + 1; }
  return { total: list.length, counts, years, list: list.slice(from, from + n).map(pastTrack) };
}
export async function pastPlace({ g = {}, i }) { const j = await past(); const ok = all(pastTests(g)); return { list: j.list.filter((r) => r.place?.i === i && ok(r)).map(pastTrack) }; }
export async function pastFacets({ g = {} }) {
  const j = await past(); const t = pastTests(g); const out = { land: {}, lang: {}, kind: {}, cont: {} }; const a = all(t, 'land'); const b = all(t, 'lang'); const c = all(t, 'kind');
  for (const r of j.list) { if (a(r) && r.place) { out.land[r.place.cc] = (out.land[r.place.cc] || 0) + 1; const k = continentOf(r.place.cc); if (k) out.cont[k] = (out.cont[k] || 0) + 1; } if (b(r) && r.lang) out.lang[r.lang] = (out.lang[r.lang] || 0) + 1; if (c(r)) out.kind[r.kind] = (out.kind[r.kind] || 0) + 1; }
  return out;
}

// Stations that keep their own programmes at the Archive.
const search = async (q, { rows = 60, page = 1, sort = 'date desc', signal } = {}) => { const p = new URLSearchParams({ q, rows, page, output: 'json' }); for (const f of ['identifier', 'title', 'date', 'licenseurl', 'creator', 'format', 'downloads']) p.append('fl[]', f); p.append('sort[]', sort); const j = await getJSON(`${ARCHIVE}/advancedsearch.php?${p}`, { signal, timeout: 25000 }); return j.response || { docs: [], numFound: 0 }; };
const one = (v) => String([].concat(v ?? '')[0]);
const FREE = 'licenseurl:(*creativecommons* OR *publicdomain*)';
const cc = (u) => { const m = /licenses\/([a-z-]+)/.exec(u || ''); return m && m[1] !== 'publicdomain' ? `CC ${m[1].toUpperCase()}` : /publicdomain|zero/.test(u || '') ? 'Public domain' : null; };
const next = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
// WUVT's names changed in April 2017: before that they carry the hour on the station's wall, since then Greenwich
// time. Either way they follow from the hour, so they are known before the Archive has answered.
const wuvt = (date) => { const ymd = date.replace(/-/g, ''); if (date < '2017-04-23') return Array.from({ length: 24 }, (_, i) => `WUVTFM_${ymd}${pad2(i)}`); const t0 = Date.parse(`${date}T00:00:00Z`); return Array.from({ length: 34 }, (_, i) => new Date(t0 + i * 36e5)).filter((t) => t < Date.now() - 54e5).map((t) => `WUVTFM_${t.toISOString().slice(0, 10).replace(/-/g, '')}_${pad2(t.getUTCHours())}00Z`); };
const HOURS = { wuvtfm: { names: wuvt, pre: 'WUVTFM_', at: /_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)Z?$/, wall: /_(\d{4})(\d\d)(\d\d)(\d\d)$/ }, 'Radio-VOA-Global-English': { pre: 'VOA_Global_English_', at: /_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)\d\d$/, file: true, free: true }, 'Radio-VOA-Africa': { pre: 'VOA_Africa_', at: /_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)\d\d$/, file: true, free: true } };
/** One day, by the station's own calendar, of a channel that is recorded around the clock: [{ date, hour, track }].
 *  `quick` answers at once, from what the names must be; an hour or two of it may not exist. */
export async function pastDay({ id, date, quick = false }, _e, signal) {
  const h = HOURS[id]; const j = await past(); const s = j.stations.find((x) => x.id === id); if (!h || !s) throw new Error('Not found');
  const p = j.places[s.place]; const tz = p?.tz || 'UTC'; const f = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const day = (d) => `${h.pre}${d.replace(/-/g, '')}*`; const before = new Date(Date.parse(`${date}T00:00:00Z`) - 864e5).toISOString().slice(0, 10); // the clocks there and in Greenwich disagree about midnight
  if (quick && !h.names) return [];
  const { docs } = quick ? { docs: h.names(date).map((identifier) => ({ identifier })) } : await search(`collection:${id} AND identifier:(${[before, date, next(date)].map(day).join(' OR ')})`, { rows: 90, sort: 'identifier asc', signal });
  const seen = new Set();
  return docs.map((d) => {
    const m = h.at.exec(d.identifier); const w = !m && h.wall?.exec(d.identifier); if (!m && !w) return null;
    const [on, hour] = m ? f.format(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])).split(' ') : [`${w[1]}-${w[2]}-${w[3]}`, `${w[4]}:00`]; if (on !== date || seen.has(hour)) return null; seen.add(hour);
    return { date: on, hour, track: { kind: 'show', key: `archive:${d.identifier}`, src: 'archive', id: d.identifier, title: `${s.name} ${on} ${hour}`, artist: [p?.en, p && land(p.cc)].filter(Boolean).join(', '), album: null, cc: p?.cc, tz: null, town: p ? { en: p.en, zh: p.zh } : null, langs: s.langs.split(' '), date: on, past: 'hour', duration: null, art: null, link: `${ARCHIVE}/details/${enc(d.identifier)}`, license: h.free ? 'Public domain' : null, origin: 'Internet Archive',
      ...(h.file ? { variants: [{ id: 'mp3', codec: 'MP3', kbps: null, lossless: false, url: down(d.identifier, `${d.identifier}.mp3`), mime: 'audio/mpeg', cors: true }], dl: false } : { stub: true, variants: [] }) } };
  }).filter(Boolean).sort((a, b) => (a.hour < b.hour ? -1 : 1));
}
/** The programmes of a station, newest first, by year. */
export async function pastShows({ id, year, page = 1 }, _e, signal) {
  const s = (await past()).stations.find((x) => x.id === id); if (!s) throw new Error('Not found'); const span = year ? `[${year}-01-01 TO ${year}-12-31]` : '[1940-01-01 TO 2099-12-31]'; const p = (await past()).places[s.place];
  const { docs, numFound } = await search(`collection:${id} AND mediatype:audio AND ${FREE} AND date:${span}`, { rows: 50, page, signal });
  return { total: numFound, more: page * 50 < numFound, list: docs.filter((d) => [].concat(d.format || []).some((f) => /mp3|ogg|flac|m4a|mpeg-4 audio/i.test(f))).map((d) => ({ kind: 'show', key: `archive:${d.identifier}`, src: 'archive', id: d.identifier, title: one(d.title).replace(/\s+/g, ' ').trim() || d.identifier, artist: s.name, album: null, cc: p?.cc, town: p ? { en: p.en, zh: p.zh } : null, langs: s.langs.split(' '), date: one(d.date).slice(0, 10), past: 'show', duration: null, art: null, link: `${ARCHIVE}/details/${enc(d.identifier)}`, license: cc(d.licenseurl), origin: 'Internet Archive', stub: true, variants: [] })) };
}
