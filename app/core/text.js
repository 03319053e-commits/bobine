// Text matching. Everything a search engine needs to compare names that people
// type differently: accents, punctuation, "&" vs "and", full-width characters.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß', middot: '·' };

export function decodeEntities(s) {
  return String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

/** HTML to plain text, keeping paragraph breaks. Worker-safe, so no DOMParser. */
export function stripHtml(html, { lines = false } = {}) {
  if (!html) return '';
  let s = String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ');
  if (lines) s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d|tr)>/gi, '\n');
  s = decodeEntities(s.replace(/<[^>]+>/g, lines ? '' : ' '));
  // Some feeds double-escape their markup.
  if (/<\/?[a-z][^>]*>/i.test(s)) s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  return lines
    ? s.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    : s.replace(/\s+/g, ' ').trim();
}

export const hasCJK = (s) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(s || '');

const normCache = new Map();
/** Fold case, accents and punctuation so "Sigur Rós" equals "sigur ros". */
export function norm(s) {
  if (!s) return '';
  let v = normCache.get(s);
  if (v !== undefined) return v;
  v = String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (normCache.size > 6000) normCache.clear();
  normCache.set(s, v);
  return v;
}

export function tokens(s) {
  const n = norm(s);
  if (!n) return [];
  const out = [];
  for (const w of n.split(' ')) {
    // CJK has no spaces: match it as the whole run.
    if (w) out.push(w);
  }
  return out;
}

/** Title without the parts that vary between uploads: "(Live)", "[Remastered 2011]", "feat. X". */
export function coreTitle(s) {
  return norm(String(s || '')
    .replace(/[([][^)\]]*(remaster|feat|ft\.|official|audio|video|hd|hq|explicit)[^)\]]*[)\]]/gi, ' ')
    .replace(/\b(feat|ft)\.? .*/i, ' '));
}

/** 0…1: how well a query describes a title/artist pair. */
export function matchScore(q, title, artist = '', extra = '') {
  const nq = norm(q);
  if (!nq) return 0;
  const nt = norm(title);
  const na = norm(artist);
  if (nt === nq) return 1;
  if (na === nq) return 0.8;
  if (`${na} ${nt}` === nq || `${nt} ${na}` === nq) return 1;
  if (nt.startsWith(nq + ' ')) return 0.78;
  if (` ${nt} `.includes(` ${nq} `)) return 0.7;
  if (hasCJK(nq) && nt.includes(nq)) return 0.7;
  if (na && ` ${na} `.includes(` ${nq} `)) return 0.66;
  const qt = tokens(q);
  const inTitle = ` ${nt} `;
  const inAll = ` ${nt} ${na} `;
  const inExtra = ` ${norm(extra)} `;
  let hit = 0;
  for (const w of qt) {
    if (inTitle.includes(` ${w} `)) hit += 1;
    else if (inAll.includes(` ${w} `)) hit += 0.95;
    else if (inAll.includes(` ${w}`)) hit += 0.6;      // prefix, e.g. "ambien"
    else if (inExtra.includes(` ${w} `)) hit += 0.35;
  }
  const f = hit / qt.length;
  return f >= 0.93 ? 0.62 : f * 0.5;
}

// Everyday Chinese music words → what English-language catalogues call them.
export const ZH_TERMS = {
  爵士: 'jazz', 爵士乐: 'jazz', 蓝调: 'blues', 布鲁斯: 'blues', 古典: 'classical', 古典音乐: 'classical', 摇滚: 'rock',
  民谣: 'folk', 乡村: 'country', 电子: 'electronic', 电子音乐: 'electronic', 氛围: 'ambient', 氛围音乐: 'ambient', 环境音乐: 'ambient',
  嘻哈: 'hip hop', 说唱: 'hip hop', 金属: 'metal', 朋克: 'punk', 后摇: 'post rock', 后摇滚: 'post rock', 迷幻: 'psychedelic',
  放克: 'funk', 灵魂乐: 'soul', 雷鬼: 'reggae', 浩室: 'house', 科技舞曲: 'techno', 铁克诺: 'techno', 鼓打贝斯: 'drum and bass',
  低保真: 'lofi', 合成器: 'synth', 合成器浪潮: 'synthwave', 蒸汽波: 'vaporwave', 实验音乐: 'experimental', 噪音: 'noise', 极简: 'minimal',
  钢琴: 'piano', 吉他: 'guitar', 小提琴: 'violin', 大提琴: 'cello', 长笛: 'flute', 萨克斯: 'saxophone', 小号: 'trumpet', 管风琴: 'organ',
  交响乐: 'symphony', 协奏曲: 'concerto', 奏鸣曲: 'sonata', 四重奏: 'quartet', 歌剧: 'opera', 合唱: 'choir', 弦乐: 'strings',
  现场: 'live', 演唱会: 'concert', 圣诞: 'christmas', 圣诞歌: 'christmas', 电影配乐: 'soundtrack', 原声: 'soundtrack', 游戏音乐: 'game music',
  探戈: 'tango', 华尔兹: 'waltz', 拉格泰姆: 'ragtime', 大乐队: 'big band', 摇摆乐: 'swing', 世界音乐: 'world music', 新世纪: 'new age',
  白噪音: 'white noise', 雨声: 'rain sounds', 冥想: 'meditation', 睡眠: 'sleep music', 学习: 'study music', 器乐: 'instrumental',
  // composers and players
  巴赫: 'Bach', 莫扎特: 'Mozart', 贝多芬: 'Beethoven', 肖邦: 'Chopin', 柴可夫斯基: 'Tchaikovsky', 德彪西: 'Debussy', 李斯特: 'Liszt', 勃拉姆斯: 'Brahms',
  舒伯特: 'Schubert', 舒曼: 'Schumann', 维瓦尔第: 'Vivaldi', 亨德尔: 'Handel', 海顿: 'Haydn', 马勒: 'Mahler', 瓦格纳: 'Wagner', 拉赫玛尼诺夫: 'Rachmaninoff',
  斯特拉文斯基: 'Stravinsky', 肖斯塔科维奇: 'Shostakovich', 拉威尔: 'Ravel', 萨蒂: 'Satie', 帕格尼尼: 'Paganini', 门德尔松: 'Mendelssohn', 德沃夏克: 'Dvorak',
  格里格: 'Grieg', 西贝柳斯: 'Sibelius', 普罗科菲耶夫: 'Prokofiev', 巴托克: 'Bartok', 格什温: 'Gershwin', 威尔第: 'Verdi', 普契尼: 'Puccini', 罗西尼: 'Rossini',
  比才: 'Bizet', 圣桑: 'Saint-Saens', 埃尔加: 'Elgar', 霍尔斯特: 'Holst', 帕赫贝尔: 'Pachelbel', 卡鲁索: 'Caruso', 迈尔斯戴维斯: 'Miles Davis', 阿姆斯特朗: 'Louis Armstrong',
  // works
  哥德堡变奏曲: 'Goldberg Variations', 平均律: 'Well-Tempered Clavier', 月光奏鸣曲: 'Moonlight Sonata', 四季: 'Four Seasons Vivaldi', 命运交响曲: 'Beethoven Symphony 5', 夜曲: 'nocturne',
  小夜曲: 'serenade', 天鹅湖: 'Swan Lake', 胡桃夹子: 'Nutcracker', 春之祭: 'Rite of Spring', 蓝色多瑙河: 'Blue Danube', 致爱丽丝: 'Fur Elise', 欢乐颂: 'Ode to Joy',
  卡农: 'Pachelbel Canon', 平安夜: 'Silent Night', 铃儿响叮当: 'Jingle Bells', 圣母颂: 'Ave Maria', 蓝色狂想曲: 'Rhapsody in Blue', 赋格: 'fugue', 前奏曲: 'prelude',
};
