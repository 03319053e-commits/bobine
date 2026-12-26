# Architecture

Bobine is a static page made of ES modules. No build step, and two libraries that are loaded only when something needs them: WebTorrent for peer-to-peer torrents and hls.js for segmented radio streams.

Two goals shaped everything: **the tape must keep turning smoothly** while hundreds of results pour in, and **anyone should be able to add a source** in one small file.

The site is an archive first. Four pages, [records](#the-timeline-of-records), [radio](#radio), [markets](#markets) and the [news](#the-news), each show a long stretch of time and share one year; the fifth is a [picture paper](#the-picture-paper), new every day. Search sits behind the magnifier. Three of the four have two halves, now and then, and the first has the timeline and its labels; the paper has today and its index.

```
                    page                                     worker
┌──────────────────────────────────────────┐   ┌──────────────────────────────┐
│ ui/      pages, rows, menus, router      │   │ core/session.js  one search   │
│ player.js  queue, what plays next        │◀─▶│ core/rank.js     merge, order │──▶ 17 sources
│ audio/   engine, embeds, torrents, tags  │   │ core/sources/*   adapters     │──▶ MusicBrainz …
│ deck/    the machine, scopes, waveform   │   │ core/enrich.js   artist facts │
│ store.js  IndexedDB + localStorage       │   │ data/index.json  crawled sites│
│ ui/tracks.js  the timeline of records    │   │ core/records.js  records      │
│ ui/dial.js    the world as a tuning scale│   │ core/air.js      radio, past  │
│ ui/chart.js   candles, lines, panes      │   │ core/markets.js  history      │
│ ui/brief.js   the news beside a chart    │◀──│ core/quotes.js   live prices  │──▶ 3 exchanges
│ ui/pictorial.js  the picture paper       │   │ core/news.js     news, search │──▶ 4 papers, Wikipedia
│ ui/funds.js, fund.js  Nordea's funds     │   │ core/pictorial.js  the paper  │──▶ 3 papers, Wikipedia, Commons
│ theme.js      colours                    │   │ core/funds.js    funds, a day │──▶ Nordea Funds Now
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

## The timeline of records

Two different things meet on it: *how many records came out*, by year, medium and size of label, and *which of them can be heard here*. They come from two crawlers and are only joined by the names of labels.

**How many** (`crawler/pressings.mjs`). The monthly Discogs dump is 11 GB of compressed XML, CC0. It is read as a stream, straight from the download, and only 28 bytes per release are kept in a cache folder; the counting then takes a minute and can be repeated without reading the dump again. A release counts once, on the track of its main format. Sizes are by the number of releases a label has in Discogs: giant from 5,000, large from 1,000, mid from 100, small from 10, tiny below that, and everything "Not On Label" is self-released. Years in which a medium didn't exist are ignored (a CD "from 1958" has the year of the recording).

| File | What is in it | Loaded |
| --- | --- | --- |
| `data/pressings.json` | Counts: medium × size × year, labels at work, labels founded | with the page |
| `data/pressings.bin` | The same grid for 83 countries and 15 styles, as varints with run lengths for the zeros | when somebody picks one |
| `data/labels.json`, `data/hits.json` | 2,171 labels with their lives; the ten most reissued records of each year | when a year comes to rest |
| `data/records/index.json` | What can be heard, counted the same way, and the labels it is on | with the page |
| `data/records/<year>.json` | About a hundred recordings per year by name, in 21 files | with the year |

**What can be heard** (`crawler/records.mjs`) comes from the Internet Archive's search API: cylinders and 78s, tapes of bands that allow taping, field recordings published by the collections that hold them, netlabels. `core/openly.js` turns a listing into a row, and it is shared: the crawler uses it for the lists in `data/`, the page for the ones it asks the Archive for when somebody wants more of a year. It also knows the calendar. American recordings enter the public domain every New Year, so `lastFree()` moves by itself and `opensOn(y)` tells the page what to count down to. The lists already contain the year that opens next. Two rules decide what is put forward. Half of the netlabel releases don't say when they came out; they go under the year they were uploaded, as files. And nobody who presses *play one* should be handed a slur or an obscenity: old titles with slurs are counted but not listed (`SLUR`), and netlabels that live on shock, titles of that kind and anything the Archive itself marks as not to be recommended are left out (`SHOCK`, `COARSE`).

A row of the timeline stands for a whole item. Which file to play is settled when it is played (`pickOne`: not the tuning, not the crowd, the same one all day). It is an ordinary track otherwise, so it can be liked, queued and shared like any other.

**The sheet** (`ui/tracks.js`) is one canvas, painted when what it shows changes. The needle, the numbers and the names are ordinary elements on top, so turning through the years paints nothing: a test counts the strokes. Each track is drawn at its own level, the loudest year reaching the edge, otherwise the cylinders would be invisible next to the CDs. The page says so.

**One year for the whole house** (`ui/when.js`). Turn the records to 1938 and the past broadcasts and the markets are at 1938 too. Every day it starts somewhere else.

## Radio

Two questions had to be answered before there was anything to draw: *which stations really play in a web page*, and *where are they?*

**The list** (`crawler/radio.mjs` → `data/radio.json`, about 770 KB compressed, loaded when the radio page is first opened). It starts from the 70,000 listings of Radio Browser. Listings of one station are merged, about 17,000 candidates are chosen so that every country, language, style and town has its share, and each is opened once the way a browser would: redirects are followed by hand, because one plain-http hop is enough for an https page to refuse a stream. (Streams on unusual ports are taken on the word of the directory's own daily check.) Hosts that refuse pages like this one stay out, SomaFM among them, and so do single files listed as stations: rips, jingles, "not available in your country". Addresses copied out of other players lose those players' names and tokens. What survives is stored in columns, sorted by address, so that neighbours share prefixes. `core/stations.js` packs and unpacks it and is used by both sides.

Several hundred Chinese stations are only reachable through a relay (Qingting) that is barely as fast as the sound itself from far away. `relayed()` knows its addresses: any other route goes first, and for listeners outside China stations without one are listed last and marked.

Each stream carries three flags: `CORS` (the page may read the samples, so the needles are real), `HLS`, and `TELLS` (its Icecast server says what is playing). Styles are a bit field, 26 groups made from a few thousand free-form tags. **Only ever append to `STYLES`**: the bits are positions in that list.

**Places** (`crawler/places.mjs`). Coordinates in the listing first, unless the same point occurs again and again, which means "somewhere in this country"; then a town in the station's name; then its state. Nationwide stations have a short table of their own (`homes.mjs`), because listings tend to put them wherever the person who added them lives. If only the country is known the dot goes to the capital and the page shows the country alone.

**The dial** (`ui/dial.js`) is one canvas on a Mercator sheet. The land is `data/land.bin`: horizontal lines with where they enter and leave land, 30 KB, thicker where it is night (`core/globe.js` works out the sun). It draws only while something moves: one to three milliseconds a frame for 3,700 places, since towns that fall together on screen become one dot. Letting go starts a damped spring with the speed of the hand, aimed at the nearest town with something to hear. `on.hush(x)` reports how far off station the needle is, and the engine fades the programme into noise (`audio/hiss.js`).

**What is on.** Radio has no common way to ask. `songSource()` recognises the platform from the stream's address (Zeno, laut.fm, radio.co, AzuraCast, Triton, Live365, Radiojar, Radio France, KEXP, NTS, Icecast) and `readSongs()` turns each answer into the same list. To support another platform, add a line to each.

**The past** (`crawler/airwaves.mjs` → `data/airwaves.json`). Only recordings with a free licence, in the public domain, or put there by the station itself. Two kinds of channel are made from them. A *clock day* (WJSV 1939, NBC on D-Day) follows the listener's own clock. A *loop* takes the time since 1970 modulo its length. `onNow()` answers both, so everybody who tunes in hears the same moment and nothing has to be coordinated. The archives of single stations are asked for live, a day or a page at a time.

## Markets

**History** (`crawler/markets.py` → `data/markets/*.json`). Monthly series, each as a start month and a list of numbers. Older sources are joined to newer ones by scaling them where they overlap (`splice`), never by inventing what lies between: London from 1709 is the Bank of England's series continued with the OECD's, New York from 1815 is Yale's old price index continued with Shiller's. Yearly data from before the 1950s are kept apart in `long.json`, because their licence is a different one (CC BY-NC-SA 4.0), and are put in front of the monthly ones when a page opens (`points()` in `core/markets.js`). Germany's prices between 1914 and 1923 are left out, since a line through the hyperinflation says nothing; `stats()` finds the worst fall and how long it took to recover.

Two rules about sources: they have to allow reuse, and the numbers have to match what is known. The unit tests check a few against the books: the bubble of 1720, −85 % from September 1929 to June 1932 and back in September 1954.

**Now** (`core/quotes.js`). `THINGS` lists 56 instruments and where each one comes from. Prices arrive over two WebSockets (Kraken, Hyperliquid) with polling as the fallback, and are posted to the page at most four times a second; reference rates (Coinbase) are asked for once a minute. Hyperliquid allows a limited number of questions a minute, so they go through a queue, in which the chart somebody is waiting for overtakes the small lines. Everything there that looks like an index, a bond or a share is a contract that follows it, and the page says so beside the number. The official indices are shown in TradingView's own window.

To add an instrument: one line in `THINGS`, and its name as `q_…` in both languages in `i18n-archive.js`. A test complains if one is missing.

**What surrounds a price** is in `macro.json` and answered by `mkAround({ land })`: shares sold, what the central bank asks, inflation, CAPE, recessions. Volume before 1966 is the New York Stock Exchange's own count from the NBER's history; after 1975 it is the World Bank's value of a whole year. The two are different things, so each has its own height and says its unit; nothing is drawn for the years between, for which no open source was found.

### The chart

`ui/chart.js` draws every chart on the site: one time axis, a large pane for the price, small ones under it, one hair-line through all of them. A page hands it marks (`line`, `bars`, `candles`, `band`) and functions that say in words what there is at a moment; `core/ta.js` works out averages, MACD, Bollinger bands, RSI and drawdown.

**One scale, and it stays put.** Series that have nothing in common, share prices of two countries, an exchange rate and gold, can only be laid over each other if they start from the same point. The first version made every line 100 *at the needle*, which is what many sites do: turn the needle and all the lines jump against each other, and a reader has to find his place again. Now the common month belongs to the stretch of time that is shown (its beginning, or the first month all lines have) and nothing the needle does can change it. Somebody who wants another month to be 100 presses the button for it, and the lines glide there: a factor is a shift on a log scale, so only one number per line has to move. The browser test drags the needle across the chart and compares every scale at every step.

**What it costs.** Three centuries by the month are seven points to a pixel. A stroke through them took 4 ms a line. Laid down column by column, each column a rectangle from the lowest to the highest point in it, the picture is the same and takes 0.6. The needle, the numbers, the lit occasion and the newest price are elements on top, so dragging paints nothing. View, scale and base ease towards where they should be in one loop (`_advance`), which can change its mind at any time and stops when everything has arrived.

### Nordea's funds

**Where the numbers come from** (`core/funds.js`). Nordea's page "Funds Now" is made by a service that answers any web page (`fundsnow.os.fundconnect.com`, two questions: `NordeaFundList` for all funds, `NordeaWEB-FundFactSheet` for one). The reader's browser asks it directly. Nordea's terms don't allow its content to be stored or published again, so there is no crawler, no file in `data/` and no scheduled job for this, and a unit test fails if one appears. The list is 4.6 MB, because it comes with two hundred fields a class, twice over; `read()` keeps about 100 KB of it, in that browser's own cache for two hours (`bobine-funds`). While it arrives, `tell` in `core/http.js` counts the bytes for the bar on the page. The service allows 100 questions in 15 minutes.

**One line for one fund.** The list has 217 share classes. `classOf()` splits a full name into fund and class, `fold()` puts classes of one fund together. In front stands the class that keeps its payouts, asks for the least money and costs the least. Classes hedged against currencies move differently and stay on their own.

**What the figures mean.** Everything is asked for in euro. Returns include payouts, and running costs are already taken off. The cost shown is the one in the EU cost template (`emtv4_07100`), which is the one Nordea shows; `Global_OCF` differs from it for some funds. A fee that starts later is only in the small print, where `feeLater()` finds it.

**The day in short** (`summary()`). The day is the one most funds were priced on; the others are counted and left out. Every fund counts once. The headline is a rule: three in four is *across the board*, less than a twentieth of a per cent is *hardly moved*. `fnDay()` adds what a dozen prices did between the banking day before and that day, the same readings as on the page of live prices, and headlines published on it. None of it recommends anything, and it should stay that way.

**A line of thirty years with points for one.** The service gives about four hundred points for any stretch, so daily prices only for the last year. `splice()` joins a finer line to the coarse one, brought to the same height on the last day, where both have a real price; choosing a shorter stretch asks for a finer line once. All lines of a chart count from one day on which every one of them has a price (`startOf()`), so the returns on it are those Nordea states. What is worked out from the coarse part, such as the deepest fall, is marked *about*.

**Looking back at saving** (`saving()`) buys on the first of every month at the price between the two nearest points. The yearly rate is the one that turns all payments into the final value.

## The news

What is needed is not everything that was in the papers, but what helps to read a chart: money and the affairs of states. Three kinds, all in `data/news/` and read by `core/news.js` a few years at a time.

**Occasions** (`events.json`, by hand). A hundred moments when prices moved a lot and somebody can say why: what happened, why it moved prices, which series moved between which months, and where to check it. The percentages are not written there. The page works them out from the site's own series, so text and chart cannot disagree, and the test for it reads every one. `k` holds words people may search for that the text doesn't use.

**Clippings** (`crawler/papers.py`). The *American Stories* data set found the articles on the scanned front pages of Chronicling America and read them by machine. The crawler reads about 500 MB of each year from 1870 to 1963 and gives every article points: subjects in its headline, words that many papers used that day and few used that year, a dateline from a capital, size and place on the page, how well the machine could read it. A dozen a month stay, spread over the days and over the papers. Crime pages, cattle prices and advertisements by banks are left out, and so is the language some of those papers used for people. What is stored is an address: which page, and which rectangle of it. The Library of Congress cuts the picture out of the scan when it is asked for (`cutting()` in `ui/brief.js`).

**The chronicle** (`crawler/wikidump.py`, `crawler/chronicle.mjs`). Wikipedia's pages of months, days and years, in English and Chinese, from its public dump. `core/chronicle.js` turns wiki text into plain lines with the paper that reported them, and weighs each line (`weigh`: money, states, or neither). It runs in the page as well, for the days since the snapshot.

**Today.** Headlines come straight from the feeds of papers that let a web page read them; only titles and links are shown, and nothing is kept. `ABOUT` maps words to subjects, which is how a headline finds its instrument (`relevant`), and `stories()` puts reports of the same thing together. `core/reading.js` looks at a dozen prices and says what their moving together usually means: shares down and yields up, the dollar up and gold down. These are fixed rules with fixed sentences, and the page says so. To add one: a line in `reading()`, its sentence as `rd_…` in both languages.

**Search** (`nwFind`) goes through the same files from the year at hand outwards and streams what it finds; all of it takes about 150 ms once loaded. A Chinese question is also asked in English, with the words the papers of the time used (`ENGLISH`). Several words have to stand near each other.

## The picture paper

A page of two halves: what happened today, and what has nothing to do with it. One rule holds it together. **Colour is for photographs of the day.** Everything out of the archives, file photographs and the pictures of the entries, is printed in one ink on the colour of the paper, and shows its own colours when somebody points at it (or, without a mouse, has it in the middle of the screen). So nobody can take a picture from the files for one of the event, and photographs from a hundred cameras look like one publication.

**The upper half** (`core/pictorial.js`) is made up by the reader's own browser; there is no job that builds it. `PRESS` lists the feeds, all of them open to web pages. A story's points come from its place in the feed, its age, what it is about (`weigh`, as in the chronicle) and whether it brings a photograph. Wikipedia adds what its editors put on the front page (`box`) and the lines of the chronicle for these days. `makeUp()` then does what an editor would: the same story from two papers becomes one, a subject comes twice at most, no paper fills the page, comment and puzzles stay out, and it opens with a photograph of the day if one of the first stories has one. The papers don't wait for Wikipedia longer than a second and a half; the page goes out and is made up again when the rest is there, unless somebody has begun to read.

A press photograph is shown as the feed delivers it: whole, in colour, with the photographer's name, from the paper's own server, and nothing of it is kept. For a story without one there are two sources. Wikipedia's free picture of the event is taken if `photo()` believes it is a photograph and Commons says who made it. Failing that comes **the morgue**, the drawer of file photographs every newspaper has (`core/morgue.js`): 193 subjects, each a pattern in two languages with a weight, and 335 pictures of places and things, never of people. A picture that shows a certain place names it (`@usa` in `crawler/plates/files`) and goes only with stories from there or from nowhere in particular: the first version put the wall at Tijuana beside a battle on the border of Sudan. Patterns count only where a word begins, or every *cooperation* gets a microphone for its *opera*; `tests/pictorial.test.mjs` keeps a list of such accidents.

Earlier days come out of the chronicle alone (`mzDay`), back to 2003, when Wikipedia's pages of days begin. Wikipedia asks a busy address to come back later now and then; `patient` requests do (`core/http.js`), and if it stays out of reach an earlier day is made from the lines kept in `data/news` (`shelf`).

**Rows without a cut.** Pictures side by side share one height, so their widths are their shapes, and a row is a grid whose columns are those numbers. `justify()` weighs every way of dividing the pictures into rows. It is given what the shapes of a row should add up to, as a rhythm: `3 4.5 4.5` makes a pair of large ones and then threes. Only a step in the width of the page changes it.

**The lower half** (`core/draw.js`) falls open at seven entries from seven fields. The day decides, not the server: the pool is shuffled with a seed for its round and dealt out so that no field comes twice on a page and every entry comes once before any comes again. *Seven more* is really random but starts from those not seen for longest. `arrange()` looks at the shapes of the seven pictures and finds each its place: the widest lies across the page, the tallest stands, one that can stand it becomes round.

**The entries** are written by hand in `crawler/plates/*.txt`, one paragraph each, in both languages: what it is, one line on what else it says, a picture, and two other entries to go on to. `crawler/plates.py` asks Commons for the author and the licence of every picture, refuses what is not free, tidies the names, and makes a small grey copy of each (2.7 MB in all) for the index and for the moment before the large one arrives. To add an entry, write a paragraph and run it. The unit tests check that every field, link, subject, licence and copy is there.

Pictures come from `thumb.wikimedia.org`, which serves seven widths and refuses any other (`STEPS` in `core/plates.js`).

## Colours

All colours are in `css/ink.css`, twice: daylight, blue and white, and the lamp, black and orange. No other file names one. When somebody picks an accent, `core/ink.js` turns the whole set to it in OKLCH: every colour keeps its lightness and moves its hue and strength with the accent, so what could be read before can still be read. A list of pairs (`READ`) says what stands on what and how much contrast it needs; where a hue comes out too weak, it is moved until it isn't. The unit test tries the extremes.

`theme.js` puts the result on `<html>` as custom properties and leaves a copy in `localStorage`, which the small script in `<head>` reads before the first paint. Whatever is painted by hand listens for the event `inkchange`: charts, the dial, the timeline, drawn covers, TradingView's window.

## Sound

`audio/engine.js` owns two pairs of `<audio>` elements and one `<video>`.

- The **CORS pair** runs through Web Audio: per-channel meters, tone, mono, fades.
- The **plain pair** is for hosts without CORS headers. They play fine, but the browser hides the samples, so the needles are indicative and tone is unavailable. A CORS load that fails is retried plainly before anything else.
- In each pair one element plays while the other preloads the next track. That is the whole trick behind gapless playback.
- **Live streams** use the same two pairs. Segmented ones go through hls.js even where the browser has its own player: that one refuses the packed AAC many stations send, and hides the samples.
- The **video element** plays film soundtracks. Showing the picture just reveals it.
- **Official players** implement the same small interface (`play`, `pause`, `seek`, `time`, `duration`, `volume`) in `audio/embeds.js`.

**The Internet Archive's detour.** `archive.org/download/…` answers with a redirect to the machine that holds the file. That costs half a second at every start and every jump, and it breaks metering in Safari: after a redirect to another host WebKit drops the byte range it was asking for, receives the whole file and refuses it. So `tracksOf()` notes the machine named in the item's metadata (`variant.direct`), the engine goes there first and falls back to the front door if the file has moved. The address isn't stored, because items do move. Where it isn't known, WebKit looks the way up with a `HEAD` request before loading.

When a copy fails, the order is: next format, same recording from another source, fresh links from the same source, next track. A load that receives no data for 14 seconds counts as failed.

**Torrents.** `core/formats.js` parses the file itself. If it names a web seed, files stream from there over HTTPS. Only otherwise is WebTorrent loaded; `sw.js` then turns its pieces into a normal seekable stream. Browsers can only reach WebRTC peers.

## The machine

The first version redrew one large SVG sixty times a second. Now it is drawn once, and only the parts that move are separate layers, moved by `transform` alone:

| Part | How it moves |
| --- | --- |
| Reels | One endless `element.animate()` rotation each, on the compositor. We only steer `playbackRate` (ω = v / r), so they keep turning even when the page is busy |
| Tape packs | `scale()`, from r = √(r₀² + p·(r₁² − r₀²)) |
| Needles | A damped spring per channel, worked out some 50 ms at a time and handed over as a short `element.animate()` |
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

The needles used to be turned by script on every frame. That looks cheap and isn't: whenever a script changes a rotation, Chrome sorts the entire page into layers again, and the bill grows with the page. Now each path is computed a fifth of a second ahead and replaced about twenty times a second, or at once when the level jumps. A new level takes effect 16 ms after it is read, so the old and the new path agree at the moment they change places and there is no jump.

When nothing moves, the loop drops to seven checks a second; in a hidden tab, one.

### The new pages

Same rule: what moves is moved by `transform`, and a canvas is painted when its content changes. Frames per second in headless Chrome with software rendering and a record playing, on a desktop window and in a phone-sized one with the processor slowed down four times:

| | desktop | phone, 4× slower |
| --- | --- | --- |
| Turning through the years | 60.0 | 57.8 |
| Another size of label (every wave changes shape) | 58.3 | 42.5 |
| Prices ticking, three panes of candles | 60.0 | 59.8 |
| Dragging through three centuries, four lines and three panes | 60.0 | 53.5 |
| Another stretch of time | 58.0 | 40.0 |
| Leafing through the news year by year | 59.7 | 32.0 |
| Scrolling through the picture paper while its photographs arrive | 58.0 | 57.9 |
| Seven other entries, four times in a row | 53.5 | 54.3 |

Two things that helped more than any cleverness in the drawing: sections that are off screen are left out of layout and paint (`content-visibility`, at the end of `css/motion.css`), which was worth ten frames a second on the slow phone, and the long lists of a year are only built when somebody stays with it.

### What moves, and why

Everything in `css/motion.css` answers something somebody did. A page beside the last one comes in from its own side, and between the two halves of an archive the heading stays and only the line under it moves over (`enter()` in `ui/router.js`). Charts and news need room, so there the machine steps aside: the page is laid out once, and the deck and the edge of the library glide to their places by transform (`room()`). Big years turn on drums like the counter of the machine. A chart draws itself from left to right the first time. A clipping grows into the article. The lamp takes a second to catch. With *reduce motion* switched on, all of it is still.

### One name, one meaning

The class names of all pages share one space. The radio's map once shrank to 22 pixels while a hand was on it, because it was given the class `drag` for that moment and so was the handle of a row in the queue. The picture was right again as soon as the hand let go, which is when everybody looked. Two lessons: a state on a component gets a name nothing else uses (`turning`), and the browser test now looks at *every frame* of a movement, not only at the end of it. The picture paper ran into the same thing with `band` and `flip`, so a unit test now compares its class names with every other stylesheet.

## Offline

When `sw.js` installs, it walks from `index.html` along every import, stylesheet and font reference and stores what it finds, so one visit is enough for the app to open without a connection. The large lists are left out of that and kept once they have been used: every year, market and region you have looked at is still there without a connection. (A file is found if its address is written out in full, as the two files of the timeline are in `core/records.js`.) App files are still checked against the server first on every visit. Change `CACHE` when you release.

## Storage and privacy

Settings are in `localStorage`, so the first paint already knows them. Playlists, likes, history, the queue and offline tapes are in IndexedDB; the list of funds is in the cache `bobine-funds` for two hours. Nothing is sent anywhere.

A share link is `#r=` + `z` + base64url(deflate-raw(JSON)). Tracks are stored as short stubs, `[code, id, title, artist, seconds, extra]`, and rebuilt by `core/share.js`. Codes are never reused, so old links keep working. Because anyone can craft a link, stubs can only produce `https:` addresses and official player ids.

All text from outside is inserted as text. `ui/dom.js` drops link addresses that aren't `http(s)`, `#`, `magnet:` or `blob:`, and a Content Security Policy in `index.html` limits scripts and frames to a short list of hosts. If you change the inline script in `<head>`, update its hash there.

## The crawler

`crawler/crawl.mjs` reads `seeds.txt`, visits each site politely (`polite.mjs`: robots.txt, one request at a time per host, 1.5 s apart, stop at the first 429) and writes `data/index.json`, about 260 KB compressed. The worker loads it on the first extended search and scans it in memory.

Audio is never copied. One request per site checks that a browser can play from it and whether it sends CORS headers.

The radio page has three more scripts, described under [Radio](#radio): `radio.mjs`, `airwaves.mjs` and `land.mjs`. The timeline has two, which need each other: `records.mjs` finds the labels that can be heard, `pressings.mjs --also <cache>/heard.json` keeps those however small they are, and `records.mjs` once more learns how big each one is. `markets.py` rebuilds the market history from scratch in under a minute. The news has three, described under [The news](#the-news). The picture paper has one, `plates.py`, to be run after its entries have been changed. The workflow `crawl.yml` runs `radio.mjs` every Monday and the timeline's and the markets' scripts on the 6th of each month, when the new Discogs dump is out. What they write has to pass the unit tests before it is committed. Two hosts treat GitHub's machines differently from others: Discogs refuses them, so the counts keep their last state there and have to be renewed on somebody's own computer, and many stations don't answer them in time, so a station from the last list only leaves it when its server clearly says no. A commit made by a workflow doesn't make GitHub Pages publish, so the last step asks for it. The other scripts, the news among them, wait for somebody to press the button or to run them.

## Tests

- `tests/core.test.mjs`: parsing, ranking, share links, torrents, licence rules, station names, places, the clock of the past channels, crawler. Plain Node.
- `tests/archive.test.mjs`: listings of records, the packed counts, whether the published numbers add up, public-domain dates, market statistics, names in both languages.
- `tests/news.test.mjs`: indicators, wiki text, headlines, search, the readings, every occasion against the numbers, the news files against their index, colours and contrast.
- `tests/pictorial.test.mjs`: the daily draw, rows of pictures, feeds, how a page is made up, which file photograph goes with what, class names, and every entry with its links and licences.
- `tests/funds.test.mjs`: names and share classes, the day in short, banking days, joining lines, the monthly sum, reading and what happens when it fails. All figures in it are made up.
- `tests/e2e.py`: a real browser with every service faked, covering the timeline, labels, live and past markets, the funds, the news, the picture paper, colours, search, gapless playback, pages, the dial and the past channels, sharing, local files, reload, phone layout and opening without a connection. It also fails on any page error, policy violation or missing word. It runs in Chromium; the archive pages, dragging and playback have also been tried in WebKit and Firefox by hand.
