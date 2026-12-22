// People talking about music: Lemmy forums and the Mastodon side of the fediverse.
// A post becomes a result when it carries something to play: an attached
// recording, a link to an open source, or a link to an official player.
import { getJSON, pool } from '../http.js';
import { norm, stripHtml, matchScore } from '../text.js';
import { fileTrack, mediaFrom, recognise, urlsIn, embedTrack } from '../links.js';
import { uniqBy } from '../util.js';

// ---- Lemmy -----------------------------------------------------------------

const FORUM = 'https://lemmy.world/api/v3/';
const ROOMS = ['music@lemmy.world', 'obscuremusic@piefed.social', 'music@beehaw.org', 'vgmusic@lemmy.world', 'improvisedmusic@piefed.social', 'electronicmusic@lemmy.ml'];
const TOPICAL = /musi[ckq]|jazz|metal|techno|ambient|vinyl|synth|punk|hip ?hop|listen|indie|folk|classical|guitar|piano|trance|shoegaze|prog/i;

/** Forum posts are written in Markdown; keep the words. */
const plain = (md) => stripHtml(String(md || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*(>+|#+|[-*]\s)\s*/gm, '').replace(/[*_`~]{1,3}(?=\S)|(?<=\S)[*_`~]{1,3}/g, '').replace(/https?:\/\/\S+/g, '')).trim();

function mapForum(p) {
  const post = p.post;
  if (post.nsfw || post.removed || post.deleted) return null;
  const links = [post.url, ...urlsIn(post.body)].filter(Boolean);
  let media = null;
  for (const u of links) { media = mediaFrom(u, { title: post.name, art: post.thumbnail_url }); if (media) break; }
  if (!media) return null;
  // Titles usually read "Artist - Song [genre] (year)".
  const m = /^(.{2,70}?)\s+[-–—]\s+(.{2,110}?)(?:\s*[[(].*)?$/.exec(post.name);
  if (m && media.kind !== 'album') { media.artist = m[1]; media.title = m[2]; }
  return {
    kind: 'post', key: `lemmy:${post.id}`, src: 'lemmy', title: post.name, body: plain(post.body).slice(0, 280), author: p.creator?.display_name || p.creator?.name || '',
    place: `${p.community?.name}@${(p.community?.actor_id || '').split('/')[2] || ''}`, score: p.counts?.score || 0, comments: p.counts?.comments || 0,
    date: (post.published || '').slice(0, 10), link: post.ap_id || `https://lemmy.world/post/${post.id}`, art: post.thumbnail_url || media.art, media, origin: 'Lemmy',
  };
}

export const lemmy = {
  id: 'lemmy', name: 'Lemmy', range: 2, types: ['posts'],
  async search(q, { signal, page = 0 } = {}) {
    const run = (extra) => getJSON(`${FORUM}search?${new URLSearchParams({ q, type_: 'Posts', sort: 'TopAll', limit: '50', page: String(page + 1), ...extra })}`, { signal }).then((j) => j.posts || []).catch(() => []);
    const lists = await Promise.all([run({}), ...ROOMS.map((r) => run({ community_name: r }))]);
    const wide = lists[0].filter((p) => TOPICAL.test(p.community?.name || ''));
    const posts = uniqBy([...lists.slice(1).flat(), ...wide], (p) => p.post.id).map(mapForum).filter(Boolean);
    return { posts, more: lists.slice(1).some((l) => l.length >= 50) };
  },
};

// ---- Mastodon ----------------------------------------------------------------

const SERVERS = ['https://mastodon.social', 'https://sonomu.club', 'https://post.lurk.org'];
const tagsFor = (q) => {
  const words = norm(q).split(' ').filter(Boolean);
  const joined = words.join('');
  return [...new Set([joined, words.length === 1 ? `${joined}music` : null])].filter((t) => t && t.length > 1 && t.length < 40);
};

function mapToot(s, host) {
  if (s.sensitive || s.visibility !== 'public') return null;
  const who = s.account?.display_name?.replace(/:[a-z0-9_]+:/gi, '').trim() || s.account?.username || '';
  const text = stripHtml(s.content);
  const sound = (s.media_attachments || []).find((m) => m.type === 'audio');
  const base = { date: (s.created_at || '').slice(0, 10), link: s.url || s.uri };
  let media = null;
  if (sound) {
    const meta = sound.meta?.original || {};
    media = fileTrack(sound.remote_url || sound.url, { title: (sound.description || text).split('\n')[0].slice(0, 90) || who, artist: who, art: sound.preview_url || s.account?.avatar, duration: meta.duration,
      kbps: meta.bitrate ? Math.round(meta.bitrate / 1000) : null, link: base.link, origin: 'Mastodon', date: base.date });
    // The server we asked keeps a copy with open CORS; fall back to it.
    if (sound.remote_url && sound.url !== sound.remote_url) media.variants.push({ ...media.variants[0], id: 'cache', url: sound.url });
  } else if (s.card?.url) {
    const c = s.card;
    const meta = { title: c.title, artist: c.author_name || '', art: c.image, date: base.date };
    const r = recognise(c.url);
    media = c.embed_url && /bandcamp\.com\/EmbeddedPlayer/.test(c.embed_url) ? embedTrack({ provider: 'bandcamp', id: c.embed_url }, { ...meta, link: c.url })
      : r && r.type !== 'page' ? mediaFrom(c.url, meta) : null;
  }
  if (!media) return null;
  return { kind: 'post', key: `toot:${s.uri || s.id}`, src: 'fediverse', title: media.title, body: text.slice(0, 280), author: who, place: `@${s.account?.acct?.includes('@') ? s.account.acct : `${s.account?.username}@${host}`}`,
    score: (s.favourites_count || 0) + (s.reblogs_count || 0), comments: s.replies_count || 0, date: base.date, link: base.link, art: media.art, media, origin: 'Mastodon', own: !!sound };
}

export const fediverse = {
  id: 'fediverse', name: 'Mastodon', range: 2, types: ['posts'],
  async search(q, { signal, page = 0, cursor = {} } = {}) {
    const jobs = SERVERS.flatMap((s) => tagsFor(q).map((tag) => ({ s, tag }))).filter(({ s, tag }) => !page || cursor[`${s}#${tag}`]);
    const next = {};
    const lists = await pool(jobs, 4, async ({ s, tag }) => {
      const k = `${s}#${tag}`;
      const p = new URLSearchParams({ limit: '40', ...(cursor[k] ? { max_id: cursor[k] } : {}) });
      const d = await getJSON(`${s}/api/v1/timelines/tag/${encodeURIComponent(tag)}?${p}`, { signal, timeout: 9000 });
      if (!Array.isArray(d)) return [];
      if (d.length >= 30) next[k] = d[d.length - 1].id;
      return d.map((x) => mapToot(x, new URL(s).host)).filter(Boolean);
    });
    const posts = uniqBy(lists.filter(Boolean).flat(), (p) => p.media.key);
    return { posts, more: Object.keys(next).length > 0, cursor: next };
  },
};
export { matchScore };
