// Where is a station? Works out a town for a directory entry from its coordinates, a town
// in its name ("武汉交通广播", "Radio Helsinki") or its state, using GeoNames (CC BY 4.0).
import { HOMES } from './homes.mjs';

/** Traditional → simplified, only the characters that occur in GeoNames town names. */
const HANS = new Map([...'並并乾干亞亚佈布來来侖仑俁俣倉仓倫伦傑杰備备兌兑兒儿內内凱凯別别則则劍剑動动務务勝胜勞劳勢势勻匀區区參参叢丛吳吴呂吕員员唄呗啟启喬乔國国圍围園园圖图堅坚堯尧場场塚冢塢坞壟垄壢坜夢梦奧奥婁娄孫孙學学宮宫實实寧宁寶宝將将尋寻對对岡冈峴岘島岛峽峡崑昆崗岗崙仑嵐岚嶺岭巖岩帶带幹干幾几庫库廈厦廣广張张強强彎弯後后徹彻恆恒愛爱慶庆懷怀戶户捨舍掛挂揚扬撫抚攝摄敘叙數数於于時时晉晋曇昙曉晓會会東东條条棗枣棟栋楊杨楓枫榮荣槤梿樂乐樓楼標标樹树橋桥橫横檳槟櫚榈櫻樱欖榄欞棂欽钦歐欧歲岁歷历歸归氣气沖冲涼凉淵渊湊凑湯汤溝沟溫温滄沧滿满漢汉漣涟澀涩澤泽濃浓濟济濰潍濱滨瀋沈瀘泸瀝沥瀨濑灘滩灣湾烏乌無无煙烟熱热燒烧營营爛烂爾尔狹狭獨独瑤瑶瑪玛環环瓊琼瓏珑畢毕當当發发盤盘盧卢硤硖碼码磯矶礦矿禮礼穀谷積积窩窝窪洼竈灶節节築筑篠筿篤笃籠笼紀纪約约紅红紋纹納纳紐纽紮扎紹绍結结給给絨绒統统絲丝綏绥綠绿維维網网綾绫綿绵緒绪線线緬缅縣县總总繆缪繩绳羅罗義义習习聖圣聞闻聯联聲声聶聂腳脚臘腊臨临臺台與与興兴舊旧舖铺茲兹荊荆莊庄華华萊莱萬万葉叶蓋盖蓮莲蕪芜蕭萧薩萨藍蓝藝艺蘆芦蘇苏蘭兰衛卫裏里補补裡里見见覺觉觀观訥讷訪访設设許许訶诃詩诗詰诘誇夸語语調调諏诹論论諫谏諸诸諾诺謝谢謨谟謬谬護护豎竖豐丰貝贝貢贡貫贯貴贵買买費费賀贺賈贾賓宾賴赖賽赛贊赞贛赣車车軍军軒轩輔辅輕轻輪轮農农連连進进運运達达遜逊遠远遼辽邁迈邊边鄉乡鄒邹鄔邬鄧邓鄭郑鄲郸釧钏鈴铃銀银銅铜銚铫錢钱錦锦錫锡鍋锅鎌镰鎮镇鐵铁長长門门開开閒闲間间闊阔闍阇關关陸陆陽阳隨随隴陇雙双雞鸡雲云霧雾靈灵靜静韃鞑韋韦頂顶順顺須须頓顿頭头額额顏颜風风飛飞飯饭飾饰餅饼養养館馆饒饶馬马駒驹騎骑騷骚驪骊鬆松鬥斗魚鱼魯鲁鮑鲍鯖鲭鱷鳄鳥鸟鳩鸠鳳凤鳴鸣鴉鸦鴨鸭鴻鸿鴿鸽鶯莺鶴鹤鷄鸡鷲鹫鷹鹰鷺鹭鹽盐麗丽麥麦黃黄點点齊齐齋斋龍龙龐庞龜龟'.matchAll(/(.)(.)/gu)].map((m) => [m[1], m[2]]));
const hans = (s) => [...s].map((c) => HANS.get(c) || c).join('');
const HAN = /^[\u3400-\u9fff]+$/;
const flat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[øö]/g, 'o').replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KIND = /\b(sheng|shi|zizhiqu|zhuangzu|uygur|huizu|tebiexingzhengqu|province|provincia|provinz|state|region|regione|regiao|oblast|krai|kray|county|municipality|governorate|department|departamento|estado de|estado|canton|prefecture|voivodeship|wojewodztwo|autonomous|republic of|republic|district|metropolitan|city|of)\b/g;
const area = (s) => { const x = flat(s).replace(KIND, ' ').replace(/\s+/g, ' ').trim(); return AREA[x] || x; };
const AREA = { 'nei mongol': 'inner mongolia', xizang: 'tibet', bayern: 'bavaria', sachsen: 'saxony', niedersachsen: 'lower saxony', 'nordrhein westfalen': 'north rhine westphalia', hessen: 'hesse', thuringen: 'thuringia', 'rheinland pfalz': 'rheinland pfalz', 'sachsen anhalt': 'saxony anhalt', cataluna: 'catalonia', catalunya: 'catalonia', andalucia: 'andalusia', 'comunidad madrid': 'madrid', 'pais vasco': 'basque country', lombardia: 'lombardy', toscana: 'tuscany', piemonte: 'piedmont', sicilia: 'sicily', lazio: 'latium', puglia: 'apulia', 'ile de france': 'ile de france', bretagne: 'brittany', 'ciudad mexico': 'mexico', cdmx: 'mexico', 'noord holland': 'north holland', 'zuid holland': 'south holland', 'noord brabant': 'north brabant', lvivska: 'lviv', wien: 'vienna', moskva: 'moscow' };
// Words that are also towns somewhere but in a station's name mean something else.
const NOT_TOWN = new Set(('radio nova classic classics metro best star mobile reading nice split most enterprise independence hit hits love rock soul gold kiss power energy energia capital central city union victoria libertad liberty paradise paz esperanza progreso buenaventura real santa maria san juan santo rey reina sol luna mar rio playa centro norte sur este oeste north south east west new old great grand big one first united eagle hope faith grace trinity zion bethel salem canaan concord harmony melody lounge smooth latin tropical salsa mix dance club party live online mega ultra super plus max total global world international national royal imperial premium select choice family friends amigos corona fenix phoenix pop talk sport sports news the and für der die das les des del los las una con por para una alma vida luz voz estrella aurora diamante oasis planeta mundo universal universidad college campus jazz blues funk disco country folk metal punk techno house trance electro ambient chill relax piano opera cultura popular sonora imagen formula romantica exitos clasica antena onda frecuencia estereo stereo vision nation fun hot cool top hits wave waves dream dreams angel angels lake river valley hill hills mountain ocean beach island bay spring springs summer winter autumn green blue red black white orange silver gem ruby opal pearl crystal jam jive bounce bliss ellis marion madison jackson lincoln franklin clinton jefferson monroe harrison wayne perry douglas logan lawrence warren tyler austin houston cleveland denver dallas orlando').split(' '));
const NOT_HAN = new Set(['东方', '和平', '太平', '城关', '中心', '新城', '长安', '中华', '新华', '阳光', '金山', '青年', '城区', '安定', '中山', '朝阳', '海洋', '华中', '华南', '东南', '江南', '江北', '西南', '东海', '平安', '光明', '新民', '大众', '国家', '音乐', '交通', '新闻', '经济', '人民', '开平', '宝山', '龙门', '五台', '同心', '永安', '吉安', '长青', '德清', '文化', '工业', '农业', '南方', '北方', '春天', '海外', '广播']);

export function gazetteer(citiesTxt, admin1Txt, countryTxt, listings = []) {
  // Many entries carry the middle of the country instead of a real position: the same point
  // again and again, and no city there.
  const spot = (s) => `${s.geo_lat},${s.geo_long}`; const same = new Map(); for (const s of listings) if (s.geo_lat != null) same.set(spot(s), (same.get(spot(s)) || 0) + 1);
  const cities = citiesTxt.trim().split('\n').map((l) => {
    const r = l.split('\t');
    const alt = r[3].split(',');
    const votes = new Map();
    for (const a of alt) if (HAN.test(a) && a.length > 1) { const s = hans(a).replace(/^(.{2,})[市都府]$/, '$1'); votes.set(s, (votes.get(s) || 0) + (s === a ? 1.1 : 1)); }
    const zh = [...votes].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] || null;
    return { gid: r[0], name: r[1].replace(/[‘’]/g, "'"), ascii: r[2], zh, alts: alt, lat: +r[4], lon: +r[5], cc: r[8], admin: r[10], seat: r[7], pop: +r[14] || 0, tz: r[17] };
  });
  const states = new Map(); // "CN.04" → name
  for (const l of admin1Txt.trim().split('\n')) { const [code, name, ascii, gid] = l.split('\t'); states.set(code, { code, gid, name: name.replace(/ Sheng$/, ''), key: area(ascii || name) }); }
  const lands = new Map();
  for (const l of countryTxt.split('\n')) { if (!l || l[0] === '#') continue; const r = l.split('\t'); lands.set(r[0], { cc: r[0], capital: r[5], area: +r[6], pop: +r[7], all: [] }); }
  for (const c of cities) lands.get(c.cc)?.all.push(c);
  const cell = (lat, lon) => `${Math.floor(lat)}:${Math.floor(lon)}`;
  const gridded = new Map(); for (const c of cities) { const k = cell(c.lat, c.lon); if (!gridded.has(k)) gridded.set(k, []); gridded.get(k).push(c); }
  const km = (a, b, c, d) => { const x = (d - b) * Math.cos((a + c) * 0.00872665); return 111.2 * Math.hypot(c - a, x); };

  for (const land of lands.values()) {
    land.all.sort((a, b) => b.pop - a.pop);
    land.zones = new Set(land.all.filter((c) => c.pop > 40000 || land.all.length < 4).map((c) => c.tz));
    land.byName = new Map(); land.han = new Map();
    for (const c of land.all) {
      for (const n of new Set([c.name, c.ascii, ...c.alts].map(flat))) if (n.length >= 4 && !/^\d/.test(n) && !land.byName.has(n)) land.byName.set(n, c);
      for (const a of c.alts) if (HAN.test(a) && a.length >= 2) { const s = hans(a).replace(/^(.{2,})[市县區区]$/, '$1'); if (!NOT_HAN.has(s) && !land.han.has(s) && (s.length > 2 || c.pop > 80000)) land.han.set(s, c); }
    }
    land.han = [...land.han].sort((a, b) => b[0].length - a[0].length);
    land.main = land.all.find((c) => flat(c.name) === flat(land.capital)) || land.all.find((c) => c.seat === 'PPLC') || land.all[0] || null;
    land.states = new Map();
    for (const c of land.all) { const k = `${c.cc}.${c.admin}`; if (!land.states.has(k)) land.states.set(k, []); land.states.get(k).push(c); }
    land.stateBy = new Map(); for (const code of land.states.keys()) { const s = states.get(code); if (s) land.stateBy.set(s.key, code); }
  }
  const zoneIn = (list) => { const w = {}; for (const c of list) w[c.tz] = (w[c.tz] || 0) + c.pop; const s = Object.values(w).reduce((a, b) => a + b, 0); const [z, n] = Object.entries(w).sort((a, b) => b[1] - a[1])[0] || []; return z && n / (s || 1) > 0.9 ? z : null; };

  /** Town nearest to a point, leaning towards the big one when several are close. */
  function near(lat, lon, cc) {
    let best = null; let score = Infinity;
    for (let y = -1; y <= 1; y++) for (let x = -2; x <= 2; x++) for (const c of gridded.get(cell(lat + y, lon + x)) || []) {
      if (cc && c.cc !== cc) continue;
      const d = km(lat, lon, c.lat, c.lon); if (d > 120) continue;
      const s = d - Math.min(26, Math.sqrt(c.pop / 1200)); if (s < score) { score = s; best = { c, d }; }
    }
    return best;
  }

  /** The biggest town that a name mentions; `code` limits it to one state. */
  function named(land, name, code) {
    const words = flat(name).split(' '); let found = null;
    for (let n = Math.min(4, words.length); n >= 1 && !found; n--) for (let i = 0; i + n <= words.length; i++) {
      const w = words.slice(i, i + n).join(' '); if (w.length < 4 || (n === 1 && NOT_TOWN.has(w))) continue;
      const c = land.byName.get(w); if (!c) continue;
      const here = `${c.cc}.${c.admin}` === code; if (code ? !here : c.pop < (n > 1 ? 30000 : 70000)) continue;
      if (!found || c.pop > found.pop) found = c;
    }
    return found;
  }

  /** → { town, how } | { state, how } | { land, how } */
  function locate(s) {
    const land = lands.get(s.countrycode); if (!land || !land.main) return null;
    const code = s.state ? land.stateBy.get(area(s.state)) || (s.iso_3166_2 && land.states.has(s.iso_3166_2.replace('-', '.')) && /^(US|CH|BE)/.test(s.iso_3166_2) ? s.iso_3166_2.replace('-', '.') : null) : null;
    const home = HOMES[land.cc]?.find(([re]) => re.test(flat(s.name))); if (home && !named(land, s.name, null)) { const c = town(home[1], land.cc); if (c) return { town: c, how: 'home' }; }
    if (Number.isFinite(s.geo_lat) && Number.isFinite(s.geo_long) && (s.geo_lat || s.geo_long)) { const n = near(s.geo_lat, s.geo_long, land.cc); if (n && !(same.get(spot(s)) > 5 && n.c.pop < 150000)) return { town: n.c, how: 'geo' }; }
    const han = hans(String(s.name)).replace(/\s+/g, '');
    if (/[\u3400-\u9fff]{2}/.test(han)) for (const [n, c] of land.han) if (han.includes(n) && (!code || `${c.cc}.${c.admin}` === code)) return { town: c, how: 'name' };
    const found = named(land, s.name, code); if (found) return { town: found, how: 'name' };
    const asTown = s.state && land.byName.get(flat(s.state)); // people often type a town there
    if (asTown && !code) return { town: asTown, how: 'state' };
    if (code) {
      const list = land.states.get(code); const w = list.reduce((a, c) => a + c.pop + 1, 0);
      if (list.length === 1 || list[0].pop / w > 0.6) return { town: list[0], how: 'state' }; // Berlin, Hamburg, Beijing…
      const lat = list.reduce((a, c) => a + c.lat * (c.pop + 1), 0) / w; const lon = list.reduce((a, c) => a + c.lon * (c.pop + 1), 0) / w;
      const mid = list.slice(0, 40).sort((a, b) => km(lat, lon, a.lat, a.lon) - km(lat, lon, b.lat, b.lon))[0];
      return { state: { name: states.get(code).name, gid: states.get(code).gid, code, cc: land.cc, lat: mid.lat + 0.12, lon: mid.lon + 0.12, tz: zoneIn(list) || mid.tz }, how: 'state' };
    }
    return { land: { cc: land.cc, town: land.main, tz: land.zones.size === 1 ? [...land.zones][0] : zoneIn(land.all) }, how: 'land' };
  }
  /** A town by name: the biggest of that name in the country. */
  const town = (name, cc) => { const l = lands.get(cc); return l ? l.all.find((c) => flat(c.name) === flat(name) || flat(c.ascii) === flat(name)) || l.byName.get(flat(name)) || null : null; };
  return { locate, hans, town };
}
