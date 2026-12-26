#!/usr/bin/env python3
"""The picture paper's own holdings: what falls open every day, and the file photographs.

  python3 crawler/plates.py [--work /tmp/bobine-plates] [--out data/plates] [--no-thumbs]

reads  crawler/plates/*.txt     entries written by hand, one paragraph each (see below)
       crawler/plates/files     photographs of places and things, for news without one of its own
asks   Wikimedia Commons        for the size, the author and the licence of every picture, and for a
                                small copy of each, which is kept in grey as data/plates/t/<id>.webp
writes data/plates/ideas.json, zh.json, en.json, files.json

An entry:
  @goodhart num Goodhart's law | 古德哈特定律     id, field, article in the English and in the Chinese Wikipedia (or -)
  t  题目 | Title                                only where it differs from the names of the articles
  z  正文     z> 一句话     z= 图说               e  text     e> one line     e= what the picture shows
  p  File name on Commons.jpg | 50 30            the picture, and where its middle is, in percent
  s  cobra,simpson                               where to go on from here

Only pictures that anyone may use are taken: public domain, CC0, CC BY and CC BY-SA. Nothing here is
in a hurry: Commons is asked at the pace it allows, and what has been fetched is kept in --work.
"""
import argparse, glob, hashlib, html, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
AGENT = 'BobineCrawler/1.0 (https://github.com/03319053e-commits/bobine; a few hundred pictures, once)'
FREE = re.compile(r'^(public domain|pd\b|cc0|cc[ -]by(?:[ -]sa)?(?:[ -]\d\.\d)?\b|no restrictions|attribution\b|gfdl|fal\b|ogl|kogl|godl|copyrighted free use)', re.I)


def ask(url, raw=False, tries=60):
    """One request, repeated for as long as the server says "later"."""
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=60) as r:
                b = r.read(); return b if raw else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if e.code not in (429, 500, 502, 503, 504): raise
            time.sleep(max(12, int(e.headers.get('retry-after') or 0)) + 3 * min(k, 8))
        except (urllib.error.URLError, TimeoutError, ConnectionError): time.sleep(8 + 4 * k)
    raise SystemExit(f'no answer: {url[:120]}')


def paragraphs(path):
    for b in re.split(r'\n\s*\n', path.read_text(encoding='utf-8').strip()):
        lines = [x for x in b.split('\n') if x.strip() and not x.startswith('#')]
        if lines: yield lines


def entries():
    out = {}
    for path in sorted((HERE / 'plates').glob('*.txt')):
        for lines in paragraphs(path):
            m = re.match(r'@(\S+) (\S+) (.+?) \| (.+)$', lines[0])
            if not m or m[1] in out: raise SystemExit(f'{path.name}: {lines[0]}')
            d = {'f': m[2], 'en': m[3].strip(), 'zh': '' if m[4].strip() == '-' else m[4].strip()}
            for x in lines[1:]:
                k, _, v = x.partition(' '); d[k] = v.strip()
            for k in ('z', 'z>', 'z=', 'e', 'e>', 'e=', 'p', 's'):
                if not d.get(k): raise SystemExit(f'{path.name}: {m[1]} has no "{k}"')
            tz, _, te = d.get('t', '').partition(' | '); d['tz'] = tz or d['zh']; d['te'] = te or d['en']; out[m[1]] = d
    for i, d in out.items():
        for s in d['s'].split(','):
            if s not in out or s == i: raise SystemExit(f'{i}: goes on to "{s}", which does not exist')
    return out


def photographs():
    """crawler/plates/files: id | File name.jpg | 图说 | caption | 50 40 | @usa,mexico"""
    out = {}
    path = HERE / 'plates' / 'files'
    for line in path.read_text(encoding='utf-8').splitlines() if path.exists() else []:
        if not line.strip() or line.startswith('#'): continue
        c = [x.strip() for x in line.split(' | ')]
        if len(c) < 4 or c[0] in out: raise SystemExit(f'files: {line}')
        at = next((x for x in c[4:] if x[0] != '@'), ''); of = next((x[1:].split(',') for x in c[4:] if x[0] == '@'), [])
        out[c[0]] = {'p': c[1] + (f' | {at}' if at else ''), 'cz': c[2], 'ce': c[3], 'of': of}
    return out


def picture(p):
    name, _, at = p.partition(' | '); name = name.strip().replace('_', ' '); return name[0].upper() + name[1:], at.strip()


def path_of(name):
    n = name.replace(' ', '_'); m = hashlib.md5(n.encode()).hexdigest(); return f'{m[0]}/{m[:2]}/{n}'


def thumb(name, width):
    n = name.replace(' ', '_'); q = lambda s: urllib.parse.quote(s, safe="/(),!*'"); pre = 'lossy-page1-' if re.search(r'\.tiff?$', n, re.I) else ''
    end = '.jpg' if re.search(r'\.tiff?$', n, re.I) else '.png' if n.lower().endswith('.svg') else ''
    return f'https://thumb.wikimedia.org/wikipedia/commons/thumb/{q(path_of(name))}/{pre}{width}px-{q(n)}{end}'


def words(s):
    s = re.sub(r'<style[\s\S]*?</style>', '', s or ''); s = html.unescape(re.sub(r'<[^>]+>', ' ', s)); return re.sub(r'\s+', ' ', s).strip(' .')


def author(meta):
    """The name as it should stand under a picture: without the machinery of the site around it."""
    a = words(meta.get('Artist', {}).get('value', '')) or words(meta.get('Credit', {}).get('value', ''))
    a = re.sub(r'<?\S+@\S+\.\w+>?|[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]', '', a); a = re.sub(r'\(\s+', '(', a); a = re.sub(r'\s+\)', ')', a); a = re.sub(r'\s+([,;.])', r'\1', a)
    a = re.sub(r'(?i)^(?:the original uploader was (.+?) at .*|this file was donated .*? project by the (.+?)\..*|.*? this work is from the (.+?) archive .*)$', lambda m: m[1] or m[2] or m[3], a)
    a = re.sub(r'(?i)[.;]?\s*(?:when using this|feel free to|you are free to|this image is|to see his|if you (?:use|would)|/ courtesy of|: „).*$', '', a)
    a = re.sub(r'^.*?\.(?:jpe?g|png|tiff?)\s*(?::|by\b)\s*', '', a, flags=re.I); a = re.sub(r'(?i)\b(?:en:)?(?:user|utilisateur|creator)\s*:\s*', '', a)
    a = re.sub(r'(?i)^(?:this )?(?:(?:photo(?:graph)?|image)(?: or media)?(?: was)?(?: taken)?(?: or created)?|photo credit|credit|photographer|photographed|uploaded)?\s*(?:by\b|:)\s*', '', a); a = re.sub(r'(?i)\s*content providers?\(?s?\)?:\s*', ', ', a)
    a = re.sub(r'(?i)\s*\((?:talk|diskussion|discussion|contribs|website|flickr|using album|&|[\w-]+ at \w+\.wikipedia)[^)]*\)', '', a); a = re.sub(r'(?i),? (?:uploaded (?:to|by)|derivative work|edit by|original:|no machine-readable|own work$|:? ?flickr$).*$', '', a)
    a = re.sub(r'\s*(?:https?://|www\.)\S+', '', a); a = re.sub(r'\s*\d\d:\d\d, \d.*$|\s*\d{4}-\d\d-\d\d \d\d:\d\d.*$', '', a); a = re.sub(r'^\((.*)\)$', r'\1', a.strip()).strip(' ,;:·')
    a = re.sub(r'\s*\([^()]*\b1[4-9]\d\d\s*[–-][^()]*\)|\s*\((?:often|died) [^()]*\)|\s*\[\d+\]', '', a)
    if re.match(r'(?i)(unknown|anonymous|not known|not credited|no machine-readable|the colophon)\b', a): return ''
    if len(a) > 84: a = re.sub(r'\s*\([^)]*$', '', a[:82].rsplit(' ', 1)[0]).strip(' ,;:·') + '…'
    return a


def about(names, work):
    """Size, author and licence of every picture, fifty at a time."""
    keep = work / 'about.json'; known = json.loads(keep.read_text()) if keep.exists() else {}
    todo = [n for n in names if n not in known]
    for i in range(0, len(todo), 50):
        part = todo[i:i + 50]; q = urllib.parse.urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'imageinfo', 'iiprop': 'size|mime|extmetadata', 'iiextmetadatafilter': 'Artist|Credit|LicenseShortName|DateTimeOriginal|Restrictions', 'titles': '|'.join(f'File:{n}' for n in part)})
        j = ask(f'https://commons.wikimedia.org/w/api.php?{q}'); real = {r['from'][5:]: r['to'][5:] for k in ('normalized', 'redirects') for r in j['query'].get(k, [])}; back = {v: k for k, v in real.items()}
        for p in j['query']['pages']:
            n = p['title'][5:]; n = back.get(n, n); info = (p.get('imageinfo') or [None])[0]
            if not info: print('  not on Commons:', n); continue
            m = info.get('extmetadata', {}); big = 1600 / info['width'] if info['mime'] == 'image/svg+xml' else 1 # drawings have no size of their own
            known[n] = [round(info['width'] * big), round(info['height'] * big), author(m), words(m.get('LicenseShortName', {}).get('value', '')), info['mime']]
        keep.write_text(json.dumps(known, ensure_ascii=False)); print(f'  asked about {min(i + 50, len(todo))} of {len(todo)}', flush=True); time.sleep(6)
    return known


def small(name, to, work):
    """A small grey copy, for the index and for the moment before the picture is there."""
    from PIL import Image, ImageOps
    src = work / 't' / (hashlib.md5(name.encode()).hexdigest() + '.img')
    if not src.exists():
        b = ask(thumb(name, 330), raw=True) or ask(f'https://upload.wikimedia.org/wikipedia/commons/{urllib.parse.quote(path_of(name))}', raw=True); src.parent.mkdir(parents=True, exist_ok=True); src.write_bytes(b); time.sleep(1.2)
    im = Image.open(src); im = ImageOps.exif_transpose(im)
    if im.mode in ('RGBA', 'LA', 'P'): im = im.convert('RGBA'); white = Image.new('RGBA', im.size, 'white'); white.alpha_composite(im); im = white
    im = im.convert('L'); im.thumbnail((250, 250), Image.LANCZOS); im = ImageOps.autocontrast(im, cutoff=0.5); im.save(to, 'WEBP', quality=52, method=6)


def main():
    p = argparse.ArgumentParser(); p.add_argument('--work', default='/tmp/bobine-plates'); p.add_argument('--out', default=str(HERE.parent / 'data' / 'plates')); p.add_argument('--no-thumbs', action='store_true'); a = p.parse_args()
    work = Path(a.work); work.mkdir(parents=True, exist_ok=True); out = Path(a.out); (out / 't').mkdir(parents=True, exist_ok=True); E = entries(); F = photographs(); print(len(E), 'entries,', len(F), 'photographs')
    names = list(dict.fromkeys(picture(d['p'])[0] for d in [*E.values(), *F.values()])); know = about(names, work); bad = []
    for i, d in [*E.items(), *F.items()]:
        n, at = picture(d['p']); k = know.get(n)
        if not k: bad.append(f'{i}: no such picture, {n}')
        elif not FREE.match(k[3]): bad.append(f'{i}: not free ({k[3]}), {n}')
        elif k[4] not in ('image/jpeg', 'image/png', 'image/tiff', 'image/gif', 'image/svg+xml', 'image/webp'): bad.append(f'{i}: {k[4]}, {n}')
        elif k[0] < 330: bad.append(f'{i}: only {k[0]} px, {n}')
    if bad: sys.exit('\n'.join(bad))
    card = lambda d: (lambda n, at: [path_of(n), *know[n][:4], at])(*picture(d['p'])); dump = lambda f, o: (out / f).write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    dump('ideas.json', [[i, d['f'], d['en'], d['zh'], d['s'].split(','), *card(d)] for i, d in E.items()]); dump('zh.json', {i: [d['tz'], d['z'], d['z>'], d['z=']] for i, d in E.items()}); dump('en.json', {i: [d['te'], d['e'], d['e>'], d['e=']] for i, d in E.items()}); dump('files.json', [[i, d['cz'], d['ce'], *card(d), *([d['of']] if d['of'] else [])] for i, d in F.items()])
    if not a.no_thumbs:
        for n, (i, d) in enumerate(E.items()):
            to = out / 't' / f'{i}.webp'; mark = work / 'made.json'; made = json.loads(mark.read_text()) if mark.exists() else {}; name = picture(d['p'])[0]
            if to.exists() and made.get(i) == name: continue
            small(name, to, work); made[i] = name; mark.write_text(json.dumps(made, ensure_ascii=False))
            if n % 40 == 39: print(f'  {n + 1} small copies', flush=True)
        for f in (out / 't').glob('*.webp'):
            if f.stem not in E: f.unlink()
    print('written:', ', '.join(f'{f.name} {f.stat().st_size // 1024} KB' for f in sorted(out.glob('*.json'))), f"and {sum(f.stat().st_size for f in (out / 't').glob('*.webp')) // 1024} KB of small copies")


if __name__ == '__main__': main()
