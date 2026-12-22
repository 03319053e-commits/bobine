// Shapes used everywhere. Plain objects, so they cross the worker boundary and
// go into storage unchanged.
//
// Track   { kind:'track', key, src, id, title, artist, artistRef?, album?, albumRef?, duration, art, link,
//           license, origin, date?, plays?, genre?, live?, stub?, wave?, chapters?, desc?, dl?, variants[] }
//         kind may also be 'station', 'show' (podcast or mix) or 'video' (its sound); all are playable.
// Variant { id, codec, kbps?, est?, vbr?, lossless?, bits?, rate?, url, mime, cors, live?, embed?, torrent? }
// Album   { kind:'album', key, src, id, title, artist, artistRef?, date?, count?, art, link, license, lossless?, formats? }
// Artist  { kind:'artist', key, name, art, refs:[{src,id}], followers?, count?, loc? }
// Playlist{ kind:'playlist', key, src, id, title, owner, count, art, link }
// Post    { kind:'post', key, src, title, body, author, place, score, comments, date, link, media: Track|null }

export const ORIGINS = {
  audius: 'Audius', archive: 'Internet Archive', jamendo: 'Jamendo', ccmixter: 'ccMixter', freesound: 'Freesound',
  commons: 'Wikimedia Commons', radio: 'Radio Browser', somafm: 'SomaFM', hearthis: 'hearthis.at', wavlake: 'Wavlake',
  funkwhale: 'open.audio', loc: 'Library of Congress', peertube: 'PeerTube', podcast: 'Podcast', mixcloud: 'Mixcloud',
  fediverse: 'Mastodon', lemmy: 'Lemmy', indie: 'Indie web', link: 'Link', local: 'This device', torrent: 'Torrent',
  youtube: 'YouTube', soundcloud: 'SoundCloud', vimeo: 'Vimeo', bandcamp: 'Bandcamp', spotify: 'Spotify',
};

export function licenseFromUrl(url) {
  if (!url) return null;
  const u = String(url).toLowerCase();
  if (u.includes('publicdomain/zero') || u.includes('/cc0')) return 'CC0';
  if (u.includes('publicdomain') || u.includes('/pdm')) return 'Public domain';
  const m = /licenses\/([a-z-]+)\/?([\d.]+)?/.exec(u);
  return m ? `CC ${m[1].toUpperCase()}${m[2] ? ' ' + m[2] : ''}` : null;
}

/** "by-nc", "4.0" or "cc-by-nc-sa-3.0-us" → "CC BY-NC-SA 3.0". */
export function licenseFromCode(code, version = '') {
  if (!code) return null;
  let c = String(code).toLowerCase().replace(/^cc-?(?=by)/, '');
  if (/^cc0|^cc-?zero|^0/.test(c)) return 'CC0';
  if (/pdm|public/.test(c)) return 'Public domain';
  const m = /^(by(?:-(?:nc|sa|nd))*)(?:-(\d\.\d))?/.exec(c);
  if (!m) {
    // hearthis spells it out: "AttributionNoncommercialShareAlike"
    if (/attribution|non-?commercial|share-?alike|no-?deriv/.test(c)) return `CC BY${/non-?commercial/.test(c) ? '-NC' : ''}${/no-?deriv/.test(c) ? '-ND' : /share-?alike/.test(c) ? '-SA' : ''}`;
    return /reserved|copyright/.test(c) || String(code).length > 23 ? null : code;
  }
  const v = version || m[2] || '';
  return `CC ${m[1].toUpperCase()}${v ? ' ' + v : ''}`;
}

export const artistKey = (src, id) => `artist:${src}:${id}`;
export const albumKey = (src, id) => `album:${src}:${id}`;
export const playlistKey = (src, id) => `playlist:${src}:${id}`;

export function artist(src, id, name, extra = {}) {
  return { kind: 'artist', key: artistKey(src, id), name, art: null, refs: [{ src, id }], ...extra };
}

export const isPlayable = (x) => x && ['track', 'station', 'show', 'video'].includes(x.kind);
