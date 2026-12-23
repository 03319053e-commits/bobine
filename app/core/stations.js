// Radio stations: what kind they are, which language they speak and where they stand.
// Shared by the page (which reads data/radio.json and asks the live directory for the
// long tail) and by crawler/radio.mjs (which writes data/radio.json).

// ---- styles ----------------------------------------------------------------------------
// The directory's tags are free text in every language. Each station gets up to four of
// these groups; a group is one bit, in this order. Only ever append to this list.

const G = {
  news: [/\b(news|newstalk|noticias?|noticiero|informat\w*|information|info|nachrichten|actualite\w*|actualidad\w*|nyheter|uutiset|notizie|giornale|haber\w*|berita|jornalis\w*|periodis\w*|headlines?|current affairs|politics?|politica|economics?|economy|business|finance|financial|bloomberg|aktuell\w*)\b/, /新闻|新聞|ニュース|经济|經濟|财经|財經|综合|資訊|资讯|뉴스|أخبار|новост|інформ|информ/],
  talk: [/\b(talk|talks|speech|spoken|spoken word|hablada|debates?|opinion|comentarios|interviews?|discussion|conversation|lifestyle|health|parlato|sprechen|wort|charla|magazine)\b/, /разговор|谈话|談話|健康/],
  public: [/\b(public radio|public broadcast\w*|public service|npr|pri|state radio|national radio|full service|cultur\w*|kultur\w*|arts?|literature|education\w*|educativ\w*|science|history|humanities|knowledge)\b/, /культур|文化|文艺|文藝|教育|公共|人民广播/],
  city: [/\b(traffic|transito|verkehr|transport|local information|local life|farm|farming|agricultur\w*|weather|travel|tourism)\b/, /交通|私家车|私家車|汽车|汽車|都市|城市|生活|旅游|旅遊|农村|对农|三农/],
  pop: [/\b(pop|top ?40|top hits|(?<!classic )hits?|hitradio|charts?|chr|contemporary|mainstream|love songs?|romantic\w*|baladas?|ballads?|schlager|mpb|adult hits|hot ac|variete)\b/, /流行|поп|хит|ポップ|팝/],
  oldies: [/\b(oldies|(19)?[4-9]0 ?'?s|(19)?[4-9]0er|gold|golden|goldies|retro|nostalg\w*|classic hits|classics|clasicos|evergreens?|vintage|recuerdos?|throwback|old school|old skool)\b/, /怀旧|懷舊|经典|經典|老歌|ретро|ностальг/],
  rock: [/\b(rock|rocks|rockabilly|grunge|rock ?n ?roll|aor|psychedelic)\b/, /摇滚|搖滾|рок\b|ロック/],
  metal: [/\b(\w*metal|metalcore|punk|hardcore punk|gothic|goth|industrial|thrash)\b/, /金属|метал|панк/],
  indie: [/\b(indie|alternative|alternativ\w*|eclectic|experimental|free ?form|underground|shoegaze|new wave|post ?punk|avant ?garde|noise|coldwave|darkwave)\b/, /独立|獨立|инди/],
  jazz: [/\b(jazz\w*|swing|big ?bands?|bebop|bossa|bossa nova|dixieland)\b/, /爵士|джаз|ジャズ|재즈/],
  soul: [/\b(soul|funk\w*|blues\w*|r ?& ?b|rnb|r ?n ?b|rhythm and blues|motown|quiet storm|groove)\b/, /灵魂|蓝调|блюз|соул/],
  hiphop: [/\b(hip ?hop|rap|trap|urban|urbano|urbana|grime|drill)\b/, /嘻哈|说唱|хип|рэп/],
  classical: [/\b(classical|classical music|klassik|klassisch\w*|klassisk|klassinen|klassiek\w*|clasica|classique|classica|musica clasica|opera|baroque|barock|symphon\w*|sinfon\w*|orchestra\w*|chamber music|choral|choir)\b/, /古典|交响|爱乐|愛樂|классическ|クラシック|클래식/],
  electronic: [/\b(electr\w*|house|\w+ house|techno|trance|dance|edm|club|clubbing|drum ?(and|&|n) ?bass|dnb|dubstep|disco|italo ?disco|eurodance|hardstyle|hands ?up|rave|breakbeats?|breaks|idm|synth\w*|psytrance|goa|jungle|minimal|dj|djs)\b/, /电子|電子|舞曲|электро|техно|танцев/],
  chill: [/\b(ambient|chill\w*|lounge|relax\w*|downtempo|lo ?fi|easy ?listening|instrumental|new ?age|meditat\w*|sleep|spa|yoga|calm|nature|soft|mellow|trip ?hop|beautiful music|acoustic|piano|slow)\b/, /轻音乐|輕音樂|氛围|放松|冥想|релакс/],
  country: [/\b(country|country music|americana|bluegrass|honky ?tonk|red dirt|outlaw)\b/, /кантри/],
  folk: [/\b(folk\w*|world|world music|worldmusic|musique du monde|traditional|tradicional\w*|traditionnel\w*|celtic|irish|ethnic\w*|volksmusik|volkstumlich\w*|polka|laik[ao]|rebetiko|balkan|narodna\w*|turbo ?folk|arabic|arabesk|persian|bollywood|hindi|punjabi|desi|tamil|telugu|bhangra|ghazal\w*|carnatic|hindustani|filmi|halk|turku|fado|flamenco|chanson|afro\w*|afrobeats?|highlife|kizomba|soukous|zouk|amapiano|klezmer|music from \w+)\b/, /民歌|民族|民谣|民謠|фолк|шансон|народн/],
  latin: [/\b(latin\w*|salsa|cumbia\w*|reggaeton|bachata|merengue|tropical\w*|mexicana?|grupera?o?|gruperas?|bandas?|nortena?o?|rancheras?|mariachi|tango|sertanejo|samba|forro|pagode|vallenato|musica en espanol|boleros?|corridos|duranguense|perreo)\b/],
  reggae: [/\b(reggae|dub|dancehall|ska|roots reggae|caribbean|soca|calypso|rocksteady)\b/, /雷鬼|регги/],
  screen: [/\b(anime|j ?pop|k ?pop|c ?pop|j ?rock|gam(e|es|ing)|video ?games?|chiptunes?|8 ?bit|soundtracks?|film\w*|movies?|cinema|otaku|vocaloid|ost|broadway|musicals?|show ?tunes)\b/, /动漫|動漫|影视|影視|电影|アニメ|ゲーム|аниме|саундтрек/],
  sports: [/\b(sports?|sportradio|deportes?|deportiv\w*|esportes?|football|futbol|futebol|fussball|soccer|baseball|basketball|hockey|cricket|espn|nfl|nba|nhl|mlb)\b/, /体育|體育|спорт|スポーツ/],
  campus: [/\b(community|community radio|college|college radio|university\w*|universit\w+|student\w*|campus|comunitaria\w*|associati\w*|non ?commercial|volunteer|pirate|free radio|freies radio|radio libre|hospital radio)\b/, /校园|校園|社区|大学|студен/],
  faith: [/\b(christian\w*|cristian\w*|gospel|religi\w*|catholic\w*|catolic\w*|katholi\w*|islam\w*|muslim|quran|koran|coran|worship|praise|church|bible|biblical|bibel|prayer|evangel\w*|hindu\w*|buddh\w*|bhakti|bhajans?|devotional|jewish|torah|orthodox\w*|hymns?|sermons?|ccm|salat|nasheeds?|adventist|jesus)\b/, /佛|福音|基督|天主|圣经|правосл|христи|قرآن|القرآن|إسلام|اسلام/],
  kids: [/\b(kids?|children\w*|infantil\w*|kinder\w*|enfants?|bambini|baby|babies|lullab\w*|nursery|disney)\b/, /少儿|儿童|兒童|儿歌|детск|こども/],
  stories: [/\b(old ?time ?radio|otr|comedy|humou?r|comedia|drama\w*|theatr?e?r?|audio ?books?|stor(y|ies)|storytelling|radio ?play|horspiel\w*|hoerspiel\w*|mystery|fiction|tales)\b/, /故事|小说|小說|评书|評書|相声|戏曲|戲曲|京剧|越剧|豫剧|曲艺|广播剧|юмор|落語/],
  airwaves: [/\b(scanner|police|air traffic( control)?|atc|aviation|airport|emergency|fire department|ham radio|amateur radio|short ?wave|numbers station|marine|railroad|trains?)\b/],
};
export const STYLES = Object.keys(G);
/** The order they are offered in. */
export const STYLE_ORDER = ['news', 'pop', 'jazz', 'classical', 'rock', 'electronic', 'chill', 'oldies', 'public', 'folk', 'latin', 'soul', 'hiphop', 'indie', 'city', 'talk', 'sports', 'screen', 'stories', 'country', 'metal', 'reggae', 'campus', 'faith', 'kids', 'airwaves'];
const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_/|;.\-–—]+/g, ' ').replace(/\s+/g, ' ').trim();
const hits = (k, s) => G[k].some((re) => re.test(s));

/** Tags (a comma-separated string or a list) and a name → a bit mask, at most four groups. */
export function stylesOf(tags, name = '') {
  const list = (Array.isArray(tags) ? tags : String(tags || '').split(',')).slice(0, 24).map(plain).filter((x) => x && x.length < 60 && !/\b(western|eastern|central|southern|northern|rest) (europe|asia|africa|america)\b/.test(x));
  const title = plain(name);
  const score = {};
  list.forEach((tag, i) => { for (const k of STYLES) if (hits(k, tag)) score[k] = (score[k] || 0) + 1.5 - Math.min(1, i * 0.08); });
  for (const k of STYLES) if (hits(k, title)) score[k] = (score[k] || 0) + 2.2;
  // "alternative rock" is rock, "classic hits" are not classical; a station that has everything has its first four.
  const best = Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return best.reduce((m, [k]) => m | (1 << STYLES.indexOf(k)), 0);
}
export const styleBit = (k) => 1 << STYLES.indexOf(k);
export const styleList = (mask) => STYLE_ORDER.filter((k) => mask & styleBit(k));

// ---- names --------------------------------------------------------------------------------

/** Directory names carry bit rates, codecs and ornaments; the page shows those elsewhere. */
export function cleanName(name) {
  let s = String(name || '').replace(/[\u0000-\u001f\u200b-\u200f\ufeff]/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  s = s.replace(/[\u{1f000}-\u{1faff}\u{2600}-\u{27bf}\u{fe0f}]/gu, '').replace(/^[\s._\-–—*#!|~+=:,;'"`´°•●★☆►▶«»]+/, '').replace(/[\s_\-–—*|~+=:,;•●★☆]+$/, '');
  const cut = s.replace(/\s*[([【（]\s*(?:HLS|AAC\+?|HE-?AAC|v2|MP3|OGG|OPUS|FLAC|HTTPS?|SSL|HD|HQ|High Quality|stream\w*|online|live|audio|高清|\d{2,4}\s*k(?:bps?|bit\/s)?|[\s,/+·-])+(?:\s*stream)?\s*[)\]】）]/gi, '')
    .replace(/\s*[-–|]?\s*\b(?:\d{2,3}\s?k(?:bps?|bit\/s)?(?:\s*(?:MP3|AAC\+?|OGG|OPUS))?|\d{2,3}\s?(?:MP3|AAC\+?|OGG|OPUS))\s*$/i, '').replace(/\s*[-–|]\s*(?:MP3|AAC\+?|OGG|OPUS|HLS|Live ?Stream|Livestream)\s*$/i, '').trim();
  s = cut.length >= 2 ? cut : s;
  s = s.replace(/(?:\s*\|\s*(?:HQ|DLF|ORF|ARD))+$/, '');
  return s.length > 72 ? `${s.slice(0, 70).trim()}…` : s;
}
/** SomaFM's servers refuse players on github.io, netlify.app and the like. That is their decision, so it isn't listed. */
export const turnsAway = (url) => /^https?:\/\/(?:[^/]*\.)?somafm\.com[:/]/i.test(url || '');
/** Qingting relays hundreds of Chinese stations from servers that are hardly faster than the sound itself once you are far away. */
export const relayed = (url) => /^https?:\/\/[^/]*(?:qtfm\.cn|qingting\.fm)\//i.test(url || '');
/** Two listings with the same key in the same country are one station. */
export function nameKey(name) {
  // "BRTV北京交通广播 FM103.9" and "北京交通广播" are one station; "AsiaFM亚洲音乐台" and "Big B Radio亚洲音乐台" are two.
  const full = cleanName(name).normalize('NFKC'); const brand = /[a-z]{2}/i.test(full.replace(/(?<![a-z])(?:FM|AM|[MK]Hz|CNR|CRI|BRTV|CCTV|HD|HQ)(?![a-z])/gi, ' '));
  const han = brand ? '' : full.replace(/[^\u3400-\u9fff]/g, '').replace(/(?:人民)?广播电台|电台|频率$|频道$/g, ''); if (han.length >= 4) return han;
  return plain(cleanName(name)).replace(/(?<!\p{L})(the|radio|fm|am|online|live|stream|webradio)(?!\p{L})/gu, ' ').replace(/[^\p{L}\p{N}]+/gu, '') || plain(name);
}

// ---- languages ------------------------------------------------------------------------------

const ALIAS = { mandarin: 'zh', 'mandarin chinese': 'zh', chinese: 'zh', 'simplified chinese': 'zh', putonghua: 'zh', 中文: 'zh', 普通话: 'zh', cantonese: 'yue', 粤语: 'yue', hokkien: 'nan', taiwanese: 'nan', farsi: 'fa', dari: 'fa', castilian: 'es', español: 'es', 'español mexico': 'es', 'español internacional': 'es', 'brazilian portuguese': 'pt', 'português do brasil': 'pt', português: 'pt', 'american english': 'en', 'british english': 'en', 'english uk': 'en', deutsch: 'de', 'swiss german': 'de', français: 'fr', italiano: 'it', русский: 'ru', greek: 'el', 'modern greek': 'el', flemish: 'nl', filipino: 'fil', tagalog: 'fil', moldavian: 'ro', norwegian: 'no', 'norwegian bokmål': 'no', nynorsk: 'no', serbocroatian: 'sr', valencian: 'ca', occitan: 'oc', uyghur: 'ug', kurdish: 'ku', sinhala: 'si', gaelic: 'gd', burmese: 'my', tibetan: 'bo', bangla: 'bn', panjabi: 'pa' };
const SAME = { cmn: 'zh', nb: 'no', nn: 'no', tl: 'fil', iw: 'he', in: 'id', sh: 'sr', mo: 'ro', gsw: 'de', arb: 'ar', prs: 'fa', ger: 'de', fre: 'fr', dut: 'nl', chi: 'zh', cze: 'cs', gre: 'el', per: 'fa', rum: 'ro', slo: 'sk', alb: 'sq', arm: 'hy', baq: 'eu', bur: 'my', geo: 'ka', ice: 'is', mac: 'mk', mao: 'mi', may: 'ms', tib: 'bo', wel: 'cy' };
// "português (brasil)", "español - latinoamérica", "язык: русский" and the many misspellings
const STEMS = [[/espa.?n|spanish|castell/, 'es'], [/portug/, 'pt'], [/fran[cs]/, 'fr'], [/deuts?ch|german/, 'de'], [/engli|ingles/, 'en'], [/ital/, 'it'], [/русс|russ|^rus$/, 'ru'], [/укра|ukra/, 'uk'], [/roman/, 'ro'], [/turk/, 'tr'], [/indones/, 'id'], [/korea|한국/, 'ko'], [/japan|日本/, 'ja'], [/arab|عرب/, 'ar'], [/chin|mandar|国语|國語|汉语|华语/, 'zh'], [/cantones|粵|粤/, 'yue'], [/polsk|polish/, 'pl'], [/nederl|dutch/, 'nl'], [/luganda/, 'lg'], [/ελλ|greek/, 'el'], [/srpsk|serb/, 'sr'], [/hrvat|croat/, 'hr'], [/bulgar|бълг/, 'bg'], [/magyar|hungar/, 'hu'], [/cesk|czech/, 'cs'], [/tieng viet|vietnam/, 'vi'], [/suom|finnish/, 'fi'], [/svensk|swed/, 'sv']];
const two = (c) => { try { return Intl.getCanonicalLocales(c)[0]; } catch { return c; } };
let names = null;
function byName(x) {
  if (!names) {
    names = new Map(Object.entries(ALIAS));
    const dn = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
    const two = [...'abcdefghijklmnopqrstuvwxyz'];
    for (const a of two) for (const b of two) { const n = dn.of(a + b); if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), a + b); }
    for (const c of ['yue', 'nan', 'hak', 'ast', 'fil', 'haw', 'hsb', 'dsb', 'nds', 'sco', 'smn', 'sma', 'szl', 'csb', 'fur', 'vec', 'lld', 'ckb', 'kab', 'rif', 'zgh', 'bho', 'mai', 'ceb', 'nah', 'quc', 'pap', 'crs', 'gil', 'chr', 'nso', 'sah', 'tyv', 'udm']) { const n = dn.of(c); if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), c); }
  }
  return names.get(x) || null;
}
export function langsOf(language, codes) {
  const out = [];
  const add = (c) => { const k = SAME[c] || SAME[two(c)] || two(c); if (k && !out.includes(k) && out.length < 3) out.push(k); };
  for (const c of String(codes || '').toLowerCase().split(',')) { const m = /^\s*([a-z]{2,3})(?:-|_|\s*$)/.exec(c); if (m) add(m[1]); }
  if (!out.length) for (const n of String(language || '').toLowerCase().split(/[,/&;]| and /)) { const x = n.replace(/^#/, '').trim(); const c = byName(x) || STEMS.find(([re]) => re.test(plain(x)))?.[1] || (/^[a-z]{2}(-[a-z]{2})?$/.test(x) ? x.slice(0, 2) : null); if (c) add(c); }
  return out;
}

// ---- parts of the world -----------------------------------------------------------------------

export const CONTINENTS = ['AS', 'EU', 'NA', 'SA', 'AF', 'OC'];
const LANDS = {
  AF: 'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW',
  AS: 'AE AF AM AZ BD BH BN BT CC CN CX CY GE HK ID IL IN IO IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE',
  EU: 'AD AL AT AX BA BE BG BY CH CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK',
  NA: 'AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC TT US VC VG VI',
  OC: 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS',
  SA: 'AR BO BR CL CO EC FK GF GS GY PE PY SR UY VE',
};
const OF = {}; for (const [c, l] of Object.entries(LANDS)) for (const x of l.split(' ')) OF[x] = c;
export const continentOf = (cc) => OF[cc] || null;

// ---- the packed file ----------------------------------------------------------------------------

export const CODECS = ['STREAM', 'MP3', 'AAC', 'AAC+', 'OGG', 'OPUS', 'FLAC'];
export const MIME = { MP3: 'audio/mpeg', AAC: 'audio/aac', 'AAC+': 'audio/aac', OGG: 'audio/ogg; codecs="vorbis"', OPUS: 'audio/ogg; codecs="opus"', FLAC: 'audio/ogg; codecs="flac"' };
// flags of one stream
export const CORS = 1; export const HLS = 2; export const TELLS = 4; // its own server says what is playing

/** Directory row → the same shape that `unpack` gives, for stations outside the snapshot. */
export function fromDirectory(s) {
  const codec = CODECS.includes(s.codec) ? s.codec : /AAC/.test(s.codec || '') ? 'AAC' : 'STREAM';
  return {
    id: s.stationuuid, name: cleanName(s.name), cc: s.countrycode || '', place: null, langs: langsOf(s.language, s.languagecodes), style: stylesOf(s.tags, s.name), plays: s.clickcount || 0, home: s.homepage || null, art: s.favicon || null,
    lat: s.geo_lat ?? null, lon: s.geo_long ?? null,
    streams: [{ url: s.url_resolved || s.url, codec, kbps: s.bitrate || null, cors: false, hls: !!s.hls }],
  };
}

const hex = (n) => n.toString(16).padStart(2, '0');
const uuids = (b64) => { const b = atob(b64); const out = []; for (let i = 0; i < b.length; i += 16) { let s = ''; for (let k = 0; k < 16; k++) s += (k === 4 || k === 6 || k === 8 || k === 10 ? '-' : '') + hex(b.charCodeAt(i + k)); out.push(s); } return out; };
export const packIds = (ids) => { let s = ''; for (const id of ids) for (const x of id.replace(/-/g, '').match(/../g)) s += String.fromCharCode(parseInt(x, 16)); return btoa(s); };

/** data/radio.json → { stations, places }, the most played first. The file holds columns, in the
 *  order of the addresses: neighbours share long prefixes, so it packs to half the size. */
export function unpack(j) {
  const places = j.places.map(([en, zh, cc, lat, lon, zone], i) => ({ i, en, zh: zh || en, cc, lat, lon, tz: j.zones[zone], list: [] }));
  const c = j.st; const ids = uuids(c.id); const stations = new Array(ids.length);
  let url = '';
  for (let i = 0; i < stations.length; i++) {
    const streams = c.streams[i].split(' ').map((x) => {
      const [keep, codec, kbps, flags, ...rest] = x.split(',');
      url = url.slice(0, +keep) + rest.join(',');
      return { url: `https://${url}`, codec: CODECS[+codec], kbps: +kbps || null, cors: !!(+flags & CORS), hls: !!(+flags & HLS), tells: !!(+flags & TELLS) };
    });
    const p = c.place[i] >= 0 ? places[c.place[i] >> 1] : null; // the odd ones only name a country: they stand at its capital
    const st = { id: ids[i], name: c.name[i], cc: j.lands[c.cc[i]], place: p, soft: c.place[i] >= 0 && (c.place[i] & 1) === 1, zone: p ? p.tz : j.zones[c.zone[i]] || null, langs: c.lang[i] ? c.lang[i].split(' ') : [], style: c.style[i], plays: c.plays[i], streams };
    stations[i] = st;
  }
  stations.sort((a, b) => b.plays - a.plays);
  stations.forEach((st, i) => { st.i = i; st.place?.list.push(st); });
  return { stations, places, made: j.made, total: j.total };
}
/** The other direction, used by the crawler. URLs share long prefixes with their neighbours. */
export function packStreams(rows) {
  let last = '';
  return rows.map((list) => list.map(({ url, codec, kbps, cors, hls, tells }) => {
    const u = url.replace(/^https:\/\//, ''); let k = 0;
    while (k < last.length && k < u.length && last[k] === u[k]) k++;
    last = u;
    return [k, Math.max(0, CODECS.indexOf(codec)), kbps || 0, (cors ? CORS : 0) | (hls ? HLS : 0) | (tells ? TELLS : 0), u.slice(k)].join(',');
  }).join(' '));
}
