import * as audius from './audius.js';
import * as archive from './archive.js';
import * as openverse from './openverse.js';
import * as commons from './commons.js';
import * as radio from './radio.js';

/** Search adapters shown as sections, in display order. */
export const SOURCES = [
  { id: 'audius', name: 'Audius', kind: 'tracks', search: audius.search },
  { id: 'archive', name: 'Internet Archive', kind: 'albums', search: archive.search },
  { id: 'openverse', name: 'Jamendo + ccMixter', kind: 'tracks', search: openverse.search },
  { id: 'commons', name: 'Wikimedia Commons', kind: 'tracks', search: commons.search },
  { id: 'radio', name: 'Radio Browser', kind: 'stations', search: radio.search },
];

export const sourceById = (id) => SOURCES.find((s) => s.id === id);

export { audius, archive, openverse, commons, radio };

const inflight = new Map();

/** Make sure a track has playable variants (tracks from share links arrive as stubs). */
export function resolveTrack(track) {
  if (track && track.variants?.length && !track.stub) return Promise.resolve(track);
  if (inflight.has(track.key)) return inflight.get(track.key);
  let p;
  switch (track.src) {
    case 'audius': p = audius.resolve(track); break;
    case 'archive': p = archive.resolve(track); break;
    case 'jamendo': p = Promise.resolve(openverse.resolveJamendo(track)); break;
    case 'ccmixter': p = Promise.resolve({ ...track, variants: openverse.ccmixterVariants(track.extra), origin: 'ccMixter', stub: false }); break;
    case 'commons': p = commons.resolve(track); break;
    case 'radio': p = Promise.resolve(radio.resolve(track)); break;
    default: p = Promise.reject(new Error('Unknown source'));
  }
  p = p.finally(() => inflight.delete(track.key));
  inflight.set(track.key, p);
  return p;
}
