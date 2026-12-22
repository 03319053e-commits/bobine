// Mixcloud: licensed DJ mixes and radio shows. Played in Mixcloud's own widget.
import { getJSON } from '../http.js';
import { artist } from '../model.js';
import { embedTrack } from '../links.js';

const API = 'https://api.mixcloud.com';
const map = (c) => ({
  ...embedTrack({ provider: 'mixcloud', id: c.key }, { kind: 'show', title: c.name, artist: c.user?.name || '', duration: c.audio_length || null,
    artistRef: c.user ? { src: 'mixcloud', id: c.user.username } : null, art: c.pictures?.['320wx320h'] || c.pictures?.large || null, link: c.url,
    date: (c.created_time || '').slice(0, 10) || null, plays: c.play_count || 0 }), genre: c.tags?.[0]?.name || null });
const mapUser = (u) => artist('mixcloud', u.username, u.name, { art: u.pictures?.['320wx320h'] || u.pictures?.large || null, followers: u.follower_count || 0, count: u.cloudcast_count || 0, bio: u.biog || null, loc: [u.city, u.country].filter(Boolean).join(', ') || null, link: u.url, origin: 'Mixcloud' });

export default {
  id: 'mixcloud', name: 'Mixcloud', range: 1, types: ['shows', 'artists'],
  async search(q, { signal, page = 0 } = {}) {
    const e = encodeURIComponent(q);
    const [c, u] = await Promise.all([
      getJSON(`${API}/search/?q=${e}&type=cloudcast&limit=30&offset=${page * 30}`, { signal }),
      page ? null : getJSON(`${API}/search/?q=${e}&type=user&limit=6`, { signal }).catch(() => null),
    ]);
    return { shows: (c.data || []).map(map), artists: (u?.data || []).map(mapUser), more: !!c.paging?.next };
  },
  async artist(id, { signal } = {}) {
    const [u, c] = await Promise.all([getJSON(`${API}/${id}/`, { signal }), getJSON(`${API}/${id}/cloudcasts/?limit=50`, { signal })]);
    return { artist: mapUser(u), tracks: (c.data || []).map(map), albums: [] };
  },
  resolve: async (stub) => ({ ...stub, ...embedTrack({ provider: 'mixcloud', id: stub.id }, stub), stub: false }),
};
