"""End-to-end check in a real browser, with every music service faked.

    pip install playwright && playwright install chromium
    python3 tests/e2e.py            # serves the folder itself, no build step

CHROME=/path/to/chrome uses an installed browser instead.
"""
import asyncio, http.server, io, json, math, os, re, struct, sys, threading, zlib
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
PASS, FAIL = [], []


def check(name, ok, extra=''):
    (PASS if ok else FAIL).append(name)
    print(('  ok   ' if ok else '  FAIL ') + name + (f'  [{extra}]' if extra and not ok else ''))


# ---- pretend music services --------------------------------------------------------------

def wav(secs, hz=330, rate=16000):
    n = int(secs * rate); b = io.BytesIO()
    b.write(b'RIFF' + struct.pack('<I', 36 + n * 4) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 2, rate, rate * 4, 4, 16) + b'data' + struct.pack('<I', n * 4))
    b.write(b''.join(struct.pack('<hh', int(9000 * math.sin(2 * math.pi * hz * i / rate)), int(3000 * math.sin(2 * math.pi * hz * i / rate))) for i in range(n)))
    return b.getvalue()


def png(w, h):
    row = b'\x00' + b'\x00\x00\x00\xff' * w; clear = b'\x00' + b'\x00\x00\x00\x00' * w
    data = zlib.compress(row * (h // 4) + clear * (h // 2) + row * (h - h // 4 - h // 2))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', data) + chunk(b'IEND', b'')


SONG, WAVEFORM = wav(5), png(180, 45)
user = {'id': 'u1', 'name': 'Tape Friends', 'handle': 'tape', 'follower_count': 900, 'track_count': 3, 'bio': 'We like tape.', 'is_verified': False}
track = lambda i, t: {'id': f't{i}', 'title': t, 'user': user, 'duration': 5, 'permalink': f'/tape/{i}', 'play_count': 100 - i, 'is_streamable': True, 'is_downloadable': True, 'genre': 'Ambient', 'artwork': None, 'release_date': '2024-01-02'}
TRACKS = [track(1, 'Hiss and Hum'), track(2, 'Leader Tape'), track(3, 'Splice')]
ITEM = {'identifier': 'show77', 'title': 'Band Live at Hall on 1977-05-08', 'creator': 'Tape Band', 'date': '1977-05-08T00:00:00Z', 'venue': 'Barton Hall', 'coverage': 'Ithaca, NY', 'format': ['Flac', 'VBR MP3'], 'mediatype': 'etree', 'collection': ['TapeBand', 'etree'], 'downloads': 5000}
RIP = {'identifier': 'rip', 'title': 'Hiss [[ Full Album ]]', 'creator': 'Radiohead', 'licenseurl': 'https://creativecommons.org/publicdomain/zero/1.0/', 'format': ['VBR MP3'], 'mediatype': 'audio', 'collection': ['opensource_audio']}
FILES = [f for i in (1, 2) for f in ({'name': f'd1t0{i}.flac', 'source': 'original', 'format': 'Flac', 'title': f'Song {i}', 'track': str(i), 'length': '5', 'size': '700000'}, {'name': f'd1t0{i}.mp3', 'source': 'derivative', 'original': f'd1t0{i}.flac', 'format': 'VBR MP3', 'length': '5', 'size': '90000'}, {'name': f'd1t0{i}.png', 'source': 'derivative', 'original': f'd1t0{i}.mp3', 'format': 'PNG'})]
INDEX = {'v': 1, 'built': '2026-12-22', 'sites': [{'u': 'https://band.example/', 'n': 'Site Band', 'k': 1}], 'albums': [{'s': 0, 'p': 'ep/', 'b': 'ep/', 't': 'Own Site EP', 'c': 'ep/c.png', 'n': 2}], 'tracks': [[0, 'One', 0, 5, '1.mp3'], [0, 'Two', 0, 5, '2.mp3']]}
META = {'metadata': {**ITEM, 'lineage': 'Schoeps mk4 > Nagra IV-S @ 7.5ips > DAT > FLAC', 'taper': 'A. Taper', 'description': 'A fine night.'}, 'files': FILES}


async def fake(route):
    r = route.request; u = urlparse(r.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    if u.path == '/data/index.json':
        await route.fulfill(status=200, headers={'content-type': 'application/json'}, body=json.dumps(INDEX)); return
    if u.hostname == '127.0.0.1' or u.scheme in ('data', 'blob'):
        await route.continue_(); return
    head = {'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-length'}
    js = lambda d: route.fulfill(status=200, headers={**head, 'content-type': 'application/json'}, body=json.dumps(d))
    if u.hostname == 'api.audius.co':
        if u.path.endswith('/stream'):
            rng = re.match(r'bytes=(\d+)-(\d*)', r.headers.get('range', '')); a = int(rng[1]) if rng else 0; z = int(rng[2]) if rng and rng[2] else len(SONG) - 1
            await route.fulfill(status=206 if rng else 200, headers={**head, 'content-type': 'audio/wav', 'accept-ranges': 'bytes', **({'content-range': f'bytes {a}-{z}/{len(SONG)}'} if rng else {})}, body=SONG[a:z + 1]); return
        if u.path == '/v1/search/full':
            hit = any(w in q.get('query', '').lower() for w in ('tape', 'hiss'))
            await js({'data': {'tracks': TRACKS if hit else [], 'users': [user] if hit else [], 'albums': [], 'playlists': []}}); return
        if u.path == '/v1/search/autocomplete': await js({'data': {'users': [user], 'tracks': TRACKS[:1]}}); return
        if u.path == '/v1/users/u1': await js({'data': user}); return
        if u.path == '/v1/users/u1/tracks': await js({'data': TRACKS}); return
        if u.path == '/v1/tracks/trending': await js({'data': TRACKS}); return
        m = re.match(r'/v1/tracks/(t\d)$', u.path)
        await js({'data': TRACKS[int(m[1][1]) - 1] if m else []}); return
    if u.hostname == 'itunes.apple.com':
        ep = lambda i, title, show, secs: {'trackId': i, 'trackName': title, 'collectionName': show, 'collectionId': i * 10, 'trackTimeMillis': secs * 1000, 'episodeUrl': f'https://pod.example/{i}.mp3', 'episodeFileExtension': 'mp3', 'genres': [{'name': 'Music', 'id': '1310'}]}
        await js({'results': [ep(1, 'Tape talk, episode 3', 'Reel People', 2400), ep(2, 'T\u0324a\u0324pe 周\u0324\u032e杰\u0324\u032e伦\u0324\u032e-晴\u0324\u032e天', '抖音热歌1000首', 260), ep(3, 'Tape 林俊杰-江南', '经典流行歌曲', 270)]}); return
    if u.hostname == 'en.wikipedia.org': await js({'query': {'pages': [{'title': 'Johann Sebastian Bach', 'thumbnail': {'source': 'https://upload.wikimedia.org/bach.png'}, 'extract': 'A composer of the late Baroque.', 'canonicalurl': 'https://en.wikipedia.org/wiki/Johann_Sebastian_Bach'}]}}); return
    if u.hostname == 'upload.wikimedia.org': await route.fulfill(status=200, headers={**head, 'content-type': 'image/png'}, body=png(60, 80)); return
    if u.hostname == 'archive.org':
        if u.path == '/advancedsearch.php':
            s = q.get('q', ''); await js({'response': {'numFound': 1, 'docs': [] if 'mediatype:collection' in s or 'georgeblood' in s else [ITEM, RIP] if 'tape' in s or 'hiss' in s else [ITEM]}}); return
        if u.path == '/metadata/show77': await js(META); return
        if u.path.startswith('/services/img') or u.path.endswith('.png'): await route.fulfill(status=200, headers={**head, 'content-type': 'image/png'}, body=WAVEFORM); return
        if u.path.startswith('/download/show77'): await route.fulfill(status=200, headers={**head, 'content-type': 'audio/wav'}, body=SONG); return
    await route.fulfill(status=404, headers=head, body='')


STATE = '(()=>{const e=bobine.player.engine,q=bobine.player.queue,x=bobine.player.current();return{s:e.state,t:e.currentTime,an:e.analysable,i:q.index,n:q.items.length,title:x&&x.title,v:e.variant&&e.variant.id,rate:e.rate,tape:!!(e.variant&&e.variant.tape)}})()'


async def until(page, js, ms=6000):
    # Polled from outside: the page's own security policy forbids eval, as it should.
    for _ in range(ms // 50):
        try:
            if await page.evaluate(js): return True
        except Exception: pass
        await page.wait_for_timeout(50)
    return False


async def run(base):
    async with async_playwright() as p:
        kw = {'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}
        b = await p.chromium.launch(headless=True, args=['--autoplay-policy=no-user-gesture-required'], **kw)
        problems = []

        async def fresh(sw='block', **o):
            c = await b.new_context(viewport=o.pop('viewport', {'width': 1360, 'height': 860}), locale='zh-CN', permissions=['clipboard-read', 'clipboard-write'], service_workers=sw, **o)
            await c.route('**/*', fake); pg = await c.new_page()
            pg.on('pageerror', lambda e: problems.append(str(e)[:300]))
            pg.on('console', lambda m: problems.append(m.text[:300]) if 'Content Security Policy' in m.text or 'missing text' in m.text else None)
            return c, pg

        ctx, page = await fresh()
        st = lambda: page.evaluate(STATE)
        await page.goto(base)
        print('start page')
        check('shelves load', await until(page, "document.querySelectorAll('.discover .tile').length > 0"))
        check('a waveform thumbnail becomes a tape-box label', await until(page, "!!document.querySelector('.box-art.wavy .box-label b')"))
        check('the machine is idle', (await st())['s'] == 'idle')

        print('search')
        await page.fill('#q', 'tape friends'); check('suggestions appear', await until(page, "document.querySelectorAll('#suggest li').length >= 3"))
        await page.press('#q', 'ArrowDown'); check('arrow keys move through them', await page.get_attribute('#q', 'aria-activedescendant') == 'sg-0')
        await page.press('#q', 'Escape'); await page.press('#q', 'Enter')
        check('results arrive', await until(page, "document.querySelectorAll('.results .row').length >= 3"))
        check('suggestions close', await page.is_hidden('#suggest'))
        check('the artist is the best match', await until(page, "document.querySelector('.best-name')?.textContent === 'Tape Friends'"))
        await until(page, "document.querySelectorAll('.results .tile.box').length > 0")
        check('a commercial album labelled public domain stays out', 'Full Album' not in await page.inner_text('.results'))

        print('playing')
        await page.click('.results .row >> nth=0 >> .row-hit')
        check('a click plays', await until(page, "bobine.player.engine.state === 'playing' && bobine.player.engine.currentTime > 0.3"))
        s = await st(); check('the whole list is queued', s['n'] == 3 and s['i'] == 0, s)
        lv = await page.evaluate('bobine.player.engine.level()'); check('both channels are metered separately', lv and lv['l']['rms'] - lv['r']['rms'] > 5, lv)
        t0 = await page.evaluate("new Promise(r => { let end; const f = () => { const e = bobine.player.engine; if (bobine.player.queue.index === 1 && e.state === 'playing' && e.currentTime > 0) r(performance.now() - end - e.currentTime * 1000); else { if (bobine.player.queue.index === 0) end = performance.now(); requestAnimationFrame(f); } }; f(); setTimeout(() => r(1e9), 12000); })")
        check('the next track follows without a gap', t0 < 180, f'{t0:.0f} ms')
        await page.keyboard.press('Shift+ArrowLeft'); await page.wait_for_timeout(300); check('keyboard: previous', (await st())['i'] == 0)
        await page.keyboard.press('l'); check('keyboard: like', await page.get_attribute('#now-like', 'aria-pressed') == 'true')
        await page.keyboard.press(' '); await page.wait_for_timeout(200); check('keyboard: pause', (await st())['s'] == 'paused')

        print('pages')
        await page.click('.best-name'); check('artist page lists tracks', await until(page, "document.querySelectorAll('.artist .row').length === 3"))
        await page.go_back(); check('back returns to the results', await until(page, "location.hash.startsWith('#q=') && document.querySelectorAll('.results .row').length >= 3"))
        await page.click('.type[data-t=albums]'); check('tabs narrow the results', await until(page, "location.hash.includes('t=albums') && !!document.querySelector('.grid .tile')"))
        await page.click('.grid .tile a'); check('album page shows the signal path', await until(page, "document.querySelectorAll('.step').length === 4 && !!document.querySelector('.step.reel')"))
        await page.click('.hero .btn'); check('album plays with its published waveform', await until(page, "bobine.player.current()?.title === 'Song 1' && bobine.player.engine.state === 'playing'"))
        await page.keyboard.press('3'); check('15 ips prefers the lossless file', await until(page, "bobine.player.engine.variant.id === 'flac'"))
        await page.keyboard.press('2')

        print('composers')
        await page.goto(base + '#q=巴赫'); check('a Chinese name finds the composer', await until(page, "document.querySelector('.best-name')?.textContent === '巴赫' && document.querySelectorAll('.best .links a').length >= 5"))
        check('with a portrait', await until(page, "document.querySelector('.best .face-art img')?.src.includes('upload.wikimedia.org')"))
        await page.click('.best-name'); check('works are listed', await until(page, "document.querySelectorAll('.works li').length >= 8"))
        check('B, A, C, H', await page.evaluate("document.querySelectorAll('.motif .note').length") == 4)
        await page.click('.works a'); check('a work opens a search for it', await until(page, "decodeURIComponent(location.hash) === '#q=Bach Goldberg Variations'"))
        await page.goto(base + '#/composers'); check('everybody has a box', await until(page, "document.querySelectorAll('.tile.composer .stave').length > 75"))
        await page.goto(base + '#q=tape&t=shows'); check('shows arrive', await until(page, "document.querySelectorAll('.rows .row').length >= 1 && document.querySelector('.crawl-say').textContent.startsWith('找到')", 9000))
        check('re-uploaded songs stay out of the podcasts', await page.evaluate("[...document.querySelectorAll('.rows .row')].map(r => r.textContent).join().includes('抖音') || document.querySelectorAll('.rows .row').length > 1") is False, await page.inner_text('.results'))

        print('playlists and sharing')
        await page.goto(base + '#/album/archive/show77'); await until(page, "document.querySelectorAll('.album .row, .page .row').length >= 2")
        await page.click('.row >> nth=0 >> [data-act=menu]'); await page.click('.menu-item.accent'); await page.fill('.menu-input', '测试带'); await page.press('.menu-input', 'Enter')
        await page.click('[data-tab=library]'); await page.click('.reel-item a'); check('playlist page', await until(page, "document.querySelector('.hero-name')?.textContent === '测试带'"))
        await page.click('.acts .btn-quiet >> nth=1'); await page.wait_for_timeout(300); link = await page.evaluate('navigator.clipboard.readText()'); check('share link copied', '#r=' in link, link)
        c2, p2 = await fresh(); await p2.goto(link); check('the link opens elsewhere, cued', await until(p2, "document.querySelector('.hero-name')?.textContent === '测试带' && bobine.player.current()?.title === 'Song 1'"))
        await p2.goto(base + '#r=zbroken'); check('a broken link says so', await until(p2, "!!document.querySelector('.empty')")); await c2.close()

        print('console')
        await page.click('#console-btn'); await page.evaluate("(()=>{const f=document.querySelector('.console-panel .fader');f.value=1.5;f.dispatchEvent(new Event('input'))})()"); check('tape speed', (await st())['rate'] == 1.5)
        await page.click('.console-panel .linkish'); check('reset', (await st())['rate'] == 1); await page.keyboard.press('Escape'); check('focus returns to the button', await page.evaluate("document.activeElement.id === 'console-btn'"))
        await page.evaluate('document.activeElement.blur()')
        await page.keyboard.press('n'); check('night light', await page.evaluate("document.documentElement.dataset.lamp === 'night'"))
        await page.keyboard.press('v'); check('meter changes', await page.evaluate("document.querySelector('#deck').dataset.meter === 'phase'"))

        print('own files')
        await page.click('#open-btn'); await page.set_input_files('#open input[type=file]', [{'name': 'mine.wav', 'mimeType': 'audio/wav', 'buffer': SONG}, {'name': 'list.m3u', 'mimeType': 'audio/x-mpegurl', 'buffer': '#EXTM3U\n#EXTINF:5,A - B\nhttps://api.audius.co/v1/tracks/t1/stream?x=.mp3'.encode()}])
        check('a local file plays', await until(page, "bobine.player.current()?.src === 'local' && bobine.player.engine.state === 'playing'")); check('the sheet closes', not await page.evaluate("document.querySelector('#open').open"))
        await page.click('#settings-btn'); await page.click('#settings .sheet-foot .btn'); check('settings close with their button', not await page.evaluate("document.querySelector('#settings').open"))

        print('coming back')
        await page.click('#lang-btn'); check('English', await until(page, "document.querySelector('[data-tab=discover]').textContent === 'Discover'"))
        await page.goto(base + '#/library'); await page.reload(); check('language, light and playlists survive a reload', await until(page, "document.documentElement.lang === 'en' && document.documentElement.dataset.lamp === 'night' && !!document.querySelector('.reel-item')"))

        print('phone')
        c3, p3 = await fresh(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); await p3.goto(base + '#q=tape'); await until(p3, "document.querySelectorAll('.results .row').length >= 3")
        check('nothing wider than the screen', await p3.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        await p3.tap('.results .row .row-hit'); check('the small bar appears', await until(p3, "!document.querySelector('#mini').hidden")); await c3.close()

        print('offline')
        c4, p4 = await fresh(sw='allow'); await p4.goto(base)
        check('one visit is enough to keep the app', await until(p4, "caches.keys().then(async (k) => { const name = k.find((x) => x.startsWith('bobine')); if (!name) return false; const c = await caches.open(name); const n = (await c.keys()).map((r) => r.url); return !!navigator.serviceWorker.controller && n.length > 50 && ['app/core/session.js', 'app/ui/library.js', 'css/deck.css', 'data/known.json'].every((f) => n.some((u) => u.endsWith(f))); })", 12000))
        await c4.set_offline(True); await p4.reload(); check('it opens without a connection', await until(p4, "!!bobine.router.current() && !!document.querySelector('.d-reel')")); await c4.close()

        check('no page errors, policy violations or missing words', not problems, problems[:4])
        await b.close()


def main():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Quiet); threading.Thread(target=srv.serve_forever, daemon=True).start()
    asyncio.run(run(f'http://127.0.0.1:{srv.server_port}/'))
    print(f'\n{len(PASS)} passed, {len(FAIL)} failed'); sys.exit(1 if FAIL else 0)


if __name__ == '__main__':
    main()
