// Builds data/airwaves.json: broadcasts of the past, picked by collection, never by open search.
//
//   node crawler/airwaves.mjs [--geo DIR]
//
// Everything is on the Internet Archive and carries its own terms: the Shortwave Radio Audio
// Archive (CC BY-NC), Other Minds' KPFA tapes (CC BY-NC-ND), government recordings and
// Armed Forces Radio (public domain), the first talk show made for the Internet (public domain),
// and stations that put their own programmes there. Each recording gets a date, a town and a kind.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENT } from './polite.mjs';
import { gazetteer } from './places.mjs';
import { dated, fileDate, iso } from './dates.mjs';

const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const OUT = new URL('../data/airwaves.json', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (v) => String([].concat(v ?? '')[0]).replace(/\s+/g, ' ').trim();

async function json(url) {
  for (let i = 0; i < 5; i++) {
    try { const r = await fetch(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(60000) }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch { /* again */ }
    await sleep(1500 * (i + 1));
  }
  return null;
}
async function list(q, fields = ['identifier', 'title', 'date', 'licenseurl', 'description']) {
  const out = [];
  for (let page = 1; page < 9; page++) {
    const p = new URLSearchParams({ q, rows: 1000, page, output: 'json' }); for (const f of fields) p.append('fl[]', f); p.append('sort[]', 'identifier asc');
    const r = (await json(`https://archive.org/advancedsearch.php?${p}`))?.response; if (!r) break;
    out.push(...r.docs); if (out.length >= r.numFound || !r.docs.length) break;
  }
  return out;
}
const secs = (l) => { const p = String(l || '').split(':').map(Number); return Math.round(p.length > 1 ? p.reduce((a, b) => a * 60 + b, 0) : +l || 0); };
/** The MP3 of every recording in an item: the uploader's own, else the Archive's copy. */
async function files(id) {
  const m = await json(`https://archive.org/metadata/${encodeURIComponent(id)}`); if (!m?.files) return null;
  const mp3 = m.files.filter((f) => /\.mp3$/i.test(f.name) && f.private !== 'true'); const by = new Map();
  for (const f of mp3) { const root = f.source === 'original' ? f.name : f.original || f.name; const old = by.get(root); if (!old || f.source === 'original' || (/vbr/i.test(f.format) && old.source !== 'original')) by.set(root, f); }
  return { meta: m.metadata || {}, files: [...by.values()].map((f) => ({ name: f.name, title: text(f.title), secs: secs(f.length) })).filter((f) => f.secs > 4).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })) };
}
async function each(items, size, fn) { let i = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) await fn(items[i++]); })); }

// ---- who was on the air, and from where -----------------------------------------------------------

// pattern | town | country | language when the title doesn't say
const WHO = `
fall of the berlin wall|unification of germany|elections in east germany|radio berlin intern|rudolf hess|deutsche schallplatten|DDR@Berlin@DE@
mao zedong|radio peking|radio beijing|china radio int|china's first|communist party of china|beijing hour|china invades|japan- ?china|cnr ?1|firedrake@Beijing@CN@
radio moscow|soyuz|soviet|russian|gorbachev|brezhnev|andropov|voice of russia|radio liberty|sputnik|german- ?soviet|radio station peace|october anniversary@Moscow@RU@
the buzzer|uvb-?76|the pip|squeaky wheel@Moscow@RU@
hong kong handover|hong kong relay@Hong Kong@HK@
fall of saigon|voice of vietnam|vietnam@Hanoi@VN@
hirohito|nhk|radio japan|radio tokyo|furusato|shiokaze|jsr@Tokyo@JP@
voice of korea|radio pyongyang|kcbs|echo of unification|north korea|korean central@Pyongyang@KP@
kbs|radio korea|voice of the people|voice of hope@Seoul@KR@
voice of greece|helliniki|\\bera\\b|\\bert\\b|radio station of macedonia@Athens@GR@el
romania|bucharest|antena satelor@Bucharest@RO@
all india radio|air national|song of india|akashvani|indira|radio kashmir|indo-pakistan@New Delhi@IN@
pakistan@Islamabad@PK@
bangladesh@Dhaka@BD@
sri lanka|ceylon@Colombo@LK@
nepal@Kathmandu@NP@
bhutan@Thimphu@BT@
tibet@Lhasa@CN@bo
mongolia@Ulan Bator@MN@
tashkent|uzbek@Tashkent@UZ@
tajik@Dushanbe@TJ@
turkmen@Ashgabat@TM@
voice of turkey|trt|emergency.*turkey@Ankara@TR@
thailand|bangkok@Bangkok@TH@
indonesia|rri |ampegan@Jakarta@ID@
malaya|malaysia|rtm |sarawak|wai fm@Kuala Lumpur@MY@
singapore@Singapore@SG@
pilipinas|philippines|dxcr|feba|febc@Manila@PH@
khmer rouge|cambodia@Phnom Penh@KH@km
myanmar|burma|democratic voice of b@Yangon@MM@
taiwan|radio free asia|voice of free china|sound of hope@Taipei@TW@
afghanistan|kabul@Kabul@AF@
radio baghdad|voice of free iraq|mother of battles|voice of peace from baghdad|iraq@Baghdad@IQ@
kuwait@Kuwait City@KW@
iran|irib|farda|tehran@Tehran@IR@
oman@Muscat@OM@
saudi|internationale in french@Riyadh@SA@
sana'?a|yemen@Sanaa@YE@
bahrain@Manama@BH@
damascus|syria@Damascus@SY@
jordan|king hussein|palast@Amman@JO@
kol israel|kol yisrael|israel|abba eban|golda meir|voice of peace radio ship@Jerusalem@IL@
cairo|egypt|sadat@Cairo@EG@
jamahiriya|libya@Tripoli@LY@
tunisia@Tunis@TN@
algeri@Algiers@DZ@
morocc|mediterranee internationale@Tangier@MA@
sahara@Tindouf@DZ@es
sudan|darfur|dabanga@Khartoum@SD@
ethiopia|fana|oromiya|tigray|oromo@Addis Ababa@ET@am
eritrea@Asmara@ER@
hargeisa|somali@Hargeysa@SO@so
kenya@Nairobi@KE@
uganda@Kampala@UG@
tanzania|zanzibar|zbc@Zanzibar@TZ@sw
kigali|rwanda@Kigali@RW@
zaire|congo@Kinshasa@CD@fr
gabon|africa no@Libreville@GA@fr
cameroun|cameroon@Yaoundé@CM@fr
biafra|nigeria|kaduna@Lagos@NG@
ghana@Accra@GH@
gambia@Banjul@GM@
guinea bissau|portuguesa@Bissau@GW@pt
radio guinea|guinee|guinée|conakry@Conakry@GN@fr
mali@Bamako@ML@fr
benin@Cotonou@BJ@fr
mozambique|marques|radio pax@Maputo@MZ@
angola|vorgan@Luanda@AO@pt
zambia@Lusaka@ZM@
rhodesia|zimbabwe@Harare@ZW@
malawi@Blantyre@MW@
botswana@Gaborone@BW@
swazi@Manzini@SZ@
channel africa|radio rsa|rsa |south africa|sonder grense@Johannesburg@ZA@
madagascar@Antananarivo@MG@
helena@Jamestown@SH@en
radio australia|abc |jazz notes|sydney|saturday night country|northern territory|australia@Melbourne@AU@en
new zealand|rnz@Wellington@NZ@en
papua|rabaul|wantok|nbc |new britain|tok pisin@Port Moresby@PG@
solomon@Honiara@SB@
vanuatu@Port-Vila@VU@
tahiti@Papeete@PF@
cook islands@Avarua@CK@en
kiribati@Tarawa@KI@
kiev|ukrain@Kyiv@UA@
vilnius|lithuania@Vilnius@LT@
belarus|belorussian@Minsk@BY@
pridnestrov|transnistria|pridniestrovie@Tiraspol@MD@
polon|poland|polish|polskie|pope john@Warsaw@PL@
czech|prague@Prague@CZ@
slovakia@Bratislava@SK@
budapest|hungar@Budapest@HU@
serbia|yugoslavia|belgrade@Belgrade@RS@
croatia@Zagreb@HR@
bulgaria|sofia@Sofia@BG@
tirana|albania@Tirana@AL@
vatican|vaticana|pope@Vatican City@VA@
rai |rai-|bollettino|irrs|italy|spaceshuttle@Rome@IT@
austria|österreich@Vienna@AT@
switzerland|swiss@Bern@CH@
luxem|rtl@Luxembourg@LU@
france|rfi|alsace@Paris@FR@fr
espa[nñ]a|spain|spanish number|spanish sahara@Madrid@ES@es
portugal@Lisbon@PT@pt
nederland|netherland|rnw|happy station|media network|ptt voice|holland@Hilversum@NL@
deutsche welle@Köln@DE@
ndr |hamburger|channel 292|öömrang|mi amigo|marinesender|gruss an bord|lokal ?radio|daf@Hamburg@DE@de
sweden|grimeton|saq@Stockholm@SE@
norway|norwegian@Oslo@NO@
denmark|danish@Copenhagen@DK@
finland|scandinavian weekend@Helsinki@FI@
iceland@Reykjavík@IS@
bbc|shipping forecast|diana|midwinter|mountbatten|duke of windsor|challenger disaster|falkland|atlantico del sur|bfbs|uk |churchill \\(@London@GB@en
rté|rte |ireland@Dublin@IE@en
radio caroline|pirate joe|laser@London@GB@en
canada|rci|swl digest|shortwave listener|october crisis|chu |cbc|cfax|ckcm|halifax|bonsoir@Montréal@CA@
havana|habana|cuba|rebelde|progreso|reloj|alpha 66|hm01|atencion@Havana@CU@
haiti|cap haitien|4veh@Cap-Haïtien@HT@
clarin|dominican@Santo Domingo@DO@es
grenada|windward@Saint George's@GD@en
turks@Cockburn Town@TC@en
bonaire|trans world radio@Kralendijk@BQ@
mexico|educaci[oó]n@Mexico City@MX@es
guatemala|radio maya@Guatemala City@GT@
nicaragua|sandino@Managua@NI@es
costa rica|reloj, san|peace international@San José@CR@
colombia|colosal|huila|llano|alcaravan|atlantida, col@Bogotá@CO@es
venezuela|torbes|rumbos@Caracas@VE@es
hcjb|ecuador|quito|voice of the andes@Quito@EC@
juliaca|peru|atlantida@Lima@PE@es
bolivia|santa cruz@Santa Cruz de la Sierra@BO@es
chile@Santiago@CL@
galapagos@Guayaquil@EC@es
guyana@Georgetown@GY@en
bermuda@Hamilton@BM@en
mcmurdo|antarctic network@Christchurch@NZ@en
bizim radio@Leipzig@DE@tr
argentin|lu1ze@Buenos Aires@AR@es
brasil|brazil|amazônia|amazonia|clube do@Brasília@BR@pt
paraguay@Asunción@PY@es
voice of america|voa|communications world|josephine baker|apollo|gemini|mars landing|space shuttle|president (?:johnson|reagan|nixon|kennedy|carter|ford)|reagan|nixon|johnson|agnew|kennedy|wwv|afrts|armed forces|free america|wrmi|wbcq|wrno|wwcr|wtww|world of radio|usa radio|hurricane watch|radio americas@Washington@US@en
kgei|kusw|san francisco|knls|kyoi|kcbi|kvhf@San Francisco@US@en
new york|wmca|wabc@New York City@US@en
adventist|awr@Guam@GU@
denge kurdistan@Erbil@IQ@ku
famagusta|cyprus@Nicosia@CY@
malta@Valletta@MT@en
azerbaijan@Baku@AZ@
armenia@Yerevan@AM@
georgia@Tbilisi@GE@`.trim().split('\n').map((l) => { const [re, town, cc, lang] = l.split('@'); return { re: new RegExp(re, 'i'), town, cc, lang }; });

const TONGUE = [['english', 'en'], ['spanish|español', 'es'], ['french|français', 'fr'], ['german|deutsch', 'de'], ['russian', 'ru'], ['greek', 'el'], ['portuguese', 'pt'], ['italian', 'it'], ['arabic', 'ar'], ['hebrew', 'he'], ['mandarin|chinese', 'zh'], ['cantonese', 'yue'], ['japanese', 'ja'], ['korean', 'ko'], ['vietnamese', 'vi'], ['hausa', 'ha'], ['swahili', 'sw'], ['tamil', 'ta'], ['hindi', 'hi'], ['urdu', 'ur'], ['bengali', 'bn'], ['sinhala', 'si'], ['turkish', 'tr'], ['persian|farsi', 'fa'], ['dari', 'fa'], ['malay', 'ms'], ['indonesian', 'id'], ['burmese', 'my'], ['mongolian', 'mn'], ['turkmen', 'tk'], ['belorussian|belarusian', 'be'], ['polish', 'pl'], ['romanian', 'ro'], ['somali', 'so'], ['tok pisin', 'tpi'], ['bislama', 'bi'], ['dutch', 'nl'], ['amharic', 'am'], ['tibetan', 'bo']].map(([re, c]) => [new RegExp(`\\b(?:in|language|service|,|&|and|\\/)\\s*(?:${re})\\b|\\b(?:${re})\\s*(?:language|service|program)`, 'i'), c]);

const PIRATE = /pirate|wolverine|behavior night|radio ronin|casablanca|bogusman|undercover|renegade radio|channel z|x-?fm|xfm|radio strange|liquid radio|dit dah|wknd|hard tack|crystal ship|boombox|black cat|rave on|bust a nut|grizzly|gallifrey|gaga|appalachia|true classic rock|red mercury|captain morgan|hot legs|chairman of the board|tnfm|jolly roger|radio confusion|warg|green river|north woods|radio free whatever|borderhunter|impala|radio joey|amica|free radio service|echo one|undercover|shrimp boat|tip & elvis|all along the watch|watchtower|bochf|boards of canada|cinco de mayo|mac shortwave|clandestine|unid shortwave/i;
const SIGNAL = /interval signal|numbers? station|spy|buzzer|uvb|time signal|time station|wwv|chu canada|leap second|station id|sign[- ]?o(n|ff)|jingle|id'?s\b|test (transmission|broadcast)|voice mirror|beacons?|maritime weather|shipping forecast|bollettino|grimeton|saq|utility|ham radio|hurricane|yacht|volmet|marine/i;
const EVENT = /death of|assassinat|fall of|coup|war\b|invad|invasion|crisis|election|launch|apollo|gemini|soyuz|sputnik|resign|handover|funeral|unification|revolution|hijack|highjack|parade|treaty|martial law|challenger|landing|9\/11|september 11|disaster|earthquake|millenn|bomb|uprising|riot|protest|brexit|obama|storm|tsunami|attack|hostag|olympic|moon|mars|first satellite|visit to israel|80th birthday|president johnson|anniversary of the c|final|farewell|last broadcast|closing/i;
const MUSIC = /music|jazz|song|concert|country|night country|hits|rock|orchestra|talking machine|isle of music|marion's attic/i;
const kindOf = (t) => (PIRATE.test(t) ? 'pirate' : SIGNAL.test(t) ? 'signal' : EVENT.test(t) ? 'event' : MUSIC.test(t) ? 'music' : 'world');

// ---- the collections --------------------------------------------------------------------------------

const SETS = [
  { id: 'sraa', name: 'Shortwave Radio Audio Archive', lic: 'CC BY-NC', link: 'https://shortwavearchive.com' },
  { id: 'om', name: 'Other Minds Archive', lic: 'CC BY-NC-ND', link: 'https://archive.org/details/other_minds' },
  { id: 'nara', name: 'US National Archives', lic: 'Public domain', link: 'https://archive.org/details/wwIIarchive-audio' },
  { id: 'afrs', name: 'Armed Forces Radio Service', lic: 'Public domain', link: 'https://archive.org/details/wwIIarchive-audio' },
  { id: 'itr', name: 'Internet Talk Radio', lic: 'Public domain', link: 'https://archive.org/search?query=creator%3A%22Internet+Talk+Radio%22' },
  { id: 'otrr', name: 'Old Time Radio Researchers', lic: 'CC BY-NC-ND', link: 'https://www.otrr.org' },
  { id: 'nbc', name: 'NBC, D-Day', lic: 'Public domain', link: 'https://archive.org/details/NBCCompleteBroadcastDDay' },
  { id: 'dimx', name: 'Dimension X', lic: 'Public domain', link: 'https://archive.org/details/Dimension-X' },
];
const FREE = 'licenseurl:(*creativecommons* OR *publicdomain*)';
// Speeches and broadcasts made to spread hatred stay out, however historic.
const NO = /hitler|goebbels|bund rally|berlin broadcast|german radio|tokyo rose|zero hour|mussolini|ezra pound|ku klux|renegade broadcast|rudolf hess|radio enoch/i;

const rec = []; const add = (r) => { if (!NO.test(`${r.title} ${r.item}`)) rec.push(r); };
const clean = (s) => s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const spaced = (s) => clean(s.replace(/([a-z])(\d)/gi, '$1 $2').replace(/(\d)([A-Z])/g, '$1 $2').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/\band(?=[A-Z ])/g, ' and '));

const log = (...a) => console.log(...a); const t0 = Date.now();

{ // short wave, 1930s to now
  const items = await list('collection:shortwave-radio-audio-archive AND mediatype:audio'); let n = 0;
  await each(items, 10, async (d) => {
    if (!d.licenseurl) return; const f = await files(d.identifier); if (!f) return; const title = text(d.title); const { date, rest } = dated(title);
    f.files.slice(0, 12).forEach((x, i, all) => {
      const when = date && date.length > 7 ? date : (fileDate(x.name)?.slice(0, 4) === date?.slice(0, 4) || !date ? fileDate(x.name) : null) || date || text(d.date).slice(0, 4);
      add({ set: 'sraa', item: d.identifier, file: x.name, title: rest + (all.length > 1 ? ` (${i + 1}/${all.length})` : ''), date: when, secs: x.secs, kind: kindOf(title), say: `${title} ${x.name}`, full: title }); n++;
    });
  });
  log('short wave', n);
}
{ // KPFA in Berkeley and friends
  const items = (await list(`collection:other_minds AND mediatype:audio AND ${FREE}`)).filter((d) => /^(19[4-9]\d)/.test(text(d.date))); let n = 0;
  await each(items, 10, async (d) => {
    const f = await files(d.identifier); if (!f) return; const date = text(d.date).slice(0, 10).replace(/-01-01$/, (x) => (/_XX/i.test(d.identifier) || !/_01_01/.test(d.identifier) ? '' : x));
    f.files.slice(0, 6).forEach((x, i, all) => { add({ set: 'om', item: d.identifier, file: x.name, title: text(d.title).replace(/^Ode to Gravity:?\s*/i, 'Ode to Gravity: ').replace(/,? (?:in )?(19\d\d)\)?$/, '') + (all.length > 1 ? ` (${i + 1}/${all.length})` : ''), date, secs: x.secs, kind: /interview|talk|discuss|lecture|visit with|conversation|panel/i.test(text(d.title)) ? 'talk' : 'art', at: ['Berkeley', 'US'], lang: 'en', wep: /^WEP/.test(d.identifier) }); n++; });
  });
  log('Other Minds', n);
}
{ // the war years, from the National Archives
  const items = await list(`collection:wwIIarchive-audio AND mediatype:audio AND ${FREE}`); let n = 0;
  await each(items, 8, async (d) => {
    if (/^Afrs|Thanksgiving|WordsAtWar|Hawthorne|Marches|FB-|KeepemRolling|WhatAreWeFightingFor_|TheVoiceOfTheArmy/i.test(d.identifier)) return;
    const f = await files(d.identifier); if (!f || f.files.length > 4) return; const t = text(d.title); const { date } = dated(t); const s = /(\d\d)[/-](\d\d)[/-](19\d\d)/.exec(t); const when = s ? iso(s[3], s[1], s[2]) : date || text(d.date).slice(0, 10); if (!when) return;
    const uk = /churchill|king george|halifax|british/i.test(t);
    f.files.forEach((x, i, all) => { add({ set: 'nara', item: d.identifier, file: x.name, title: t.replace(/,?\s*\(?\d\d?[/ -]\d\d?[/ -]19\d\d\)?/, '').replace(/^(President )?(Franklin )?(D\.? )?Roosevelt'?s?\s*/i, 'Franklin D. Roosevelt: ').replace(/: "\s*/, ': "').trim() + (all.length > 1 ? ` (${i + 1}/${all.length})` : ''), date: when, secs: x.secs, kind: /news|report|description|rescue|account/i.test(t) ? 'event' : 'speech', at: uk ? ['London', 'GB'] : ['Washington', 'US'], lang: 'en' }); n++; });
  });
  log('war years', n);
}
{ // 1993: the first radio made for the Internet
  let n = 0; await each(await list('creator:"Internet Talk Radio" AND mediatype:audio'), 8, async (d) => { const f = await files(d.identifier); const s = /-(\d\d)(\d\d)(\d\d)$/.exec(d.identifier); if (!f || !s) return; f.files.slice(0, 3).forEach((x, i, all) => { add({ set: 'itr', item: d.identifier, file: x.name, title: text(d.title) + (all.length > 1 ? ` (${i + 1}/${all.length})` : ''), date: `19${s[1]}-${s[2]}-${s[3]}`, secs: x.secs, kind: 'talk', at: ['Washington', 'US'], lang: 'en' }); n++; }); });
  log('Internet Talk Radio', n);
}
// Series: one item, many dated episodes.
const day = (y, m, d) => iso(+y < 100 ? 1900 + +y : y, /\d/.test(m) ? m : null, /\d/.test(d) ? d : null);
const SERIES = [
  ['CommandPerformance', 'afrs', 'Command Performance', 'music', ['Los Angeles', 'US'], (n) => { const m = /CP_(\d\d)-(\d\d)-(\d\d)_ep(\d+)-(.+)\.mp3/i.exec(n); return m && [day(m[1], m[2], m[3]), clean(m[5].replace(/__/g, ', '))]; }],
  ['AfrsJubilee', 'afrs', 'Jubilee', 'music', ['Los Angeles', 'US'], (n) => { const m = /(\d{4})-(\w\w)-(\w\w)-AFRS-Jubilee-(\w+)-(.+)\.mp3/i.exec(n); return m && [day(m[1], m[2], m[3]), `no. ${+m[4] || m[4]}, ${m[5].replace(/-+/g, ' ')}`]; }],
  ['AfrsOneNightStand', 'afrs', 'One Night Stand', 'music', ['New York City', 'US'], (n) => { const m = /(\d{4})-(\w\w)-(\w\w)-AFRS-One-Night-Stand-(?:(?:\d+|FILL\d+)-)?(.+)\.mp3/i.exec(n); return m && [day(m[1], m[2], m[3]), m[4].replace(/-FS-.*/, '').replace(/-+/g, ' ')]; }],
  ['AfrsG.i.Jive', 'afrs', 'G.I. Jive', 'music', ['Los Angeles', 'US'], (n) => { const m = /(\d{4})-\w\w-\w\w-AFRS-GI-Jive-(?:(\d+)-)?(.+)\.mp3/i.exec(n); return m && [m[1], `${m[2] ? `no. ${+m[2]}, ` : ''}${m[3].replace(/-+/g, ' ')}`]; }],
  ['OrsonWelles-MercuryTheater-1938Recordings', 'otrr', 'The Mercury Theatre on the Air', 'drama', ['New York City', 'US'], (n) => { const m = /Theater(38)-(\d\d)-(\d\d)(.+)\.mp3/i.exec(n); return m && [day(m[1], m[2], m[3]), spaced(m[4])]; }],
  ['OTRR_X_Minus_One_Singles', 'otrr', 'X Minus One', 'drama', ['New York City', 'US'], (n) => { const m = /XMinusOne(\d\d)-(\d\d)-(\d\d)(\d{3})(.+)\.mp3/i.exec(n); return m && [day(m[1], m[2], m[3]), spaced(m[5])]; }],
  ['Dimension-X', 'dimx', 'Dimension X', 'drama', ['New York City', 'US'], (n) => { const m = /Dimx_e(\d+)_(.+)\.mp3/i.exec(n); return m && [+m[1] > 38 ? '1951' : '1950', spaced(m[2])]; }],
];
for (const [item, set, name, kind, at, read] of SERIES) { const f = await files(item); let n = 0; for (const x of f?.files || []) { const r = read(x.name); if (!r) continue; add({ set, item, file: x.name, title: `${name}: ${r[1]}`, date: r[0], secs: x.secs, kind, at, lang: 'en', series: item }); n++; } log(name, n); }

// ---- days that run by the clock ------------------------------------------------------------------------

const clocks = [];
{ const f = await files('OTRR_WJSV_Complete_Day_Singles'); const parts = [];
  for (const x of f.files) { const m = /39-09-2([12])_-(\d\d)(\d\d)-(\d\d)(\d\d)_(.+)\.mp3/.exec(x.name); if (m) parts.push({ item: 'OTRR_WJSV_Complete_Day_Singles', file: x.name, title: clean(m[6]).replace(/ - /g, ': '), at: (m[1] === '2' ? 1440 : 0) + +m[2] * 60 + +m[3], secs: x.secs }); }
  clocks.push({ id: 'wjsv', set: 'otrr', date: '1939-09-21', town: ['Washington', 'US'], parts: parts.sort((a, b) => a.at - b.at) }); }
{ const f = await files('NBCCompleteBroadcastDDay'); const parts = [];
  for (const x of f.files) { const m = /CBD-4406(0[67])_NBC(\d\d)(\d\d)-(.+)\.mp3/.exec(x.name); if (m) parts.push({ item: 'NBCCompleteBroadcastDDay', file: x.name, title: spaced(m[4].replace(/_newsinterruption/, ', with a news flash')).replace(/^Musicand News$/, 'Music and News').replace(/^Newsand /, 'News and '), at: (m[1] === '07' ? 1440 : 0) + +m[2] * 60 + +m[3], secs: x.secs }); }
  clocks.push({ id: 'dday', set: 'nbc', date: '1944-06-06', town: ['New York City', 'US'], parts: parts.sort((a, b) => a.at - b.at) }); }
for (const c of clocks) log(c.id, c.parts.length, 'parts from', c.parts[0]?.at, 'to', c.parts.at(-1)?.at);

// ---- stations that keep their programmes there ------------------------------------------------------------

const ONLY = 'cc'; // show only the items that carry a licence
const STATIONS = [ // id, name, town, languages, how it is kept
  ['wuvtfm', 'WUVT-FM 90.7', 'Blacksburg', 'US', 'en', 'hours'], ['Radio-VOA-Global-English', 'VOA Global English', 'Washington', 'US', 'en', 'hours'], ['Radio-VOA-Africa', 'VOA Africa', 'Washington', 'US', 'en', 'hours'],
  ['radiocce', 'Radio CCE 940 AM', 'Quito', 'EC', 'es', ONLY], ['acikradio', 'Açık Radyo 94.9', 'Istanbul', 'TR', 'tr', ONLY], ['radionauta', 'Radionauta 106.3', 'La Plata', 'AR', 'es', ONLY], ['radiocornella', 'Ràdio Cornellà', 'Cornellà de Llobregat', 'ES', 'ca', ONLY], ['radiowombat', 'Radio Wombat', 'Florence', 'IT', 'it', ONLY],
  ['ujyaaloradio', 'Ujyaalo 90 Network', 'Kathmandu', 'NP', 'ne', ONLY], ['irolairratiaradiolibre', 'Irola Irratia 107.5', 'Bilbao', 'ES', 'eu es', ONLY], ['cpr_productions', 'Capital Public Radio', 'Sacramento', 'US', 'en', ONLY], ['lavoladoraradioarchive', 'La Voladora Radio 97.3', 'Amecameca de Juárez', 'MX', 'es', ONLY],
  ['radionacionalar', 'Radio Nacional Argentina', 'Buenos Aires', 'AR', 'es', ONLY], ['cairopublicradio', 'Cairo Public Radio', 'Cairo', 'EG', 'ar', ONLY], ['radiafm', 'Radia: radio art network', 'Brussels', 'BE', 'en', ONLY], ['cbzfozradio', 'CBN Foz', 'Foz do Iguaçu', 'BR', 'pt', ONLY], ['kick-fm', '92.9 KICK-FM', 'Winnipeg', 'CA', 'en', ONLY],
  ['ckrl891', 'CKRL 89,1', 'Québec', 'CA', 'fr', ONLY], ['wzbc-fm', 'WZBC 90.3', 'Newton', 'US', 'en', ONLY], ['wyceradio', 'WYCE 88.1', 'Grand Rapids', 'US', 'en', ONLY], ['radioalmaina', 'Radio Almaina', 'Granada', 'ES', 'es', ONLY], ['euskalirratiak', 'Euskal Irratiak', 'Bayonne', 'FR', 'eu', ONLY],
  ['radiopinsania_archive', 'Ràdio Pinsania 90.6', 'Berga', 'ES', 'ca', ONLY], ['radioplaybackindia', 'Radio Playback India', 'New Delhi', 'IN', 'hi', ONLY], ['sourcefmarchive', 'Source FM 96.1', 'Falmouth', 'GB', 'en', ONLY], ['biesentales', 'Biesentales', 'Biesenthal', 'DE', 'de', ONLY],
];
const stations = [];
await each(STATIONS, 4, async ([id, name, town, cc, langs, keep]) => {
  const q = `collection:${id} AND mediatype:audio${keep === ONLY ? ` AND ${FREE}` : ''} AND date:`; const one = async (sort, span = '[1940-01-01 TO 2099-12-31]') => { const p = new URLSearchParams({ q: q + span, rows: 1, page: 1, output: 'json' }); for (const f of ['identifier', 'date']) p.append('fl[]', f); p.append('sort[]', sort); return (await json(`https://archive.org/advancedsearch.php?${p}`))?.response; };
  const a = await one('date asc'); const b = await one('date desc'); if (!(a?.numFound >= 20)) { log('too little in', id, a?.numFound || 0); return; }
  let from = text(a.docs[0].date).slice(0, 10); const to = text(b.docs[0].date).slice(0, 10);
  // A stray month years before the rest would promise days that aren't there.
  if (keep === 'hours') for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) { const r = await one('date asc', `[${y}-01-01 TO ${y}-12-31]`); if (r?.numFound > 1000) { from = text(r.docs[0].date).slice(0, 10); break; } }
  stations.push({ id, name, town: [town, cc], langs, keep, n: a.numFound, from, to });
});
stations.sort((a, b) => STATIONS.findIndex((x) => x[0] === a.id) - STATIONS.findIndex((x) => x[0] === b.id));

// ---- places, and write ------------------------------------------------------------------------------------------

async function geonames() {
  const dir = arg('geo') || join(tmpdir(), 'bobine-geonames'); mkdirSync(dir, { recursive: true });
  for (const f of ['cities15000.zip', 'admin1CodesASCII.txt', 'countryInfo.txt']) if (!existsSync(join(dir, f)) && !(f.endsWith('.zip') && existsSync(join(dir, 'cities15000.txt')))) { const r = await fetch(`https://download.geonames.org/export/dump/${f}`, { headers: { 'user-agent': AGENT } }); writeFileSync(join(dir, f), Buffer.from(await r.arrayBuffer())); }
  if (!existsSync(join(dir, 'cities15000.txt'))) execFileSync('unzip', ['-qo', join(dir, 'cities15000.zip'), '-d', dir]);
  const t = (f) => readFileSync(join(dir, f), 'utf8'); return gazetteer(t('cities15000.txt'), t('admin1CodesASCII.txt'), t('countryInfo.txt'));
}
const { town: townOf } = await geonames();
const HAND = { Hamilton: [32.29, -64.78, '哈密尔顿'], 'Vatican City': [41.9, 12.45, '梵蒂冈'], Tarawa: [1.33, 172.98, '塔拉瓦'], 'Cockburn Town': [21.46, -71.14, '科伯恩城'], Kralendijk: [12.15, -68.27, '博奈尔岛'], Tindouf: [27.67, -8.15, '廷杜夫'], Jamestown: [-15.93, -5.72, '詹姆斯敦'], Avarua: [-21.21, -159.78, '阿瓦鲁阿'], Guam: [13.47, 144.75, '关岛'], Biesenthal: [52.77, 13.64], 'Cornellà de Llobregat': [41.36, 2.07, '科尔内利亚'], Berga: [42.1, 1.85], Bayonne: [43.49, -1.48, '巴约讷'], 'Amecameca de Juárez': [19.12, -98.77], Falmouth: [50.15, -5.07, '法尔茅斯'], Brussels: [50.85, 4.35, '布鲁塞尔'] };
const places = []; const seen = new Map();
const place = (name, cc) => { const k = `${name}|${cc}`; if (!seen.has(k)) { const h = HAND[name]; const t = h ? null : townOf(name, cc); if (!h && !t) { log('no place', k); seen.set(k, -1); return -1; } seen.set(k, places.length); places.push({ name, gid: t?.gid, zh: h?.[2] || t?.zh || null, cc, lat: h ? h[0] : t.lat, lon: h ? h[1] : t.lon, tz: t?.tz || null }); } return seen.get(k); };

// Whoever is named first is the station; the rest is what it talked about.
const who = (s) => { let best = null; for (const x of WHO) { const m = x.re.exec(s); if (m && (!best || m.index < best.at)) best = { ...x, at: m.index }; } return best; };
const unknown = {};
for (const r of rec) {
  const w = r.set === 'sraa' || r.wep ? who(r.full || r.title) || who(r.say || '') : null;
  if (w) { r.at = [w.town, w.cc]; r.lang = TONGUE.find(([re]) => re.test(r.full || r.title))?.[1] || w.lang || ''; } else if (!r.at) { unknown[r.title] = 1; r.lang = TONGUE.find(([re]) => re.test(r.full || r.title))?.[1] || (r.kind === 'pirate' ? 'en' : ''); }
  r.place = r.at ? place(...r.at) : -1;
}
log('without a place', Object.keys(unknown).length, Object.keys(unknown).slice(0, 60).join(' | ').slice(0, 2600));
for (const x of [...clocks, ...stations]) x.place = place(...x.town);
{ // names in Chinese, from Wikidata
  const ids = places.map((p) => p.gid).filter(Boolean); const q = `SELECT ?g (SAMPLE(?a) AS ?cn) (SAMPLE(?b) AS ?hans) WHERE { VALUES ?g { ${ids.map((x) => `"${x}"`).join(' ')} } ?p wdt:P1566 ?g . OPTIONAL { ?p rdfs:label ?a FILTER(LANG(?a)="zh-cn") } OPTIONAL { ?p rdfs:label ?b FILTER(LANG(?b)="zh-hans") } } GROUP BY ?g`;
  const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query: q }), headers: { accept: 'application/sparql-results+json', 'user-agent': AGENT } }).then((x) => x.json()).catch(() => null);
  const got = new Map((r?.results.bindings || []).map((b) => [b.g.value, b.cn?.value || b.hans?.value])); for (const p of places) p.zh = ({ Tokyo: '东京', Budapest: '布达佩斯', Washington: '华盛顿' })[p.name] || (got.get(p.gid) || p.zh || '').replace(/^(.{2,})[市縣县]$/, '$1') || null;
}
rec.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)); const zones = [...new Set(places.map((p) => p.tz))];
const set = (id) => SETS.findIndex((s) => s.id === id); const KINDS = ['world', 'event', 'music', 'drama', 'speech', 'talk', 'art', 'pirate', 'signal'];
const file = {
  v: 1, made: new Date().toISOString().slice(0, 10), sets: SETS.map(({ id, name, lic, link }) => ({ id, name, lic, link })), kinds: KINDS, zones,
  places: places.map((p) => [p.name, p.zh || 0, p.cc, +p.lat.toFixed(2), +p.lon.toFixed(2), zones.indexOf(p.tz)]),
  // An item is named once; "" means the same one as the row before, and a file is stored without the item's own name.
  rec: { item: rec.map((r, i) => (i && rec[i - 1].item === r.item ? '' : r.item)), file: rec.map((r) => r.file), title: rec.map((r) => r.title), date: rec.map((r) => r.date), secs: rec.map((r) => r.secs), set: rec.map((r) => set(r.set)), kind: rec.map((r) => KINDS.indexOf(r.kind)), lang: rec.map((r) => r.lang || ''), place: rec.map((r) => r.place) },
  clocks: clocks.map((c) => ({ id: c.id, set: set(c.set), date: c.date, place: c.place, item: c.parts[0].item, parts: c.parts.map((p) => [p.at, p.secs, p.title, p.file]) })),
  stations: stations.map((s) => ({ id: s.id, name: s.name, place: s.place, langs: s.langs, keep: s.keep, n: s.n, from: s.from, to: s.to })),
};
writeFileSync(arg('out') || OUT, JSON.stringify(file));
log(`wrote ${rec.length} recordings (${Math.round(rec.reduce((s, r) => s + r.secs, 0) / 3600)} hours), ${places.length} places, ${clocks.length} days, ${stations.length} stations in ${Math.round((Date.now() - t0) / 1000)} s`);
