// Builds data/radio.json: a snapshot of live radio stations that really play in a web page.
//
//   node crawler/radio.mjs                      fetch the directory, probe, write
//   node crawler/radio.mjs --from all.json      use a saved copy of the directory
//   node crawler/radio.mjs --geo DIR            use saved GeoNames files
//   node crawler/radio.mjs --no-probe           skip the network checks (for a quick look)
//   node crawler/radio.mjs --reuse radio.json   trust an earlier result instead of probing again
//   node crawler/radio.mjs --recheck radio.json knock once more on the doors in an earlier result
//                                    --songs    … but do ask the servers again whether they name the song
//
// The list comes from Radio Browser, the community directory (public domain). A browser on an
// https page refuses streams that pass through plain http anywhere, so every candidate
// is opened once, redirects are followed by hand, and only what survives is kept.
// No other tool needs to be installed; tz and town names come from GeoNames and Wikidata.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENT } from './polite.mjs';
import { gazetteer } from './places.mjs';
import { songSource } from '../app/core/air.js';
import { stylesOf, langsOf, cleanName, nameKey, packStreams, packIds, unpack, STYLES, CODECS, turnsAway, relayed } from '../app/core/stations.js';

const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const OUT = new URL('../data/radio.json', import.meta.url);
const ORIGIN = 'https://03319053e-commits.github.io';
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the directory --------------------------------------------------------------------

async function directory() {
  const from = arg('from');
  if (from) return JSON.parse(readFileSync(from, 'utf8'));
  for (const host of ['de1', 'fi1', 'at1', 'de2']) {
    try { const r = await fetch(`https://${host}.api.radio-browser.info/json/stations?hidebroken=true&limit=500000`, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(240000) }); if (r.ok) { const list = await r.json(); if (list.length > 40000) return list; log(host, `only ${list.length} stations`); } } catch (e) { log(host, e.message); }
  }
  throw new Error('No Radio Browser server answered');
}

async function geonames(listings) {
  const dir = arg('geo') || join(tmpdir(), 'bobine-geonames');
  mkdirSync(dir, { recursive: true });
  for (const f of ['cities15000.zip', 'admin1CodesASCII.txt', 'countryInfo.txt']) if (!existsSync(join(dir, f)) && !(f.endsWith('.zip') && existsSync(join(dir, 'cities15000.txt')))) {
    const r = await fetch(`https://download.geonames.org/export/dump/${f}`, { headers: { 'user-agent': AGENT } }); if (!r.ok) throw new Error(`GeoNames ${f} ${r.status}`);
    writeFileSync(join(dir, f), Buffer.from(await r.arrayBuffer()));
  }
  if (!existsSync(join(dir, 'cities15000.txt'))) execFileSync('unzip', ['-qo', join(dir, 'cities15000.zip'), '-d', dir]);
  const t = (f) => readFileSync(join(dir, f), 'utf8');
  return gazetteer(t('cities15000.txt'), t('admin1CodesASCII.txt'), t('countryInfo.txt'), listings);
}

// ---- candidates --------------------------------------------------------------------------

const ADULT = /\b(porn\w*|xxx|erotic\w*|sex|sexy|hentai|fetish)\b/i;
const RIPS = /\[GTA|gtaradio|\bOST rip\b/i; // soundtracks lifted out of games
const TAKEN = /\/\/[^/]*(tunein[\w-]*\.cdnstream1\.com|kuwo\.cn|base44\.app)[:/]/i; // other platforms' own channels, and songs
const FILM = /\b(480|576|720|1080)[pi]\b|\b(HD ?TV|IPTV)\b/i; // television, with a picture nobody would see
// Hosting services: thousands of unrelated stations share these domains.
const HOSTS = /(zeno\.fm|zenolive|streamtheworld|laut\.fm|live365|radio\.co|radioking|streamguys|securenet|infomaniak|amperwave|radioca\.st|revma|ihrhls|cdnstream|fastcast4u|asurahosting|radiojar|qtfm|qingting|hostingradio|streamon|sharp-stream|streamabc|uber\.radio|my-control-panel|myradiostream|rndfnk|live24|airtime\.pro|maindigitalstream|internet-radio|shoutca\.st|radioboss|torontocast|broadcast\.radio|leanstream|akamaized|cloudfront|streema|voscast|azuracast|caster\.fm|listen2myradio|citrus3|servidor|stream(ing)?\d*\.)/;
const family = (u) => { const h = new URL(u).hostname; return HOSTS.test(h) ? null : h.split('.').slice(/\.(co|com|net|org|gov|ac)\.[a-z]{2}$/.test(h) ? -3 : -2).join('.'); };
const LIMIT = { 'zeno.fm': 900, 'laut.fm': 260 };
const BAD_PORT = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
const LIST = /\.(m3u|pls|asx|xspf)(\?|$)/i;

// Listings are often copied out of other players, with that player's name, advertising consent and somebody's session in them.
const TAGS = /^(aw_0_.*|awparams|amsparams|aggregator|dist|tgt|ttag|partnertok|companionads|listenerid|listening-from.*|us_privacy|gdpr.*|sbmid|sabc|playsessionid|uuid|t302|wssession|wsipsercert|wsmonitor|wsbindip|wsserid|nocache|cb|_|__cb|___cb|rp_source|origine|source|provider|referer|ref|pname|clienttype|territory|zt|zs|rj-ttl|rj-tok)$/i;
/** The same address without them, or null if there is nothing to take off. */
const bare = (u) => { const i = u.indexOf('?'); if (i < 0) return null; const q = u.slice(i + 1).split('&').filter((x) => x && !TAGS.test(x.split('=')[0].replace(/^amp;/, ''))); const v = u.slice(0, i) + (q.length ? `?${q.join('&')}` : ''); return v === u ? null : v; };
/** Addresses worth trying for one listing, the most durable first. */
function addresses(s) {
  const out = []; const add = (u, o = {}) => { if (u && !out.some((x) => x.url === u)) out.push({ url: u, ...o }); };
  const qt = /(?:qtfm\.cn|qingting\.fm)\/live\/(\d+)/.exec(s.url_resolved || s.url); // one MP3 address serves what the segmented one does, and lets pages read it
  if (qt) { add(`https://lhttp.qtfm.cn/live/${qt[1]}/64k.mp3`); add(`https://lhttp.qingting.fm/live/${qt[1]}/64k.mp3`); return out; }
  const fi = /\/\/stream-redirect\.bauermedia\.fi(\/[^?]+)/.exec(s.url_resolved || s.url); if (fi) add(`https://streaming.radioplay.fi${fi[1]}`); // the same broadcaster's other door, which is open more often
  const token = /[?&](rj-tok|sABC|token|zt|listening-from|aw_|expires|sig|playSessionID)/i.test(s.url_resolved || '');
  const list = token ? [s.url, s.url_resolved] : [s.url_resolved, s.url];
  for (const u of list) if (/^https:/.test(u || '') && !LIST.test(u)) { const b = bare(u); if (b) add(b, { hls: !!s.hls }); add(u, { hls: !!s.hls }); }
  for (const u of list) if (/^http:\/\/[^/:]+(:80)?\//.test(u || '') && !LIST.test(u)) add(u.replace(/^http:\/\/([^/:]+)(:80)?/, 'https://$1'), { hls: !!s.hls, up: true });
  return out.slice(0, 4);
}

function candidates(all, locate) {
  const by = new Map(); const urls = new Map();
  for (const s of all) {
    if (s.lastcheckok !== 1 || !s.name?.trim() || /H\.264|FLV/.test(s.codec || '') || ADULT.test(`${s.name} ${s.tags}`) || RIPS.test(`${s.name} ${s.url}`) || FILM.test(s.name) || turnsAway(s.url_resolved || s.url) || TAKEN.test(s.url_resolved || s.url)) continue;
    let a; try { a = addresses(s).filter((x) => { const p = new URL(x.url).port; return !p || !BAD_PORT.has(+p); }); } catch { continue; }
    if (!a.length) continue;
    const name = cleanName(s.name); if (name.length < 2) continue;
    const codec = CODECS.includes(s.codec) && s.codec !== 'STREAM' ? s.codec : /AAC/.test(s.codec || '') ? 'AAC' : null;
    const stream = { tries: a, codec: /flac/i.test(`${s.codec} ${s.url_resolved} ${/OGG|FLAC/.test(s.codec) ? s.name : ''}`) ? 'FLAC' : codec, kbps: s.bitrate > 0 && s.bitrate < 10000 ? s.bitrate : null, ssl: s.ssl_error === 0, plays: s.clickcount || 0 };
    const at = locate(s); const key = `${s.countrycode || '??'}:${nameKey(s.name)}`;
    const old = by.get(key) || urls.get(a[0].url);
    if (old) {
      if (!old.streams.some((x) => x.tries[0].url === a[0].url)) old.streams.push(stream);
      old.ids.push(s.stationuuid); old.plays += s.clickcount || 0; old.votes += s.votes || 0; old.tags += `,${s.tags}`;
      if ((!old.at || old.at.how === 'land' || at?.how === 'home') && at && at.how !== 'land') old.at = at;
      if ((s.clickcount || 0) > old.top) { old.top = s.clickcount; old.id = s.stationuuid; if (name.length <= old.name.length + 6) old.name = name; }
      for (const l of langsOf(s.language, s.languagecodes)) if (!old.langs.includes(l) && old.langs.length < 3) old.langs.push(l);
      urls.set(a[0].url, old); continue;
    }
    const st = { id: s.stationuuid, ids: [s.stationuuid], name, cc: s.countrycode || '', tags: s.tags || '', langs: langsOf(s.language, s.languagecodes), at, plays: s.clickcount || 0, top: s.clickcount || 0, votes: s.votes || 0, streams: [stream], fam: family(a[0].url), host: new URL(a[0].url).hostname };
    by.set(key, st); urls.set(a[0].url, st);
  }
  const list = [...by.values()];
  for (const st of list) {
    st.style = stylesOf(st.tags, st.name);
    st.streams.sort((a, b) => b.plays - a.plays);
    st.score = Math.log2(1 + st.plays) + Math.log2(1 + st.votes) * 0.22 + (st.at && st.at.how !== 'land' ? 0.7 : 0) + (st.style ? 0.3 : 0);
  }
  // A country where nearly everybody speaks one language: stations that don't say speak it too.
  const talk = {}; for (const s of list) if (s.langs.length) { const c = (talk[s.cc] ||= { n: 0, by: {} }); c.n++; c.by[s.langs[0]] = (c.by[s.langs[0]] || 0) + 1; }
  let guessed = 0;
  for (const s of list) if (!s.langs.length && talk[s.cc]?.n >= 8) { const [l, n] = Object.entries(talk[s.cc].by).sort((a, b) => b[1] - a[1])[0]; if (n / talk[s.cc].n > 0.88) { s.langs = [l]; guessed++; } }
  log(`${list.length} different stations, language filled in for ${guessed}`);
  return list.sort((a, b) => b.score - a.score);
}

/** The popular ones, and then enough of every country, language, style and town. */
function choose(list) {
  const picked = new Set(); const fam = new Map();
  const take = (s) => {
    if (picked.has(s)) return true;
    const f = s.fam || Object.keys(LIMIT).find((x) => s.host.endsWith(x)); const max = s.fam ? 36 : LIMIT[f] || Infinity;
    if (f) { const n = fam.get(f) || 0; if (n >= max) return false; fam.set(f, n + 1); }
    picked.add(s); return true;
  };
  const quota = (key, n, pool = list) => { const c = new Map(); for (const s of pool) for (const k of [].concat(key(s) ?? [])) { const x = c.get(k) || 0; if (x < n && take(s)) c.set(k, x + 1); } };
  quota(() => 'all', 7200);
  quota((s) => s.cc || null, 70);
  quota((s) => s.langs, 45);
  quota((s) => STYLES.filter((_, i) => s.style & (1 << i)), 300);
  quota((s) => STYLES.filter((_, i) => s.style & (1 << i)).map((k) => `${s.cc}/${k}`), 7);
  quota((s) => (s.at?.town && s.at.how !== 'land' ? `${s.cc}/${s.at.town.name}` : null), 3, list.filter((s) => s.plays > 1 || s.cc === 'CN'));
  quota((s) => (s.cc === 'CN' && s.at && s.at.how !== 'land' ? 'cn' : null), 1100);
  quota((s) => (s.streams.some((x) => x.codec === 'FLAC') ? 'flac' : null), 200);
  return [...picked].sort((a, b) => b.score - a.score);
}

// ---- does it play in a page? ------------------------------------------------------------------

const AUDIO = /^(audio\/(?!x-scpls|x-mpegurl|mpegurl)|application\/ogg)/i;
const isPlaylist = (type, head) => /mpegurl/i.test(type) || /^\s*#EXTM3U/.test(head);
const codecOf = (type, head) => (/flac/i.test(type) || head.includes('fLaC') || head.includes('\x7fFLAC') ? 'FLAC' : /OpusHead/.test(head) ? 'OPUS' : /ogg/i.test(type) || head.startsWith('OggS') ? 'OGG' : /aacp|aac\+/i.test(type) ? 'AAC+' : /aac|mp4/i.test(type) ? 'AAC' : /mpeg|mp3/i.test(type) ? 'MP3' : null);

/** One request with redirects followed by hand: every hop has to be https and, for sound the page may read, allow it. */
async function open(url, { ms = 11000, bytes = 1500, text = false } = {}) {
  let cors = true; const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), ms);
  try {
    for (let hop = 0; hop < 6; hop++) {
      const u = new URL(url); if (u.protocol !== 'https:') return { ok: false, why: 'http hop' };
      const r = await fetch(url, { redirect: 'manual', signal: ac.signal, headers: { origin: ORIGIN, referer: `${ORIGIN}/`, 'user-agent': AGENT, accept: '*/*' } }); // some hosts look at where the page lives
      const allow = r.headers.get('access-control-allow-origin'); if (allow !== '*' && allow !== ORIGIN) cors = false;
      if (r.status >= 300 && r.status < 400) { const to = r.headers.get('location'); r.body?.cancel().catch(() => {}); if (!to) return { ok: false, why: 'redirect' }; url = new URL(to, url).toString(); continue; }
      if (!r.ok || !r.body) { r.body?.cancel().catch(() => {}); return { ok: false, why: String(r.status), status: r.status }; }
      const type = (r.headers.get('content-type') || '').split(/[;,]/)[0].trim(); const rd = r.body.getReader(); const parts = []; let n = 0; const max = text ? 200000 : bytes;
      while (n < max) { const { value, done } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (!text && n >= bytes) break; }
      rd.cancel().catch(() => {});
      const size = +r.headers.get('content-length') || 0; const file = size > 0 && size < 2e9 && /bytes/.test(r.headers.get('accept-ranges') || ''); // a song somebody listed as a station
      return { ok: n > 0, file, cors, type, url, n, head: Buffer.concat(parts.map((p) => Buffer.from(p))).toString('latin1').slice(0, max), kbps: parseInt(r.headers.get('icy-br'), 10) || null, icy: !!r.headers.get('icy-name') || /icecast|shoutcast/i.test(r.headers.get('server') || '') };
    }
    return { ok: false, why: 'loop' };
  } catch (e) { return { ok: false, why: e.cause?.code || e.name }; } finally { clearTimeout(timer); ac.abort(); }
}

/** Segmented streams are put together by a script, so all three layers must be readable. */
async function openHLS(first) {
  let r = first; let kbps = null; let codecs = '';
  if (/#EXT-X-STREAM-INF/.test(r.head)) {
    const l = r.head.split(/\r?\n/); let best = null;
    l.forEach((x, i) => { if (!/^#EXT-X-STREAM-INF/.test(x)) return; const bw = +(/BANDWIDTH=(\d+)/.exec(x)?.[1] || 0); const next = l.slice(i + 1).find((y) => y && y[0] !== '#'); if (/avc1|hvc1/.test(x)) return; if (next && (!best || bw > best.bw)) best = { bw, u: next, c: /CODECS="([^"]+)"/.exec(x)?.[1] || '' }; });
    if (!best) return null;
    kbps = best.bw ? Math.round(best.bw / 1000) : null; codecs = best.c;
    r = await open(new URL(best.u.trim(), r.url).toString(), { text: true }); if (!r.ok || !r.cors) return null;
  }
  const seg = r.head.split(/\r?\n/).filter((x) => x && x[0] !== '#').pop(); if (!seg || !/#EXTINF/.test(r.head) || /METHOD=(?!NONE)/.test(r.head)) return null;
  const s = await open(new URL(seg.trim(), r.url).toString(), { bytes: 400 }); if (!s.ok || !s.cors) return null;
  return { codec: /mp4a\.40\.(5|29)/.test(codecs) ? 'AAC+' : /flac/i.test(codecs) ? 'FLAC' : /mp4a\.6b|mp3/i.test(codecs) ? 'MP3' : 'AAC', kbps };
}

const why = {};
async function test(stream) {
  for (const t of stream.tries) {
    const u = new URL(t.url);
    // This machine may only reach port 443. For the rest the directory's own daily check has to do.
    if (u.port && u.port !== '443') { if (stream.ssl && !t.up) return { url: t.url, codec: stream.codec || 'STREAM', kbps: stream.kbps, cors: false, hls: false, blind: true }; continue; }
    let r = await open(t.url, { ms: /qtfm|qingting|\.cn\//.test(t.url) ? 20000 : 11000, text: t.hls });
    if (r.ok && !t.hls && isPlaylist(r.type, r.head)) r = await open(t.url, { text: true });
    if (!r.ok) { why[r.why] = (why[r.why] || 0) + 1; stream.why = r.why; continue; }
    if (r.file && !isPlaylist(r.type, r.head)) { why.file = (why.file || 0) + 1; stream.why = 'file'; continue; }
    if (isPlaylist(r.type, r.head)) {
      if (!/#EXT-X-/.test(r.head)) { why.playlist = (why.playlist || 0) + 1; continue; }
      if (!r.cors) { why['hls unreadable'] = (why['hls unreadable'] || 0) + 1; continue; }
      const h = await openHLS(r); if (!h) { why['hls broken'] = (why['hls broken'] || 0) + 1; continue; }
      return { url: t.url, codec: h.codec, kbps: h.kbps || stream.kbps, cors: true, hls: true };
    }
    const codec = codecOf(r.type, r.head);
    if (!codec || (!AUDIO.test(r.type) && !/octet-stream/.test(r.type))) { why[`type ${r.type}`] = (why[`type ${r.type}`] || 0) + 1; continue; }
    return { url: t.url, codec: codec === 'AAC' && stream.codec === 'AAC+' ? 'AAC+' : codec, kbps: r.kbps || stream.kbps, cors: r.cors, hls: false };
  }
  return null;
}

async function each(list, size, fn) { let i = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } })); }

// ---- town names in Chinese -----------------------------------------------------------------------

async function chinese(towns) {
  const ids = towns.map((t) => t.gid).filter(Boolean); const got = new Map();
  for (let i = 0; i < ids.length; i += 350) {
    const q = `SELECT ?g (SAMPLE(?a) AS ?cn) (SAMPLE(?b) AS ?hans) (SAMPLE(?c) AS ?zh) WHERE { VALUES ?g { ${ids.slice(i, i + 350).map((x) => `"${x}"`).join(' ')} } ?p wdt:P1566 ?g . OPTIONAL { ?p rdfs:label ?a FILTER(LANG(?a)="zh-cn") } OPTIONAL { ?p rdfs:label ?b FILTER(LANG(?b)="zh-hans") } OPTIONAL { ?p rdfs:label ?c FILTER(LANG(?c)="zh") } } GROUP BY ?g`;
    for (let k = 0; k < 4; k++) {
      try {
        const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query: q }), headers: { accept: 'application/sparql-results+json', 'user-agent': AGENT }, signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error(String(r.status));
        for (const b of (await r.json()).results.bindings) got.set(b.g.value, b.cn?.value || b.hans?.value || b.zh?.value || null);
        break;
      } catch (e) { log('wikidata', e.message); await sleep(4000 * (k + 1)); }
    }
    await sleep(600);
  }
  return got;
}

// ---- go --------------------------------------------------------------------------------------------

const t0 = Date.now(); const mins = () => `${((Date.now() - t0) / 60000).toFixed(1)} min`;
const all = await directory(); log(`${all.length} listings`);
const { locate, hans } = await geonames(all);
const list = candidates(all, locate); const chosen = arg('reuse') || arg('recheck') ? [] : choose(list); if (chosen.length) log(`${chosen.length} to try`);

const good = []; const NO = /^(40[1-9]|410|451|file|http hop|redirect)$/; // a clear answer
/** What earlier runs know about a station, under any of its listings. */
const known = (s) => { const out = []; for (const id of s.ids) for (const v of before.get(id) || []) if (!TAKEN.test(v.url) && !out.some((x) => x.url === v.url)) out.push(v); return out; };
/** Nothing left of a station, or only the slow relay? Its other listings may know another address. */
async function more(s, out) { if (!out.every((v) => relayed(v.url))) return; for (const x of s.streams.slice(0, 8)) if (!relayed(x.tries[0].url) && !out.some((o) => x.tries.some((y) => y.url === o.url))) { const r = await test(x); if (r && !out.some((o) => o.url === r.url)) out.push(r); } }
const again = arg('recheck'); const before = arg('reuse') || again ? new Map(unpack(JSON.parse(readFileSync(again || arg('reuse'), 'utf8'))).stations.map((s) => [s.id, s.streams])) : null;
// Readable and tested first, then the better quality; a relay on the other side of the world last.
const best = (l) => l.sort((a, b) => relayed(a.url) - relayed(b.url) || (b.blind ? 0 : 1) - (a.blind ? 0 : 1) || b.cors - a.cors || a.hls - b.hls || (b.kbps || 100) - (a.kbps || 100));
if (again) await each(list.filter((s) => known(s).length), 90, async (s, k) => {
  // Only a clear answer counts against an address that worked before; a bad moment doesn't.
  const out = []; for (const v of known(s)) { if (relayed(v.url)) { out.push(v); continue; } const st = { tries: [bare(v.url), v.url].filter(Boolean).map((url) => ({ url, hls: v.hls })), codec: v.codec, kbps: v.kbps, ssl: true }; const r = await test(st); if (r) { if (!out.some((o) => o.url === r.url)) out.push({ ...v, url: r.url, cors: r.blind ? v.cors : r.cors, codec: r.codec || v.codec }); } else if (NO.test(st.why)) { if (arg('verbose')) log('  out', st.why, s.name, v.url.slice(0, 110)); } else out.push(v); }
  await more(s, out);
  if (k % 1500 === 0) log(`  ${k} ${mins()}`); if (out.length) good.push({ ...s, streams: best(out).slice(0, 3) });
});
else if (before) await each(list, 40, async (s) => { const l = known(s); if (!l.length) return; await more(s, l); good.push({ ...s, streams: best(l).slice(0, 3) }); });
// Some servers don't answer the machine this runs on, or not in time, and answer everybody else. A station from the last
// list stays unless somebody clearly says no; the directory, which asks every station once a day, still has to list it.
const last = !before && !arg('no-probe') && !arg('out') && existsSync(OUT) ? new Map(unpack(JSON.parse(readFileSync(OUT, 'utf8'))).stations.map((s) => [s.id, s.streams])) : new Map(); let stayed = 0;
// And it is tried again even if the choice would fall on others today, so that the list doesn't change its face every week.
if (last.size) { const have = new Set(chosen); for (const s of list) { if (chosen.length >= 19000) break; if (!have.has(s) && s.ids.some((id) => last.has(id))) chosen.push(s); } log(`${chosen.length} with those of the last list`); }
if (!before) await each(chosen, arg('no-probe') ? 1 : 90, async (s, k) => {
  const out = [];
  for (const x of s.streams.slice(0, 5)) { const r = arg('no-probe') ? { url: x.tries[0].url, codec: x.codec || 'STREAM', kbps: x.kbps, cors: true, hls: !!x.tries[0].hls } : await test(x); if (r && !out.some((o) => o.url === r.url)) out.push(r); if (out.length === 3) break; }
  if (k % 1500 === 0) log(`  ${k} ${mins()}`);
  if (!out.length) { const no = new Set(s.streams.filter((x) => NO.test(x.why)).flatMap((x) => x.tries.map((y) => y.url))); for (const id of s.ids) for (const v of last.get(id) || []) if (!no.has(v.url) && !TAKEN.test(v.url) && !out.some((o) => o.url === v.url)) out.push(v); if (out.length) stayed++; }
  if (!out.length) return;
  good.push({ ...s, streams: best(out).slice(0, 3) });
});
if (stayed) log(`${stayed} of the last list didn't answer here and stay`);
log(`${good.length} play (${mins()})`, JSON.stringify(Object.fromEntries(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 16))));
// Icecast servers can say what is playing. Ask each one once, whether pages may read it.
if (!arg('no-probe') && (!before || arg('songs'))) {
  const hosts = new Map(); let told = 0;
  for (const s of good) for (const v of s.streams) { v.tells = false; if (!v.cors || v.hls || new URL(v.url).port || songSource(v.url)) continue; const u = new URL(v.url); if (!hosts.has(u.origin)) hosts.set(u.origin, []); hosts.get(u.origin).push([v, u.pathname]); }
  await each([...hosts], 70, async ([origin, list]) => {
    try {
      const r = await fetch(`${origin}/status-json.xsl`, { headers: { origin: ORIGIN, 'user-agent': AGENT }, signal: AbortSignal.timeout(9000) }); if (!r.ok || !['*', ORIGIN].includes(r.headers.get('access-control-allow-origin'))) return;
      const text = await r.text(); if (text.length > 400000) return; const on = [].concat(JSON.parse(text).icestats?.source || []);
      for (const [v, path] of list) { const m = on.find((x) => { try { return new URL(x.listenurl).pathname === path; } catch { return false; } }); if (m && (m.title || m.yp_currently_playing)) { v.tells = true; told++; } }
    } catch { /* it doesn't */ }
  });
  log(`${told} streams name their song themselves (${mins()})`);
}
good.sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name));

// Places: towns and, where only a state is known, the state.
const placed = new Map(); const located = {}; for (const s of good) if (s.at && s.at.how !== 'land') located[s.cc] = (located[s.cc] || 0) + 1;
for (const s of good) {
  s.soft = 0; if (!s.at) continue;
  let p = s.at.town || s.at.state; let key = s.at.town ? `t:${p.cc}:${p.name}:${p.lat}` : `s:${p?.code}`;
  if (s.at.how === 'land') { if (s.cc === 'US') { s.zone = s.at.land.tz; continue; } p = s.at.land.town; key = `t:${p.cc}:${p.name}:${p.lat}`; s.soft = 1; }
  if (!placed.has(key)) placed.set(key, { key, name: p.name, zh: p.zh || null, gid: p.gid, cc: p.cc, lat: p.lat, lon: p.lon, tz: p.tz, n: 0 });
  s.place = placed.get(key); s.place.n++;
}
const places = [...placed.values()].sort((a, b) => b.n - a.n);
const zh = arg('no-probe') ? new Map() : await chinese(places);
// A few big places whose Wikidata item or label isn't the one people use.
const NAMES = { Hamburg: '汉堡', Budapest: '布达佩斯', Monaco: '摩纳哥', 'Vatican City': '梵蒂冈', Tokyo: '东京', 'Guatemala City': '危地马拉城', Singapore: '新加坡', Bremen: '不来梅', Gibraltar: '直布罗陀', 'Hong Kong': '香港', Macau: '澳门', Djibouti: '吉布提', 'San Marino': '圣马力诺', Luxembourg: '卢森堡', 'Gasteiz / Vitoria': '维多利亚', 'Ho Chi Minh City': '胡志明市', 'Santiago de Compostela': '圣地亚哥-德孔波斯特拉' };
// GeoNames often puts a Chinese city at its central subdistrict, and Wikidata then gives that one's name.
const CENTRES = { 胜利街道: '东营', 百城街道: '百色', 思茅区: '普洱', 五松社区: '铜陵', 大良街道: '顺德', 古南街道: '綦江', 花洲街道: '邓州', 宜城街道: '宜兴', 恩城街道: '恩平', 城中街道: '应城', 万盛街道: '万盛', 真州镇: '仪征', 石河子镇: '石河子', 东城街道: '南川', 干州街道: '吉首', 桃州镇: '广德', 娄山关街道: '桐梓', 登州街道: '蓬莱', 辛集镇: '辛集', 重庆主城区: '重庆', 栾城镇: '栾城', 上虞区: '上虞', 桃园区: '桃园', 普兰店区: '普兰店' };
for (const p of places) {
  const z = zh.get(p.gid); const town = p.key[0] === 't';
  p.zh = NAMES[p.name] || (z && (town ? hans(z).replace(/^(.{2,})[市縣县]$/, '$1') : hans(z))) || p.zh;
  if (p.cc === 'CN' || p.cc === 'TW') p.zh = CENTRES[p.zh] || p.zh; else if (p.cc === 'HK') p.zh ||= '香港';
  if (p.zh && !/^[\u3400-\u9fff·．.\-]+$/.test(p.zh)) p.zh = null;
}
places.forEach((p, i) => { p.i = i; });

const zones = [...new Set([...places.map((p) => p.tz), ...good.map((s) => s.zone).filter(Boolean)])]; const lands = [...new Set(good.map((s) => s.cc))];
good.sort((a, b) => (a.streams[0].url < b.streams[0].url ? -1 : 1));
const file = {
  v: 1, made: new Date().toISOString().slice(0, 10), total: all.length, zones, lands,
  places: places.map((p) => [p.name, p.zh === p.name ? 0 : p.zh || 0, p.cc, +p.lat.toFixed(2), +p.lon.toFixed(2), zones.indexOf(p.tz)]),
  st: {
    id: packIds(good.map((s) => s.id)), name: good.map((s) => s.name), cc: good.map((s) => lands.indexOf(s.cc)), place: good.map((s) => (s.place ? s.place.i * 2 + s.soft : -1)), zone: good.map((s) => (s.place || !s.zone ? -1 : zones.indexOf(s.zone))),
    lang: good.map((s) => s.langs.join(' ')), style: good.map((s) => s.style), plays: good.map((s) => s.plays), streams: packStreams(good.map((s) => s.streams)),
  },
};
writeFileSync(arg('out') || OUT, JSON.stringify(file));
log(`wrote ${good.length} stations, ${places.length} places, ${lands.length} countries, ${new Set(good.flatMap((s) => s.langs)).size} languages in ${mins()}`);
