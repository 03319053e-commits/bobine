// Reads the day-by-day pages of Wikipedia: what happened, on which day, and who reported it.
// crawler/chronicle.mjs uses it for the archive, and the page itself for the last few days.
// Text from Wikipedia is under CC BY-SA 4.0.

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const month = (s) => MONTHS.findIndex((m) => m.toLowerCase() === s.toLowerCase()) + 1;
const NAMED = { nbsp: ' ', ndash: '–', mdash: '—', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", thinsp: ' ', hellip: '…', minus: '−', times: '×', pound: '£', euro: '€', yen: '¥', cent: '¢', frac12: '½', deg: '°', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', eacute: 'é', uuml: 'ü', ouml: 'ö', auml: 'ä', middot: '·' };
export const entity = (s) => s.replace(/&(#x?[\da-f]+|[a-z]+\d*);/gi, (m, e) => { if (e[0] !== '#') return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m; const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' '; });

/** What a template says in running text; most of them say nothing. */
function template(body) {
  const p = body.split('|').map((s) => s.trim()); const n = p[0].toLowerCase().replace(/_/g, ' '); const a = p.slice(1).filter((s) => !/^[a-z ]+=/i.test(s));
  if (/^(convert|cvt)$/.test(n)) return `${a[0]} ${a[1] === 'to' || a[1] === '-' || a[1] === 'and' ? `${a[1]} ${a[2]} ${a[3] || ''}` : a[1] || ''}`;
  if (/^(uss|hms|ss|rms|hmcs|hmas|mv|ms|sms|usat|uscgc|ins|rmv|sm u|hmnzs)$/.test(n)) return `${n === 'sm u' ? 'U-' : n.toUpperCase()} ${a[0] || ''}`; if (n === 'ship') return `${a[0]} ${a[1] || ''}`.trim();
  if (/^(nowrap|nobr|nbsp?|ill|illm|interlanguage link.*|flag|flagcountry|flagdeco|abbr|small|smaller|le|link-.*|internal link helper.*|nihongo|lang-.*|sc|sic|linktext|noitalic|le2|le3)$/.test(n)) return a[0] || ''; if (/^(lang|transl|translit|tsl|le-.*)$/.test(n)) return a[n === 'tsl' ? 2 : 1] || a[1] || a[0] || '';
  if (/^(circa|c\.)$/.test(n)) return `c. ${a[0] || ''}`; if (/^(frac|sfrac)$/.test(n)) return a.length > 2 ? `${a[0]} ${a[1]}/${a[2]}` : a.length > 1 ? `${a[0]}/${a[1]}` : `1/${a[0]}`; const money = { 'us$': '$', usd: '$', gbp: '£', '£': '£', 'pound sterling': '£', eur: '€', '€': '€', euro: '€', inr: '₹', '₹': '₹', jpy: '¥', cny: '¥', '¥': '¥' }[n]; if (money) return `${money}${a[0] || ''}`; if (/^(snd|spnd|spaced ndash|ndash|–|dash|spaced en dash)$/.test(n)) return ' – '; if (/^(mdash|em dash|—|破折號)$/.test(n)) return '—'; if (/^('|')$/.test(n)) return "'"; if (/^as of$/.test(n)) return `as of ${a.join(' ')}`; if (/^(number|formatnum|val)/.test(n)) return a[0] || '';
  return '';
}
/** Wiki markup → plain text. Notes and pictures go, links keep their words. */
export function plain(s) {
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref\b[^>/]*\/>/gi, '').replace(/<ref\b[\s\S]*?<\/ref>/gi, '').replace(/<ref\b[\s\S]*$/i, '');
  s = s.replace(/-\{([^{}]*)\}-/g, (_, x) => { const v = Object.fromEntries(x.replace(/^[A-Z|;-]*\|/, '').split(';').map((k) => k.split(':').map((q) => q.trim())).filter((k) => k.length > 1)); return v['zh-cn'] || v['zh-hans'] || v.zh || Object.values(v)[0] || x.replace(/^[A-Z-]+\|/, ''); });
  for (let k = 0; k < 6 && s.includes('{{'); k++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, b) => template(b)); s = s.replace(/\{\{[\s\S]*$/, '').replace(/\{\|[\s\S]*?\|\}/g, '');
  for (let k = 0; k < 4; k++) s = s.replace(/\[\[(?:File|Image|文件|圖像|图像|檔案|档案)\s*:(?:[^[\]]|\[\[[^[\]]*\]\]|\[[^[\]]*\])*\]\]/gi, ''); s = s.replace(/\[\[:?(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, '$1').replace(/\[\[[^\]]*\|/g, '').replace(/\[(?:https?:)?\/\/[^\s\]]+\s*([^\]]*)\]/g, (_, x) => (/^\(.*\)$|^''|^\s*$/.test(x) ? '' : x));
  return entity(s.replace(/'{2,}/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/__[A-Z]+__/g, '')).replace(/[​﻿­]/g, '').replace(/\s+/g, ' ').replace(/\s+([,.;:!?)])/g, '$1').replace(/\(\s*[;,]?\s*\)/g, '').replace(/\s*[(（]\s*(?:→|參見|参见|參考|参考|see )[^()（）]*[)）]/gi, '').replace(/^[\s:–—-]+/, '').replace(/^[a-z]/, (c) => c.toUpperCase()).trim();
}

// ---- who reported it ----------------------------------------------------------------------------

const HOUSES = { 'nytimes.com': 'The New York Times', 'reuters.com': 'Reuters', 'apnews.com': 'AP', 'bbc.co.uk': 'BBC', 'bbc.com': 'BBC', 'theguardian.com': 'The Guardian', 'guardian.co.uk': 'The Guardian', 'washingtonpost.com': 'The Washington Post', 'wsj.com': 'The Wall Street Journal', 'ft.com': 'Financial Times', 'economist.com': 'The Economist', 'bloomberg.com': 'Bloomberg', 'cnn.com': 'CNN', 'cnbc.com': 'CNBC', 'npr.org': 'NPR', 'aljazeera.com': 'Al Jazeera', 'aljazeera.net': 'Al Jazeera', 'dw.com': 'Deutsche Welle', 'france24.com': 'France 24', 'time.com': 'Time', 'latimes.com': 'Los Angeles Times', 'upi.com': 'UPI', 'nikkei.com': 'Nikkei', 'scmp.com': 'South China Morning Post', 'xinhuanet.com': 'Xinhua', 'news.cn': 'Xinhua', 'independent.co.uk': 'The Independent', 'telegraph.co.uk': 'The Telegraph', 'cbsnews.com': 'CBS News', 'nbcnews.com': 'NBC News', 'abcnews.go.com': 'ABC News', 'abc.net.au': 'ABC', 'cbc.ca': 'CBC', 'rte.ie': 'RTÉ', 'yle.fi': 'Yle', 'spiegel.de': 'Der Spiegel', 'lemonde.fr': 'Le Monde', 'japantimes.co.jp': 'The Japan Times', 'thehindu.com': 'The Hindu', 'rferl.org': 'RFE/RL', 'voanews.com': 'VOA', 'politico.com': 'Politico', 'politico.eu': 'Politico', 'axios.com': 'Axios', 'euronews.com': 'Euronews', 'channelnewsasia.com': 'CNA', 'straitstimes.com': 'The Straits Times', 'yna.co.kr': 'Yonhap', 'kyodonews.net': 'Kyodo', 'un.org': 'UN', 'imf.org': 'IMF', 'worldbank.org': 'World Bank', 'federalreserve.gov': 'Federal Reserve', 'ecb.europa.eu': 'ECB', 'whitehouse.gov': 'White House', 'gov.uk': 'GOV.UK', 'europa.eu': 'EU', 'loc.gov': 'Library of Congress', 'archives.gov': 'National Archives', 'history.state.gov': 'US State Department', 'parliament.uk': 'UK Parliament', 'britannica.com': 'Britannica', 'history.com': 'History.com', 'csmonitor.com': 'The Christian Science Monitor', 'usatoday.com': 'USA Today', 'chicagotribune.com': 'Chicago Tribune', 'news.google.com': 'Google News Archive', 'cnn.co.jp': 'CNN', 'zaobao.com': '联合早报', 'rfi.fr': 'RFI', 'people.com.cn': '人民网', 'caixin.com': '财新', 'thepaper.cn': '澎湃新闻', 'chinanews.com': '中国新闻网', 'gov.cn': '中国政府网', 'rthk.hk': '香港电台', 'cna.com.tw': '中央社', 'xinhua.net': 'Xinhua' };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\d?\./, ''); } catch { return ''; } };
export const house = (u) => { const host = hostOf(u); for (let k = host; k.includes('.'); k = k.slice(k.indexOf('.') + 1)) if (HOUSES[k]) return HOUSES[k]; return ''; };
/** Links and names of the papers behind an entry: [[name, address or ''], …], the best known first, three at most. */
export function sources(s) {
  const out = []; const add = (name, url) => { name = name.replace(/\s+/g, ' ').trim(); if (!name || out.some((o) => o[0] === name || (url && o[1] === url))) return; out.push([name, url]); };
  for (const m of s.matchAll(/\[((?:https?:)?\/\/[^\s\]]+)\s*(?:''+)?\(?([^\])]*)/g)) { const u = m[1].startsWith('//') ? `https:${m[1]}` : m[1]; const real = /^https?:\/\/web\.archive\.org\/web\/\d+[^/]*\/(https?:.*)$/.exec(u)?.[1] || u; add(house(real) || plain(m[2]).replace(/^\(|\)$/g, '').slice(0, 40), u); }
  for (const m of s.matchAll(/<ref\b[^>]*>([\s\S]*?)<\/ref>/gi)) {
    const r = m[1]; const get = (k) => new RegExp(`\\|\\s*${k}\\s*=\\s*([^|}]*(?:\\[\\[[^\\]]*\\]\\][^|}]*)?)`, 'i').exec(r)?.[1]?.trim() || ''; const url = get('url'); const paper = plain(get('newspaper') || get('work') || get('website') || get('magazine') || get('agency') || get('publisher')); const day = plain(get('date'));
    if (url && /^https?:/.test(url)) { const known = house(url); if (known || paper) add(known || paper.slice(0, 40), url); } else if (paper && /news|times|post|herald|tribune|guardian|journal|globe|press|gazette|telegraph|star|chronicle|world|sun\b|eagle|bee\b/i.test(paper)) add(`${paper.slice(0, 40)}${day ? `, ${day}` : ''}`, ''); else { const q = /''\s*(?:\[\[(?:[^\]|]*\|)?)?((?:The )?[A-Z][\w.' -]*(?:Times|Post|Herald|Tribune|Guardian|Journal|Globe|Gazette|Telegraph|Star|Chronicle|Press|Sun|Eagle|News|Bee)[\w ()-]*)(?:\]\])?\s*''\s*,?\s*([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(r); if (q) add(`${q[1].trim()}, ${q[2]}`, ''); }
  }
  return out.sort((a, b) => (house(b[1]) ? 1 : 0) - (house(a[1]) ? 1 : 0)).slice(0, 3);
}

// ---- pages ----------------------------------------------------------------------------------------

/** Bullets with their depth. A bullet that ends in a colon speaks for the ones under it. */
function bullets(text) {
  const out = []; const up = []; for (const raw of text.split('\n')) { const m = /^([*#:]+)\s*(.*)$/.exec(raw); if (!m || !m[2]) continue; const d = m[1].length; up.length = Math.min(up.length, d - 1); out.push({ d, raw: m[2], up: up.filter(Boolean).slice() }); up[d - 1] = m[2]; } out.forEach((b, i) => { b.head = (out[i + 1]?.d || 0) > b.d; }); return out;
}
const JUNK = /^'*(Born|Died|Births|Deaths)\b/i;

/** "October 1929": ==October 24, 1929 (Thursday)== and bullets. → [{ d, text, src }] */
export function monthPage(text) {
  const out = []; const parts = text.split(/^==+\s*(.*?)\s*==+\s*$/m); for (let i = 1; i < parts.length; i += 2) { const m = /([A-Z][a-z]+) (\d{1,2})\b/.exec(plain(parts[i])); if (!m || !month(m[1])) continue; let dead = 0; for (const b of bullets(parts[i + 1])) { if (JUNK.test(b.raw)) { dead = b.d; continue; } if (dead && b.d > dead) continue; dead = 0; if (b.head && plain(b.raw).length < 60) continue; const up = b.up.length ? plain(b.up[b.up.length - 1]).replace(/[:–-]\s*$/, '') : ''; const t = plain(b.raw); if (t.length < 25) continue; out.push({ d: Number(m[2]), text: up && up.length < 60 && !JUNK.test(up) ? `${up}: ${t}` : t, src: sources(b.raw) }); } }
  return out;
}
/** The articles a line leads to: first what it belongs to, then what it mentions. */
const linked = (b) => [...new Set([...b.up.slice().reverse(), b.raw].flatMap((s) => [...s.matchAll(/\[\[:?([^\]|#]+)/g)].map((m) => m[1].trim())))].filter((s) => s && !/^(File|Image|Category|Portal|Wikipedia):/i.test(s));
/** "Portal:Current events/2008 September 15" → [{ cat, topic, text, src, links }] */
export function dayPage(text) {
  const body = text.replace(/^[\s\S]*?\|\s*content\s*=\s*/, '').replace(/<!-- All news items above this line -->[\s\S]*$/, ''); const out = []; let cat = '';
  for (const block of body.split(/\n(?=;|'''[^'\n]+'''\s*(?:\n|$)|=+)/)) { const h = /^\s*(?:;\s*(.+)|'''([^'\n]+)'''\s*|=+\s*(.+?)\s*=+)/.exec(block); if (h) cat = plain(h[1] || h[2] || h[3]); for (const b of bullets(block)) { const t = plain(b.raw); if (b.head || t.length < 30) continue; const topic = b.up.map((u) => plain(u).replace(/[:.]$/, '')).filter((u) => u && u.length < 90); out.push({ cat, topic: topic[topic.length - 1] || '', text: t, src: sources(b.raw), links: linked(b) }); } }
  return out;
}
/** "1987", or "1987 in the United States": sections by month, bullets that begin with the day. → [{ m, d, text, src }] */
export function yearPage(text) {
  const a = text.search(/^==\s*Events\b.*==/mi); if (a < 0) return []; let s = text.slice(a); const z = s.slice(5).search(/^==\s*(Births|Deaths|Nobel|References|See also|Ongoing|Sport|Awards|Date unknown|Publications|Arts)\b.*==/mi); if (z > 0) s = s.slice(0, z + 5); const out = []; const day = /^'*(?:([A-Z][a-z]+) (\d{1,2})|(\d{1,2}) ([A-Z][a-z]+))(?:\s*(?:–|-|to|\/|and|&)\s*(?:[A-Z][a-z]+ )?\d{1,2}(?: [A-Z][a-z]+)?)?'*\s*(?:[–—:-]+\s*|$)/;
  for (const b of bullets(s)) { const own = day.exec(plain(b.raw)); const top = own ? null : b.up.map((u) => day.exec(plain(u))).filter(Boolean).pop(); const m = own || top; if (!m) continue; const mo = month(m[1] || m[4]); if (!mo) continue; let t = plain(b.raw); if (own) t = t.replace(day, ''); if (b.head && t.length < 60) continue; if (t.length < 20) continue; const lead = b.up.length ? plain(b.up[b.up.length - 1]).replace(day, '').replace(/[:–-]\s*$/, '') : ''; out.push({ m: mo, d: Number(m[2] || m[3]), text: lead && lead.length < 60 && lead.length > 3 ? `${lead}: ${t}` : t, src: sources(b.raw) }); }
  return out;
}
/** Chinese pages, years ("1929年") and months ("2008年9月"): headings or bullets that name the day. → [{ m, d, text, src }] */
export function zhPage(text, mm = 0) {
  let s = text; const a = s.search(/^==\s*(?:大事[记記]|事件|歷史|历史|大事|記事|记事)/m); if (a >= 0 && !mm) s = s.slice(a); const z = s.slice(4).search(/^==\s*(?:出生|逝世|誕生|诞生|诺贝尔|諾貝爾|參考|参考|注釋|注释|外部|相關|相关|電影|电影|體育|体育|音乐|音樂|電視|电视|奖|獎)/m); if (z > 0) s = s.slice(0, z + 4); const out = []; let m0 = mm; let d0 = 0; const day = /^(?:(\d{1,2})月(\d{1,2})日|(\d{1,2})日)(?:\s*[-–—~～至、]\s*(?:\d{1,2}月)?\d{1,2}日)?\s*(?:[（(][^）)]*[）)])?\s*[：:，,、—–-]*\s*/;
  const lines = s.split('\n'); for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const h = /^=+\s*(.*?)\s*=+\s*$/.exec(l); if (h) { const t = plain(h[1]); const q = /(\d{1,2})月(?:(\d{1,2})日)?/.exec(t) || (/^(\d{1,2})日/.test(t) ? [0, m0, /^(\d{1,2})/.exec(t)[1]] : null); if (q) { m0 = Number(q[1]) || m0; d0 = Number(q[2]) || 0; } else d0 = 0; continue; }
    const b = /^([*#:]+)\s*(.*)$/.exec(l); if (!b) { const q = day.exec(plain(l)); if (q && plain(l).replace(day, '').length < 2) { m0 = Number(q[1]) || m0; d0 = Number(q[2] || q[3]); } continue; }
    let t = plain(b[2]); const q = day.exec(t); let m = m0; let d = d0; if (q) { m = Number(q[1]) || m0; d = Number(q[2] || q[3]); t = t.replace(day, ''); if (t.length < 2) { m0 = m; d0 = d; continue; } if (b[1].length === 1 && /^[*#:]{2}/.test(lines[i + 1] || '')) { m0 = m; d0 = d; } } if (!m || !d || d > 31 || m > 12 || t.length < 6) continue; out.push({ m, d, text: t, src: sources(b[2]) });
  }
  return out;
}

// ---- what belongs next to a chart ---------------------------------------------------------------------

const MONEY = /\b(stock (?:exchange|market)|stocks?\b(?! car)|shares? (?:fell|rose|plunge|tumble)|wall street|dow jones|s&p 500|nikkei|ftse|hang seng|nasdaq|bank(?:s|ing|rupt\w*| of \w+)?|gold (?:standard|reserve|price|bullion)|silver|currenc(?:y|ies)|devalu\w+|revalu\w+|exchange rate|inflation|hyperinflation|interest rates?|federal reserve|central bank|treasury|recession|(?:great|economic) depression|default(?:s|ed)?|bail-?out|tariffs?|trade (?:agreement|deal|war|deficit|bloc)|free trade|embargo|sanctions?|oil (?:price|embargo|field|company|crisis|output)|crude|opec|budget|tax(?:es|ation)?|nationali[sz]\w+|privati[sz]\w+|unemploy\w+|general strike|strike|econom\w+|financ\w+|debt|bonds?|imf|international monetary fund|world bank|merger|acqui(?:re|sition)\w*|price (?:control|freeze|cap)|ration(?:ing|ed)|loan|credit|euro(?:zone)?\b|dollar|pound sterling|yen\b|yuan|renminbi|deutsche mark|mark\b|franc\b|ruble|rouble|wheat|cotton|grain|harvest|railroad|steel|antitrust|monopol\w+|wages?|gdp|imports?|exports?|world trade organi[sz]ation|gatt|european (?:economic community|union|central bank)|marshall plan|bretton woods|semiconductor|nvidia)\b/gi;
const STATE = /\b(elect(?:ed|ion|ions|oral)|president|prime minister|premier|chancellor|parliament|congress|senate|house of (?:commons|lords|representatives)|treaty|declare[sd]? war|war\b|armistice|cease-?fire|surrender\w*|independen\w+|constitution\w*|coup|overthr\w+|revolution\w*|resign\w*|cabinet|king|queen|emperor|tsar|czar|sultan|abdicat\w+|annex\w*|invad\w+|invasion|occup(?:y|ied|ation)|united nations|league of nations|nato|summit|diplomatic|referendum|impeach\w*|assassinat\w+|martial law|nuclear|blockade|government|communist|republic|supreme court|legislation|act of|signed|inaugurat\w+|minister|dictator|treaties|troops|mobili[sz]\w+)\b/gi;
const OTHER = /\b(football|baseball|cricket|basketball|hockey|boxing|tennis|golf|rugby|olympics?|championship|world series|super bowl|grand prix|tournament|film|movie|album|single|song|singer|band|premiered|premiere|novel|book|broadway|musical|opera|play\b|playwright|actor|actress|comedian|television|sitcom|radio (?:show|program|series)|comic|cartoon|painting|serial killer|murder\w*|kidnap\w*|train (?:crash|wreck)|plane crash|airliner|flight \d+|avalanche|tornado|hurricane|earthquake|shipwreck|sank|capsized|expedition|telescope|comet|species|zoo|beauty|miss (?:world|universe|america)|patent|born|marriage|married|divorce|mountaineer|astronaut|cosmonaut|spacecraft|satellite)\b/gi;
const ZH_MONEY = /股市|股票|股灾|股災|股价|股價|指数|指數|华尔街|華爾街|道琼|道瓊|日经|日經|恒生|银行|銀行|金本位|黄金|黃金|白银|白銀|货币|貨幣|贬值|貶值|升值|汇率|匯率|通胀|通脹|通货膨胀|通貨膨脹|利率|加息|降息|美联储|聯準會|联准会|央行|财政|財政|衰退|大萧条|大蕭條|经济|經濟|金融|债务|債務|国债|國債|公债|公債|违约|違約|破产|破產|关税|關稅|贸易|貿易|禁运|禁運|制裁|石油|原油|油价|油價|欧佩克|預算|预算|税|稅|国有化|國有化|私有化|失业|失業|罢工|罷工|并购|併購|收购|收購|配给|配給|贷款|貸款|欧元|歐元|美元|英镑|英鎊|日元|日圓|人民币|人民幣|马克|馬克|卢布|盧布|世贸|世貿|世界贸易|关贸|基金组织|基金組織|世界银行|世界銀行|铁路|鐵路|上市|改革开放|改革開放|交易所|公司/g;
const ZH_STATE = /选举|選舉|当选|當選|总统|總統|总理|總理|首相|主席|议会|議會|国会|國會|参议院|參議院|条约|條約|协定|協定|宣战|宣戰|战争|戰爭|停战|停戰|停火|投降|独立|獨立|宪法|憲法|政变|政變|推翻|革命|辞职|辭職|内阁|內閣|国王|國王|女王|皇帝|沙皇|退位|吞并|併吞|入侵|占领|佔領|联合国|聯合國|国际联盟|國際聯盟|北约|北約|峰会|峰會|建交|断交|斷交|公投|弹劾|彈劾|刺杀|遇刺|戒严|戒嚴|核武|核试|核試|封锁|封鎖|政府|共和国|共和國|成立|签署|簽署|就职|就職|部长|部長|军队|軍隊|动员|動員|会议|會議|起义|起義|登陆|登陸|协议|協議|通过|通過/g;
const ZH_OTHER = /足球|棒球|篮球|籃球|奥运|奧運|锦标赛|錦標賽|冠军|冠軍|世界杯|世界盃|电影|電影|专辑|專輯|单曲|單曲|歌手|演唱会|演唱會|小说|小說|首播|开播|開播|电视剧|電視劇|动画|動畫|漫画|漫畫|游戏|遊戲|演员|演員|导演|導演|地震|台风|颱風|空难|空難|坠毁|墜毀|沉没|沉沒|凶杀|兇殺|出生|逝世|卫星|衛星|彗星|航天|太空|小行星|车站|車站|通车|通車|机场|機場|地铁|地鐵|大学|大學|中学|中學/g;
const count = (re, s) => { const m = s.match(re); return m ? new Set(m.map((x) => x.toLowerCase())).size : 0; };
/** How much an entry has to do with money and with the affairs of states: [money, state, neither]. */
export function weigh(s, zh = false) { return zh ? [count(ZH_MONEY, s), count(ZH_STATE, s), count(ZH_OTHER, s)] : [count(MONEY, s), count(STATE, s), count(OTHER, s)]; }
const CATS = [[/business|econom|financ/i, 5], [/politic|election|government/i, 2], [/international relation|diplomacy/i, 2], [/armed conflict|attack|war/i, 1], [/disaster|accident|incident/i, -1], [/health|medicine/i, -0.5], [/law and crime/i, -1], [/sport|art|culture|entertain|science|technolog|religion/i, -3]];
const STRONG = /\b(bankruptcy|bail-?out|stock market|stock exchange|dow jones|wall street|interest rates?|devalu\w+|defaults?|recession|depression|nationali[sz]\w+|central bank|federal reserve|(?:hyper)?inflation|currency|financial crisis|mortgage crisis|banking crisis|trade war|tariffs?|oil prices?|opec|gold standard|bretton woods|quantitative easing|general strike|declares? war|declared war|armistice|surrenders?|surrendered)\b/i; const ZH_STRONG = /股市|股灾|破产|金本位|贬值|违约|衰退|大萧条|国有化|美联储|央行|通货膨胀|金融危机|关税|贸易战|油价|欧佩克|加息|降息|宣战|停战|投降|改革开放|救市|交易所/;
/** One number to choose by. */
export function score({ text, cat = '', topic = '', src = [] }, zh = false) { const [m, s, o] = weigh(`${topic} ${text}`, zh); let k = Math.min(m, 4) * 2.2 + Math.min(s, 4) * 1.1 - o * 2.4 + Math.min(src.length, 3) * 0.3; for (const [re, v] of CATS) if (re.test(cat)) { k += v; break; } if (!m && !s) k -= 2; if ((zh ? ZH_STRONG : STRONG).test(`${topic} ${text}`)) k += 2.5; return k; }
/** Not longer than n characters, and whole sentences if there are any. "Charles E. Mitchell" isn't the end of one. */
export function trim(s, n = 230) {
  if (s.length <= n) return s; const cut = s.slice(0, n + 1); let at = -1; for (const m of cut.matchAll(/(?<![A-Z]|\b(?:Mr|Mrs|Dr|St|No|Gen|Col|Lt|Sen|Rep|Gov|vs|U\.S|c))\.(?=["”’)]?\s)|[。；](?=.)|;(?=\s)/g)) at = m.index;
  if (at > n * 0.4) return cut.slice(0, at + 1).replace(/;$/, '.').replace(/；$/, '。'); const w = cut.lastIndexOf(' '); return `${cut.slice(0, w > n * 0.7 ? w : n).replace(/[\s,;:，；：、–-]+$/, '')}…`;
}
