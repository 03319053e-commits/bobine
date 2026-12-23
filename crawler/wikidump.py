#!/usr/bin/env python3
"""Takes the day-by-day pages out of Wikipedia's public dump, for crawler/chronicle.mjs.

    pip install opencc-python-reimplemented
    python3 crawler/wikidump.py 20261201 /tmp/bobine-news

The dump is made of small blocks that can be fetched one by one, so of 25 GB only about one is
read: the month pages ("October 1929"), the daily pages of current events since 2002, and the
year pages, in English and Chinese. Chinese text is turned into simplified characters.
Writes pages_en.jsonl and pages_zh.jsonl: one page per line, { t: title, x: wiki text }.
"""
import bz2, html, json, os, queue, re, sys, threading, time, urllib.request
DUMP, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True); UA = {'User-Agent': 'BobineArchive/1.0 (https://github.com/03319053e-commits/bobine; static archive)'}
MONTHS = 'January February March April May June July August September October November December'.split(); LAST = int(DUMP[:4])
WANT = {
    # Months, days since 2002, years; and the years of single countries, which say more about money: in English mostly
    # for 1983 to 2002, between the last month page and the first daily one.
    'en': re.compile(rf"^(?:(?:{'|'.join(MONTHS)}) (?:1[89]|20)\d\d|Portal:Current events/20\d\d (?:{'|'.join(MONTHS)}) \d+|1[789]\d\d|20\d\d|(?:1[789]|20)\d\d in the United (?:States|Kingdom)|(?:198[3-9]|199\d|200[0-2]) in (?:France|Germany|Japan|India|South Korea|China|Russia|Hong Kong|the Soviet Union))$"),
    'zh': re.compile(r'^(?:1[789]|20)\d\d年(?:\d{1,2}月|中国|中國|中华人民共和国|中華人民共和國|香港|台湾|臺灣|台灣|日本|美国|美國|俄罗斯|俄羅斯)?$'),
}
page = re.compile(r'<page>\s*<title>(.*?)</title>.*?</page>', re.S); body = re.compile(r'<text[^>]*?(?:/>|>(.*?)</text>)', re.S)

def get(url, head={}, tries=6):
    for k in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **head}), timeout=180).read()
        except Exception:
            if k == tries - 1: raise
            time.sleep(3 * (k + 1))

def take(lang):
    base = f'https://dumps.wikimedia.org/{lang}wiki/{DUMP}/{lang}wiki-{DUMP}-pages-articles-multistream'; index = os.path.join(OUT, f'{lang}-index.bz2')
    if not os.path.exists(index): open(index, 'wb').write(get(base + '-index.txt.bz2'))
    want = {}; starts = set()
    with bz2.open(index, 'rt', encoding='utf8') as f:
        for line in f:
            o, _, t = line.rstrip('\n').split(':', 2); o = int(o); starts.add(o)
            if WANT[lang].match(t) and int(re.search(r'\d{4}', t)[0]) <= LAST: want.setdefault(o, set()).add(t)
    starts = sorted(starts); after = dict(zip(starts, starts[1:])); jobs = queue.Queue(); [jobs.put(o) for o in sorted(want)]; lock = threading.Lock(); found = []; total = len(want); convert = str
    if lang == 'zh': import opencc; convert = opencc.OpenCC('t2s').convert
    def work():
        while True:
            try: o = jobs.get_nowait()
            except queue.Empty: return
            xml = bz2.BZ2Decompressor().decompress(get(base + '.xml.bz2', {'Range': f'bytes={o}-{after.get(o, o + 40_000_000) - 1}'})).decode('utf8'); got = []
            for m in page.finditer(xml):
                t = html.unescape(m[1])
                if t in want[o] and '<redirect ' not in m[0]: got.append({'t': convert(t), 'x': convert(html.unescape(body.search(m[0])[1] or ''))})
            with lock: found.extend(got)
    threads = [threading.Thread(target=work) for _ in range(2)]; [t.start() for t in threads]; [t.join() for t in threads]  # two at a time, as Wikimedia asks
    with open(os.path.join(OUT, f'pages_{lang}.jsonl'), 'w', encoding='utf8') as f:
        for p in sorted(found, key=lambda p: p['t']): f.write(json.dumps(p, ensure_ascii=False) + '\n')
    print(lang, total, 'blocks,', len(found), 'pages')

for lang in WANT: take(lang)
