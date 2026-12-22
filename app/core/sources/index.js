import audius from './audius.js';
import archive, { archiveVideo } from './archive.js';
import openverse from './openverse.js';
import funkwhale from './funkwhale.js';
import commons, { commonsVideo } from './commons.js';
import radio from './radio.js';
import hearthis from './hearthis.js';
import wavlake from './wavlake.js';
import podcast from './podcast.js';
import mixcloud from './mixcloud.js';
import loc from './loc.js';
import indie from './indie.js';
import peertube from './peertube.js';
import { lemmy, fediverse } from './community.js';

/** Search order. `range`: 0 core, 1 extended, 2 deep crawl. */
export const SOURCES = [audius, archive, openverse, funkwhale, commons, radio, hearthis, wavlake, podcast, mixcloud, loc, indie, peertube, archiveVideo, commonsVideo, lemmy, fediverse];
export const SOURCE_INFO = SOURCES.map(({ id, name, range, types }) => ({ id, name, range, types }));

const BY_TRACK_SRC = { audius, archive, jamendo: openverse, ccmixter: openverse, funkwhale, commons, radio, hearthis, wavlake, podcast, mixcloud, loc, indie, peertube, archivevideo: archiveVideo, commonsvideo: commonsVideo };
export const adapterFor = (src) => BY_TRACK_SRC[src] || null;
export { audius, archive, openverse, funkwhale, commons, radio, hearthis, wavlake, podcast, mixcloud, loc, indie, peertube, lemmy, fediverse };
