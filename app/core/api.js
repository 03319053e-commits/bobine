// Everything the page can ask for. Runs inside the worker (or on the page if
// workers are unavailable). Each call is `handler(args, emit, signal)`.
import { getJSON, getText, getBytes, isAbort } from './http.js';
import { norm } from './text.js';
import { uniqBy, sleep } from './util.js';
import { Session } from './session.js';
import { ArtistPool, Pool, scoreItem } from './rank.js';
import { enrichArtist, wikipediaByTitle } from './enrich.js';
import { COMPOSERS, composerOf, isBy, pieceBonus } from './composers.js';
import { translate } from './lang.js';
import { knownArtists } from './trust.js';
import { recognise, mediaFrom, fileTrack } from './links.js';
import { parseFeed, parseM3U, parsePLS, parseXSPF, parseTorrent, AUDIO_EXT } from './formats.js';
import { torrentAlbum } from './torrents.js';
import { fromStub } from './share.js';
import { chaptersFrom } from './formats.js';
import { SOURCES, adapterFor, audius, archive, hearthis, radio, wavlake, indie } from './sources/index.js';
import { indieIndex } from './sources/indie.js';
import * as air from './air.js';
import { tlOpen, tlSlice, tlYear, tlFacts, tlMore, tlOne, tlThrough, labFind, labOne, labMore } from './records.js';
import { quotes, candles } from './quotes.js';
import { mkOpen, mkYear, mkStats, mkAround } from './markets.js';
import { nwToday, nwDays, nwYear, nwEvents, nwIndex, nwFind } from './news.js';
import { mzToday, mzDay, mzIdeas, mzWiki } from './pictorial.js';
import { fnList, fnDay, fnOne } from './funds.js';

let session = null;

/** Which other sources know somebody by exactly this name? */
async function findRefs(name, known, signal, emit) {
  const pool = new ArtistPool();
  // For a famous name, an account that merely has the same name proves nothing.
  const famous = !!composerOf(name) || (await knownArtists()).has(norm(name));
  const sure = (a) => !famous || a.verified || a.refs.some((r) => /^c:/.test(r.id));
  const srcs = SOURCES.filter((s) => s.types.includes('artists') && s.range <= 2);
  await Promise.allSettled(srcs.map(async (s) => {
    const r = await s.search(name, { signal, range: 1 });
    for (const a of r.artists || []) if (norm(a.name) === norm(name) && sure(a)) { pool.add(a, scoreItem(a, [{ q: name, w: 1 }], 0, 1)); }
    const fresh = (pool.best()?.item.refs || []).filter((x) => !known.some((k) => k.src === x.src && k.id === x.id));
    if (fresh.length) { known.push(...fresh); emit(fresh); }
  }));
  return pool.best()?.item || null;
}

/** A composer has no account anywhere: gather performances from the catalogues that hold them. */
const HOLDINGS = ['archive', 'commons', 'funkwhale', 'openverse', 'loc', 'indie'];
async function performances(c, signal, emit) {
  const tracks = new Pool(); const albums = new Pool(); const queries = [{ q: c.name, w: 1 }, { q: c.short, w: 0.97 }];
  for (const p of [tracks, albums]) p.setCap(0.66);
  await Promise.allSettled(SOURCES.filter((s) => HOLDINGS.includes(s.id)).flatMap((s) => (['funkwhale', 'openverse', 'commons'].includes(s.id) ? [c.name, c.short] : [c.short]).map(async (q) => {
    const r = await s.search(q, { signal, range: 1 });
    for (const [pool, list] of [[tracks, r.tracks], [albums, r.albums]]) (list || []).forEach((x, i) => {
      if (!isBy(x, c)) return;
      const s2 = scoreItem(x, queries, i, list.length); s2.score += pieceBonus(x, c); pool.add(x, s2);
    });
    emit({ recordings: { tracks: tracks.list(120), albums: albums.list(120) } });
  })));
}

async function fetchList(url, signal) {
  const text = await getText(url, { signal, timeout: 15000 });
  if (/^\s*#EXTM3U|^\s*#EXTINF/m.test(text)) return { rows: parseM3U(text, url) };
  if (/^\s*\[playlist\]/im.test(text)) return { rows: parsePLS(text) };
  if (/<playlist[\s>]/i.test(text)) return { rows: parseXSPF(text) };
  const feed = parseFeed(text, url);
  if (feed) return { feed };
  return { html: text };
}

export function rowsToTracks(rows, meta = {}) {
  return rows.map((r) => {
    if (r.stub) { const t = fromStub(r.stub); if (t) return t; }
    const m = mediaFrom(r.url, { title: r.title, artist: r.artist, album: r.album, duration: r.duration, ...meta });
    if (m && m.kind !== 'album') return m;
    if (/^https?:/.test(r.url || '')) {
      const live = !AUDIO_EXT.test(new URL(r.url).pathname) && !r.duration;
      const t = fileTrack(r.url, { title: r.title || undefined, artist: r.artist, duration: r.duration, ...meta });
      return live ? { ...t, kind: 'station', live: true, variants: [{ ...t.variants[0], codec: 'STREAM', live: true, cors: false, mime: '' }] } : t;
    }
    return null;
  }).filter(Boolean);
}

export function feedAlbum(feed, url) {
  const tracks = feed.items.map((i) => ({ ...fileTrack(i.url, { title: i.title, artist: i.artist || feed.author || feed.title, album: feed.title, duration: i.duration, art: i.art || feed.art, link: i.link || i.url, mime: i.mime || undefined,
    date: i.date && !Number.isNaN(Date.parse(i.date)) ? new Date(i.date).toISOString().slice(0, 10) : null, desc: i.desc || null, chapters: chaptersFrom(i.desc, i.duration), kind: 'show', cors: true }) }));
  return { album: { kind: 'album', key: `album:feed:${url}`, src: 'feed', id: url, title: feed.title || url, artist: feed.author || '', art: feed.art, link: feed.link || url, origin: 'RSS', count: tracks.length, sub: 'podcast' }, tracks, notes: null };
}

/** Pull playable links out of an ordinary web page. */
export function scanPage(html, base) {
  const abs = (u) => { try { return new URL(u.replace(/&amp;/g, '&'), base).toString(); } catch { return null; } };
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, ' ').trim() || base;
  const found = [];
  for (const m of html.matchAll(/<(?:audio|source|video)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) found.push({ u: abs(m[1]) });
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) { const u = abs(m[1]); if (u && AUDIO_EXT.test(new URL(u).pathname)) found.push({ u, t: m[2].replace(/<[^>]+>/g, '').trim() }); }
  for (const m of html.matchAll(/<meta\b[^>]*property=["']og:audio[^"']*["'][^>]*content=["']([^"']+)["']/gi)) found.push({ u: abs(m[1]) });
  const feeds = [...html.matchAll(/<link\b[^>]*type=["']application\/(?:rss|atom)\+xml["'][^>]*>/gi)].map((m) => /href=["']([^"']+)["']/i.exec(m[0])?.[1]).filter(Boolean).map(abs);
  const tracks = uniqBy(found.filter((f) => f.u && /^https?:/.test(f.u)), (f) => f.u).map((f) => fileTrack(f.u, { title: f.t && f.t.length > 2 && f.t.length < 140 && !/^(download|listen|play|mp3|flac|ogg)$/i.test(f.t) ? f.t : undefined, album: title, link: base }));
  return { title, tracks, feeds };
}

const { airOpen, airFind, airPage, airPlace, airFacets, airRandom, airMore, airNow, airPulse, airDetail, airStation, stationInfo, pastOpen, pastNow, pastChannel, pastFind, pastPlace, pastFacets, pastDay, pastShows } = air;

export const handlers = {
  tlOpen, tlSlice, tlYear, tlFacts, tlMore, tlOne, tlThrough, labFind, labOne, labMore, quotes, candles, mkOpen, mkYear, mkStats, mkAround, nwToday, nwDays, nwYear, nwEvents, nwIndex, nwFind, mzToday, mzDay, mzIdeas, mzWiki, fnList, fnDay, fnOne,
  airOpen, airFind, airPage, airPlace, airFacets, airRandom, airMore, airNow, airPulse, airDetail, airStation, stationInfo: ({ id }) => stationInfo(id), pastOpen, pastNow, pastChannel, pastFind, pastPlace, pastFacets, pastDay, pastShows,

  async search(args, emit) {
    session?.abort();
    session = new Session(args, emit);
    await session.run();
  },
  async searchMore({ type }) { await session?.more(type); },
  async searchStop() { session?.stop(); },
  async searchCancel() { session?.abort(); session = null; },

  async artist({ name, refs = [], lang }, emit, signal) {
    const c = composerOf(name);
    if (c) emit({ about: { composer: { zh: c.zh, short: c.short, from: c.from, to: c.to, works: c.works } } });
    const known = refs.slice();
    const pull = async (ref) => {
      const ad = adapterFor(ref.src);
      if (!ad?.artist) return;
      try { emit({ ref, part: await ad.artist(ref.id, { signal, src: ref.src }) }); } catch (e) { if (!isAbort(e)) emit({ ref, error: true }); }
    };
    await Promise.all([
      ...refs.map(pull),
      findRefs(name, known, signal, (fresh) => fresh.forEach((r) => pull(r))).catch(() => null),
      enrichArtist(c?.name || name, { lang, signal, bio: !c, emit: (x) => emit({ about: x }) }).catch(() => emit({ about: { info: null } })),
      c && performances(c, signal, emit),
      c && wikipediaByTitle(c.name, lang, { signal }).then((w) => w && emit({ about: { wiki: w } })).catch(() => {}),
    ]);
    // Refs discovered late are still loading; wait for the network to go quiet.
    await new Promise((r) => setTimeout(r, 50));
  },
  artistYear: ({ ref, year }, _e, signal) => adapterFor(ref.src).year(ref.id, year, { signal }),

  async album({ src, id }, _e, signal) {
    const ad = src === 'feed' ? null : adapterFor(src);
    if (src === 'feed') { const r = await fetchList(id, signal); if (r.feed) return feedAlbum(r.feed, id); throw new Error('Not a feed'); }
    if (!ad?.album) throw new Error('Not found');
    return ad.album(id, { signal });
  },
  versions: ({ album }, _e, signal) => archive.versions(album, { signal }),

  async resolve({ track }) {
    if (track.variants?.length && !track.stub) return track;
    // A station that was shared as an address: what we know about it today is better.
    if (track.src === 'radio') { const s = await Promise.race([air.stationInfo(track.id).catch(() => null), sleep(3500)]); if (s) return { ...track, ...s, stub: false }; }
    if (track.past && track.file) { const p = await air.pastInfo(track).catch(() => null); if (p) return { ...track, ...p, stub: false }; }
    const ad = adapterFor(track.src);
    if (!ad?.resolve) throw new Error('Unknown source');
    return { ...track, ...(await ad.resolve(track)), stub: false };
  },
  /** Something else to try when every copy of a track fails: links go stale. */
  async refresh({ track }) {
    const ad = adapterFor(track.src);
    if (!ad?.resolve || !['hearthis', 'peertube', 'podcast', 'wavlake', 'archive'].includes(track.src)) return null;
    return { ...track, ...(await ad.resolve({ ...track, stub: true, variants: [] })), stub: false };
  },
  async similar({ track, seen = [] }, _e, signal) {
    const skip = new Set(seen);
    const ad = adapterFor(track.src);
    let list = [];
    if (track.live) return [];
    if (ad?.similar) list = await ad.similar(track, { signal }).catch(() => []);
    if (list.length < 3 && track.genre) list = [...list, ...(await audius.trending({ genre: undefined, signal }).catch(() => []))];
    return uniqBy(list, (t) => t.key).filter((t) => !skip.has(t.key)).slice(0, 12);
  },
  suggest: ({ q }, _e, signal) => audius.suggest(q, { signal }),
  translate: ({ q }, _e, signal) => translate(q, { signal }),

  async discover({ section, arg }, _e, signal) {
    switch (section) {
      case 'today': return archive.onThisDay(arg, { signal });
      case 'nagra': return archive.nagra({ signal });
      case 'old78': return archive.old78s({ page: arg || 1, signal });
      case 'netlabels': return archive.netlabels({ page: arg || 1, signal });
      case 'trending': return audius.trending({ genre: arg || undefined, signal });
      case 'albums': return audius.trendingAlbums({ signal });
      case 'mixes': return hearthis.popular({ signal });
      case 'radio': return air.airFind({ f: { style: arg }, n: 40 }).then((r) => r.list, () => radio.byTag(arg, { signal }));
      case 'wavlake': return wavlake.top({ signal });
      case 'indie': return indie.sample(arg || 18);
      case 'composers': return COMPOSERS.map(({ name, short, zh, born, from, to }) => ({ name, short, zh, born, from, to }));
      default: throw new Error('Unknown section');
    }
  },
  async indieStats() { const ix = await indieIndex(); return { built: ix.built, sites: ix.sites.length, albums: ix.albums.length, tracks: ix.tracks.length }; },

  peaks: ({ url }, _e, signal) => getJSON(url, { signal, timeout: 12000 }),
  clickStation({ id }) { radio.countClick(id); },

  /** Open anything the user pastes. */
  async open({ url }, _e, signal) {
    const r = recognise(url);
    if (!r) throw new Error('unknown');
    if (r.type === 'magnet') return { type: 'magnet', uri: r.url };
    if (r.type === 'torrent') return { type: 'torrent', ...(await torrentAlbum(await parseTorrent(await getBytes(r.url, { signal, timeout: 20000 })), r.url)) };
    if (r.type === 'embed' || r.type === 'file') return { type: 'track', track: mediaFrom(url) };
    if (r.type === 'album') return { type: 'album', src: r.src, id: r.id };
    if (r.type === 'artist') return { type: 'artist', src: r.src, id: r.id, name: r.name };
    if (r.type === 'audius') return audius.fromUrl(r.url, { signal });
    if (r.type === 'stub') { const t = mediaFrom(url); return { type: 'track', track: t.stub ? await handlers.resolve({ track: t }) : t }; }
    let got;
    try { got = await fetchList(r.url, signal); } catch (e) { if (isAbort(e)) throw e; throw new Error(e.name === 'TypeError' ? 'blocked' : 'failed'); }
    if (got.rows) return { type: 'list', name: decodeURIComponent(new URL(r.url).pathname.split('/').pop() || '').replace(/\.\w+$/, ''), tracks: rowsToTracks(got.rows) };
    if (got.feed) return { type: 'feed', ...feedAlbum(got.feed, r.url) };
    const page = scanPage(got.html, r.url);
    if (page.tracks.length) return { type: 'list', name: page.title, tracks: page.tracks };
    for (const f of page.feeds.slice(0, 2)) { const g = await fetchList(f, signal).catch(() => null); if (g?.feed?.items.length) return { type: 'feed', ...feedAlbum(g.feed, f) }; }
    throw new Error('empty');
  },
};
