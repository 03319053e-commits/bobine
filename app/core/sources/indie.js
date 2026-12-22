// Musicians' own websites, gathered by our crawler (see /crawler) into one small
// static file. Searching it is a scan in memory, so it costs nothing.
import { artist, albumKey } from '../model.js';
import { matchScore } from '../text.js';
import { MIME_BY_EXT, extOf } from '../formats.js';

let load = null;
/** data/index.json: { built, sites:[{u,n,k}], albums:[{s,p,b,x,t,a,c,y,l,n,g}], tracks:[[album,title,artist|0,seconds,file,genre]] }
 *  u address, n name, k readable by other pages (CORS); s site, p page, b folder of the audio files, x tells apart releases on one page, t title, a artist, c cover, y date, l licence, n count, g genre */
export function indieIndex() {
  load ??= fetch(new URL('../../../data/index.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .catch((e) => { load = null; throw e; });
  return load;
}
const abs = (site, p) => (p ? new URL(p, site.u).toString() : null);
/** Addresses stay valid when the index is rebuilt; positions in it don't. */
const idOf = (ix, i) => { const a = ix.albums[i]; const u = abs(ix.sites[a.s], a.p) || ix.sites[a.s].u; return a.x ? `${u}#${a.x}` : u; };

function mapAlbum(ix, i) {
  const a = ix.albums[i];
  const site = ix.sites[a.s];
  const id = idOf(ix, i);
  return { kind: 'album', key: albumKey('indie', id), src: 'indie', id, title: a.t, artist: a.a || site.n, artistRef: { src: 'indie', id: a.a || site.n },
    date: a.y || null, count: a.n || null, art: abs(site, a.c), link: abs(site, a.p) || site.u, license: a.l || null, origin: new URL(site.u).host, lossless: false };
}
function mapTrack(ix, t) {
  const a = ix.albums[t[0]];
  const site = ix.sites[a.s];
  const al = mapAlbum(ix, t[0]);
  const url = abs(site, (a.b || '') + t[4]);
  const ext = extOf(new URL(url).pathname) || 'mp3';
  return { kind: 'track', key: `link:${url}`, src: 'link', id: url, title: t[1], artist: t[2] || al.artist, artistRef: al.artistRef, album: al.title, albumRef: { src: 'indie', id: al.id }, duration: t[3] || null,
    art: al.art, link: al.link, license: al.license, origin: al.origin, date: al.date, genre: t[5] || null, plays: 0, dl: true,
    variants: [{ id: 'file', codec: { m4a: 'AAC' }[ext] || ext.toUpperCase(), kbps: null, lossless: /flac|wav/.test(ext), url, mime: MIME_BY_EXT[ext] || '', cors: !!site.k }] };
}

export default {
  id: 'indie', name: 'Indie web', range: 1, types: ['tracks', 'albums', 'artists'],
  async search(q, { page = 0 } = {}) {
    const ix = await indieIndex();
    const hits = [];
    ix.albums.forEach((a, i) => { const s = matchScore(q, a.t, a.a || ix.sites[a.s].n, a.g || ''); if (s >= 0.3) hits.push([s, i]); });
    const rows = [];
    for (const t of ix.tracks) { const a = ix.albums[t[0]]; const s = matchScore(q, t[1], t[2] || a.a || ix.sites[a.s].n, `${a.t} ${t[5] || ''}`); if (s >= 0.3) rows.push([s, t]); }
    rows.sort((x, y) => y[0] - x[0]);
    hits.sort((x, y) => y[0] - x[0]);
    const names = new Map();
    for (const [, i] of hits) { const al = mapAlbum(ix, i); if (matchScore(q, al.artist) >= 0.6 && !names.has(al.artist)) names.set(al.artist, artist('indie', al.artist, al.artist, { art: al.art, origin: al.origin, link: ix.sites[ix.albums[i].s].u })); }
    const slice = (l) => l.slice(page * 80, page * 80 + 80);
    return { tracks: slice(rows).map(([, t]) => mapTrack(ix, t)), albums: slice(hits).map(([, i]) => mapAlbum(ix, i)), artists: page ? [] : [...names.values()], more: rows.length > (page + 1) * 80 };
  },
  async artist(id) {
    const ix = await indieIndex();
    const own = ix.albums.map((_, i) => i).filter((i) => (ix.albums[i].a || ix.sites[ix.albums[i].s].n) === id);
    const set = new Set(own);
    const albums = own.map((i) => mapAlbum(ix, i));
    return { artist: artist('indie', id, id, { art: albums[0]?.art || null, count: albums.length, origin: albums[0]?.origin, link: own.length ? ix.sites[ix.albums[own[0]].s].u : null }), albums, tracks: ix.tracks.filter((t) => set.has(t[0])).slice(0, 80).map((t) => mapTrack(ix, t)) };
  },
  async album(id) {
    const ix = await indieIndex();
    const i = ix.albums.findIndex((_, k) => idOf(ix, k) === id);
    if (i < 0) throw new Error('Not found');
    const tracks = ix.tracks.filter((t) => t[0] === i).map((t, n) => ({ ...mapTrack(ix, t), trackNo: n + 1 }));
    return { album: { ...mapAlbum(ix, i), count: tracks.length }, tracks };
  },
  /** A handful of releases for the start page. */
  async sample(n = 18, rand = Math.random) {
    const ix = await indieIndex();
    const pick = ix.albums.map((_, i) => i).filter((i) => ix.albums[i].c && (ix.albums[i].n || 0) >= 2);
    const out = [];
    const seen = new Set();
    while (pick.length && out.length < n) {
      const i = pick.splice(Math.floor(rand() * pick.length), 1)[0];
      if (seen.has(ix.albums[i].s)) continue;
      seen.add(ix.albums[i].s); out.push(mapAlbum(ix, i));
    }
    return out;
  },
};
