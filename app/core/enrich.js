// Who is this artist? MusicBrainz for identity, discography and official links;
// Wikipedia for a paragraph in the reader's language; ListenBrainz for neighbours.
import { getJSON } from './http.js';
import { norm, hasCJK } from './text.js';

const MB = 'https://musicbrainz.org/ws/2/';
const OPT = { retries: 3, timeout: 15000 };
const LINK_ORDER = ['official homepage', 'bandcamp', 'free streaming', 'youtube', 'youtube music', 'soundcloud', 'streaming', 'purchase for download', 'download for free', 'social network', 'discogs', 'last.fm', 'setlistfm'];
const HOST_NAME = { 'bandcamp.com': 'Bandcamp', 'soundcloud.com': 'SoundCloud', 'youtube.com': 'YouTube', 'music.youtube.com': 'YouTube Music', 'open.spotify.com': 'Spotify', 'music.apple.com': 'Apple Music', 'tidal.com': 'TIDAL',
  'deezer.com': 'Deezer', 'qobuz.com': 'Qobuz', 'amazon.com': 'Amazon', 'music.amazon.com': 'Amazon Music', 'discogs.com': 'Discogs', 'last.fm': 'Last.fm', 'instagram.com': 'Instagram', 'facebook.com': 'Facebook', 'twitter.com': 'X', 'x.com': 'X', 'archive.org': 'Internet Archive',
  'mixcloud.com': 'Mixcloud', 'patreon.com': 'Patreon', 'weibo.com': '微博', 'music.163.com': '网易云音乐', 'y.qq.com': 'QQ 音乐', 'space.bilibili.com': 'Bilibili', 'setlist.fm': 'setlist.fm', 'bsky.app': 'Bluesky' };

function linkName(url) {
  const h = new URL(url).host.replace(/^(www|m)\./, '');
  if (HOST_NAME[h]) return HOST_NAME[h];
  const base = Object.keys(HOST_NAME).find((k) => h.endsWith('.' + k));
  return base ? HOST_NAME[base] : h;
}

export async function findArtist(name, { signal } = {}) {
  const q = `artist:"${name.replace(/["\\]/g, '')}" OR alias:"${name.replace(/["\\]/g, '')}"`;
  const j = await getJSON(`${MB}artist/?query=${encodeURIComponent(q)}&fmt=json&limit=6`, { signal, ...OPT });
  const n = norm(name);
  const same = (a) => norm(a.name) === n || (a.aliases || []).some((x) => norm(x.name) === n);
  return (j.artists || []).find((a) => a.score >= 85 && same(a)) || null;
}

const wiki = async (site, title, extra, signal) => (await getJSON(`https://${site}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', titles: title, redirects: '1', format: 'json', formatversion: '2', origin: '*', ...extra })}`, { signal, timeout: 9000 })).query?.pages?.[0];
const PAGE = { prop: 'extracts|pageimages|info', inprop: 'url', exintro: '1', explaintext: '1', piprop: 'thumbnail', pithumbsize: '480' };
const paragraph = (page) => { const text = (page?.extract || '').replace(/[（(][^）)]{0,160}(IPA|发音|listen|音标|\[[^\]]+\])[^）)]*[）)]/g, '').replace(/\n{2,}/g, '\n').replace(/ {2,}/g, ' ').trim(); return text.split('\n').slice(0, 3).join('\n').slice(0, 1100) || null; };

/** A small picture of somebody whose article title we are sure of. */
export async function portrait(title, { signal } = {}) { return (await wiki('en', title, { prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '240' }, signal))?.thumbnail?.source || null; }

/** The same as below, starting from the title of the English article. */
export async function wikipediaByTitle(title, lang, { signal } = {}) {
  const en = await wiki('en', title, { ...PAGE, prop: `${PAGE.prop}|langlinks`, lllang: 'zh' }, signal);
  if (!en || en.missing) return null;
  const zh = en.langlinks?.[0]?.title;
  const page = lang === 'zh' && zh ? await wiki('zh', zh, { ...PAGE, variant: 'zh-cn' }, signal).catch(() => null) || en : en;
  return { bio: paragraph(page), bioUrl: page.canonicalurl || page.fullurl, art: en.thumbnail?.source || page.thumbnail?.source || null };
}

async function wikipedia(qid, lang, signal) {
  const p = new URLSearchParams({ action: 'wbgetentities', ids: qid, props: 'sitelinks|labels', sitefilter: 'zhwiki|enwiki', languages: 'zh|en', format: 'json', origin: '*' });
  const e = (await getJSON(`https://www.wikidata.org/w/api.php?${p}`, { signal, timeout: 9000 })).entities?.[qid];
  const site = lang === 'zh' && e?.sitelinks?.zhwiki ? 'zh' : e?.sitelinks?.enwiki ? 'en' : e?.sitelinks?.zhwiki ? 'zh' : null;
  if (!site) return { localName: e?.labels?.zh?.value || null };
  const title = e.sitelinks[`${site}wiki`].title;
  const page = await wiki(site, title, { ...PAGE, ...(site === 'zh' ? { variant: 'zh-cn' } : {}) }, signal);
  return { bio: paragraph(page), bioUrl: page?.canonicalurl || page?.fullurl || `https://${site}.wikipedia.org/wiki/${encodeURIComponent(title)}`, art: page?.thumbnail?.source || null, localName: hasCJK(e?.labels?.zh?.value) ? e.labels.zh.value : null };
}

/** Streams partial facts to `emit` as each service answers. */
export async function enrichArtist(name, { lang = 'zh', signal, bio = true, emit = () => {} } = {}) {
  const hit = await findArtist(name, { signal });
  if (!hit) { emit({ info: null }); return null; }
  emit({ info: { mbid: hit.id, name: hit.name, type: hit.type || null, area: hit.area?.name || hit['begin-area']?.name || null, from: hit['life-span']?.begin?.slice(0, 4) || null, to: hit['life-span']?.ended ? (hit['life-span']?.end || '').slice(0, 4) || '?' : null,
    tags: (hit.tags || []).filter((t) => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 6).map((t) => t.name) } });
  const [full] = await Promise.all([
    getJSON(`${MB}artist/${hit.id}?inc=url-rels+release-groups&fmt=json`, { signal, ...OPT }).catch(() => null),
    getJSON(`https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${hit.id}&algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30`, { signal, timeout: 9000 })
      .then((l) => emit({ neighbours: (Array.isArray(l) ? l : []).filter((x) => x.name && x.artist_mbid !== hit.id).slice(0, 14).map((x) => x.name) })).catch(() => {}),
  ]);
  if (!full) return hit;
  const seen = new Set();
  const links = (full.relations || []).filter((r) => r.url && !r.ended && LINK_ORDER.includes(r.type))
    .sort((a, b) => LINK_ORDER.indexOf(a.type) - LINK_ORDER.indexOf(b.type))
    .map((r) => ({ name: r.type === 'official homepage' ? new URL(r.url.resource).host.replace(/^www\./, '') : linkName(r.url.resource), url: r.url.resource, type: r.type }))
    .filter((l) => !seen.has(l.name) && seen.add(l.name)).slice(0, 9);
  const discs = (full['release-groups'] || []).filter((g) => ['Album', 'EP'].includes(g['primary-type']) && !(g['secondary-types'] || []).length)
    .sort((a, b) => (a['first-release-date'] || '9').localeCompare(b['first-release-date'] || '9'))
    .map((g) => ({ mbid: g.id, title: g.title, date: g['first-release-date'] || null, type: g['primary-type'], art: `https://coverartarchive.org/release-group/${g.id}/front-250` }));
  emit({ links, discs });
  const qid = (full.relations || []).map((r) => /wikidata\.org\/wiki\/(Q\d+)/.exec(r.url?.resource || '')?.[1]).find(Boolean);
  if (qid && bio) await wikipedia(qid, lang, signal).then((w) => emit({ wiki: w })).catch(() => {});
  return hit;
}
