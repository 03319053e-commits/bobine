// The picture paper: how the news is laid out, what falls open below it, and what is kept for both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { SEVEN, dayNo, isoOf, today, broad, deal, drawFor, drawAny, arrange, justify } from '../app/core/draw.js';
import { subjects, fromFiles, SUBJECTS } from '../app/core/morgue.js';
import { plate, plates, pathOf, photo, filePage, STEPS } from '../app/core/plates.js';
import { paperItems, makeUp, same, boxed, zhDays, gravity, PRESS } from '../app/core/pictorial.js';
import { dayPage } from '../app/core/chronicle.js';
import { getJSON } from '../app/core/http.js';
import { GROUPS } from '../app/ui/fields.js';
import { packsForTest as words } from '../app/i18n.js';

const json = (f) => JSON.parse(readFileSync(new URL(`../data/plates/${f}`, import.meta.url), 'utf8')); const pool = json('ideas.json').map(([id, f, en, zh, see, path, w, h, by, lic, at]) => ({ id, f, en, zh, see, path, w, h, by, lic, at }));

test('seven a day from seven fields, the same for everybody', () => {
  const day = drawFor(pool, '2026-12-26'); assert.equal(day.length, SEVEN); assert.equal(new Set(day.map((x) => x.f)).size, SEVEN); assert.ok(day.some(broad)); assert.deepEqual(drawFor(pool.slice(), '2026-12-26').map((x) => x.id), day.map((x) => x.id));
  const days = Math.floor(pool.length / SEVEN); const first = Math.ceil(dayNo('2026-12-26') / days) * days; const seen = new Map(); for (let i = 0; i < days; i++) for (const x of drawFor(pool, isoOf(first + i))) seen.set(x.id, (seen.get(x.id) || 0) + 1); assert.equal(seen.size, days * SEVEN); assert.ok([...seen.values()].every((n) => n === 1)); // each once before any comes again
  assert.notDeepEqual(drawFor(pool, isoOf(first)).map((x) => x.id), drawFor(pool, isoOf(first + days)).map((x) => x.id)); assert.equal(deal(pool, 'x').length, days);
});
test('another seven: at random, those not seen for longest first', () => {
  let k = 1; const dice = () => { k = (k * 16807) % 2147483647; return k / 2147483647; }; let seen = []; const many = new Set(); for (let i = 0; i < 20; i++) { const l = drawAny(pool, seen, dice); assert.equal(l.length, SEVEN); assert.equal(new Set(l.map((x) => x.f)).size, SEVEN); for (const x of l) { assert.ok(!many.has(x.id)); many.add(x.id); } seen = [...seen, ...l.map((x) => x.id)]; } assert.equal(many.size, 140);
});
test('every entry finds a place on the page', () => { for (let i = 0; i < 60; i++) { const l = drawFor(pool, isoOf(20800 + i)); const a = arrange(l, i); const all = [a.lead, a.band, a.tall, a.round, ...a.row]; assert.equal(new Set(all.map((x) => x.id)).size, SEVEN); assert.ok(broad(a.lead), a.lead.id); } });
test('days', () => { assert.equal(isoOf(dayNo('2024-02-29')), '2024-02-29'); assert.equal(dayNo('2027-01-01') - dayNo('2026-12-31'), 1); assert.match(today(), /^\d{4}-\d\d-\d\d$/); const d = new Date(2026, 0, 5, 0, 30); assert.equal(today(d), '2026-01-05'); });

test('pictures side by side, none of them cut', () => {
  assert.deepEqual(justify([1, 1, 1, 1], 3.7), [4]); assert.deepEqual(justify([1.5, 1.5, 1.5, 1.5], 3.1), [2, 2]); assert.deepEqual(justify([1.5, 1.5, 1.5], 1.7), [1, 1, 1]); assert.deepEqual(justify([1, 1, 1.5], 1.7), [2, 1]); assert.deepEqual(justify([], 3), []); assert.deepEqual(justify(Array(8).fill(1.5), [3, 4.5, 4.5]), [2, 3, 3]); assert.deepEqual(justify(Array(6).fill(1.5), [1.5, 3]), [1, 2, 1, 2]); assert.deepEqual(justify([0.75, 1.5, 1.5, 1.5, 1.5], [3, 4.5]), [2, 3]); assert.ok(justify([1.5, 1.3, 1.3, 1.5, 1.5, 1.5, 1.5, 1.5], [1.5, 3], 2).every((n) => n < 3)); const l = [1.5, 1, 1.33, 0.8, 1.5, 1.9, 1, 1.5]; const r = justify(l, 3.7); assert.equal(r.reduce((a, b) => a + b, 0), l.length); let i = 0; for (const n of r) { const s = l.slice(i, i += n).reduce((a, b) => a + b, 0); assert.ok(s > 2.2 && s < 5.6, `${s}`); }
});
test('addresses of pictures at Commons', () => {
  assert.equal(plate('a/ab/Some_picture.jpg', 700, 4000), 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Some_picture.jpg/960px-Some_picture.jpg'); assert.equal(plate('a/ab/Small.jpg', 700, 640), 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Small.jpg'); assert.match(plate('a/ab/Drawing.svg', 400, 100), /500px-Drawing\.svg\.png$/); assert.match(plate("a/ab/Old_'map'_(1).tif", 300, 9000), /lossy-page1-330px-Old_%27map%27_\(1\)\.tif\.jpg$/);
  const set = plates('a/ab/X.jpg', 1100).split(', ').map((s) => Number(s.split(' ')[1].slice(0, -1))); assert.deepEqual(set, [330, 500, 960, 1100]); for (const w of STEPS) assert.ok(plate('a/ab/X.jpg', w, 9999).includes(`/${w}px-`)); // any other width is refused
  assert.equal(pathOf('https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/A%2C_b.png/330px-A%2C_b.png?utm_source=x'), '5/53/A,_b.png'); assert.equal(pathOf('https://upload.wikimedia.org/wikipedia/commons/c/c1/G.jpg'), 'c/c1/G.jpg'); assert.equal(pathOf('https://upload.wikimedia.org/wikipedia/en/c/c1/G.jpg'), ''); assert.equal(filePage('c/c1/G (1).jpg'), 'https://commons.wikimedia.org/wiki/File:G%20(1).jpg');
  assert.ok(photo('a/ab/Flood_in_Valencia.jpg', 2000, 1300)); for (const bad of ['Location_map_of_X.jpg', 'Flag_of_X.jpg', 'X_logo.jpg', 'X.svg', 'Collage_X.jpg']) assert.ok(!photo(`a/ab/${bad}`, 2000, 1300), bad); assert.ok(!photo('a/ab/Tiny.jpg', 300, 200));
});

const NOW = Date.parse('2026-12-26T06:00:00Z') / 1000;
test('stories with the photograph a paper sends along', () => {
  const feed = `<rss><channel><item><title>Harbour Reopens After the Storm &amp; the Flood</title><link>https://www.example.com/2026/12/25/world/harbour.html?partner=rss</link><description>Ships were waiting for three days.</description><pubDate>Fri, 25 Dec 2026 22:00:00 +0000</pubDate><media:content height="1800" medium="image" url="https://static.example.com/harbour.jpg" width="1800"/><media:credit>A. Person/The Example</media:credit><media:description>The harbour at dawn.</media:description></item>
    <item><title>What I think of harbours</title><link>https://www.example.com/2026/12/25/opinion/harbours.html</link><description>An opinion.</description><pubDate>Fri, 25 Dec 2026 23:00:00 +0000</pubDate></item></channel></rss>`;
  const [a, b] = paperItems(feed, ['The Example', 'en', '', 10, 0.35], NOW); assert.equal(a.title, 'Harbour Reopens After the Storm & the Flood'); assert.equal(a.url, 'https://www.example.com/2026/12/25/world/harbour.html'); assert.deepEqual(a.pic, { u: 'https://static.example.com/harbour.jpg', w: 1800, h: 1800, by: 'A. Person/The Example', cap: 'The harbour at dawn.', kind: 'press' }); assert.ok(b.off && b.n < a.n - 4);
  const zh = `<item><title>港口重新开放</title><link>https://cn.example.com/world/20261225/harbour/</link><category>国际</category><description><![CDATA[风暴过后，船只等了三天。<p><img src='https://static.example.com/h-videoLarge.jpg' alt='某某/Example' /></p><p>某某/Example</p><p>黎明时的港口。</p>]]></description><pubDate>Fri, 25 Dec 2026 10:00:00 +0800</pubDate></item>`;
  const [c] = paperItems(zh, ['某报', 'zh', '', 9, 0.3], NOW); assert.equal(c.text, '风暴过后，船只等了三天。'); assert.equal(c.pic.u, 'https://static.example.com/h-videoLarge.jpg'); assert.equal(c.pic.by, '某某/Example'); assert.equal(c.pic.cap, '黎明时的港口。');
  for (const f of PRESS) { assert.ok(f[2].startsWith('https://')); assert.ok(['zh', 'en'].includes(f[1])); }
});
const story = (title, n, more = {}) => ({ id: title, url: `https://x.org/${encodeURIComponent(title)}`, title, text: '', at: NOW - 3600, src: 'A', l: 'en', pic: null, n, ...more }); const shot = { kind: 'press', u: 'https://x.org/a.jpg', w: 1500, h: 1000, by: 'x', cap: '' };
test('making up the page', () => {
  assert.ok(same(story('Earthquake Strikes Northern Chile, Killing Dozens', 1), story('Dozens killed as earthquake strikes northern Chile', 1))); assert.ok(!same(story('Earthquake Strikes Northern Chile', 1), story('Chile votes for a new president', 1)));
  const files = ['quake', 'vote', 'port', 'oil', 'jet', 'chile', 'usa', 'moon'].map((id) => ({ id, kind: 'file', path: 'a/ab/x.jpg', w: 2000, h: 1300 })); const l = [story('Earthquake strikes northern Chile, dozens dead', 10, { src: 'B' }), story('Dozens dead as earthquake strikes northern Chile', 9.5, { pic: shot }), story('Voters choose a new president', 9), story('Tariffs on steel take effect', 8), story('Something without any subject at all', 7.5), story('Oil price climbs again', 7), story('Why I like it', 9.9, { off: true, pic: shot })];
  const p = makeUp(l, files, { seed: 'x' }); assert.equal(p.front[0].pic.kind, 'press'); assert.equal(p.front[0].also[0].src, 'B'); assert.deepEqual(p.front.map((x) => x.pic.id || 'press'), ['press', 'vote', 'port', 'oil']); assert.ok(p.brief.some((x) => /without any subject/.test(x.title))); assert.ok(!p.front.some((x) => x.off)); assert.equal(new Set(p.front.map((x) => x.pic.id)).size, p.front.length); // no file photograph twice
  const many = Array.from({ length: 30 }, (_, i) => story(['alpha', 'bravo', 'charlie', 'delta', 'foxtrot'].map((w) => w + String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))).join(' '), 10 - i / 10, { pic: shot, src: i < 24 ? 'A' : 'B' })); const q = makeUp(many, []); assert.ok(q.front.length <= 9 && q.front.filter((x) => x.src === 'A').length <= 5); assert.equal(q.brief.length, 10); assert.ok(q.brief.filter((x) => x.src === 'A').length <= 9);
});
test('what a headline is about', () => {
  const first = (s, t) => subjects(s, t)[0]; assert.equal(first('Nvidia chips on their way to China'), 'chips'); assert.equal(first('特朗普称将签芯片法案'), 'chips'); assert.equal(first('Earthquake of magnitude 7 shakes Japan'), 'quake'); assert.equal(first('台湾外海发生七级地震'), 'quake'); assert.equal(first('欧洲央行维持利率不变'), 'ecb'); assert.equal(first('印度尼西亚首都雅加达'), 'indonesia'); assert.ok(!subjects('It is up to US to decide who goes').includes('un')); assert.ok(subjects('Congress votes', 'Washington').includes('congress'));
  const files = [{ id: 'chips' }, { id: 'chips2' }, { id: 'china' }]; const used = new Set(); const a = fromFiles(['chips', 'china'], files, used, 's'); used.add(a.id); const b = fromFiles(['chips', 'china'], files, used, 's'); used.add(b.id); assert.notEqual(a.id, b.id); assert.equal(fromFiles(['chips', 'china'], files, used, 's').id, 'china'); assert.equal(fromFiles(['moon'], files, used), null); const sands = [{ id: 'flood', of: ['usa'] }, { id: 'flood2' }, { id: 'peru' }]; assert.equal(fromFiles(['flood', 'peru'], sands, new Set(['flood2'])).id, 'peru'); assert.equal(fromFiles(subjects('Floods in Ecuador'), sands, new Set(['flood2'])), null); assert.equal(fromFiles(subjects('Floods in Missouri, Trump says'), sands, new Set(['flood2'])).id, 'flood'); assert.equal(fromFiles(['flood'], sands, new Set(['flood2'])).id, 'flood'); // a flood somewhere else is not this one assert.equal(new Set(SUBJECTS.map((s) => s[0])).size, SUBJECTS.length);
});
test('Wikipedia’s own front pages', () => {
  const b = boxed(['<!--Dec 25-->A <b><a rel="mw:WikiLink" href="./2026_Example_earthquake" title="x">7.1 magnitude earthquake</a></b> <i>(damage pictured)</i> strikes <a href="./Exampleland">Exampleland</a>, killing at least 64 people .']); assert.deepEqual(b, [{ text: 'A 7.1 magnitude earthquake strikes Exampleland, killing at least 64 people.', main: ['2026 Example earthquake'], links: ['2026 Example earthquake', 'Exampleland'] }]);
  assert.deepEqual(boxed(['<b><a href="/wiki/2026%E5%B9%B4%E4%BE%8B%E5%AD%90%E5%9C%B0%E9%9C%87" title="x">例子地震</a></b><small>（图）</small>造成至少六十四人死亡，多座城市停电。'])[0].main, ['2026年例子地震']);
  const d = zhDays('<h2 id="x">12月25日</h2><ul><li><a href="/wiki/%E6%B8%AF%E5%8F%A3">港口</a>重新开放，三天来第一艘船驶入。<sup>[1]</sup></li><li>短。</li></ul><h2>1月3日</h2><ul><li>这一条属于别的月份，不应该算进来。</li></ul>', 12); assert.deepEqual(d, [{ d: 25, text: '港口重新开放，三天来第一艘船驶入。', links: ['港口'] }]);
  assert.ok(gravity('An earthquake kills at least 2,000 people') > gravity('An earthquake kills at least 5 people')); assert.ok(gravity('A minister resigns after the election', 'Politics and elections') > gravity('A club wins a match', 'Sports'));
  const page = dayPage("'''Disasters and accidents'''\n*[[2026 Example floods]]\n**[[Exampletown]] is cut off after [[Example River|the river]] bursts its banks, the authorities say. [https://www.reuters.com/x (Reuters)]"); assert.deepEqual(page[0].links, ['2026 Example floods', 'Exampletown', 'Example River']);
});

test('told to come back later, it does', async () => {
  const real = globalThis.fetch; let n = 0; const answers = [() => new Response('', { status: 429 }), () => { throw new TypeError('Failed to fetch'); }, () => new Response('{"ok":1}', { status: 200 })]; globalThis.fetch = async () => answers[n++]();
  try { assert.deepEqual(await getJSON('https://en.wikipedia.org/w/api.php?later=1', { patient: true }), { ok: 1 }); assert.equal(n, 3); n = 0; await assert.rejects(getJSON('https://en.wikipedia.org/w/api.php?later=2')); assert.equal(n, 1); } finally { globalThis.fetch = real; }
});
test('no class of this page means something else on another one', () => {
  const js = readFileSync(new URL('../app/ui/pictorial.js', import.meta.url), 'utf8'); const mine = new Set([...js.matchAll(/class: ?(`[^`]*`|'[^']*')/g)].flatMap((m) => m[1].match(/[a-z][\w-]*/gi) || [])); const shared = new Set('air-head btn btn-quiet chip chips dim dymo dymo-text foot-note found head-row head-src heads icon-btn linkish news-find news-q num page sec-title sec-tools sheet styles year-big'.split(' '));
  for (const f of readdirSync(new URL('../css/', import.meta.url)).filter((x) => x !== 'pictorial.css')) for (const [, sel] of readFileSync(new URL(`../css/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) for (const x of sel.split(',')) { const c = /^\s*\.([\w-]+)\s*$/.exec(x)?.[1]; if (c && !shared.has(c)) assert.ok(!mine.has(c), `.${c} in ${f}`); }
});

test('what is kept: entries, words and pictures belong together', () => {
  const zh = json('zh.json'); const en = json('en.json'); const ids = new Set(pool.map((x) => x.id)); const fields = Object.values(GROUPS).flat(); assert.equal(fields.length, 24); assert.ok(pool.length >= 350 && ids.size === pool.length); const FREE = /^(public domain|pd\b|cc0|cc by(-sa)? ?\d|no restrictions|attribution|ogl|fal|kogl|godl|copyrighted free use)/i;
  for (const x of pool) { assert.ok(fields.includes(x.f), x.id); assert.ok(x.see.length && x.see.every((s) => ids.has(s) && s !== x.id), x.id); assert.match(x.path, /^\w\/\w\w\/\S+$/); assert.ok(x.w >= 330 && x.h >= 200, x.id); assert.match(x.lic, FREE, x.id); for (const l of [zh, en]) { assert.equal(l[x.id].length, 4); assert.ok(l[x.id].every((s) => s && s.trim() === s && !/https?:|\|/.test(s)), x.id); } assert.ok(/[\u4e00-\u9fff]/.test(zh[x.id][1]) && !/[\u4e00-\u9fff]/.test(en[x.id][1]), x.id); assert.ok(existsSync(new URL(`../data/plates/t/${x.id}.webp`, import.meta.url)), x.id); }
  for (const f of fields) { assert.ok(words.zh[`f_${f}`] && words.en[`f_${f}`], f); assert.ok(pool.filter((x) => x.f === f).length >= 5, f); } for (const g in GROUPS) assert.ok(words.zh[`fg_${g}`] && words.en[`fg_${g}`]);
  const files = json('files.json'); const known = new Set(SUBJECTS.map((s) => s[0])); for (const [id, cz, ce, path, w, h, , lic, , of = []] of files) { assert.ok(of.every((p) => known.has(p) || p === 'elsewhere'), `${id}: ${of}`); assert.ok(known.has(id.replace(/\d+$/, '')), id); assert.ok(cz && ce && /[\u4e00-\u9fff]/.test(cz), id); assert.match(path, /^\w\/\w\w\/\S+$/); assert.ok(w >= 640 && w / h > 0.7 && w / h < 2.6, id); assert.match(lic, FREE, id); } const have = new Set(files.map((f) => f[0].replace(/\d+$/, ''))); assert.deepEqual(SUBJECTS.map((s) => s[0]).filter((s) => !have.has(s)), []);
});
