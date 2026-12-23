#!/usr/bin/env python3
"""Clippings from the front pages of American newspapers, 1870 to 1963: money and the affairs of states.

    pip install numpy
    python3 crawler/papers.py fetch 1870 1963      # about 500 MB read per year, nothing of it kept but the front pages
    python3 crawler/papers.py choose [--out data]

The articles come from American Stories (Dell and others, 2023, CC BY 4.0), which found every
article on the pages scanned by the Library of Congress for Chronicling America and read them by
machine. The pictures are not copied: each clipping is an address at the Library's own image
server, cut out of the page. Papers up to 1930 are in the public domain in the United States; of
later ones the Library knows of no restrictions.

A year gets about 150 clippings, a dozen a month. An article counts for more when its headline is
about money or government, when other papers wrote about the same thing that day, when it was
printed large and high on the page, and when the machine could read it well.
Writes data/news/papers-YEAR.json, five years to a file: { papers: ['name|town', …], list: [[19291030,
headline, first words, paper, place of the page, [x, y, width, height], [page width, height]], …] }.
"""
import collections, gzip, html, json, math, os, re, subprocess, sys, tarfile, time, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); arg = lambda k, d: sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
CACHE = arg('cache', '/tmp/bobine-news/papers'); OUT = os.path.join(arg('out', os.path.join(ROOT, 'data')), 'news'); os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
SET = 'https://huggingface.co/datasets/dell-research-harvard/AmericanStories/resolve/main/faro_%d.tar.gz'; SOME = 500_000_000

class Part:                                    # the first so many bytes of a long file, as a stream
    def __init__(self, url): self.r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'BobineArchive/1.0 (https://github.com/03319053e-commits/bobine)', 'Range': f'bytes=0-{SOME}'}), timeout=120)
    def read(self, n=-1): return self.r.read(n)
def fetch(year):
    f = os.path.join(CACHE, f'{year}.jsonl.gz')
    if os.path.exists(f): return
    n = 0
    with gzip.open(f + '.part', 'wt', compresslevel=3, encoding='utf8') as out:
        try:
            with tarfile.open(fileobj=gzip.GzipFile(fileobj=Part(SET % year)), mode='r|', bufsize=1 << 20) as t:
                for m in t:
                    if '_p1_' not in m.name: continue
                    try: d = json.loads(t.extractfile(m).read())
                    except ValueError: continue
                    L = d.get('lccn') or {}; s = d.get('scan') or {}
                    if L.get('languages') and 'english' not in [x.lower() for x in L['languages']]: continue
                    arts = [[(x.get('headline') or '').strip()[:400], (x.get('article') or '').strip()[:420], len((x.get('article') or '').strip()), x['bbox']] for x in d.get('full articles') or [] if x.get('bbox') and len((x.get('headline') or '').strip()) >= 6 and len((x.get('article') or '').strip()) >= 160]
                    if arts: out.write(json.dumps([s.get('date') or m.name.split('/')[-1][:10], L.get('title', ''), L.get('state', ''), L.get('lccn', ''), (s.get('raw_data_loc') or '').split('/batches/')[-1], s.get('width'), s.get('height'), arts], ensure_ascii=False) + '\n'); n += 1
        except (EOFError, tarfile.ReadError): pass                                 # the part ends where it ends
    os.rename(f + '.part', f); print(year, n, 'front pages', flush=True)

# ---- choosing --------------------------------------------------------------------------------------
W = lambda s: re.compile(r'\b(' + s + r')\b', re.I)
MONEY = [(W(r'stock (?:market|exchange)s?|wall (?:street|st)|gold standard|panic|bank(?:ing)? (?:crisis|holiday|failures?|panic)|bank(?:s|ers)?|depression|inflation|federal reserve|treasury|tariffs?|currency|gold|devalu\w+|dow.?jones|bonds?|moratorium|bankrupt\w*|receivers?(?:hip)?'), 3), (W(r'stocks?|market|markets|prices?|wages?|strikes?|strikers|loans?|debts?|taxe?s?|budget|dollars?|silver|money|financ\w+|trade|credit|railroads?|railways?|steel|coal|oil|cotton|wheat|grain|corn|farm(?:ers)?|crops?|unemploy\w+|jobless|relief|ration\w*|embargo|exports?|imports?|trusts?|monopoly|merger|recovery|N\.? ?R\.? ?A|payrolls?|unions?|business|econom\w+|interest rates?|exchange'), 1.7)]
STATE = [(W(r'war|peace|armistice|treaty|surrenders?|declares?|allies|elected|election|president|congress|senate|parliament|cabinet|king|kaiser|czar|premier|revolution|reichstag|league|hitler|mussolini|stalin|roosevelt|wilson|hoover|truman|eisenhower|kennedy|mckinley|bryan|taft|coolidge|harding|cleveland|grant|lincoln|house passes|senate passes|bill|veto(?:es|ed)?|court|democrats?|republicans?|neutral\w*|invad\w+|invasion|troops|army|navy|atom(?:ic)?|soviet|russia\w*|german\w*|brit(?:ish|ain)|france|french|japan\w*|china|chinese|u\.? ?n\.?|nations|berlin|london|paris|washington|korea|suez|cuba'), 1.0)]
AWAY = W(r'murder\w*|slay\w*|slain|kill(?:s|ed|er)?|suicide|divorc\w+|wife|husband|wed(?:s|ding)?|bride|marri\w+|baby|girl|boy|mother|lover|rob(?:s|bed|bers?|bery)|thie[fv]\w*|jail\w*|hang(?:ed|ing)?|assault\w*|drown\w*|fire destroys|burn(?:s|ed)|crash(?:es|ed)? (?:kills|of plane)|auto(?:mobile)?|train|wreck\w*|baseball|football|boxing|game|team|race|circus|church|school|college|teacher|pastor|funeral|dies|death|dead|weather|rain|storm|flood|snow|hotel|club|society|picnic|dance|concert|theater|movie|film|doctor|hospital|disease|fever|cure|dog|horses?|cattle|hogs?|sheep|live ?stock|local|county|town|city council|street car|sale|bargains?|personal|notice|sheriff')
NEVER = W(r'negro\w*|nigg\w*|darky|darkies|coon|lynch\w*|rape\w*|raping|ravish\w*|chink\w*|half.?breed|savages?|squaws?')          # the crime pages of the time, and their language, stay on microfilm
LOCAL = W(r'steers|heifers|stockers|hogs?|stock ?yards?|live ?stock|calves|bond election|new home|first national bank|citizens.? bank|savings account|every dollar you|deposit(?:or)? (?:in|with) (?:us|this)|our depositors|our customers')     # cattle, and banks that advertise
LINE = re.compile(r'^\W*(?:by [\w. ]{3,40}\W+)?(?:\(?[A-Z][\w.]* ?[A-Z]?\w*\)?\W+)?(NEW YORK|WASHINGTON|LONDON|PARIS|BERLIN|VIENNA|ROME|MOSCOW|TOKYO|PEKING?|SHANGHAI|CHICAGO|GENEVA|BRUSSELS|PETROGRAD|ST\.? PETERSBURG|MADRID|OTTAWA|BONN|CAIRO|HAVANA|WARSAW|PRAGUE|UNITED NATIONS|DETROIT|PITTSBURGH?|LONDON)\b', re.I)
SMALL = set('a an and as at but by for from in into is of on or the to with over under his her its their be are was were not no than that this up out off it he she they we you all after before more most may will can'.split())

def words(s): return re.findall(r"[a-z]+(?:'[a-z]+)?", s.lower())
def tidy(s): return re.sub(r'\s+', ' ', html.unescape(s)).strip()
def good(w, known): return w in known or (w.endswith("'s") and w[:-2] in known)
def deck(h):                                   # the headline without its smaller decks, not longer than two lines
    parts = [tidy(p) for p in re.split(r'\n\s*\n', h) if tidy(p)]; out = ''
    for p in parts:
        whole = re.search(r'[.;:!?"]$', out); hangs = out and not whole and (out.split(' ')[-1].lower() in SMALL or len(out) < 24)
        if out and (len(out) > 58 and not hangs or len(out) + len(p) > 118): break
        out = f'{out}{" " if whole or hangs or p[:1].islower() or p.isupper() == out.isupper() else "; "}{p}' if out else p
    while len(out) > 40 and out.split(' ')[-1].lower().strip('.,;') in SMALL: out = out.rsplit(' ', 1)[0]
    return out.strip(' ;,-')
def lower(s, proper):                          # capitals are loud in a list: BANKS RESIST HEAVY DRAIN → Banks resist heavy drain
    loud = [w for w in s.split(' ') if len(re.sub(r'[^A-Za-z]', '', w)) > 1]; caps = sum(w.isupper() for w in loud); every = caps > 0.6 * len(loud); out = []
    for i, w in enumerate(s.split(' ')):
        b = re.sub(r"[^a-z']", '', w.lower()).removesuffix("'s"); short = re.fullmatch(r'\W*(?:[A-Za-z]\.){2,}\W*', w)
        if short: out.append(w.upper()); continue
        if not every and not (w.isupper() and (len(b) > 3 or b in SMALL)): out.append(w); continue
        first = i == 0 or re.search(r'[.;:!?]"?$', out[-1]); out.append(re.sub(r'[a-z]', lambda m: m[0].upper(), w.lower(), count=1) if first or b in proper or b in ('i', 'us') else w.lower())
    t = ' '.join(out); return t[:1].upper() + t[1:]
FIX = [(re.compile(p), r) for p, r in ((r'\bIO\b|\b1O\b', '10'), (r'(?<=[a-z]) 10 (?=[a-z]+\b)', ' to '), (r'\b[1l]t\b', 'it'), (r'\btne\b', 'the'), (r'\bOf\b', 'of'), (r'\bTo\b(?= [a-z])', 'to'), (r'\barc\b', 'are'), (r'(\w)- (?=[a-z])', r'\1'), (r'(?<=[A-Za-z])0(?=[A-Za-z])', 'o'), (r"\s+([,.;:!?])", r'\1'), (r"``|''", '"'), (r'\.-+\s*', '. '), (r'\s*--+\s*', ' – '))]
def mend(s):
    for p, r in FIX: s = p.sub(r, s)
    return s.strip(' -–—•*~_|')

MINOR = set('of and the with which is de la le el del for in at on to'.split())
def called(s):                                 # "The Indianapolis times. (Indianapolis [Ind.]) 1922-1965" → ('The Indianapolis Times', 'Indianapolis, Ind.')
    s = tidy(s).replace('=', '-'); s = re.sub(r'\s*\[(?:volume|microfilm reel)\]\.?', '', s); s = re.sub(r'\s+[\d?]{4}-(?:[\d?]{4}|current)?\.?$', '', s); m = re.search(r'\s*\((.*)\)\s*$', s); town = ''
    if m:
        s = s[:m.start()]; t = re.sub(r'[^\s\[\]]+(?: [^\s\[\]]+)? \[i\.e\. ([^\]]+)\]', r'\1', m[1]); q = re.match(r'\[?([^,\[\]]+?)\]?(?:,.*)? \[(?:Oahu, )?([^\]]+)\]$', t)
        if q: town = f'{q[1]}, {q[2]}' if q[2] != 'Oahu' else f'{q[1]}, Hawaii'
        else: l = [x.strip(' []') for x in t.split(',')]; town = l[0] if len(l) == 1 else f'{l[0]}, {l[-1]}'
    s = re.sub(r'\s+:\s.*$', '', s).strip(' .'); s = re.sub(r"[^\W\d_][\w'’.]*", lambda w: w[0] if w.start() and w[0].lower() in MINOR else w[0][:1].upper() + w[0][1:], s)
    return s or 'Newspaper', town

def choose():
    years = sorted(int(f[:4]) for f in os.listdir(CACHE) if f.endswith('.jsonl.gz')); shards = collections.defaultdict(lambda: ({}, [])); towns = {}; total = 0
    # Words that are really words, and names: from how the articles themselves write them.
    seen = collections.Counter(); big = collections.Counter()
    for y in years[::6]:
        for n, l in enumerate(gzip.open(os.path.join(CACHE, f'{y}.jsonl.gz'), 'rt', encoding='utf8')):
            if n > 1500: break
            for a in json.loads(l)[7]:
                for m in re.finditer(r"(?<=[a-z,] )([A-Za-z][a-z']+)", a[1]): w = m[1].lower(); seen[w] += 1; big[w] += m[1][0].isupper()
    known = {w for w, n in seen.items() if n >= 14 and len(w) > 1} | SMALL | set('i o'.split()); proper = {w for w, n in big.items() if n >= 5 and n / seen[w] > 0.82 and w not in SMALL}; print(len(known), 'words,', len(proper), 'names', flush=True)
    for y in years:
        arts = []
        for l in gzip.open(os.path.join(CACHE, f'{y}.jsonl.gz'), 'rt', encoding='utf8'):
            date, paper, state, lccn, loc, w, hh, list_ = json.loads(l)
            if not re.fullmatch(r'\d{4}-\d\d-\d\d', date or '') or int(date[:4]) != y or not w or not hh: continue
            m = re.match(r'(\w+)/data/(\w+)/(\w+)/(\d{8})(\d\d)/(\w+)\.jp2$', loc)
            if not m: continue
            for h, b, n, bb in list_: arts.append((date, h, b, n, bb, paper, lccn, m, w, hh))
        # What the papers were all writing about that day: words in many of the headlines around a date that are rare in the year.
        year = collections.Counter(); day = collections.defaultdict(collections.Counter); count = collections.Counter()
        for a in arts:
            ws = {w for w in words(a[1]) if len(w) > 3 and w in known}; year.update(ws); count[a[0]] += 1; day[a[0]].update(ws)
        days = sorted(day); N = sum(count.values()) or 1; loud = {}
        for i, d in enumerate(days):
            near = collections.Counter(); k = 0
            for e in days[max(0, i - 1):i + 2]: near.update(day[e]); k += count[e]
            loud[d] = {w: math.log((c / k + 0.0005) / (year[w] / N + 0.0005)) for w, c in near.items() if c >= 4}
        out = []
        for date, h, b, n, bb, paper, lccn, m, w, hh in arts:
            x0, y0, x1, y1 = bb; bw = x1 - x0; bh = y1 - y0
            if bw < w * 0.07 or bw > w * 0.72 or bh < hh * 0.02 or bh < bw * 0.3 or n < 260: continue
            if NEVER.search(h) or NEVER.search(b) or LOCAL.search(h + ' ' + b): continue
            t = mend(deck(h)); ws = words(t); tw = words(b[:300])
            if len(ws) < 3 or len(t) < 16 or len(tw) < 20: continue
            clear = sum(good(v, known) for v in ws) / len(ws); read = sum(good(v, known) for v in tw) / len(tw)
            if clear < 0.86 or read < 0.84 or sum(c.isdigit() for c in t) > len(t) * 0.25 or re.search(r"[^\w\s,.;:!?'\"&$%()/–-]", t): continue
            s = 0; hits = 0; full = t + ' ' + mend(tidy(h))[:200]
            for group in (MONEY, STATE):
                for r, v in group: k = len({q.lower() for q in r.findall(full)}); hits += k; s += v * min(k, 3)
            s += min(3, sum(len(r.findall(b)) * v for r, v in MONEY) * 0.3) - 3.2 * len({q.lower() for q in AWAY.findall(full)})
            if hits == 0 or s < 2: continue
            s += (1.6 if LINE.match(b) else -1.2) + sum(sorted((loud[date].get(v, 0) for v in set(ws)), reverse=True)[:3]) * 0.95 + min(bw / w, 0.4) * 6 + (1 - y0 / hh) * 1.6 + (clear - 0.9) * 10 + (read - 0.9) * 8
            out.append((s, date, t, b, paper, lccn, m, bb, w, hh, set(ws)))
        out.sort(key=lambda a: -a[0]); kept = []; per = collections.Counter(); perday = collections.Counter(); perpage = collections.Counter()
        for a in out:
            mo = a[1][5:7]; page = a[6][0]
            if per[mo] >= 13 or perday[a[1]] >= 3 or perpage[page] >= 1: continue
            if any(abs(int(q[1][8:]) - int(a[1][8:])) < 5 and q[1][:7] == a[1][:7] and len(q[10] & a[10] - SMALL) >= max(2, 0.4 * min(len(q[10] - SMALL), len(a[10] - SMALL))) for q in kept): continue
            kept.append(a); per[mo] += 1; perday[a[1]] += 1; perpage[page] += 1
        names, list_ = shards[y // 5 * 5]
        for s, date, t, b, paper, lccn, m, bb, w, hh, _ in sorted(kept, key=lambda a: a[1]):
            name, town = called(paper); towns.setdefault(lccn, town) if town else None; p = (name, lccn); first = mend(tidy(re.sub(r'-\s*\n\s*', '', b))); first = first[:170].rsplit(' ', 1)[0] if len(first) > 170 else first
            list_.append([int(date.replace('-', '')), lower(t, proper), first, p, '/'.join([m[1], m[2], m[3], m[4] + m[5], m[6]]), [bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]], [w, hh]])
        total += len(kept); print(y, len(arts), 'articles', len(kept), 'kept', ' '.join(f'{k}:{v}' for k, v in sorted(per.items())), flush=True)
    for f in os.listdir(OUT):
        if f.startswith('papers-'): os.remove(os.path.join(OUT, f))
    size = 0
    for y0, (names, list_) in shards.items():                  # the library names the town only now and then; its number for the paper tells which one it is
        for x in list_: name, lccn = x[3]; town = towns.get(lccn, ''); x[3] = names.setdefault(f'{name}|{town}' if town else name, len(names))
        t = json.dumps(dict(papers=list(names), list=list_), ensure_ascii=False, separators=(',', ':')); open(os.path.join(OUT, f'papers-{y0}.json'), 'w', encoding='utf8').write(t); size += len(t.encode())
    at = os.path.join(OUT, 'index.json'); index = json.load(open(at)) if os.path.exists(at) else {}; index.setdefault('shards', {})['papers'] = [[y0, y0 + 4, len(l)] for y0, (_, l) in sorted(shards.items())]; json.dump(index, open(at, 'w'), ensure_ascii=False, separators=(',', ':')); print(total, 'clippings', size // 1024, 'KB')

if sys.argv[1:2] == ['fetch']: [fetch(y) for y in range(int(sys.argv[2]), int(sys.argv[3]) + 1)]
elif sys.argv[1:2] == ['choose']: choose()
else: print(__doc__)
