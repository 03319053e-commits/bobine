// Unit tests: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchScore, norm, coreTitle, stripHtml, isGenre } from '../app/core/text.js';
import { rankVariants, badgeText, hasLossless } from '../app/core/quality.js';
import { chaptersFrom, parseM3U, parsePLS, parseXSPF, parseFeed, parseTorrent, parseMagnet, seedUrl } from '../app/core/formats.js';
import { recognise, mediaFrom, urlsIn } from '../app/core/links.js';
import { Pool, ArtistPool, scoreItem } from '../app/core/rank.js';
import { licenseFromCode, licenseFromUrl, artist } from '../app/core/model.js';
import { toStub, fromStub, reelPayload, readReel, encodePayload } from '../app/core/share.js';
import { torrentAlbum } from '../app/core/torrents.js';
import { tracksOf, lineageOf, mapItem } from '../app/core/sources/archive.js';
import { filesToVariants } from '../app/core/sources/peertube.js';
import { scanPage, rowsToTracks, feedAlbum } from '../app/core/api.js';
import { SOURCES } from '../app/core/sources/index.js';
import { SOURCE_INFO } from '../app/core/sources/info.js';
import { isRip, isMasked, namesKnown, titledKnown, trustItem, trustEpisode } from '../app/core/trust.js';
import { COMPOSERS, composerOf, composerIn, formOf, isBy, pieceBonus } from '../app/core/composers.js';
import { translateLocal } from '../app/core/lang.js';
import { readFileSync } from 'node:fs';
import { parseRobots, allowed } from '../crawler/polite.mjs';
import { parseRelease, releaseLinks, licence, siteName } from '../crawler/faircamp.mjs';
import { pack, unpack, dedupe } from '../crawler/crawl.mjs';

test('the interface lists the same sources as the search worker', () => {
  assert.deepEqual(SOURCES.map(({ id, name, range }) => ({ id, name, range })), SOURCE_INFO);
});

test('text matching', () => {
  assert.equal(norm('Björk – Jóga!'), 'bjork joga');
  assert.ok(matchScore('grateful dead', 'Grateful Dead') >= 0.99);
  assert.ok(matchScore('bach cello', 'Cello Suite No. 1', 'J. S. Bach') > 0.6);
  assert.ok(matchScore('bach cello', 'Lofi beats', 'Someone') < 0.2);
  assert.ok(isGenre('lofi') && isGenre('Lo-Fi') && isGenre('jazz') && !isGenre('Miles Davis') && !isGenre('Beethoven Symphony 5'));
  assert.equal(coreTitle('Blue in Green (Remastered 2015)'), coreTitle('Blue In Green'));
  assert.equal(stripHtml('<p>a &amp; b<br>c</p>').replace(/\s+/g, ' ').trim(), 'a & b c');
});

const v = (id, x) => ({ id, url: `https://x/${id}`, codec: 'MP3', mime: '', cors: true, ...x });
test('ranking copies by quality', () => {
  const list = [v('a', { kbps: 128 }), v('b', { kbps: 320 }), v('c', { codec: 'FLAC', lossless: true, bits: 16 }), v('d', { codec: 'FLAC', lossless: true, bits: 24 })];
  assert.deepEqual(rankVariants(list, 'lossless').map((x) => x.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(rankVariants(list, 'high').map((x) => x.id), ['b', 'a', 'd', 'c']);
  assert.equal(rankVariants(list, 'eco')[0].id, 'a');
  // a transcode of a 128k original must not outrank it
  assert.equal(rankVariants([v('t', { kbps: 320, q: 128, derived: true }), v('o', { kbps: 128 })], 'high')[0].id, 'o');
  // the same file on a server beats the peer-to-peer copy
  assert.equal(rankVariants([v('p', { lossless: true, codec: 'FLAC', torrent: {} }), v('w', { lossless: true, codec: 'FLAC' })], 'lossless')[0].id, 'w');
  assert.equal(badgeText(v('x', { codec: 'FLAC', lossless: true, bits: 24 })), 'FLAC 24');
  assert.equal(badgeText(v('x', { kbps: 185, est: true })), 'MP3 ≈185');
  assert.ok(hasLossless({ kind: 'track', variants: list }));
});

test('tracklists', () => {
  const c = chaptersFrom('00:00 Intro\n03:20 Artist - Song\n1:02:10 Last one', 5000);
  assert.deepEqual(c.map((x) => x.at), [0, 200, 3730]);
  assert.equal(c[1].title, 'Artist - Song');
  assert.equal(chaptersFrom('Call 12:30 tomorrow'), null);
});

test('playlist files', () => {
  const m = parseM3U('#EXTM3U\n#EXTINF:123,Artist - Title\nsong.mp3\n#EXTINF:-1,Radio\nhttps://r.example/live', 'https://x.example/a/list.m3u');
  assert.equal(m[0].url, 'https://x.example/a/song.mp3');
  assert.equal(m[0].duration, 123);
  assert.equal(m[1].title, 'Radio');
  assert.equal(parseM3U('#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nseg1.ts', 'https://x/'), null); // HLS, not a playlist of songs
  assert.equal(parsePLS('[playlist]\nFile1=https://a/b.mp3\nTitle1=T\nLength1=9')[0].title, 'T');
  assert.equal(parseXSPF('<playlist><trackList><track><location>https://a/b.ogg</location><title>T &amp; U</title><duration>61000</duration></track></trackList></playlist>')[0].duration, 61);
  const own = parseM3U('#EXTM3U\n#EXTINF:1,x\n#BOBINE:["a","82oW3","Water Dungeon","RAC",161]\nhttps://a/b');
  assert.equal(rowsToTracks(own)[0].key, 'audius:82oW3');
});

test('feeds', () => {
  const f = parseFeed('<rss xmlns:itunes="x"><channel><title>Show</title><itunes:author>Me</itunes:author><item><title>One</title><enclosure url="https://a/1.mp3" type="audio/mpeg" length="5"/><itunes:duration>1:01</itunes:duration><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>', 'https://a/feed.xml');
  const { tracks, album } = feedAlbum(f, 'https://a/feed.xml');
  assert.equal(album.title, 'Show');
  assert.equal(tracks[0].duration, 61);
  assert.equal(tracks[0].date, '2026-12-01');
});

test('links', () => {
  const r = (u) => recognise(u);
  assert.deepEqual([r('https://youtu.be/abc?t=30').provider, r('https://youtu.be/abc?t=30').start], ['youtube', 30]);
  assert.equal(r('https://www.youtube.com/watch?v=abc&list=PL1').list, 'PL1');
  assert.deepEqual(r('https://archive.org/details/gd1977-05-08'), { type: 'album', src: 'archive', id: 'gd1977-05-08' });
  assert.equal(r('https://hearthis.at/dj/set-1/').type, 'stub');
  assert.equal(r('magnet:?xt=urn:btih:abc').type, 'magnet');
  assert.equal(r('https://a.example/x.torrent').type, 'torrent');
  assert.equal(r('https://a.example/music/song.FLAC').type, 'file');
  assert.equal(r('https://a.example/feed').type, 'feed');
  assert.equal(r('javascript:alert(1)'), null);
  assert.equal(r('grateful dead'), null);
  assert.equal(mediaFrom('https://bandcamp.com/album/x')?.src, undefined);
  assert.deepEqual(urlsIn('see https://a.b/c). And <https://d.e/f>.'), ['https://a.b/c', 'https://d.e/f']);
});

test('merging the same recording from two places', () => {
  const p = new Pool(); const q = [{ q: 'song', w: 1 }];
  const t = (src, extra) => ({ kind: 'track', key: `${src}:1`, src, origin: src, title: 'Song', artist: 'Band', duration: 200, variants: [], ...extra });
  assert.equal(p.add(t('audius'), scoreItem(t('audius'), q, 0, 5)), true);
  assert.equal(p.add(t('hearthis', { duration: 201 }), scoreItem(t('hearthis'), q, 0, 5)), false);
  assert.equal(p.size, 1);
  assert.equal(p.list()[0].alts.length, 1);
  p.add(t('wavlake', { duration: 260 }), scoreItem(t('wavlake'), q, 0, 5)); // another version, not a duplicate
  assert.equal(p.size, 2);
});
test('one artist, several sources', () => {
  const p = new ArtistPool();
  p.add(artist('audius', '1', 'RAC', { origin: 'Audius', followers: 10 }), { score: 5, match: 1 });
  p.add(artist('archive', 'n:RAC', 'rac', { origin: 'Internet Archive', count: 4 }), { score: 5, match: 1 });
  const [a] = p.list();
  assert.equal(a.refs.length, 2);
  assert.equal(a.name, 'RAC');
});

test('licences', () => {
  assert.equal(licenseFromUrl('http://creativecommons.org/licenses/by-nc-sa/3.0/us/'), 'CC BY-NC-SA 3.0');
  assert.equal(licenseFromCode('cc-by-4.0'), 'CC BY 4.0');
  assert.equal(licenseFromCode('cc0'), 'CC0');
});

test('share links: every source survives a round trip', async () => {
  const stubs = [['a', '82oW3', 'T', 'A', 161], ['i', 'item', 'T', 'A', 300, 'dir/file 1.flac'], ['j', '99', 'T', 'A', 10, '5'], ['r', 'uuid', 'R', 'CH', 0, ['https://s/x', 'AAC', 192]], ['h', 'dj/set', 'T', 'A', 9], ['v', 'id', 'T', 'A', 9], ['f', '12', 'T', 'A', 9], ['l', 'jukebox-1', 'T', 'A', 9], ['p', 'host.tv/uuid', 'T', 'A', 9], ['d', '77', 'T', 'A', 9, 'https://p/e.mp3'], ['u', 'https://a.b/c.mp3', 'T', 'A', 9], ['e', 'abc', 'T', 'A', 9, ['youtube', 0, 0]], ['w', 'File.ogg', 'T', 'A', 9], ['k', 'film', 'T', 'A', 9], ['n', 'F.webm', 'T', 'A', 9]];
  const tracks = stubs.map(fromStub);
  assert.ok(tracks.every(Boolean));
  const back = await readReel(await reelPayload('歌单 ♪', tracks));
  assert.equal(back.name, '歌单 ♪');
  assert.deepEqual(back.tracks.map((t) => t.key), tracks.map((t) => t.key));
  assert.deepEqual(back.tracks.map((t) => toStub(t)[0]), stubs.map((s) => s[0]));
});
test('share links made by version 1 still open', async () => {
  const old = await encodePayload({ v: 1, n: 'Old', t: [['i', 'OpenGoldbergVariations', 'Aria', 'Kimiko Ishizaka', 300, 'x.flac'], ['c', '1', 'cc', 'm', 60, 'https://ccmixter.org/content/a/b.mp3']] });
  assert.equal((await readReel(old)).tracks.length, 2);
});
test('share links cannot smuggle in addresses', () => {
  assert.equal(fromStub(['u', 'javascript:alert(1)', 't']), null);
  assert.equal(fromStub(['u', 'data:text/html,x', 't']), null);
  assert.equal(fromStub(['e', 'https://evil.example/', 't', '', 0, ['bandcamp', 0, 0]]), null);
  assert.equal(fromStub(['e', 'x', 't', '', 0, ['evil', 0, 0]]), null);
  assert.equal(fromStub(['u', 'http://a.b/c.mp3', 't']).variants[0].url, 'https://a.b/c.mp3');
});

// ---- torrents --------------------------------------------------------------------------
const enc = (x) => (typeof x === 'number' ? `i${x}e` : typeof x === 'string' ? `${Buffer.byteLength(x)}:${x}` : Array.isArray(x) ? `l${x.map(enc).join('')}e` : `d${Object.keys(x).sort().map((k) => enc(k) + enc(x[k])).join('')}e`);
test('torrents stream from their web seed when they have one', async () => {
  const t = await parseTorrent(new Uint8Array(Buffer.from(enc({ announce: 'wss://t', 'url-list': ['https://seed.example/dl/'], info: { name: 'Live Tape', 'piece length': 16384, pieces: 'x'.repeat(20), files: [{ length: 100, path: ['d1', '01 First.flac'] }, { length: 50, path: ['d1', '01 First.mp3'] }, { length: 10, path: ['notes.txt'] }] } }))));
  assert.match(t.hash, /^[0-9a-f]{40}$/);
  const { tracks, album, magnet } = await torrentAlbum(t);
  assert.equal(album.title, 'Live Tape');
  assert.equal(tracks.length, 1); // the same song in two formats
  assert.equal(tracks[0].title, 'First');
  const best = rankVariants(tracks[0].variants, 'lossless')[0];
  assert.equal(best.url, 'https://seed.example/dl/Live%20Tape/d1/01%20First.flac');
  assert.ok(tracks[0].variants.some((x) => x.torrent && !x.url));
  assert.equal(parseMagnet(magnet).hash, t.hash);
  assert.ok(seedUrl('https://seed.example/dl/', t, t.files[0]).startsWith('https://seed.example/dl/Live%20Tape/'));
});

// ---- sources ------------------------------------------------------------------------------
test('Archive items: one track per recording, every format listed', () => {
  const files = [{ name: 'a01.flac', source: 'original', format: 'Flac', title: 'One', track: '1', length: '61.5', size: '9000000' }, { name: 'a01.mp3', source: 'derivative', original: 'a01.flac', format: 'VBR MP3', length: '61.5', size: '1500000' }, { name: 'a01.png', source: 'derivative', original: 'a01.mp3', format: 'PNG' }, { name: 'a02.flac', source: 'original', format: 'Flac', title: 'Two', track: '2', length: '01:02' }];
  const t = tracksOf('item', { metadata: { title: 'Show', creator: 'Band', collection: ['Band', 'etree'], mediatype: 'etree', date: '1977-05-08' }, files });
  const d = tracksOf('item', { d1: 'ia600106.us.archive.org', dir: '/1/items/item', metadata: { title: 'Show', creator: 'Band', collection: ['Band', 'etree'], mediatype: 'etree' }, files })[0].variants[0]; assert.ok(d.direct.startsWith('https://ia600106.us.archive.org/1/items/item/') && d.url.startsWith('https://archive.org/download/item/'));
  assert.equal(tracksOf('item', { d1: 'evil.example', dir: '/1/items/item', metadata: {}, files })[0].variants[0].direct, undefined, 'only ever a machine of the Archive');
  assert.equal(t.length, 2);
  assert.deepEqual(t[0].variants.map((x) => x.codec), ['FLAC', 'MP3']);
  assert.equal(t[0].wave.url, 'https://archive.org/download/item/a01.png');
  assert.equal(t[1].duration, 62);
  assert.deepEqual(t[0].artistRef, { src: 'archive', id: 'c:Band' });
});
test('signal path from recording notes', () => {
  assert.deepEqual(lineageOf({ lineage: 'Schoeps mk4 > Nagra IV-S @ 7.5ips > DAT > CDR > FLAC' }), ['Schoeps mk4', 'Nagra IV-S @ 7.5ips', 'DAT', 'CDR', 'FLAC']);
  assert.equal(lineageOf({ description: 'A lovely evening -> we had fun' }), null);
  assert.equal(mapItem({ identifier: 'x', title: 'T', collection: ['78rpm', 'georgeblood'], format: ['Flac'] }).license, 'Public domain');
});
test('PeerTube prefers the sound-only file', () => {
  const { variants, picture } = filesToVariants({ duration: 100, files: [], streamingPlaylists: [{ playlistUrl: 'https://v/m.m3u8', files: [{ fileUrl: 'https://v/720.mp4', resolution: { id: 720 } }, { fileUrl: 'https://v/a.mp4', resolution: { id: 0 }, size: 1e6 }] }] });
  assert.equal(variants[0].url, 'https://v/a.mp4');
  assert.equal(picture, 'https://v/720.mp4');
});
test('an ordinary web page with audio on it', () => {
  const { tracks, feeds, title } = scanPage('<title>My band</title><link rel="alternate" type="application/rss+xml" href="/feed"><a href="songs/One%20Song.mp3">Listen</a><a href="/two.ogg">Second song</a><audio src="three.flac"></audio>', 'https://band.example/music/');
  assert.equal(title, 'My band');
  assert.deepEqual(tracks.map((t) => t.title).sort(), ['One Song', 'Second song', 'three']);
  assert.deepEqual(feeds, ['https://band.example/feed']);
});

// ---- whose licence counts --------------------------------------------------------------------
test('commercial albums labelled "public domain" by a stranger are left out', () => {
  const known = new Set(JSON.parse(readFileSync(new URL('../data/known.json', import.meta.url))).names);
  const cc = (x) => `https://creativecommons.org/${x}`;
  const no = [
    { title: 'Kid A [[ Full Album ]]', creator: 'Radiohead', licenseurl: cc('licenses/by-nc-nd/4.0/'), collection: ['folksoundomy_audio_y2k', 'folksoundomy'] },
    { title: 'Bitches Brew', creator: 'MIles Davis', date: '1970-03-30', licenseurl: cc('publicdomain/zero/1.0/'), collection: ['opensource_audio'] },
    { title: 'In Rainbows (16 bit 44.1khz) wav', creator: ['Radiohead', 'Nigel Godrich'], licenseurl: cc('publicdomain/zero/1.0/'), collection: ['opensource_audio'] },
    { title: 'Nils Frahm - Encores One vinyl rip', creator: 'Nils Frahm', licenseurl: cc('publicdomain/zero/1.0/'), collection: ['the-vinyl-box', 'hifidelity'] },
    { title: '[CDRIP] Chinese Music CD: GREATEST HITS', creator: 'Polydor', licenseurl: cc('licenses/by-nc-nd/4.0/'), collection: ['opensource_audio'] },
    { title: 'Some 1938 shellac', creator: 'Benno Moiseivitch', date: '1938', licenseurl: cc('licenses/by-nc-sa/3.0/'), collection: ['78rpm', 'audio_music'] },
    { title: 'Radiohead - Creep', creator: 'uploader99', licenseurl: cc('licenses/by/3.0/'), collection: ['opensource_audio', 'community'] },
  ];
  const yes = [
    { title: 'Live at Davis Park', creator: 'Miles Nielsen', collection: ['MilesNielsen', 'etree'] },
    { title: 'Miles Davis With Thomas Park', creator: 'Thomas Park', licenseurl: cc('licenses/by-nc-nd/4.0/'), collection: ['treetrunk', 'netlabels'] },
    { title: 'LOFI AMBIENT SONGS !', creator: 'Loyalty Freak Music', date: '2021-07-22', licenseurl: cc('publicdomain/zero/1.0/'), collection: ['opensource_audio', 'community'] },
    { title: 'Creep (Radiohead Cover)', creator: '', licenseurl: cc('licenses/by-nd/3.0/'), collection: ['opensource_audio', 'community'] },
    { title: 'Radiohead - Creep (piano cover)', creator: 'Hugo', licenseurl: cc('licenses/by/3.0/'), collection: ['opensource_audio'] },
    { title: 'Aggravatin’ Papa', creator: 'Lucille Hegamin', date: '1922', collection: ['78rpm', 'georgeblood'] },
    { title: 'Classical Sampler', creator: 'Kevin MacLeod', licenseurl: cc('licenses/by/3.0/'), collection: ['opensource_audio'] },
  ];
  for (const d of no) assert.equal(trustItem(d, known, 1925), false, d.title);
  for (const d of yes) assert.equal(trustItem(d, known, 1925), true, d.title);
  assert.ok(namesKnown('Jay 周杰伦', known)); assert.ok(namesKnown('周杰倫 Jay Chou', known)); assert.ok(!namesKnown('Kid Lightbulbs', known));
  assert.ok(!titledKnown('Aphex Twin - On (Andy BSK Remix)', known)); assert.ok(isRip('Pink Floyd discography')); assert.ok(!isRip('Flacons of love'));
});

// ---- crawler --------------------------------------------------------------------------------
const KNOWN = () => new Set(JSON.parse(readFileSync(new URL('../data/known.json', import.meta.url))).names);
test('podcasts: talk about stars stays, their re-uploaded songs do not', () => {
  const known = KNOWN(); const ep = (title, artist, min) => trustEpisode({ title, artist, duration: min && min * 60 }, known);
  // Real entries of the public directory, December 2026.
  for (const [t, a, m] of [['周̤̮杰̤̮伦̤̮-晴̤̮天̤̮', '2024 -2025抖音快手播放量破亿爆火音乐歌曲', 4.5], ['林̦̒俊̦̒杰̦̒༓那̦̒些̦̒你̦̒很̦̒冒̦̒险̦̒的̦̒梦̦̒༓', '某节目', 4.1], ['陈奕迅-十面埋伏', '经典粤语歌曲800首', 3.9], ['王菲 - 千里共婵娟', '节目', 4.3], ['林俊杰江南', '节目', 4.5],
    ['《她说》林俊杰：他静悄悄的来过', '音乐记事本|一首歌一个故事', 5.2], ['邓紫棋55首经典歌曲精选', '百听不厌经典流行歌曲', 217], ['宮崎駿×久石讓 音樂集', 'TYM Music Station', 71], ['2 正2', '宫崎骏＆久石让', 58], ['Daft Punk - Alive 2007', 'Tapes', 5]]) assert.equal(ep(t, a, m), false, t);
  for (const [t, a, m] of [['Vol.037 话港乐 | 时代歌者，陈奕迅', '猫鼠游戏播客', 113], ['王菲的这些“大歌”，唱的是人间诗行', '亲爱的音乐', 44], ['第67期 单曲赏析：细说久石让的《那个夏天》', '电影留声机', 6.8], ['Kind of Blue – Miles Davis', 'You’ll Hear It', 86], ['Daft Punk - One More Time (Jay Harlin Remix)', 'Just Play Radio', 2.3], ['Space Night Ambient', 'Space Night', 33],
    ['Session 442 - DJ Naid - Best of 2026', 'MZANSI DEEP', 64], ['Premiere: Kunterweiß ‒ Metamorphosis', 'Deep House Moscow', 7]]) assert.equal(ep(t, a, m), true, t);
  assert.ok(isMasked('周̤̮杰̤̮伦̤̮') && !isMasked('ガラスの夜') && !isMasked('Sigur Rós') && !isMasked('Việt Nam') && !isMasked('周杰伦\u200b'));
});

test('composers: found under every name, and never treated as under contract', () => {
  for (const q of ['巴赫', 'バッハ', '바흐', 'bach', 'J.S. Bach', 'Johann Sebastian Bach']) assert.equal(composerOf(q)?.name, 'Johann Sebastian Bach', q);
  assert.equal(composerOf('Dvořák').name, composerOf('dvorak').name);
  for (const q of ['韦伯', 'Strauss', 'Weber', 'Janis Joplin', 'bach beat', 'offen']) assert.equal(composerOf(q), null, q);
  assert.equal(composerIn('Clara Schumann romance').composer.name, 'Clara Schumann');
  const known = KNOWN();
  for (const c of COMPOSERS) {
    assert.ok(c.works.length && c.from < c.to && c.zh, c.name);
    if (c.born) assert.ok(!Number.isNaN(Date.parse(c.born)) && c.born.startsWith(String(c.from)), c.name);
    assert.ok(!c.typed.some((n) => known.has(norm(n))), `${c.name} is on the contract list`);
  }
});

test('Chinese titles are looked up under their usual names', () => {
  const is = { 肖邦夜曲: 'Chopin Nocturne', '贝多芬第五交响曲': 'Beethoven Symphony 5', '巴赫的大提琴组曲': 'Bach Cello Suite', '巴赫 哥德堡变奏曲': 'Bach Goldberg Variations', 哥德堡变奏曲: 'Bach Goldberg Variations', '德彪西 月光': 'Debussy Clair de Lune', 西贝柳斯芬兰颂: 'Sibelius Finlandia', '爵士 钢琴': 'jazz piano', 夜曲: 'nocturne', 安魂曲: 'Requiem' };
  for (const [q, want] of Object.entries(is)) assert.equal(translateLocal(q), want, q);
  for (const q of ['周杰伦', '小宇宙', '夏日时光', 'Chopin']) assert.equal(translateLocal(q), null, q);
  assert.equal(formOf('第二十一钢琴协奏曲'), 'Piano Concerto 21'); assert.equal(formOf('十二首练习曲'), 'Etude');
});

test('music by a composer, not by an ensemble named after one', () => {
  const chopin = composerOf('Chopin'); const by = (title, artist, album) => isBy({ title, artist, album }, chopin);
  assert.ok(by('Nocturne in E flat', 'Mischa Elman, Chopin') && by('Etudes', 'F. Chopin') && by('Prelude No. 4', 'Aaron Dunn', 'The Complete Chopin Collection') && by('Valse', 'Frédéric Chopin; Alfred Cortot'));
  assert.ok(!by('Idzie Maciek, Idzie', 'Chopin Conservatory Quintette') && !by('Na Wawel', 'Chopin Male Quartet'));
});

test('for a composer, a piece beats a beat', () => {
  const c = composerOf('Bach');
  assert.ok(pieceBonus({ title: 'Cello Suite No. 1, BWV 1007', artist: 'Colin Carr' }, c) > pieceBonus({ title: 'Bach', artist: 'Love forever' }, c));
  assert.ok(pieceBonus({ title: 'Bach (Phonk Remix)', artist: 'x' }, c) < 0);
});

test('a busy wiki is an error, not an empty answer', async () => {
  const real = globalThis.fetch; let asked = 0;
  globalThis.fetch = async () => { asked++; return new Response(JSON.stringify({ error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy.' } }), { status: 200 }); };
  try { await assert.rejects(SOURCES.find((s) => s.id === 'commons').search('Bach'), (e) => e.status === 503); assert.equal(asked, 2); } finally { globalThis.fetch = real; }
});

test('robots.txt', () => {
  const r = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/ok\nCrawl-delay: 3\n\nUser-agent: OtherBot\nDisallow: /');
  assert.ok(allowed(r, '/music/')); assert.ok(!allowed(r, '/private/x')); assert.ok(allowed(r, '/private/ok/1'));
  assert.equal(r.delay, 3);
  assert.ok(!allowed(parseRobots('User-agent: BobineCrawler\nDisallow: /\n\nUser-agent: *\nDisallow:'), '/'));
  assert.ok(!allowed(parseRobots('User-agent: *\nDisallow: /*.mp3$'), '/a/b.mp3'));
});
test('Faircamp pages', () => {
  const html = '<div class="cover"><img src="cover_480.jpg?x"></div><h1>Tape &amp; Hiss</h1><div class="release_artists"><a>Somebody</a></div><div class=" tracks"><div class="track" data-duration="61.7"><a class="title" href="1/">First</a><audio><source src="1/o.opus"><source src="1/a%20b.mp3"></audio></div><div class="track" data-duration="5"><a class="title">No sound</a></div></div><a href="https://creativecommons.org/licenses/by-sa/4.0/">x</a> © 2024';
  const a = parseRelease(html, 'https://s.example/tape/');
  assert.equal(a.title, 'Tape & Hiss'); assert.equal(a.artist, 'Somebody'); assert.equal(a.licence, 'CC BY-SA 4.0'); assert.equal(a.year, '2024');
  assert.deepEqual(a.tracks, [{ title: 'First', artist: null, secs: 62, url: 'https://s.example/tape/1/a%20b.mp3' }]);
  assert.deepEqual(releaseLinks('<a href="tape/">a</a><a href="subscribe/">b</a><a href="https://other/">c</a><a href="x/index.html">d</a>', 'https://s.example/'), ['https://s.example/tape/', 'https://s.example/x/index.html']);
  assert.equal(licence('no licence here'), null);
  const ix = pack([{ url: 'https://s.example/', name: 'S', cors: true, albums: [a] }]);
  assert.deepEqual(ix.tracks, [[0, 'First', 0, 62, 'a%20b.mp3']]);
  assert.equal(ix.albums[0].b, 'tape/1/');
  assert.deepEqual(pack(unpack(ix)), ix);
  assert.equal(dedupe([{ url: 'https://s.example/tape/', albums: [a] }, { url: 'https://s.example/', albums: [a] }]).length, 1);
  assert.equal(siteName('<style>/* the <h1> title */</style><!-- <h1>no</h1> --><title>Band - Faircamp</title>', 'https://b.example/'), 'Band');
});

// ---- radio ---------------------------------------------------------------------------------

test('radio tags fall into styles, whatever the language', async () => {
  const { stylesOf, styleList } = await import('../app/core/stations.js'); const s = (tags, name) => styleList(stylesOf(tags, name));
  assert.deepEqual(s('smooth jazz,lounge'), ['jazz', 'chill']); assert.deepEqual(s('noticias,hablada'), ['news', 'talk']); assert.deepEqual(s('', '武汉交通广播'), ['city']);
  assert.deepEqual(s('classic hits,western-europe'), ['oldies']); assert.deepEqual(s('música clásica'), ['classical']); assert.deepEqual(s('', 'Радио Шансон'), ['folk']); assert.deepEqual(s('usa,california', 'KXYZ'), []);
  assert.ok(s('pop,rock,news,jazz,classical,dance').length <= 4);
});

test('station names lose their technical tails, and listings of one station meet', async () => {
  const { cleanName, nameKey } = await import('../app/core/stations.js');
  assert.equal(cleanName('__80 EXITOS'), '80 EXITOS'); assert.equal(cleanName('CNR-1 中国之声（HLS）'), 'CNR-1 中国之声'); assert.equal(cleanName('Radio Paradise Main Mix 320 MP3'), 'Radio Paradise Main Mix'); assert.equal(cleanName('KEXP 90.3 FM (AAC 64k)'), 'KEXP 90.3 FM'); assert.equal(cleanName('Radio 24'), 'Radio 24');
  assert.equal(nameKey('Radio Helsinki (128k)'), nameKey('helsinki FM')); assert.notEqual(nameKey('Radio 1'), nameKey('Radio 2')); assert.equal(nameKey('BRTV北京交通广播'), nameKey('北京交通广播 FM103.9')); assert.notEqual(nameKey('北京交通广播'), nameKey('北京音乐广播')); assert.notEqual(nameKey('经典947'), nameKey('经典981')); assert.notEqual(nameKey('AsiaFM亚洲音乐台'), nameKey('Big B Radio亚洲音乐台'));
});

test('hosts that refuse this page, and relays that are slow from afar', async () => {
  const { turnsAway, relayed } = await import('../app/core/stations.js'); assert.equal(turnsAway('https://ice4.somafm.com/groovesalad-128-mp3'), true); assert.equal(turnsAway('https://notsomafm.com.example/x'), false); assert.equal(relayed('https://lhttp.qtfm.cn/live/4915/64k.mp3'), true); assert.equal(relayed('https://satellitepull.cnr.cn/live/wxzgzs/playlist.m3u8'), false); assert.equal(turnsAway(undefined), false);
});

test('languages are recognised by code, by name and by misspelling', async () => {
  const { langsOf } = await import('../app/core/stations.js');
  assert.deepEqual(langsOf('', 'spa,eng'), ['es', 'en']); assert.deepEqual(langsOf('português (brasil)'), ['pt']); assert.deepEqual(langsOf('mandarin,cantonese'), ['zh', 'yue']); assert.deepEqual(langsOf('язык: русский'), ['ru']); assert.deepEqual(langsOf('multiculti'), []);
});

test('the station file reads back what was packed', async () => {
  const { packIds, packStreams, unpack, styleBit } = await import('../app/core/stations.js');
  const ids = ['766a0b33-3936-458b-ab92-db8500dccaf9', '042d3140-227c-4fac-9387-4903b692d5f2']; const v = (url, o) => ({ url, codec: 'MP3', kbps: 128, cors: true, hls: false, ...o });
  const j = { made: '2026-12-23', total: 9, zones: ['Europe/Helsinki', 'Asia/Tokyo'], lands: ['FI', 'JP'], places: [['Helsinki', '赫尔辛基', 'FI', 60.17, 24.94, 0], ['Tokyo', '东京', 'JP', 35.69, 139.69, 1]],
    st: { id: packIds(ids), name: ['A', 'B'], cc: [0, 1], place: [1, 2], zone: [-1, -1], lang: ['fi sv', ''], style: [styleBit('jazz'), 0], plays: [3, 8], streams: packStreams([[v('https://a.example/x'), v('https://a.example/xy', { codec: 'AAC', hls: true, tells: true })], [v('https://a.example/z,1', { cors: false, kbps: null })]]) } };
  const { stations: [b, a], places } = unpack(j); assert.equal(b.name, 'B'); assert.equal(b.id, ids[1]); assert.deepEqual(b.streams[0], { url: 'https://a.example/z,1', codec: 'MP3', kbps: null, cors: false, hls: false, tells: false });
  assert.equal(a.soft, true); assert.equal(a.place.zh, '赫尔辛基'); assert.deepEqual(a.langs, ['fi', 'sv']); assert.equal(a.streams[1].url, 'https://a.example/xy'); assert.equal(a.streams[1].hls && a.streams[1].tells, true); assert.equal(places[0].list[0], a);
});

test('platforms are recognised from the stream address, and their answers read', async () => {
  const { songSource, readSongs } = await import('../app/core/air.js'); const k = (u, t) => songSource(u, t)?.kind;
  assert.equal(k('https://stream.zeno.fm/6n6ewddtad0uv'), 'zeno'); assert.equal(k('https://80s.stream.laut.fm/80s'), 'laut'); assert.equal(k('https://s2.radio.co/s22ae5a8a6/listen'), 'radioco'); assert.equal(k('https://onair.example/listen/armisa/radio.mp3'), 'azura'); assert.equal(k('https://listen.radioking.com/listen/1/2'), undefined);
  assert.match(songSource('https://playerservices.streamtheworld.com/api/livestream-redirect/JOY_TURK_SC?/').url, /mountName=JOY_TURK&/); assert.equal(k('https://a.example/x'), undefined); assert.equal(songSource('https://a.example/x.mp3', true).path, '/x.mp3');
  assert.match(songSource('https://stream.radiofrance.fr/fip/fip_hifi.m3u8?id=x').url, /pull\/7$/); assert.equal(k('https://icecast.radiofrance.fr/fbalsace-midfi.mp3'), undefined); assert.equal(songSource('https://stream-relay-geo.ntslive.net/stream2').path, '2'); assert.equal(k('https://kexp.streamguys1.com/kexp160.aac'), 'kexp');
  const s0 = Math.floor(Date.now() / 1000); const step = (start, o) => ({ start: s0 + start, end: s0 + start + 100, embedType: 'song', ...o });
  assert.deepEqual(readSongs('france', { steps: { a: step(-150, { title: 'Before', authors: 'A & B', highlightedArtists: ['A'] }), b: step(-50, { title: 'Now', authors: 'C' }), c: step(50, { title: 'Later' }) } }).map((x) => `${x.artist} ${x.title}`), ['C Now', 'A Before']);
  assert.equal(readSongs('france', { steps: { a: step(-50, { embedType: 'expression', title: 'Bojan Z', titleConcept: 'Banzzaï' }) } })[0].artist, 'Banzzaï');
  assert.equal(readSongs('kexp', { results: [{ play_type: 'airbreak' }, { play_type: 'trackplay', song: 'Harvest', artist: 'Isley', airdate: '2026-12-22T15:39:22-08:00' }] })[0].title, 'Harvest');
  assert.deepEqual(readSongs('icecast', { icestats: { source: [{ listenurl: 'http://a:8000/y', title: 'no' }, { listenurl: 'http://a:8000/x', title: 'Bow Wow Wow - I want candy' }] } }, '/x')[0], { title: 'I want candy', artist: 'Bow Wow Wow', at: null, ends: null });
  assert.equal(readSongs('triton', '<nowplaying-info mountName="K" timestamp="1797975224" type="track"><property name="cue_title"><![CDATA[Mr. Jones]]></property><property name="track_artist_name"><![CDATA[Counting Crows]]></property></nowplaying-info>')[0].artist, 'Counting Crows');
});

test('a day of 1944 follows the clock; a loop is the same for everybody', async () => {
  const { onNow } = await import('../app/core/air.js'); const at = (h, m = 0) => new Date(2026, 11, 23, h, m); const r = { title: '' };
  const day = { clock: true, parts: [{ at: 6 * 3600, secs: 3600, r }, { at: 7 * 3600, secs: 17 * 3600, r }, { at: 24 * 3600, secs: 3600, r }] };
  assert.deepEqual(onNow(day, 0, at(6, 30)), { k: 0, at: 1800 }); assert.deepEqual(onNow(day, 0, at(23, 59)).k, 1); assert.deepEqual(onNow(day, 0, at(0, 10)), { k: 2, at: 600 }); assert.equal(onNow(day, 0, at(3)).off, true); assert.equal(onNow(day, 0, at(3)).until, 6 * 3600);
  const loop = { clock: false, length: 300, parts: [{ secs: 100, r }, { secs: 200, r }] }; assert.deepEqual(onNow(loop, 450e3), { k: 1, at: 50 }); assert.deepEqual(onNow(loop, 750e3), { k: 1, at: 50 });
});

test('the sun is where the almanac says', async () => {
  const { sun, mercator, latitude } = await import('../app/core/globe.js');
  const june = sun(Date.UTC(2026, 5, 21, 12)); assert.ok(Math.abs(june.lat - 23.43) < 0.05, june.lat); assert.ok(Math.abs(june.lon) < 1.2, june.lon); const dec = sun(Date.UTC(2026, 11, 23, 0)); assert.ok(Math.abs(dec.lat + 23.42) < 0.05); assert.ok(Math.abs(Math.abs(dec.lon) - 180) < 1.2); assert.ok(Math.abs(latitude(mercator(60.17)) - 60.17) < 1e-9);
});

test('dates are found in titles, and only taken out where they are a label', async () => {
  const { dated, fileDate } = await import('../crawler/dates.mjs');
  assert.deepEqual(dated('Radio Moscow: December 3, 1978'), { date: '1978-12-03', rest: 'Radio Moscow' }); assert.deepEqual(dated('Radio Moscow (8 August 1970)'), { date: '1970-08-08', rest: 'Radio Moscow' }); assert.equal(dated('1991 cassette of shortwave IDs').rest, '1991 cassette of shortwave IDs');
  assert.deepEqual(dated('Fall of the Berlin Wall (1989)'), { date: '1989', rest: 'Fall of the Berlin Wall' }); assert.equal(dated('Ecuadorian Music circa 1976-1978').rest, 'Ecuadorian Music circa 1976-1978'); assert.equal(dated('Voice of Greece').date, null);
  assert.equal(fileDate('RadioBerlinInternational-9.730MHz-02October1990-0045UTC.mp3'), '1990-10-02'); assert.equal(fileDate('AllIndiaRadio-11.74MHz-06Jan13.mp3'), '2013-01-06');
});

test('a shared old broadcast keeps its year, and a shared station its address', () => {
  const x = { kind: 'show', src: 'archive', id: 'm77', file: 'a b.mp3', title: 'Radio Moscow', artist: 'Moscow, Russia', duration: 5, past: 'world', date: '1977-12-23', variants: [] };
  const y = fromStub(JSON.parse(JSON.stringify(toStub(x)))); assert.equal(y.past, 'world'); assert.equal(y.date, '1977-12-23'); assert.equal(y.key, 'archive:m77/a b.mp3'); assert.equal(y.kind, 'show'); assert.equal(y.stub, true);
  const hour = fromStub(JSON.parse(JSON.stringify(toStub({ ...x, id: 'WUVTFM_1', file: undefined, past: 'hour' })))); assert.equal(hour.key, 'archive:WUVTFM_1'); assert.equal(hour.file, '');
  assert.equal(fromStub(['i', 'm77', 'T', '', 5, 'a.mp3', '<b>', '1977']).past, undefined); assert.equal(fromStub(['i', 'm77', 'T', '', 5, 'a.mp3', 'world', 'soon']).date, null);
  const s = fromStub(JSON.parse(JSON.stringify(toStub({ kind: 'station', src: 'radio', id: 'u', title: 'R', artist: '', variants: [{ url: 'https://a.example/x', codec: 'MP3', kbps: 128 }] })))); assert.equal(s.stub, true); assert.equal(s.variants[0].url, 'https://a.example/x'); assert.equal(s.live, true);
});

test('nationwide stations sit where they are made, unless the name says otherwise', async () => {
  const { gazetteer } = await import('../crawler/places.mjs'); const city = (id, name, cc, admin, seat, pop, lat, lon) => [id, name, name, name, lat, lon, 'P', seat, cc, '', admin, '', '', '', pop, '', '', 'Europe/Paris', ''].join('\t');
  const { locate } = gazetteer([city(1, 'Paris', 'FR', '11', 'PPLC', 2138551, 48.85, 2.35), city(2, 'Lyon', 'FR', '84', 'PPLA', 522969, 45.75, 4.85), city(3, 'Nevers', 'FR', '27', 'PPLA2', 43988, 46.99, 3.16)].join('\n'), 'FR.11\tÎle-de-France\tIle-de-France\t1\nFR.84\tAuvergne-Rhône-Alpes\tAuvergne-Rhone-Alpes\t2\nFR.27\tBourgogne\tBourgogne\t3', 'FR\tFRA\t250\tFR\tFrance\tParis\t547030\t66987244');
  const at = (name, o) => { const r = locate({ name, countrycode: 'FR', ...o }); return [r.town?.name || r.state?.name || r.land?.cc, r.how]; };
  assert.deepEqual(at('RMC Info Talk Sport', { geo_lat: 46.99, geo_long: 3.16 }), ['Paris', 'home']); assert.deepEqual(at('NRJ Lyon'), ['Lyon', 'name']); assert.deepEqual(at('Radio Bidule', { geo_lat: 46.98, geo_long: 3.15 }), ['Nevers', 'geo']); assert.deepEqual(at('Radio Bidule'), ['FR', 'land']);
});
