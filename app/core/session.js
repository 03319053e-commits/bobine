// One search: asks many sources at once, merges what comes back, and reports a
// ranked snapshot as it grows. At the widest range it keeps going: next pages,
// matching artists' own pages, and links people left in forum comments.
import { getJSON, isAbort, isRateLimit, net } from './http.js';
import { norm, matchScore, hasCJK, isGenre } from './text.js';
import { artist } from './model.js';
import { knownArtists, isMasked } from './trust.js';
import { scoreItem, Pool, ArtistPool } from './rank.js';
import { translate } from './lang.js';
import { composerIn, pieceBonus } from './composers.js';
import { portrait } from './enrich.js';
import { mediaFrom, urlsIn } from './links.js';
import { SOURCES, adapterFor } from './sources/index.js';
import { heard } from './air.js';

const SPAM = /\b(casino|escort|porn|xxx|viagra|onlyfans)\b|微信|加v|看片|[黄磺]片|约炮|博彩|棋牌|_c[oó]m\b/i;
export const TYPES = ['tracks', 'albums', 'artists', 'playlists', 'stations', 'shows', 'videos', 'posts'];
// Catalogues where a composer's full name finds much more than the surname.
const BY_FULL_NAME = ['funkwhale', 'openverse', 'commons'];
const CRAWL = { requests: 90, ms: 60e3, lanes: 5, pages: 4 };

/** Chinese has no spaces, so a name also "matches" inside any longer sentence about it. */
function named(q, name) {
  if (!hasCJK(q)) return true;
  const a = norm(q); const b = norm(name);
  return ` ${b} `.includes(` ${a} `) || (b.includes(a) && b.length - a.length <= 2);
}

export class Session {
  constructor({ q, range = 1, enabled = {} }, emit) {
    this.q = q;
    this.range = range;
    this.emit = emit;
    this.ctrl = new AbortController();
    this.sources = SOURCES.filter((s) => s.range <= range && enabled[s.id] !== false);
    this.queries = [{ q, w: 1 }];
    this.state = Object.fromEntries(this.sources.map((s) => [s.id, { status: 'loading', n: 0, page: 0, more: false, cursor: null, error: null }]));
    this.pools = Object.fromEntries(TYPES.map((t) => [t, t === 'artists' ? new ArtistPool() : new Pool()]));
    this.want = Object.fromEntries(TYPES.map((t) => [t, 24]));
    this.hosts = new Set();
    this.requests = 0;
    this.phase = 'search';
    this.alt = null;
    this.timer = 0;
    this.dirty = new Set();
  }

  get signal() { return this.ctrl.signal; }

  async run() {
    net.onRequest = (h) => { this.hosts.add(h.replace(/^(www|api|api-v2)\./, '')); this.requests++; this.touch(); };
    this.strict = hasCJK(this.q); // some sources answer a Chinese query with anything Asian
    const c = composerIn(this.q);
    if (c) {
      this.maker = c.composer;
      if (!c.rest) { this.composer = c.composer; this.queries.push({ q: c.composer.short, w: 0.97 }, { q: c.composer.name, w: 1 }); portrait(c.composer.name, { signal: this.signal }).then((art) => { this.face = art; this.touch(); }).catch(() => {}); }
    }
    knownArtists().then((k) => { this.famous = k.has(norm(this.q)); if (this.famous) this.touch(); });
    const alt = translate(this.q, { signal: this.signal }).catch(() => null);
    const wave = this.sources.map((s) => this.fetch(s, this.q));
    const other = await alt;
    if (this.signal.aborted) return;
    if (this.composer && norm(this.q) !== norm(this.composer.name)) wave.push(...this.sources.filter((s) => BY_FULL_NAME.includes(s.id)).map((s) => this.fetch(s, this.composer.name, { alt: true })));
    if (other && norm(other) !== norm(this.q)) {
      this.alt = other;
      if (!this.composer) this.queries.push({ q: other, w: 0.97 });
      this.touch();
      wave.push(...this.sources.map((s) => this.fetch(s, other, { alt: true })));
    }
    await Promise.allSettled(wave);
    if (this.signal.aborted) return;
    if (this.range >= 2) { this.phase = 'crawl'; this.touch(); await this.crawl(); }
    if (this.signal.aborted) return;
    this.phase = 'done';
    this.flush();
  }

  async fetch(src, q, { page = 0, alt = false } = {}) {
    const st = this.state[src.id];
    try {
      const r = await src.search(q, { signal: this.signal, page, range: this.range, cursor: st.cursor || undefined });
      if (this.signal.aborted) return 0;
      if (r.stations) r.stations = r.stations.map((s) => heard(s.id) || s); // the radio page's list, once loaded, knows more
      const n = this.absorb(r, src.id);
      st.n += n;
      if (!alt) { st.more = !!r.more; st.page = page; st.cursor = r.cursor || null; }
      if (st.status !== 'done') st.status = 'done';
      this.touch();
      return n;
    } catch (e) {
      if (isAbort(e) || this.signal.aborted) return 0;
      if (st.status === 'loading' && !alt) { st.status = 'error'; st.error = isRateLimit(e) ? 'limit' : 'down'; }
      st.more = false;
      this.touch();
      return 0;
    }
  }

  absorb(r, from) {
    let n = 0;
    for (const type of TYPES) {
      const list = r?.[type];
      if (!list?.length) continue;
      list.forEach((item, i) => {
        const s = type === 'posts' ? { score: Math.log10((item.score || 0) + 1) * 14 + matchScore(this.q, item.title, item.author) * 40 + (item.own ? 12 : 0), match: 1 } : scoreItem(item, this.queries, i, list.length);
        if (SPAM.test(item.name || item.title || '') || isMasked(item.name || item.title)) return;
        if (type === 'tracks' || type === 'albums') s.score += this.byName(item);
        if (this.maker && type !== 'posts' && type !== 'artists') s.score += pieceBonus(item, this.maker);
        if (type === 'artists' && (s.match < 0.3 || !this.queries.some(({ q }) => named(q, item.name)))) return; // matched on a bio, or on a joke about the name
        if (this.strict && s.match < 0.2 && type !== 'posts') return;
        item.via = from;
        if (this.pools[type].add(item, s)) n++;
      });
      this.dirty.add(type);
    }
    return n;
  }

  /** Searching for a name: what they published themselves comes before "Name - Title" from somebody else. */
  byName(item) {
    const who = norm(item.artist || ''); const title = norm(item.title);
    for (const { q } of this.queries) { const n = norm(q); if (n.length < 3) continue; if (who === n) return 8; if (title.startsWith(`${n} `) && !` ${who} `.includes(` ${n} `)) return -5; }
    return 0;
  }

  /** Keep digging after the first answers, within a budget. */
  async crawl() {
    const until = Date.now() + CRAWL.ms;
    const start = this.requests;
    const seen = new Set();
    const queue = [];
    const push = (id, job) => { if (!seen.has(id)) { seen.add(id); queue.push(job); } };
    for (const s of this.sources) if (this.state[s.id].more) push(`page:${s.id}:1`, () => this.nextPage(s, 1, push));
    for (const a of this.pools.artists.list(6)) {
      if (this.queries.every(({ q }) => matchScore(q, a.name) < 0.78)) continue;
      for (const ref of a.refs) push(`artist:${ref.src}:${ref.id}`, () => this.followArtist(ref));
    }
    for (const p of this.pools.posts.list(14)) if (p.src === 'lemmy' && p.comments > 1) push(`talk:${p.key}`, () => this.readComments(p));
    const spent = () => this.stopped || this.signal.aborted || Date.now() > until || this.requests - start > CRAWL.requests;
    let active = 0;
    await new Promise((done) => {
      const pump = () => {
        this.queued = queue.length + active;
        if ((spent() || !queue.length) && active === 0) { done(); return; }
        while (active < CRAWL.lanes && queue.length && !spent()) {
          active++;
          queue.shift()().catch(() => {}).finally(() => { active--; this.touch(); pump(); });
        }
      };
      pump();
    });
    this.queued = 0;
  }

  async nextPage(src, page, push) {
    const n = await this.fetch(src, this.q, { page });
    if (n > 0 && page < CRAWL.pages && this.state[src.id].more) push(`page:${src.id}:${page + 1}`, () => this.nextPage(src, page + 1, push));
  }

  async followArtist(ref) {
    const ad = adapterFor(ref.src);
    if (!ad?.artist) return;
    const r = await ad.artist(ref.id, { signal: this.signal, src: ref.src });
    this.absorb({ tracks: (r.tracks || []).filter((t) => t.kind === 'track'), shows: (r.tracks || []).filter((t) => t.kind === 'show'), videos: (r.tracks || []).filter((t) => t.kind === 'video'), albums: (r.albums || []).filter((a) => a.kind === 'album') }, ref.src);
  }

  async readComments(post) {
    const id = post.key.split(':')[1];
    const j = await getJSON(`https://lemmy.world/api/v3/comment/list?post_id=${id}&limit=50&sort=Top&type_=All`, { signal: this.signal });
    const posts = [];
    for (const c of j.comments || []) {
      if (c.comment.removed || c.comment.deleted) continue;
      for (const u of urlsIn(c.comment.content)) {
        const media = mediaFrom(u, { title: /\[([^\]]{3,90})\]\(/.exec(c.comment.content)?.[1] });
        if (!media) continue;
        posts.push({ kind: 'post', key: `lemmy-c:${c.comment.id}:${media.key}`, src: 'lemmy', title: media.title, body: c.comment.content.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\S+/g, '').trim().slice(0, 240), author: c.creator?.display_name || c.creator?.name || '',
          place: post.place, score: c.counts?.score || 0, comments: 0, date: (c.comment.published || '').slice(0, 10), link: c.comment.ap_id, art: media.art, media, origin: 'Lemmy', reply: true });
      }
    }
    this.absorb({ posts }, 'lemmy');
  }

  /** The reader scrolled to the end of a list: show more of what we have, or fetch more. */
  async more(type) {
    this.want[type] += 60;
    this.dirty.add(type);
    this.flush();
    if (this.pools[type].size >= this.want[type] || this.fetching) return;
    this.fetching = true;
    const srcs = this.sources.filter((s) => s.types.includes(type) && this.state[s.id].more);
    await Promise.allSettled(srcs.map((s) => this.fetch(s, this.q, { page: this.state[s.id].page + 1 })));
    this.fetching = false;
    this.dirty.add(type);
    this.flush();
  }

  stop() { this.stopped = true; }
  abort() { this.ctrl.abort(new DOMException('Superseded', 'AbortError')); clearTimeout(this.timer); }

  touch() { if (!this.timer && !this.signal.aborted) this.timer = setTimeout(() => this.flush(), 130); }

  flush() {
    clearTimeout(this.timer);
    this.timer = 0;
    if (this.signal.aborted) return;
    const same = this.pools.tracks.exact() + this.pools.albums.exact() + this.pools.playlists.exact();
    this.generic = same >= 8;
    for (const t of ['tracks', 'albums', 'playlists', 'shows', 'videos', 'stations']) this.pools[t].setCap(this.generic || this.composer ? 0.66 : 1);
    const lists = {};
    for (const t of this.dirty) lists[t] = this.pools[t].list(this.want[t]);
    this.dirty.clear();
    const totals = Object.fromEntries(TYPES.map((t) => [t, this.pools[t].size]));
    this.emit({
      q: this.q, alt: this.alt, phase: this.phase, lists, totals, best: this.bestMatch(),
      sources: Object.fromEntries(Object.entries(this.state).map(([k, v]) => [k, { status: v.status, n: v.n, error: v.error }])),
      more: Object.fromEntries(TYPES.map((t) => [t, this.pools[t].size > this.want[t] || this.sources.some((s) => s.types.includes(t) && this.state[s.id].more)])),
      net: { hosts: this.hosts.size, requests: this.requests, queued: this.queued || 0, last: [...this.hosts].slice(-1)[0] || '' },
    });
  }

  bestMatch() {
    if (this.composer) {
      const c = this.composer;
      return { ...artist('known', norm(c.name), c.name, { origins: [], art: this.face || null }), key: `name:${norm(c.name)}`, refs: [], composer: { zh: c.zh, short: c.short, from: c.from, to: c.to, works: c.works } };
    }
    const a = this.pools.artists.best();
    if (this.famous) {
      const hit = a && a.s.match >= 0.97 ? a.item : null; // same name, but whose account?
      if (hit && (hit.verified || hit.refs.some((r) => /^c:/.test(r.id)))) return hit;
      // Under contract elsewhere: point to who they are and where their records live.
      return { ...artist('known', norm(this.q), this.q, { origins: [], refs: [] }), refs: [], famous: true };
    }
    const genre = isGenre(this.q) || isGenre(this.alt || '');
    if (a && !genre && a.s.match >= 0.97 && (!this.generic || (a.item.followers || 0) > 800 || a.item.role === 'band') && ((a.item.count || 0) >= 2 || (a.item.followers || 0) >= 40 || a.item.role === 'band' || a.item.refs.length > 1)) return a.item;
    const al = this.pools.albums.best();
    if (!this.generic && !genre && al && al.s.match >= 0.99) return al.item;
    return null;
  }
}
