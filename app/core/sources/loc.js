// Library of Congress, National Jukebox: acoustic-era Victor and Columbia discs.
import { getJSON } from '../http.js';
import { artist } from '../model.js';

const cap = (s) => String(s || '').replace(/(^|[\s(-])\p{L}/gu, (m) => m.toUpperCase());
const flip = (s) => { const m = /^([^,]+), (.+)$/.exec(s); return cap(m ? `${m[2]} ${m[1]}` : s); };

function map(r) {
  const res = typeof r.resources === 'string' ? JSON.parse(r.resources) : r.resources;
  const media = (res || []).find((x) => x.media)?.media;
  if (!media) return null;
  const id = /jukebox-\d+/.exec(r.url || r.id || '')?.[0];
  const img = typeof r.image_url === 'string' ? JSON.parse(r.image_url) : r.image_url;
  const who = (r.contributor_primary || r.contributor || []).slice(0, 2).map(flip).join(', ');
  return {
    kind: 'track', key: `loc:${id}`, src: 'loc', id, title: cap(r.title), artist: who, artistRef: null, duration: null,
    art: (img || [])[0]?.replace(/#.*$/, '') || null, link: r.url, license: 'Public domain', origin: 'Library of Congress',
    date: (r.date || '').slice(0, 10) || null, genre: r.subject_genre?.[0] || null, dl: true,
    desc: [r.description?.[0], r.shelf_id].filter(Boolean).join(' '),
    variants: [{ id: 'mp3', codec: 'MP3', kbps: 256, url: media, mime: 'audio/mpeg', cors: true }],
  };
}

export default {
  id: 'loc', name: 'Library of Congress', range: 1, types: ['tracks'],
  async search(q, { signal, page = 0 } = {}) {
    const p = new URLSearchParams({ q, fo: 'json', c: '40', sp: String(page + 1), at: 'results,pagination' });
    const j = await getJSON(`https://www.loc.gov/collections/national-jukebox/?${p}`, { signal, timeout: 16000 });
    return { tracks: (j.results || []).map(map).filter(Boolean), more: !!j.pagination?.next };
  },
  async resolve(stub) {
    const j = await getJSON(`https://www.loc.gov/item/${stub.id}/?fo=json&at=item,resources`, { timeout: 16000 });
    const t = map({ ...j.item, resources: j.resources, url: `https://www.loc.gov/item/${stub.id}/` });
    if (!t) throw new Error('Not found');
    return { ...t, stub: false };
  },
  artist,
};
