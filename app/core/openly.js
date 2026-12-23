// From an Internet Archive listing to something on the timeline: which medium, which label,
// a title without catalogue numbers. Shared by crawler/records.mjs, which does this for
// 400,000 items at once, and by the page, which does it for the fifty it has just asked for.
import { hashStr } from './util.js';

export const MEDIA = ['cylinder', 'shellac', 'reel', 'lp', 'seven', 'cart', 'cassette', 'cd', 'cdr', 'file', 'off'];
export const SIZES = ['giant', 'large', 'mid', 'small', 'tiny', 'self'];
export const KINDS = ['', 'live', 'reel', 'cass', 'dat', 'md', 'field', 'radio'];
/** Size of a label by how much it has put out. */
export const sizeOf = (n) => (n >= 5000 ? 0 : n >= 1000 ? 1 : n >= 100 ? 2 : n >= 10 ? 3 : 4);
/** Recordings published up to this year are free in the United States. One more opens every New Year's Day. */
export const lastFree = (now = new Date()) => now.getFullYear() - 101;
/** The day a year's records become free there (Music Modernization Act), or null if they are. */
export function opensOn(y, now = new Date()) {
  if (y <= lastFree(now)) return null;
  return y <= 1946 ? `${y + 101}-01-01` : y <= 1956 ? `${y + 111}-01-01` : y < 1972 ? '2067-02-15' : null;
}

export const one = (v) => (Array.isArray(v) ? v[0] : v);
export const many = (v) => [].concat(v ?? []);
const cap = (s) => String(s).replace(/(^|[\s("“'‘/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
/** Takes the shouting out: SOME LISTINGS ARE LIKE THIS. */
export const calm = (s) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); const l = t.replace(/[^\p{L}]/gu, ''); return l.length > 3 && l === l.toUpperCase() && l !== l.toLowerCase() ? cap(t.toLowerCase()) : t; };
const flip = (s) => { const m = /^([^,]+), ?([^,]+)/.exec(s); return m ? `${m[2]} ${m[1]}` : s; };
export const yearOf = (d) => { const y = Number(String(one(d.year) ?? one(d.date) ?? '').slice(0, 4)); return y >= 1850 && y < 2100 ? y : 0; };
const day = (d) => { const s = String(one(d.date) || '').slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(s) && !s.endsWith('01-01') ? s : ''; };

// Names on disc labels as people typed them → as Discogs has them.
const ALIAS = { edison: 'Edison Records', 'edison re-creation': 'Edison Records', 'edison diamond disc': 'Edison Records', 'menlo park': 'Edison Records', pathe: 'Pathé', 'pathe freres': 'Pathé', 'pathé frères': 'Pathé', patha: 'Pathé', 'pathe actuelle': 'Actuelle', hmv: "His Master's Voice", 'hmv?': "His Master's Voice", 'hmv(fr.)': "His Master's Voice", 'hmv(it.)': "His Master's Voice", 'g&t': 'Gramophone Concert Record', gramophone: 'Gramophone Concert Record', 'gramophone?': 'Gramophone Concert Record', 'gramophone concert': 'Gramophone Concert Record', 'concert record gramophone': 'Gramophone Concert Record', 'concert record "gramophone"': 'Gramophone Concert Record', 'gramophone monarch': 'Gramophone Concert Record', amourgramophone: 'Gramophone Concert Record', berliner: "E. Berliner's Gramophone", 'berliner?': "E. Berliner's Gramophone", 'columbia(us)': 'Columbia', 'columbia(spain)': 'Columbia', uscolumbia: 'Columbia', 'zonophone celebrity': 'Zonophone Record', zonophone: 'Zonophone Record', zonophon: 'Zonophone Record', 'zon-o-phone': 'Zonophone Record', 'british zonophone company': 'Zonophone Record', 'busy-bee': 'Busy Bee', 'standard disc': 'Standard', 'rca-victor': 'RCA Victor', 'victor?': 'Victor', eldridgejohnson: 'Victor', nordisk: 'Nordisk Polyphon', 'little wonder': 'Little Wonder Record', emerson: 'Emerson Records', 'odeon(ger.)': 'Odeon', bekagrand: 'Beka', 'beka-grand': 'Beka' };
const NOT = /cylinder archive|bruderhofer|none (legible|listed)|library of congress|historic|^irc|collectors|@|^\d|, [A-Z]{2}\b|\?$/i;
export const labelOf = (s) => { const t = String(one(s) || '').trim(); const known = ALIAS[t.toLowerCase()]; if (known) return known; return !t || NOT.test(t) ? '' : t.length < 5 ? t : calm(t); };

/** Songs of the time whose titles are slurs exist, and are counted, but aren't put forward. */
export const SLUR = /\bnigg|\bcoons?\b|\bdark(ey|ie|y)s?\b|\bpickaninn|\bchink\b|\bchinam[ae]n\b|\bchinee\b|\bsambo\b|\bsquaw\b|\bwops?\b|\bkikes?\b|\bsheen(y|ie)\b/i;
/** "Recordings 1925-1935": a collection that runs past what is free. */
const later = (t) => [...String(t).matchAll(/\b(19\d\d)\b/g)].some((m) => +m[1] > lastFree() + 1);

const it = (d, m, o = {}) => ({ id: d.identifier, title: '', artist: '', label: '', m, y: yearOf(d), day: day(d), kind: '', pop: Number(d.downloads) || 0, ...o });

export function disc(d) {
  const loc = d.identifier.startsWith('loc-'); const names = many(d.creator).flatMap((s) => (loc ? s.split(' ; ') : [s])); const subj = many(d.subject).map((s) => String(s).toLowerCase()); const cols = many(d.collection); const cyl = cols.includes('cylindertransfer');
  // Private uploads often carry the wrong year. From 1920 on, when it matters, only transfers by the big projects or with a label count.
  if (!cyl && !loc && yearOf(d) >= 1920 && !cols.includes('georgeblood') && !cols.some((c) => c.startsWith('78rpm_')) && !labelOf(d.publisher)) return null;
  if (later(one(d.title))) return null;
  const label = loc ? ({ victor: 'Victor', columbia: 'Columbia', okeh: 'Okeh', zonophone: 'Zonophone Record', brunswick: 'Brunswick', vocalion: 'Vocalion', edison: 'Edison Records' }[subj.find((s) => /^(victor|columbia|okeh|zonophone|brunswick|vocalion|edison)$/.test(s))] || '') : cyl ? '' : labelOf(d.publisher);
  return it(d, cyl ? 'cylinder' : 'shellac', { title: calm(one(d.title)), artist: [...new Set(names.map((n) => (loc ? cap(flip(n)) : calm(n))))].slice(0, loc ? 2 : 1).join(', '), label });
}
export function cylinder(d) {
  const subj = many(d.subject).map((s) => String(s).toLowerCase()).join(' '); const t = String(one(d.title) || ''); const from = `${t} ${subj}`;
  const u = /^(.+?):\s*(\S+?)\.*\s(.+?)\.?\s\(UCSB Cylinder \d+\)$/.exec(t); // "Edison Amberol: 485.. Ada Jones and chorus. (UCSB Cylinder 1868)"
  const label = /columbia/i.test(u ? u[1] : from) ? 'Columbia' : /edison/i.test(u ? u[1] : from) ? 'Edison Records' : u ? u[1].replace(/ Records?$/, '') : labelOf(d.publisher);
  return it(d, 'cylinder', u ? { title: `${u[1].replace(/ Records?$/, '')} ${u[2]}`, artist: u[3].replace(/^\[|\]$/g, ''), label } : { title: calm(t), artist: calm(many(d.creator).slice(0, 1).join('')), label });
}
export const field = (d, kind = 'field') => it(d, 'off', { title: calm(one(d.title)), artist: String(one(d.creator) || '').split(/\s*;\s*/).slice(0, 2).map((n) => cap(flip(n))).join(', ').replace(/, \d{4}-.*$/, ''), kind });
export function show(d, kind = 'live') {
  const who = String(one(d.creator) || ''); let t = String(one(d.title) || '').replace(/\s+on \d{4}-\S+$/, ''); const i = t.toLowerCase().indexOf(' live at ');
  t = i >= 0 ? t.slice(i + 9) : t.toLowerCase().startsWith(who.toLowerCase()) ? t.slice(who.length).trim() : t;
  return it(d, 'off', { title: t.replace(/^[\s,:-]+/, '') || String(one(d.date) || '').slice(0, 10), artist: who, kind, pop: (Number(d.downloads) || 0) + 300 * (Number(d.num_reviews) || 0) });
}
const COMMON = /^(netlabels|audio|opensource_audio|community|audio_music|stream_only|fav-.*|folksoundomy.*)$/;
const AVOID = /^(irish-metal-archive|discography-archive|discographyrecords|killyourownarchive|textfiles_audio|audio_tech|raretunes|folksoundomy|diy-church)$/; // not labels, or not theirs to give
// What nobody wants to be handed when they press "play one": labels that live on shock, and band names and titles of that kind. The Archive has marks of its own for what it would rather not recommend.
const SHOCK = /^(immoralbasementrec|tornfleshrecords|c_mshot_records|non_quality_audio|end-of-music|angryarnoldrecords|strangeguyrecords|disorganized|happy-cat-records|deemphasize|no-preview|loggedin|geo_restricted)$/;
export const COARSE = /\b(porn\w*|xxx|nsfw|fetish\w*|org(y|ies)|orgasm\w*|incest\w*|loli(s|con)?|shotacon|hentai|rap(e|ed|es|ist|ists|ing)|pa?edo(s|phil\w*)?|necro(phil|anal)\w*|cunts?|cocks?|dicks|pussy|pussies|vagin\w+|anal|anus|asshole\w*|penis\w*|sperm\w*|semen|cum(shots?|ming)|masturbat\w*|wank\w*|blowjobs?|gangbang\w*|bukkake|sluts?|whores?|tits|titt(y|ies)|boobs?|\w*shit\w*|\w*fuck\w*|fa?ec(es|al)|diarrh\w+|snuff|dildos?|faggots?|bestiality|zoophil\w*|copro(phil|hammer)\w*|\w+grind|molest\w*|bdsm|horny|ejacul\w*|sodom\w*|syphil\w*|put[ao]s?|mierda|co[ñn]o|follar?|verga|chupa\w*|kurva|pizd\w*)\b|сперм|порн|(?<!\p{L})(ху[йеёяи]|за[её]б|вы[её]б|[её]б|говн|жоп|ср[ау]л|минет(?!\p{L})|анал(?!\p{L}|и|о)|анальн)|пизд|бля(д|т|(?!\p{L}))|шлюх|оргазм|изнасил|педоф|инцест|залуп|дроч|обосра|блевот|трах(ну|а)|сиськ|вагин|мудак|пидор/iu;
export const TAPES = new Set(['noisecollector', 'zh27', 'tapedrugsproductionsaudio', 'auricular', 'lefttapes', 'tapurecords', 'zeromoon', 'atseamusic', 'ricardoteruel', 'absenceofwax']); // labels of the cassette years, back catalogue and all
export function net(d) {
  const cols = many(d.collection).filter((c) => !COMMON.test(c)); if (cols.some((c) => AVOID.test(c) || SHOCK.test(c)) || COARSE.test(`${one(d.title)} ${many(d.creator).join(' ')}`)) return null; const words = `${one(d.title)} ${many(d.subject).join(' ')}`.toLowerCase();
  const said = yearOf(d); const y = said || Number(String(one(d.publicdate) ?? '').slice(0, 4)) || 0; // half of them don't say when: then it is the year they were put online, as files
  const m = !said ? 'file' : /\bcassette|\bk7\b|\bc[- ]?(15|20|30|40|46|60|90)\b|\btape (release|label|only)\b/.test(words) || (y < 1996 && y >= 1978 && cols.some((c) => TAPES.has(c))) ? 'cassette' : /\bcd-?r\b/.test(words) && y > 1995 ? 'cdr' : /\b7(''|"| ?inch)|\bseven inch\b/.test(words) ? 'seven' : /\bvinyl (release|lp|ep)\b|\b1[02](''|"| ?inch)/.test(words) && !/vinyl ?rip/.test(words) ? 'lp' : 'file';
  if (m === 'file' && y < 1995) return null;
  let title = calm(one(d.title)).replace(/^\s*[[(（][^\])）]{2,18}[\])）]\s*[-–:]*\s*/, '').replace(/\s*[[(][A-Za-z]{2,10}[ _-]?\d{1,4}[\])]\s*$/, ''); let artist = many(d.creator).slice(0, 2).join(', '); const p = /^(.{2,60}?)\s[-–—]\s(.+)$/.exec(title);
  if (p && (!artist || p[1].toLowerCase() === artist.toLowerCase())) { artist = artist || p[1]; title = p[2]; }
  return it(d, m, { y, title: title.replace(/^["“]+|["”]+$/g, '').trim(), artist: calm(artist), col: cols[0] || '' });
}
/** A search result of any of these kinds. */
export function fromListing(d) {
  const c = many(d.collection); if (c.includes('etree')) return show(d); if (c.includes('lomaxky') || c.includes('helenhartnessflanders')) return field(d);
  if (c.includes('cylindertransfer') || d.identifier.startsWith('hdl-cyl')) return cylinder(d); if (c.includes('78rpm') || d.identifier.startsWith('loc-jukebox')) return disc(d); if (c.includes('netlabels')) return net(d); return null;
}

/** Which file of an item to play: the only one, or for a concert or an album one that is music. */
const DULL = /^[\W\d]*(tuning|crowd|(band )?intro(s|duction)?|outro|banter|stage|announce|applause|encore break|set ?break|sound ?check|talk|interview|silence|disc|set|track)\b/i;
export function pickOne(tracks, stub) {
  if (tracks.length < 2) return tracks[0]; const whole = tracks.filter((x) => !DULL.test(x.title || '') && (x.duration || 0) >= 90 && x.duration <= 1500); const list = whole.length ? whole : tracks;
  return list[hashStr(`${stub.id}${new Date().toISOString().slice(0, 10)}`) % list.length]; // another one tomorrow, the same one all day
}
