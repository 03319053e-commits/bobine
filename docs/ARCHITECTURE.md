# Architecture

Bobine is a static page made of ES modules. No build step, no runtime dependencies except WebTorrent, which is loaded only for peer-to-peer torrents.

Two goals shaped everything: **the tape must keep turning smoothly** while hundreds of results pour in, and **anyone should be able to add a source** in one small file.

```
                    page                                     worker
┌──────────────────────────────────────────┐   ┌──────────────────────────────┐
│ ui/      pages, rows, menus, router      │   │ core/session.js  one search   │
│ player.js  queue, what plays next        │◀─▶│ core/rank.js     merge, order │──▶ 17 sources
│ audio/   engine, embeds, torrents, tags  │   │ core/sources/*   adapters     │──▶ MusicBrainz …
│ deck/    the machine, scopes, waveform   │   │ core/enrich.js   artist facts │
│ store.js  IndexedDB + localStorage       │   │ data/index.json  crawled sites│
└──────────────────────────────────────────┘   └──────────────────────────────┘
      client.js  call('album', {src, id}, {onPart, signal})   →  core/api.js
```

`core/` never touches the DOM. It runs in the worker, on the page if module workers are unavailable, and in Node for the unit tests.

## A search

1. `Session` asks every adapter in range at the same time. A Chinese, Japanese or Korean query is also translated (`lang.js`: built-in lists of composers, works and musical words, then Wikidata) and asked again.
2. Each answer goes into a `Pool` per type. `scoreItem` combines how well the words match, the source's own order, popularity and quality. The same recording from two places (same core title, same lead artist, length within a few seconds) becomes one entry; the other copy is kept in `alts` for failover.
3. At most every 130 ms a snapshot is posted to the page, containing only the lists that changed.
4. In the deep range the session then works through a queue: next pages, matching artists' own pages, links in forum comments. The budget is 90 requests or 60 seconds.

The page redraws once per frame at most and reuses existing rows. As soon as somebody points at the results, rows already on screen keep their places and new ones are added below.

### Composers

Nobody called Bach has an account, so composers are handled apart (`composers.js`, a table of 82 with birthdays, names in several languages and well-known works). When the query is one of them, the best match is the person rather than an account with the same name, and `pieceBonus` lifts anything that looks like a performance: catalogue numbers, forms, keys. Their page collects recordings from the catalogues that hold them (`performances` in `api.js`).

To add one, add a line to the table. A unit test checks the dates and makes sure the name isn't on the list of artists under contract.

### Whose licence counts

Anyone can upload a commercial album to an open archive and tick "public domain". `trust.js` lets curated collections through and tests everything else: is it in a collection known for rips, is it titled like a rip, is it credited to an artist who is plainly under contract? The list of those artists (`data/known.json`) comes from ListenBrainz's public listening statistics and `crawler/known-extra.txt`. Podcast directories get their own test, because what is re-uploaded there is single songs, some with invisible marks between the characters to escape filters. It errs on the side of leaving things out.

## Adding a source

Create `app/core/sources/yours.js`, import it in `sources/index.js`, and add a line to `sources/info.js` and to the `src_…` words in `i18n.js`.

```js
import { getJSON } from '../http.js';

export default {
  id: 'yours', name: 'Yours', range: 1,          // 0 core, 1 extended, 2 deep
  types: ['tracks', 'albums'],
  async search(q, { signal, page = 0 }) {
    const j = await getJSON(`https://api.example/search?q=${encodeURIComponent(q)}&page=${page}`, { signal });
    return { tracks: j.items.map(toTrack), more: j.hasNext };
  },
  async album(id, { signal }) { /* → { album, tracks } */ },
  async artist(id, { signal }) { /* → { artist, tracks, albums } */ },
  async resolve(stub) { /* fill in a track that came from a share link */ },
};
```

The shapes of tracks, albums and artists are written down at the top of `core/model.js`. Everything except `search` is optional.

Before adding one, check that the service allows it: its terms, its `robots.txt` (some APIs are off limits to crawlers), and that every item states who published it or under which licence.

## Sound

`audio/engine.js` owns two pairs of `<audio>` elements and one `<video>`.

- The **CORS pair** runs through Web Audio: per-channel meters, tone, mono, fades.
- The **plain pair** is for hosts without CORS headers. They play fine, but the browser hides the samples, so the needles are indicative and tone is unavailable. A CORS load that fails is retried plainly before anything else.
- In each pair one element plays while the other preloads the next track. That is the whole trick behind gapless playback.
- The **video element** plays film soundtracks. Showing the picture just reveals it.
- **Official players** implement the same small interface (`play`, `pause`, `seek`, `time`, `duration`, `volume`) in `audio/embeds.js`.

When a copy fails, the order is: next format, same recording from another source, fresh links from the same source, next track. A load that receives no data for 14 seconds counts as failed.

**Torrents.** `core/formats.js` parses the file itself. If it names a web seed, files stream from there over HTTPS. Only otherwise is WebTorrent loaded; `sw.js` then turns its pieces into a normal seekable stream. Browsers can only reach WebRTC peers.

## The machine

The first version redrew one large SVG sixty times a second. Now it is drawn once, and only the parts that move are separate layers, moved by `transform` alone:

| Part | How it moves |
| --- | --- |
| Reels | One endless `element.animate()` rotation each, on the compositor. We only steer `playbackRate` (ω = v / r), so they keep turning even when the page is busy |
| Tape packs | `scale()`, from r = √(r₀² + p·(r₁² − r₀²)) |
| Needles | `rotate()`, a damped spring per channel |
| Counter drums | `translateY()` |
| Tape path | An SVG path in its own layer, redrawn only when a pack has visibly grown |
| Waveform | Two canvases sliding against each other; nothing is repainted while playing |

Measured in headless Chrome (1440 × 900 at 2×, software rendering, tape running, median of four alternating runs), in milliseconds of work per second. Both versions hold 60 frames a second there; the second one just has far less to do:

| | version 1 | version 2 |
| --- | --- | --- |
| All browser processes together | 750 | 453 |
| Rasterising | 497 | 2 |
| Painting | 48 | 4 |
| Main thread | 128 | 109 |
| of which script | 24 | 7 |

When nothing moves, the loop drops to seven checks a second; in a hidden tab, one.

## Offline

When `sw.js` installs, it walks from `index.html` along every import, stylesheet and font reference and stores what it finds, so one visit is enough for the app to open without a connection. App files are still checked against the server first on every visit. Change `CACHE` when you release.

## Storage and privacy

Settings are in `localStorage`, so the first paint already knows them. Playlists, likes, history, the queue and offline tapes are in IndexedDB. Nothing is sent anywhere.

A share link is `#r=` + `z` + base64url(deflate-raw(JSON)). Tracks are stored as short stubs, `[code, id, title, artist, seconds, extra]`, and rebuilt by `core/share.js`. Codes are never reused, so old links keep working. Because anyone can craft a link, stubs can only produce `https:` addresses and official player ids.

All text from outside is inserted as text. `ui/dom.js` drops link addresses that aren't `http(s)`, `#`, `magnet:` or `blob:`, and a Content Security Policy in `index.html` limits scripts and frames to a short list of hosts. If you change the inline script in `<head>`, update its hash there.

## The crawler

`crawler/crawl.mjs` reads `seeds.txt`, visits each site politely (`polite.mjs`: robots.txt, one request at a time per host, 1.5 s apart, stop at the first 429) and writes `data/index.json`, about 260 KB compressed. The worker loads it on the first extended search and scans it in memory.

Audio is never copied. One request per site checks that a browser can play from it and whether it sends CORS headers.

## Tests

- `tests/core.test.mjs`: parsing, ranking, share links, torrents, licence rules, crawler. Plain Node.
- `tests/e2e.py`: a real browser with every service faked, covering search, gapless playback, pages, sharing, local files, reload and phone layout. It also fails on any page error, policy violation or missing word.
