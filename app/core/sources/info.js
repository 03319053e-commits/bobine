// Names and ranges of the sources, for the interface. The adapters themselves are
// only loaded inside the search worker. A unit test keeps this list in step.
//   range 0 core, 1 extended, 2 deep crawl
export const SOURCE_INFO = [
  { id: 'audius', name: 'Audius', range: 0 }, { id: 'archive', name: 'Internet Archive', range: 0 }, { id: 'openverse', name: 'Jamendo + ccMixter', range: 0 },
  { id: 'funkwhale', name: 'open.audio', range: 0 }, { id: 'commons', name: 'Wikimedia Commons', range: 0 }, { id: 'radio', name: 'Radio Browser', range: 0 },
  { id: 'hearthis', name: 'hearthis.at', range: 1 }, { id: 'wavlake', name: 'Wavlake', range: 1 }, { id: 'podcast', name: 'Podcasts', range: 1 }, { id: 'mixcloud', name: 'Mixcloud', range: 1 },
  { id: 'loc', name: 'Library of Congress', range: 1 }, { id: 'indie', name: 'Indie web', range: 1 },
  { id: 'peertube', name: 'PeerTube', range: 2 }, { id: 'archivevideo', name: 'Internet Archive films', range: 2 }, { id: 'commonsvideo', name: 'Commons films', range: 2 }, { id: 'lemmy', name: 'Lemmy', range: 2 }, { id: 'fediverse', name: 'Mastodon', range: 2 },
];
