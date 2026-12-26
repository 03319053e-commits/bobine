"""End-to-end check in a real browser, with every music service faked.

    pip install playwright && playwright install chromium
    python3 tests/e2e.py            # serves the folder itself, no build step

CHROME=/path/to/chrome uses an installed browser instead.
"""
import time
import asyncio, base64, datetime, http.server, io, json, math, os, re, struct, sys, threading, zlib, zoneinfo
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote, unquote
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
HUSH = bytearray(wav(40, rate=8000)); HUSH[44:] = bytes(len(HUSH) - 44); HUSH = bytes(HUSH) # forty seconds of nothing
user = {'id': 'u1', 'name': 'Tape Friends', 'handle': 'tape', 'follower_count': 900, 'track_count': 3, 'bio': 'We like tape.', 'is_verified': False}
track = lambda i, t: {'id': f't{i}', 'title': t, 'user': user, 'duration': 5, 'permalink': f'/tape/{i}', 'play_count': 100 - i, 'is_streamable': True, 'is_downloadable': True, 'genre': 'Ambient', 'artwork': None, 'release_date': '2024-01-02'}
TRACKS = [track(1, 'Hiss and Hum'), track(2, 'Leader Tape'), track(3, 'Splice')]
ITEM = {'identifier': 'show77', 'title': 'Band Live at Hall on 1977-05-08', 'creator': 'Tape Band', 'date': '1977-05-08T00:00:00Z', 'venue': 'Barton Hall', 'coverage': 'Ithaca, NY', 'format': ['Flac', 'VBR MP3'], 'mediatype': 'etree', 'collection': ['TapeBand', 'etree'], 'downloads': 5000}
RIP = {'identifier': 'rip', 'title': 'Hiss [[ Full Album ]]', 'creator': 'Radiohead', 'licenseurl': 'https://creativecommons.org/publicdomain/zero/1.0/', 'format': ['VBR MP3'], 'mediatype': 'audio', 'collection': ['opensource_audio']}
FILES = [f for i in (1, 2) for f in ({'name': f'd1t0{i}.flac', 'source': 'original', 'format': 'Flac', 'title': f'Song {i}', 'track': str(i), 'length': '5', 'size': '700000'}, {'name': f'd1t0{i}.mp3', 'source': 'derivative', 'original': f'd1t0{i}.flac', 'format': 'VBR MP3', 'length': '5', 'size': '90000'}, {'name': f'd1t0{i}.png', 'source': 'derivative', 'original': f'd1t0{i}.mp3', 'format': 'PNG'})]
INDEX = {'v': 1, 'built': '2026-12-22', 'sites': [{'u': 'https://band.example/', 'n': 'Site Band', 'k': 1}], 'albums': [{'s': 0, 'p': 'ep/', 'b': 'ep/', 't': 'Own Site EP', 'c': 'ep/c.png', 'n': 2}], 'tracks': [[0, 'One', 0, 5, '1.mp3'], [0, 'Two', 0, 5, '2.mp3']]}
META = {'metadata': {**ITEM, 'lineage': 'Schoeps mk4 > Nagra IV-S @ 7.5ips > DAT > FLAC', 'taper': 'A. Taper', 'description': 'A fine night.'}, 'files': FILES, 'd1': 'ia1.us.archive.org', 'dir': '/1/items/show77'}

# Four stations in three towns, and a small shelf of old broadcasts.
AIR = 'https://air.example/'; LIVE = wav(40, rate=8000)
STATIONS = {'v': 1, 'made': '2026-12-23', 'total': 70000, 'zones': ['Europe/Helsinki', 'Asia/Tokyo', 'America/Sao_Paulo'], 'lands': ['FI', 'JP', 'BR'],
    'places': [['Helsinki', '赫尔辛基', 'FI', 60.17, 24.94, 0], ['Tokyo', '东京', 'JP', 35.69, 139.69, 1], ['Rio de Janeiro', '里约热内卢', 'BR', -22.91, -43.2, 2]],
    'st': {'id': base64.b64encode(b''.join(bytes([i] * 16) for i in range(1, 5))).decode(), 'name': ['Jazz Helsinki', 'Uutiset', 'Tokyo Jazz', 'Rádio Samba'], 'cc': [0, 0, 1, 2], 'place': [0, 0, 2, 4], 'zone': [-1] * 4, 'lang': ['fi', 'fi', 'ja', 'pt'],
           'style': [1 << 9, 1, 1 << 9, 1 << 16], 'plays': [90, 80, 70, 60], 'streams': ['0,1,128,1,air.example/jazz.mp3', '12,1,96,1,news.mp3', '0,1,128,1,tokyo.stream.laut.fm/tokyo', '0,1,128,0,air.example/samba.mp3']}}
PAST = {'v': 1, 'made': '2026-12-23', 'sets': [{'id': 'sraa', 'name': 'Shortwave Radio Audio Archive', 'lic': 'CC BY-NC', 'link': 'https://shortwavearchive.com'}, {'id': 'nbc', 'name': 'NBC', 'lic': 'Public domain', 'link': 'https://archive.org'}], 'kinds': ['world', 'event', 'music'], 'zones': ['Europe/Moscow', 'America/New_York'],
    'places': [['Moscow', '莫斯科', 'RU', 55.75, 37.6, 0], ['New York City', '纽约', 'US', 40.7, -74, 1]],
    'rec': {'item': ['m77', 'm78', 'b89'], 'file': ['a.mp3', 'b.mp3', 'c.mp3'], 'title': ['Radio Moscow', 'Radio Moscow Mailbag', 'Fall of the Berlin Wall'], 'date': ['1977-12-23', '1978', '1989'], 'secs': [5, 5, 5], 'set': [0, 0, 0], 'kind': [0, 0, 1], 'lang': ['en', 'en', ''], 'place': [0, 0, -1]},
    'clocks': [{'id': 'dday', 'set': 1, 'date': '1944-06-06', 'place': 1, 'item': 'day44', 'parts': [[h * 60, 3600, f'Programme {h}', f'{h}.mp3'] for h in range(24)]}],
    'stations': [{'id': 'wuvtfm', 'name': 'WUVT-FM', 'place': 1, 'langs': 'en', 'keep': 'hours', 'n': 900, 'from': '2015-01-01', 'to': '2025-12-31'}]}


SIDE = lambda i, title: {'identifier': i, 'title': title, 'creator': ['Ada Jones'], 'year': 1912, 'date': '1912-01-01T00:00:00Z', 'publisher': 'Edison', 'collection': ['georgeblood', '78rpm'], 'downloads': 5}
NOW = int(time.time())
CANDLES = lambda n, step, at: [(t := (NOW // step - (n - 1 - i)) * step, at(i - 1), max(at(i), at(i - 1)) * 1.001, min(at(i), at(i - 1)) * .999, at(i), 100 + 40 * (i % 7)) for i in range(n)]
WAVE = lambda a, k: lambda i: a * (1 + k * math.sin(i / 9) + k * i / 300)
STORIES = {'rss.nytimes.com': [('Federal Reserve cuts interest rates a quarter point as inflation cools', 'nyt1', 40), ('Museum shows posters', 'nyt2', 50)], 'feeds.content.dowjones.io': [('Fed cuts interest rates by a quarter point as inflation cools', 'wsj1', 30), ('Oil falls after OPEC raises output', 'wsj2', 90), ('Euro climbs against the dollar as rates diverge', 'wsj3', 100)], 'rss.dw.com': [('欧洲央行维持利率不变，欧元兑美元走高', 'dw1', 20)], 'cn.nytimes.com': [('美联储降息25个基点，通胀继续降温', 'cn1', 25)]}
FEED = lambda host: '<?xml version="1.0"?><rss><channel>' + ''.join(f'<item><title>{a}</title><link>https://{host}/{b}</link><pubDate>{time.strftime("%a, %d %b %Y %H:%M:%S GMT", time.gmtime(NOW - m * 60))}</pubDate><description>{a}</description></item>' for a, b, m in STORIES[host]) + '</channel></rss>'

# The picture paper: stories of today with and without a photograph, the chronicle in two languages, and one drawer of pictures.
TODAY = datetime.datetime.now(zoneinfo.ZoneInfo('Europe/Helsinki')).date(); GMT = lambda m: time.strftime('%a, %d %b %Y %H:%M:%S GMT', time.gmtime(NOW - m * 60))
SHOT = lambda title, link, mins, pic='', by='', text='', kind='': f'<item><title>{title}</title><link>{link}</link><pubDate>{GMT(mins)}</pubDate><category>{kind}</category><description>{text}</description>' + (f'<media:content height="1000" medium="image" url="https://{pic}" width="1500"/><media:credit>{by}</media:credit>' if pic else '') + '</item>'
PAPERS = {'/services/xml/rss/nyt/HomePage.xml': [('What I think of storms', 'https://www.nytimes.com/2026/opinion/storms.html', 5, 'static01.nyt.com/o.jpg', 'O. Pinion'), ('Storm Cuts Off Islands in the North Sea, Killing 12', 'https://www.nytimes.com/2026/world/storm.html', 30, 'static01.nyt.com/storm.jpg', 'A. Person/The New York Times', 'Ships were waiting for three days.'),
              ('Earthquake Shakes the Coast of Chile', 'https://www.nytimes.com/2026/world/quake.html', 50), ('A Vaccine Against Malaria Reaches Ten Countries', 'https://www.nytimes.com/2026/health/malaria.html', 70, 'static01.nyt.com/malaria.jpg', 'B. Person')],
          '/xml/rss-en-top': [('North Sea storm: 12 dead, islands cut off', 'https://www.dw.com/en/storm/a-1', 40)],
          '/xml/rss-chi-top': [('北海风暴切断多座岛屿，十二人遇难', 'https://www.dw.com/zh/storm/a-1', 30, 'static.dw.com/storm.jpg', '某某/dpa', '船只等了三天才进港。'), ('智利沿海发生七级地震', 'https://www.dw.com/zh/quake/a-2', 50), ('客座评论：风暴之后', 'https://www.dw.com/zh/opinion/a-3', 10, 'static.dw.com/o.jpg', '某某')]}
LINE = lambda l, m, d: f'<h2>{m}月{d}日</h2><ul><li><a href="/wiki/{quote("例子洪灾")}">例子洪灾</a>造成六十四人死亡，多座城市停电，政府宣布进入紧急状态。</li></ul>'


# A shelf of funds as Nordea's service would describe it. Names and figures are made up.
PRICED = next(d for d in (TODAY - datetime.timedelta(i) for i in range(1, 9)) if d.weekday() < 5); EQ = lambda *a: ['All', 'Equity Funds', *(f'Equity Funds:{x}' for x in a)]; ISO = lambda i: f'FI{i:010}'
def FUND(i, name, cats, d1, cost, risk, day=PRICED, **k):
    return {'ISIN': ISO(i), 'Global_FullFundName': name, 'Nordea_Dynamic_Category': cats, 'PerformanceDate': f'{day}T00:00:00', 'LatestNAV': 20.5, 'Performance1d': d1, 'Performance1w': d1 * 2, 'Performance1m': d1 * 3, 'PerformanceYTD': d1 * 9, 'Performance1Year': d1 * 10, 'Areturn3y': .05, 'Areturn5y': .06 + i / 1e4, 'Areturn10y': None if i == 41 else .07,
            **{f'Performance{y}': ((y * i) % 9 - 3) / 30 for y in range(2012, TODAY.year)}, 'Initial_subscription_minimum_value_core': '10', 'Global_SavingsAgreementAmount': 10, 'emtv4_07100_Financial_Instrument_Gross_Ongoing_Costs': cost, 'emtv4_04010_Risk_Tolerance_PRIIPS_Methodology': risk, 'PortfolioManager': 'A. Person', 'CompanyName': 'Example Funds Ltd', **k}
FUNDS = [FUND(11, 'Nordea Example World Index Fund A Acc EUR', EQ('Global') + ['Index and Enhanced Funds:Passive Funds'], .012, .002, 4), FUND(12, 'Nordea Example World Index Fund A Dist EUR', ['Distributing shares'], .012, .002, 4), FUND(21, 'Nordea Example Finland Fund A Acc EUR', EQ('Finland'), .02, .012, 5), FUND(31, 'Nordea Example Asia Fund A Acc EUR', EQ('Asia'), -.005, .015, 5), FUND(41, 'Nordea Example Nordic Small Fund A Acc EUR', EQ('Nordic'), .015, .016, 5), FUND(42, 'Nordea Example Europe Fund A Acc EUR', EQ('Europe'), .008, .013, 4),
         FUND(51, 'Nordea Example Euro Bond Fund A Acc EUR', ['All', 'Bond Funds'], .0002, .006, 2), FUND(61, 'Nordea Example High Yield Bond Fund HB', ['All', 'Bond Funds', 'Bond Funds:High Yield'], -.0001, .011, 3), FUND(71, 'Nordea Example Mix 50 A Acc EUR', ['All', 'Balanced Funds'], .004, .013, 3), FUND(81, 'Example Forest III A', ['All', 'Alternative Funds'], .2, .02, 6, day=PRICED - datetime.timedelta(30))]
def SHEET(a):
    f = next((x for x in FUNDS if x['ISIN'] == a['isin']), None); years = int(next(x['value'] for x in a['fields'] if x['attribute'] == 'EvaluationPeriod').split()[0])
    if not f: return {'Fund': {'fetched': False}, 'Benchmark': {}}
    i = int(f['ISIN'][2:]); age = min(years, 12); n = 240 if years == 1 else 400; days = [PRICED - datetime.timedelta(round(age * 365.25 * (1 - k / (n - 1)))) for k in range(n)]; at = lambda d, r: math.exp(r * (d - PRICED).days / 365.25 + .04 * math.sin((d - PRICED).days / 90 + i)); line = lambda r: [{'date': f'{d}T00:00:00', 'value': 100 * at(d, r) / at(days[0], r)} for d in days]
    return {'Fund': {**f, 'fetched': True, 'LatestNAV': [{'Value': 20.5}], 'LaunchDate': f'{PRICED.year - 12}-03-01T00:00:00', 'IndexSeries': line(.06), 'BenchmarkName': 'Example World NTR', 'AUM': 120.5, 'Basecurrency': 'EUR', 'Global_AumDate': f'{PRICED}T00:00:00', 'Performance1y': .1, 'StdDev3y': .12, 'YearlyReturns': [{'Year': y, 'Value': .05} for y in range(PRICED.year - 11, PRICED.year)], 'PeriodicReturns': [{'Date': f'{PRICED.year - 1}-{m:02}-28T00:00:00', 'Value': .01 * (m - 5)} for m in (3, 6, 9, 12)], 'Securities': [{'Name': f'Paper {k}', 'CountryISOFC': ['FI', 'SE', 'US'][k % 3], 'CurrencyISOFC': ['EUR', 'SEK', 'USD'][k % 3], 'IndustryCodeGICS_SectorName': ['Energy', 'Financials'][k % 2], 'Value': 9 - k / 3} for k in range(14)], 'PortfolioDate': f'{PRICED}T00:00:00', 'AllocationBySecurityTypeFC_Name': [{'Key': 'Equity', 'Value': 98}, {'Key': 'Cash', 'Value': 2}], 'PriipsKIDs': [{'Value': 'https://papers.example/kid.pdf'}]},
            'Benchmark': {'fetched': True, 'IndexSeries': line(.07), 'Performance1y': .11, 'PerformanceYTD': .1, 'YearlyReturns': [{'Year': y, 'Value': .06} for y in range(PRICED.year - 11, PRICED.year)]}}
FUND_ASKED = []; FUND_DOWN = []


async def fake(route):
    r = route.request; u = urlparse(r.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    if u.path == '/data/index.json':
        await route.fulfill(status=200, headers={'content-type': 'application/json'}, body=json.dumps(INDEX)); return
    if u.path == '/data/radio.json': await route.fulfill(status=200, headers={'content-type': 'application/json'}, body=json.dumps(STATIONS)); return
    if u.path == '/data/airwaves.json': await route.fulfill(status=200, headers={'content-type': 'application/json'}, body=json.dumps(PAST)); return
    if u.hostname == '127.0.0.1' or u.scheme in ('data', 'blob'):
        await route.continue_(); return
    head = {'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-length'}
    js = lambda d: route.fulfill(status=200, headers={**head, 'content-type': 'application/json'}, body=json.dumps(d))
    if u.hostname in ('air.example', 'tokyo.stream.laut.fm'): await route.fulfill(status=200, headers={**({} if 'samba' in u.path else head), 'content-type': 'audio/wav'}, body=HUSH if 'hush' in u.path else LIVE); return
    if u.hostname == 'api.laut.fm': await js({'title': 'So What', 'artist': {'name': 'Tape Trio'}, 'started_at': '2026-12-23T00:00:00Z', 'ends_at': '2099-01-01T00:00:00Z'}); return
    if 'radio-browser' in (u.hostname or ''): await js([{'stationuuid': 'x', 'homepage': 'https://station.example/', 'favicon': '', 'votes': 3}] if 'byuuid' in u.path else []); return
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
    if u.path in PAPERS: await route.fulfill(status=200, headers={**head, 'content-type': 'application/rss+xml; charset=utf-8'}, body=('<rss><channel>' + ''.join(SHOT(*x) for x in PAPERS[u.path]) + '</channel></rss>').encode()); return
    if u.hostname in STORIES: await route.fulfill(status=200, headers={**head, 'content-type': 'application/rss+xml; charset=utf-8'}, body=FEED(u.hostname).encode()); return
    if u.hostname == 'tile.loc.gov': await route.fulfill(status=200, headers={**head, 'content-type': 'image/png'}, body=png(120, 80)); return
    if u.hostname == 'en.wikipedia.org' and 'Portal:' in q.get('titles', ''): await js({'query': {'pages': [{'title': t, 'revisions': [{'slots': {'main': {'content': "{{Current events|content=\n'''Business and economy'''\n*The [[European Central Bank]] keeps its interest rates unchanged after a week of talks with governments. [https://www.reuters.com/x (Reuters)]\n<!-- All news items above this line -->|}}"}}}]} for t in q['titles'].split('|')]}}); return
    if u.hostname == 'zh.wikipedia.org' and q.get('action') == 'parse': m = re.match(r'(\d+)年(\d+)月$', q.get('page', '')); await js({'parse': {'text': LINE('zh', int(m[2]), TODAY.day if (int(m[1]), int(m[2])) == (TODAY.year, TODAY.month) else 11) if m else ''}}); return
    if u.hostname == 'zh.wikipedia.org': await js({'query': {'pages': [{'title': t, 'extract': '第一段。\n第二段。', 'canonicalurl': 'https://zh.wikipedia.org/wiki/x', 'varianttitles': {'zh-cn': t}, **({'original': {'source': 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Example_flood.jpg', 'width': 2400, 'height': 1600}} if '洪灾' in t else {})} for t in q.get('titles', 'x').split('|')]}}); return
    if u.hostname == 'commons.wikimedia.org': await js({'query': {'pages': [{'title': t, 'imageinfo': [{'extmetadata': {'Artist': {'value': '<a href="//x">J. Doe</a>'}, 'LicenseShortName': {'value': 'CC BY-SA 4.0'}, 'DateTimeOriginal': {'value': '2019-05-04'}}}]} for t in q.get('titles', '').split('|')]}}); return
    if u.hostname in ('thumb.wikimedia.org', 'static.dw.com', 'static01.nyt.com'): await route.fulfill(status=200, headers={**head, 'content-type': 'image/png'}, body=png(96, 64)); return
    if u.hostname == 'en.wikipedia.org': await js({'query': {'pages': [{'title': 'Johann Sebastian Bach', 'thumbnail': {'source': 'https://upload.wikimedia.org/bach.png'}, 'extract': 'A composer of the late Baroque.', 'canonicalurl': 'https://en.wikipedia.org/wiki/Johann_Sebastian_Bach'}]}}); return
    if u.hostname == 'upload.wikimedia.org': await route.fulfill(status=200, headers={**head, 'content-type': 'image/png'}, body=png(60, 80)); return
    if u.hostname == 'api.kraken.com':
        if u.path.endswith('Ticker'): await js({'error': [], 'result': {'ZEURZUSD': {'a': ['1.1002'], 'b': ['1.1000'], 'o': '1.0900'}, 'ZGBPZUSD': {'a': ['1.3002'], 'b': ['1.3000'], 'o': '1.3100'}}}); return
        step = int(q['interval']) * 60; await js({'error': [], 'result': {'ZEURZUSD': [[c[0], *map(str, c[1:5]), '1', str(c[5]), 1] for c in CANDLES(720, step, WAVE(1.08, .004))], 'last': NOW}}); return
    if u.hostname == 'api.hyperliquid.xyz':
        if r.method == 'OPTIONS': await route.fulfill(status=204, headers={**head, 'access-control-allow-headers': 'content-type'}); return
        a = r.post_data_json
        if a['type'] == 'candleSnapshot':
            step = {'1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '8h': 28800, '12h': 43200, '1d': 86400, '3d': 259200, '1w': 604800}[a['req']['interval']]; await js([{'t': c[0] * 1000, 'T': (c[0] + step) * 1000 - 1, **dict(zip('ohlc', map(str, c[1:5]))), 'v': str(c[5]), 'n': 5} for c in CANDLES(240, step, WAVE(7200, .01))]); return
        names = {'xyz': {'xyz:SP500': ('7300', '7200'), 'xyz:JPY': ('150', '151')}, 'para': {'para:10Y': ('4.5', '4.4')}}[a['dex']]; await js([{'universe': [{'name': k} for k in names]}, [{'midPx': v[0], 'markPx': v[0], 'prevDayPx': v[1]} for v in names.values()]]); return
    if u.hostname == 'fundsnow.os.fundconnect.com':
        if r.method == 'OPTIONS': await route.fulfill(status=204, headers={**head, 'access-control-allow-headers': 'content-type'}); return
        if FUND_DOWN: await route.fulfill(status=503, headers=head, body=''); return
        a = r.post_data_json; FUND_ASKED.append(a.get('isin') or 'list'); await js({'Entities': FUNDS, 'EntitiesToDisplay': FUNDS} if u.path.endswith('/NordeaFundList/fetch') else SHEET(a)); return
    if u.hostname == 'api.coinbase.com': await js({'data': {'currency': 'USD', 'rates': {'CNY': '7.0', 'EUR': '0.9', 'SEK': '10'}}}); return
    if u.hostname == 'api.frankfurter.dev': await js({'base': 'USD', 'rates': {f'2026-12-{d:02}': {'CNY': 6.9, 'EUR': 0.9, 'SEK': 10.1} for d in range(10, 23)}}); return
    if u.hostname == 'www.tradingview-widget.com': await route.fulfill(status=200, content_type='text/html', body='<p>TradingView'); return
    if u.hostname == 'ia1.us.archive.org' and 'd1t01' in u.path: await route.fulfill(status=200, headers={**head, 'content-type': 'audio/wav'}, body=SONG); return # the second song has moved to another machine
    if u.hostname == 'archive.org':
        if u.path.startswith(('/download/m7', '/download/day44', '/download/WUVT')): await route.fulfill(status=200, headers={**head, 'content-type': 'audio/wav'}, body=SONG); return
        if u.path.startswith('/metadata/WUVT'): await js({'metadata': {'identifier': 'w', 'title': 'WUVT'}, 'files': [{'name': 'x.mp3', 'source': 'original', 'format': 'VBR MP3', 'length': '5'}]}); return
        if u.path == '/advancedsearch.php' and ('publisher:(' in q.get('q', '') or 'AND year:19' in q.get('q', '')): await js({'response': {'numFound': 2, 'docs': [SIDE('78_one', 'FIRST SIDE'), SIDE('78_two', 'Second side')]}}); return
        if u.path == '/advancedsearch.php' and 'collection:wuvtfm' in q.get('q', ''):
            d = re.findall(r'WUVTFM_(\d{8})', q['q'])[1]; await js({'response': {'numFound': 24, 'docs': [{'identifier': f'WUVTFM_{d}{h:02}' if d < '2017' else f'WUVTFM_{d}_{h:02}00Z'} for h in range(24)]}}); return
        if u.path == '/advancedsearch.php':
            s = q.get('q', ''); await js({'response': {'numFound': 1, 'docs': [] if 'mediatype:collection' in s or 'georgeblood' in s else [ITEM, RIP] if 'tape' in s or 'hiss' in s else [ITEM]}}); return
        if u.path == '/metadata/show77': await js(META); return
        if u.path.startswith('/metadata/') and u.path != '/metadata/show77': i = u.path[10:]; await js({'metadata': {'identifier': i, 'title': i}, 'files': [{'name': 'side.mp3', 'source': 'original', 'format': 'VBR MP3', 'length': '5', 'title': 'A side'}]}); return
        if u.path.endswith('/side.mp3'): await route.fulfill(status=200, headers={**head, 'content-type': 'audio/wav'}, body=SONG); return
        if u.path.startswith('/services/img') or u.path.endswith('.png'): await route.fulfill(status=200, headers={**head, 'content-type': 'image/png'}, body=WAVEFORM); return
        if u.path.startswith('/download/show77'): await route.fulfill(status=200, headers={**head, 'content-type': 'audio/wav'}, body=SONG); return
    await route.fulfill(status=404, headers=head, body='')


# The page itself cannot scroll sideways, so whatever is too wide would simply be cut off: look at the boxes.
WIDE = '''[...document.querySelectorAll('#view *, .lib-top *')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || (r.right <= innerWidth + 1 && r.left >= -1) || e.closest('svg')) return false; for (let p = e.parentElement; p && p.id !== 'library'; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return false; return true; }).slice(0, 3).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`)'''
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
            c = await b.new_context(viewport=o.pop('viewport', {'width': 1360, 'height': 860}), locale=o.pop('locale', 'zh-CN'), timezone_id='Europe/Helsinki', permissions=['clipboard-read', 'clipboard-write'], service_workers=sw, **o)
            await c.route('**/*', fake); await c.route_web_socket('**/*', lambda ws: None); pg = await c.new_page() # real prices would come in through the sockets
            pg.on('pageerror', lambda e: problems.append(str(e)[:300]))
            pg.on('console', lambda m: problems.append(m.text[:300]) if 'Content Security Policy' in m.text or 'missing text' in m.text else None)
            return c, pg

        st = lambda: page.evaluate(STATE)
        print('the timeline')
        ctx0, page = await fresh(); await page.goto(base); year = "Number(document.querySelector('.year-big')?.textContent)"; rows = "document.querySelectorAll('.year-list .row').length"; tape = "document.querySelector('.multitrack').tracks"
        check('the page opens on the tape of a hundred and forty years', await until(page, f"document.querySelectorAll('.tape-name').length === 11 && !document.querySelector('.multitrack').classList.contains('waiting') && {year} > 1887"))
        check('search is out of the way', await page.evaluate("getComputedStyle(document.querySelector('.find')).display") == 'none')
        await page.goto(base + '#/records?y=1912'); check('a year has its records', await until(page, f"{year} === 1912 && {rows} === 8 && /家厂牌/.test(document.querySelector('.year-sum').textContent)"), await page.inner_text('.year'))
        check('and its labels, and what was pressed again', await until(page, "document.querySelectorAll('.firms dt').length >= 3 && document.querySelectorAll('.hits li').length >= 3 && document.querySelectorAll('.door').length === 2")); box = await page.locator('.multitrack').bounding_box(); last = int(await page.get_attribute('.tape-range', 'max')); at = lambda y: box['x'] + (y - 1888 + .5) / (last - 1888 + 1) * box['width']
        await until(page, f"!{tape}.busy"); await page.wait_for_timeout(120)
        await page.evaluate(f"(()=>{{const c=document.querySelector('.tape-sheet').getContext('2d'),f=c.clearRect;window.painted=0;c.clearRect=function(...a){{painted++;return f.apply(this,a)}}}})()"); y = box['y'] + 200
        await page.mouse.move(at(1912), y); await page.mouse.down(); seen = []
        for k in range(1913, 1924): await page.mouse.move(at(k), y); await page.wait_for_timeout(16); seen.append(await page.evaluate(year))
        check('the numbers follow the hand', seen == list(range(1913, 1924)), seen); check('and nothing is painted for it', await page.evaluate('painted') == 0); await page.mouse.up(); check('letting go stays there', await until(page, f"location.hash === '#/records?y=1923' && {rows} === 8"))
        await page.focus('.tape-range'); await page.keyboard.press('ArrowLeft'); check('an arrow key goes a year back', await until(page, f"{year} === 1922 && location.hash.includes('y=1922')"))
        await page.click('.tape-name:has-text("78 转")'); check('a track can be soloed', await until(page, "location.hash.includes('m=shellac') && [...document.querySelectorAll('.year-list .badge')].every((b) => b.textContent === '78 转')"))
        await page.click('.chip.size >> nth=1'); check('a size of label too', await until(page, "location.hash.includes('s=large') && [...document.querySelectorAll('.year-list .row')].length > 0 && [...document.querySelectorAll('.year-list .row')].every((r) => r.item.tl.s === 1)"), await page.evaluate("[...document.querySelectorAll('.year-list .row')].map((r) => r.item.tl.s)"))
        await page.click('.year-list .row-hit'); check('a record plays', await until(page, "bobine.player.engine.state === 'playing' && bobine.player.current().tl.y === 1922 && !!document.querySelector('.year-list .row.playing')"), await page.evaluate(STATE))
        await page.click('.size-row .btn-quiet'); await until(page, "!location.hash.includes('m=')"); await page.click('.year-tools .btn-quiet'); check('one from every year', await until(page, "bobine.player.queue.items.length > 80 && bobine.player.current().tl.y === 1922"), await page.evaluate("bobine.player.queue.items.length"))
        await page.evaluate("bobine.player.next()"); check('and the needle goes along', await until(page, f"bobine.player.current().tl.y === 1923 && {year} === 1923")); await page.evaluate("bobine.player.pause()")
        await page.goto(base + '#/records?y=1975&m=lp'); check('years in copyright say so', await until(page, f"{rows} === 0 && /版权期内/.test(document.querySelector('.year-list').textContent)")); await page.click('.year-list .linkish'); check('and lead to what can be heard', await until(page, f"{rows} === 8 && !location.hash.includes('m=lp')"))
        before = await page.inner_text('.tape-name:has-text("LP")'); await page.click('.pickbtn >> nth=0'); await until(page, "document.querySelectorAll('.pick-list .menu-item').length > 50"); await page.fill('.picker input', 'finland'); await page.press('.picker input', 'Enter'); check('one country at a time', await until(page, "/芬兰发行/.test(document.querySelector('.year-sum').textContent) && location.hash.includes('c=FI')") and await page.inner_text('.tape-name:has-text("LP")') != before)
        nextyear = time.localtime().tm_year - 100; await page.goto(base + f'#/records?y={nextyear}'); check('the next year to open is announced', await until(page, "/天，.*公有领域/.test(document.querySelector('.opens')?.textContent)"), await page.inner_text('.year-list'))
        await page.goto(base + '#/labels'); check('labels have lives', await until(page, "document.querySelectorAll('.firm').length === 60 && document.querySelectorAll('.firm .life i').length > 600")); await page.fill('.labels .air-q', 'edison rec'); await until(page, "document.querySelectorAll('.firm').length < 9 && document.querySelector('.firm b').textContent === 'Edison Records'"); await page.click('.firm')
        check('a label has a page with its records', await until(page, "document.querySelector('.hero-name')?.textContent === 'Edison Records' && document.querySelectorAll('.label-page .row').length === 2 && document.querySelector('.label-page .row-title').textContent === 'First Side'"), await page.inner_text('#view')); check('under an address that lasts', await page.evaluate("location.hash") == '#/label/d:112017', await page.evaluate('location.hash'))

        # A record nobody has played yet is only an entry in a list; kept or shared, it must still turn into sound.
        await page.goto(base + '#/records?y=1912'); await until(page, f"{year} === 1912 && {rows} === 8"); name = await page.inner_text('.year-list .row >> nth=2 >> .row-title')
        await page.click('.year-list .row >> nth=2 >> [data-act=like]'); await page.click('.year-list .row >> nth=2 >> [data-act=menu]'); await page.click('.menu-item.accent'); await page.fill('.menu-input', '1912'); await page.press('.menu-input', 'Enter')
        await page.click('[data-tab=library]'); await page.click('.reel-item a'); check('records of the timeline go on a playlist', await until(page, "document.querySelector('.hero-name')?.textContent === '1912' && document.querySelectorAll('.row').length === 1") and name in await page.text_content('.row'), name)
        await page.click('.acts .btn-quiet >> nth=1'); await page.wait_for_timeout(300); link = await page.evaluate('navigator.clipboard.readText()'); c7, p7 = await fresh(); await p7.goto(link); await until(p7, "!!document.querySelector('.hero-name')"); await p7.click('.row-hit')
        check('and play from a shared link', await until(p7, "bobine.player.engine.state === 'playing' && bobine.player.current()?.file === 'side.mp3'"), await p7.evaluate(STATE)); await c7.close()
        await page.reload(); await page.goto(base + '#/library/likes'); await until(page, "document.querySelectorAll('.row').length === 1"); await page.click('.row-hit'); check('a liked one plays after a reload', await until(page, "bobine.player.engine.state === 'playing' && bobine.player.current()?.tl?.y === 1912"), await page.evaluate(STATE)); await page.evaluate("bobine.player.pause()")

        print('markets'); C = "document.querySelector('.recorder .chart').chart"; keys = f"{C}.panes.map((p) => p.key).join()"; await page.click('[data-tab=markets]'); check('prices arrive', await until(page, "document.querySelector('.price').textContent === '1.1001' && /\\+0\\.93%/.test(document.querySelector('.rec-num').textContent) && document.querySelectorAll('.quote').length > 45"), await page.inner_text('.rec-top'))
        check('candles for the day, with volume and MACD under them', await until(page, f"{keys} === 'price,vol,macd' && {C}.panes[0].marks[0].k === 'candles' && {C}.panes[0].marks[0].x.length > 200 && {C}.panes[0].marks.filter((m) => m.k === 'line').length === 2"), await page.evaluate(keys))
        check('every pane says its numbers', await page.evaluate("[...document.querySelectorAll('.ch-head')].map((h) => h.textContent).join('|')") and await page.evaluate("/收.*开.*高.*低.*MA20.*MA60/.test(document.querySelector('.ch-head').textContent) && /MACDDIF[+−]?\\d.*DEA.*柱/.test([...document.querySelectorAll('.ch-head')].pop().textContent)"), await page.inner_text('.ch-heads'))
        await page.click('.sw:has-text("RSI")'); check('one more pane', await until(page, f"{keys} === 'price,vol,macd,rsi'")); await page.click('.sw:has-text("布林")'); check('Bollinger bands around the price', await until(page, f"{C}.panes[0].marks.some((m) => m.k === 'band')")); await page.click('.sw:has-text("RSI")'); await page.click('.sw:has-text("布林")')
        box = await page.locator('.recorder .chart').bounding_box(); await page.mouse.move(box['x'] + 200, box['y'] + 120); check('the hair-line reads all panes at one moment', await until(page, "!document.querySelector('.ch-hair').hidden && /\\d\\d:\\d\\d/.test(document.querySelector('.ch-x').textContent) && !document.querySelector('.ch-y:not(.ch-last)').hidden")); await page.mouse.move(5, 5)
        check('beside it what the papers say about it, in the reader’s language first', await until(page, "document.querySelector('.brief .heads a')?.textContent.includes('欧') && [...document.querySelectorAll('.brief .heads a')].some((a) => /Euro climbs/.test(a.textContent))", 9000), await page.inner_text('.brief')); check('and what prices say together', await until(page, "document.querySelectorAll('.brief .read').length >= 1 && document.querySelector('.reads .foot-note, .reads .read') !== null"))
        await page.click('.quote:has-text("标普 500")'); check('another one on the recorder', await until(page, "document.querySelector('.recorder .here-name').textContent === '标普 500' && document.querySelector('.price').textContent === '7,300.0' && location.hash === '#/markets?i=SPX&t=d'"))
        check('currencies nobody trades here come from the reference rate', await until(page, "document.querySelector('.quote:nth-child(3) .q-num b')?.textContent !== '–' && [...document.querySelectorAll('.quote')].find((q) => q.textContent.includes('USD/CNY')).querySelector('.q-num b').textContent === '7.0000'"))
        await page.click('.mode >> nth=1'); await page.goto(base + '#/markets/past?y=1929&m=10'); lines = f"{C}.panes[0].marks.filter((m) => m.k === 'line')"; check('three centuries of prices', await until(page, f"{lines}.length === 2 && {C}.view[0] === 1709 * 12 + 3 && document.querySelectorAll('.mini-chart').length > 45"), await page.evaluate(f"[{lines}.length, {C}.view[0] / 12]"))
        check('with volume and MACD', await page.evaluate(keys) == 'price,vol,macd', await page.evaluate(keys)); check('a year of crashes', await until(page, "/华尔街崩盘/.test(document.querySelector('.year-text').textContent) && document.querySelectorAll('.mv.down').length > 8 && /−85%/.test(document.querySelector('.figures').textContent)"), await page.inner_text('.year'))
        # One scale for all lines, and it stays put: wherever the needle goes, nothing in the picture may move.
        await until(page, f"!{C}.raf"); await page.wait_for_timeout(200); put = f"JSON.stringify([{C}.view, {C}.panes.map((p) => p.span), {lines}.map((l) => [l.off, l.goal]), {C}.m.base?.v])"; before = await page.evaluate(put); box = await page.locator('.recorder .chart').bounding_box(); y = box['y'] + 150; await page.mouse.move(box['x'] + 80, y); await page.mouse.down(); same = True
        for k in range(20): await page.mouse.move(box['x'] + 80 + k * 24, y); await page.wait_for_timeout(16); same = same and await page.evaluate(put) == before
        moved = await page.inner_text('.ch-needle b'); await page.mouse.up(); check('the lines keep their places while the needle moves', same and await page.evaluate(put) == before and '1929' not in moved, [before[:200], (await page.evaluate(put))[:200]])
        base_at = await page.evaluate(f"(() => {{ const c = {C}, i = c.m.base.x; return {lines}.map((l) => {{ let k = 0; while (l.x[k] < i) k++; return Math.exp(l.q[k] + l.off); }}); }})()"); check('and all are 100 in one and the same month', len(base_at) == 2 and all(abs(v - 100) < .5 for v in base_at), base_at)
        await page.goto(base + '#/markets/past?y=1929&m=10'); check('newspapers of that month beside the chart', await until(page, "document.querySelector('.brief-month h2').textContent === '1929 年 10 月' && /华尔街崩盘/.test(document.querySelector('.brief .occ')?.textContent) && /为什么/.test(document.querySelector('.brief .occ').textContent) && document.querySelectorAll('.brief .clip').length >= 3 && document.querySelectorAll('.brief .occ-src a').length >= 1", 9000), await page.inner_text('.brief'))
        await page.fill('.brief-find input', '金本位'); check('the archive can be searched there', await until(page, "document.querySelectorAll('.brief .hap').length > 5 && /金本位/.test(document.querySelector('.brief .haps').textContent)", 15000)); await page.click('.brief .hap-d >> nth=0'); check('and a find moves the needle', await until(page, "document.querySelector('.brief-month h2').textContent !== '1929 年 10 月'")); await page.fill('.brief-find input', '')
        await page.click('.pick-off >> nth=1'); check('a line can be taken off', await until(page, f"{lines}.length === 1 && location.hash.includes('i=US&')"), await page.evaluate('location.hash')); await page.click('.chip:has-text("国债")'); check('bonds go back to 1753', await until(page, f"{C}.view[0] === 1753 * 12 + 7"), await page.evaluate(f"{C}.view[0] / 12"))
        await page.goto(base + '#/markets/past?y=1929'); await until(page, "/1929/.test(document.querySelector('.doors')?.textContent)"); await page.click('.door:has-text("唱片")'); check('the same year waits in the other archive', await until(page, f"{year} === 1929 && !!document.querySelector('.multitrack')"))

        print('news'); await page.click('[data-tab=news]'); check('today: one story from two papers comes first', await until(page, "document.querySelectorAll('.story').length >= 1 && [...document.querySelectorAll('.story')].some((s) => /Fed/.test(s.textContent) && s.querySelectorAll('li').length >= 1)", 9000), await page.inner_text('.news-main')); check('nothing that is not about the world or its money', not await page.evaluate("/Museum/.test(document.querySelector('.news-main').textContent)"))
        check('and the last days, each with its source', await until(page, "[...document.querySelectorAll('.news-side .hap')].some((x) => /European Central Bank/.test(x.textContent) && x.querySelector('a').href === 'https://www.reuters.com/x')", 9000), await page.inner_text('.news-side')); await page.click('.news .chip:has-text("能源")'); check('one subject at a time', await until(page, "/OPEC/.test(document.querySelector('.news-main').textContent) && !/美联储/.test(document.querySelector('.news-main').textContent)"))
        await page.click('.mode >> nth=1'); await page.goto(base + '#/news/past?y=1933'); check('a year of newspapers', await until(page, "document.querySelector('.year-big')?.textContent === '1933' && document.querySelectorAll('.clips .clip').length >= 10 && /罗斯福/.test(document.querySelector('.occ')?.textContent) && document.querySelectorAll('.haps-m').length > 6", 9000), await page.inner_text('.news'))
        await page.click('.chip:text-is("3 月")'); check('one month of it', await until(page, "location.hash === '#/news/past?y=1933&m=3' && [...document.querySelectorAll('.clip-what .num')].every((x) => x.textContent.startsWith('3 月'))")); await page.click('.clip >> nth=0'); check('a clipping opens to be read', await until(page, "document.querySelector('.clip-sheet[open] img')?.src.startsWith('https://tile.loc.gov/') && /loc\\.gov/.test(document.querySelector('.clip-sheet footer a').href)")); await page.keyboard.press('Escape'); await until(page, "!document.querySelector('.clip-sheet')")
        await page.fill('.news-q', '石油危机'); await page.press('.news-q', 'Enter'); check('a search through three centuries', await until(page, "location.hash.includes('q=') && document.querySelectorAll('.news .hap').length > 3 && document.querySelector('.news-line').chart.panes.length === 2", 15000), await page.inner_text('.news')); await page.click('.found .btn-quiet'); check('and back', await until(page, "!location.hash.includes('q=') && document.querySelectorAll('.clips .clip').length > 0"))
        await page.click('.door:has-text("市场")'); check('the same year on the charts', await until(page, "location.hash.startsWith('#/markets/past?') && location.hash.includes('y=1933')"))

        print('funds'); names = "[...document.querySelectorAll('.fn-rows .c-name a')].map((x) => x.textContent)"; F = "document.querySelector('.page.fund .fd-chart').chart"
        FUND_DOWN.append(1); await page.goto(base + '#/markets'); await page.click('.mode:has-text("Nordea")'); check('when Nordea cannot be reached the page says so', await until(page, "location.hash === '#/markets/funds' && /读不到/.test(document.querySelector('.fn-brief').textContent)", 9000), await page.inner_text('.page.funds')); FUND_DOWN.clear(); await page.click('.fn-brief .msg button')
        check('the day in short', await until(page, "document.querySelector('.fn-lead')?.textContent === '股票基金普遍上涨，债券基金几乎没动' && /8 只基金按这一天定价：6 只上涨，2 只下跌。/.test(document.querySelector('.fn-words').textContent) && /芬兰最强，平均 \\+2.00%；亚洲最弱，平均 −0.50%/.test(document.querySelector('.fn-words').textContent) && /另有 1 只/.test(document.querySelector('.fn-words').textContent)", 9000), await page.inner_text('.fn-brief'))
        check('four dials with one scale, and their needles at the average', await until(page, "(() => { const d = [...document.querySelectorAll('.fn-dial')]; const deg = d.map((x) => Number(/-?[\\d.]+/.exec(x.querySelector('.needle').style.transform)?.[0])); return d.length === 4 && new Set(d.map((x) => x.querySelector('text').textContent)).size === 1 && deg[0] > 10 && Math.abs(deg[1]) < 1 && deg[2] > 0; })()"), await page.evaluate("[...document.querySelectorAll('.needle')].map((x) => x.style.transform)"))
        check('what moved most, and the markets of that day with it', await until(page, "document.querySelector('.fn-moves a').textContent === 'Example Finland' && document.querySelectorAll('.fn-prices div').length >= 3 && !/Forest/.test(document.querySelector('.fn-aside').textContent)", 9000), await page.inner_text('.fn-aside')); check('classes of one fund are one line, cheapest first', await page.evaluate(names) == ['Example World Index', 'Example Euro Bond', 'Example High Yield Bond (hedged)', 'Example Finland', 'Example Europe', 'Example Mix 50', 'Example Asia', 'Example Nordic Small', 'Example Forest III'], await page.evaluate(names))
        await page.click('.fn-areas button:has-text("北欧")'); check('a market in the brief leads to its funds', await until(page, f"location.hash === '#/markets/funds?k=eq&a=nordic' && {names}.length === 1")); await page.click('.fn-kinds .chip >> nth=0'); await page.click('.fn-head button:has-text("1 天")'); check('sorted by any column, either way', await until(page, f"{names}[0] === 'Example Forest III' && location.hash.endsWith('s=-d1') && document.querySelector('.fn-head [aria-sort=descending]').textContent === '1 天'")); await page.click('.fn-head button:has-text("1 天")'); check('and what has no figure stands last', await until(page, f"{names}[0] === 'Example Asia'")); await page.click('.fn-head button:has-text("10 年")'); check('last', await until(page, f"{names}[8] === 'Example Nordic Small'"), await page.evaluate(names))
        await page.click('.fn-steps button >> nth=3'); await page.click('.sws .sw:has-text("指数")'); check('conditions add up', await until(page, f"{names}.join() === 'Example World Index' && /t=index/.test(location.hash) && /r=4/.test(location.hash)")); await page.fill('.fn-find input', 'finland'); check('none left, and a way back', await until(page, "/没有符合/.test(document.querySelector('.fn-options .msg')?.textContent)")); await page.click('.fn-options .msg button'); check('to all of them', await until(page, f"{names}.length === 9 && location.hash === '#/markets/funds?s=-a10'")); await page.fill('.fn-find input', ISO(12)); check('found by the number of any class', await until(page, f"{names}.join() === 'Example World Index'"))
        await page.click('.fn-rows a'); check('one fund: its line and its benchmark start from 100 on one scale', await until(page, f"location.hash === '#/markets/funds/{ISO(11)}' && {F}.panes[0].marks.length === 2 && {F}.panes[0].marks.every((m) => Math.abs(m.y[0] * m.by - 100) < 1e-6) && {F}.panes.map((p) => p.key).join() === 'price,fall,ahead'", 9000), await page.inner_text('.page.fund')); check('named in the title', await page.evaluate("document.querySelector('#page-name').textContent") == 'Nordea Example World Index Fund', await page.evaluate("document.querySelector('#page-name').textContent"))
        check('cost, risk, holdings and papers', await page.evaluate("/0.20%/.test(document.querySelector('.fd-facts').textContent) && document.querySelectorAll('.fd-facts .fn-lamps .on').length === 4 && document.querySelectorAll('.fd-top li').length === 10 && !!document.querySelector('.fd-papers a[href=\"https://papers.example/kid.pdf\"]') && document.querySelectorAll('.fd-classes tbody tr').length === 2"), await page.inner_text('.fd-facts'))
        off = f"{F}.panes[0].marks.map((m) => [m.off, m.by])"; box = await page.locator('.fd-chart canvas').bounding_box(); was = [await page.evaluate(off), await page.evaluate("document.querySelector('.fd-chart').offsetHeight")]; await page.evaluate(f"(() => {{ const c = {F}; c.zoom(3, 300); c.pan(-220); }})()"); await page.wait_for_timeout(700); check('dragging moves both lines together', [await page.evaluate(off), await page.evaluate("document.querySelector('.fd-chart').offsetHeight")] == was, [was, await page.evaluate(off)])
        await page.click('.fd-desk .seg button:has-text("1 年")'); check('a shorter stretch is read more finely', await until(page, f"location.hash.endsWith('?t=1y') && {F}.panes[0].marks[0].x.length > 500 && Math.abs({F}.panes[0].marks[0].by - {F}.panes[0].marks[1].by) > 0", 9000), await page.evaluate(f"{F}.panes[0].marks[0].x.length")); await page.click('.fd-desk .seg button:has-text("成立以来")')
        await page.click('.pickbtn.add'); await until(page, "document.querySelectorAll('.pick-list button').length >= 8"); await page.fill('.menu-input', 'finland'); await page.click('.pick-list button >> nth=0'); check('another fund beside it', await until(page, f"location.hash.includes('w={ISO(21)}') && {F}.panes[0].marks.length === 2 && {F}.panes[0].marks[1].name === 'Example Finland'", 9000), await page.evaluate(f"{F}.panes[0].marks.map((m) => m.name)")); await page.click('.pick-off'); await until(page, f"{F}.panes[0].marks[1]?.name === '基准'")
        sums = "document.querySelector('.fd-look .figures').textContent"; await page.click('.fd-look .seg button:has-text("50 €") >> nth=0'); await page.evaluate(f"(() => {{ const r = document.querySelector('.fd-look input'); r.value = '{PRICED.year - 5}'; r.dispatchEvent(new Event('input')); }})()"); months = 60 + PRICED.month - (1 if PRICED.day == 1 else 0); check('a monthly sum, looked back at', await until(page, f"{sums}.includes('{months * 50:,} €') && {sums}.includes('{months} 次')"), await page.evaluate(sums))
        await page.go_back(); check('back to the list as it was', await until(page, f"document.querySelector('.fn-find input')?.value === '{ISO(12)}' && {names}.length === 1")); check('the list was read once, each fund when it was opened', FUND_ASKED.count('list') == 1 and FUND_ASKED.count(ISO(11)) == 2, FUND_ASKED); await page.goto(base + '#/markets/funds/nothing'); check('an address without a fund', await until(page, "/没有找到/.test(document.querySelector('.page.fund')?.textContent)"))
        await page.goto(base + '#/markets/funds'); await page.reload(); check('and the next visit shows what the browser kept', await until(page, "document.querySelector('.fn-lead')?.textContent.startsWith('股票基金')") and FUND_ASKED.count('list') == 1, FUND_ASKED)

        print('the picture paper'); titles = "[...document.querySelectorAll('.hinge h3, .leaf h3')].map((x) => x.textContent)"; news = "[...document.querySelectorAll('.lead-pic, .tale')]"
        await page.click('[data-tab=pictorial]'); check('it opens with a photograph of the day', await until(page, "document.querySelector('.lead-pic img.big')?.src === 'https://static.dw.com/storm.jpg' && /风暴/.test(document.querySelector('.front h3').textContent)", 9000), await page.inner_text('.front'))
        check('dated today', await page.evaluate("document.querySelector('.mast h2').getAttribute('aria-label') || document.querySelector('.mast h2').textContent") and await page.evaluate("document.querySelector('.mast-pick').value") == TODAY.isoformat() and await page.is_hidden('.mast-today'))
        check('as the paper sent it, with its photographer', await page.evaluate("!document.querySelector('.lead-pic .duo') && document.querySelector('.lead-pic .by').textContent === '照片：某某/dpa'")); check('comment is not news', '风暴之后' not in await page.inner_text('.pict'))
        check('a story without one gets a file photograph and says so', await until(page, f"{news}.some((x) => /智利/.test(x.textContent) && /资料图：/.test(x.querySelector('.by').textContent) && x.querySelector('.duo'))"), await page.inner_text('.tales'))
        check('the free picture of an event names its author, licence and year', await until(page, f"{news}.some((x) => /例子洪灾/.test(x.textContent) && /J. Doe，CC BY-SA 4.0，摄于 2019 年/.test(x.querySelector('.by').textContent) && x.querySelector('.by a').href.startsWith('https://commons.wikimedia.org/wiki/File:'))"), await page.inner_text('.tales'))
        check('below it falls open at seven entries from seven fields', await until(page, f"{titles}.length === 7 && new Set([...document.querySelectorAll('.leaves .tag')].map((x) => x.textContent)).size === 7")); check('each with a picture and its licence', await page.evaluate("document.querySelectorAll('.leaves .by a[href^=\"https://commons.wikimedia.org/wiki/File:\"]').length === 7 && document.querySelectorAll('.leaves img.big').length === 7"))
        await page.click('.jump'); check('the head of the page leads down to them', await until(page, "Math.abs(document.querySelector('.hinge').getBoundingClientRect().top - document.querySelector('.lib-top').getBoundingClientRect().bottom) < 3"))
        before = await page.evaluate(titles); await page.click('.hinge-go'); check('seven others', await until(page, f"{titles}.length === 7 && {titles}[0] !== {json.dumps(before[0])}") and not set(before) & set(await page.evaluate(titles)), [before, await page.evaluate(titles)])
        await page.wait_for_timeout(600); name = await page.inner_text('.leaf-b h3 >> nth=0'); await page.click('.leaf-b h3 button >> nth=0'); check('an entry can be read, and Wikipedia goes on', await until(page, f"document.querySelector('.read-sheet h2')?.textContent === {json.dumps(name)} && document.querySelectorAll('.read-more p').length >= 1 && document.querySelectorAll('.read-see button').length >= 1"))
        await page.keyboard.press('ArrowRight'); check('an arrow key turns to the next one', await until(page, f"document.querySelector('.read-sheet h2').textContent !== {json.dumps(name)}")); await page.keyboard.press('Escape'); check('and it closes where it was opened', await until(page, f"!document.querySelector('.read-sheet') && document.activeElement?.textContent === {json.dumps(name)}"), await page.evaluate('document.activeElement.outerHTML.slice(0, 200)'))
        await page.click('.mast .icon-btn >> nth=0'); check('the day before has its page too', await until(page, f"location.hash === '#/pictorial?d={TODAY - datetime.timedelta(1)}' && document.querySelectorAll('.lead-pic').length === 1 && /维基百科/.test(document.querySelector('.foot-note').textContent)", 9000), await page.inner_text('.front'))
        await page.goto(base + '#/pictorial?d=2020-03-11'); check('and so has a day years ago', await until(page, "document.querySelector('.mast-pick').value === '2020-03-11' && /例子洪灾/.test(document.querySelector('.front h3')?.textContent)", 9000), await page.inner_text('.front')); await page.click('.mast-today'); check('back to today', await until(page, "location.hash === '#/pictorial' && /风暴/.test(document.querySelector('.front h3')?.textContent)", 9000))
        await page.click('.mode >> nth=1'); tiles = "document.querySelectorAll('.leaf-tile').length"; check('all entries as a contact sheet', await until(page, f"{tiles} > 350 && document.querySelectorAll('.sheet-f').length === 24")); await page.click('.styles .chip:has-text("天与地")'); check('by field', await until(page, f"{tiles} > 10 && {tiles} < 120 && location.hash.includes('g=world')")); await page.click('.styles .chip >> nth=0')
        await page.fill('.news-q', '城墙'); check('or by a word', await until(page, f"{tiles} >= 1 && {tiles} < 20 && location.hash.includes('q=')")); await page.click('.leaf-tile >> nth=0'); await until(page, "!!document.querySelector('.read-sheet h2')"); name = await page.inner_text('.read-sheet h2'); await page.click('.read-tools .icon-btn >> nth=2'); await page.wait_for_timeout(250); link = await page.evaluate('navigator.clipboard.readText()'); await page.keyboard.press('Escape')
        c8, p8 = await fresh(); await p8.goto(link); check('one entry can be shared', '#/pictorial/index?i=' in link and await until(p8, f"document.querySelector('.read-sheet h2')?.textContent === {json.dumps(name)}"), link); await c8.close()
        c9, p9 = await fresh(); await c9.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort()); await p9.goto(base + '#/pictorial'); check('with no word from outside the entries are still there', await until(p9, "/读不到/.test(document.querySelector('.front-none')?.textContent) && document.querySelectorAll('.leaf').length === 6 && [...document.querySelectorAll('.leaves .small')].every((x) => x.src.includes('data/plates/t/'))", 9000), await p9.inner_text('.pict')); await p9.goto(base + '#/pictorial?d=2008-09-16'); check('and an earlier day comes from the chronicle kept here', await until(p9, "document.querySelectorAll('.lead-pic').length === 1 && /雷曼|美联储/.test(document.querySelector('.pict').textContent) && /大事记/.test(document.querySelector('.pict > .foot-note').textContent)", 16000), await p9.inner_text('.front')); await c9.close()

        await page.click('#find-btn'); check('search is behind the magnifier', await until(page, "location.hash === '#/find' && document.activeElement?.id === 'q' && getComputedStyle(document.querySelector('.find')).display !== 'none'"))
        await ctx0.close()

        ctx, page = await fresh()
        st = lambda: page.evaluate(STATE)
        await page.goto(base + '#/find')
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
        await page.click('.type[data-type=albums]'); check('tabs narrow the results', await until(page, "location.hash.includes('t=albums') && !!document.querySelector('.grid .tile')"))
        await page.click('.grid .tile a'); check('album page shows the signal path', await until(page, "document.querySelectorAll('.step').length === 4 && !!document.querySelector('.step.reel')"))
        await page.click('.hero .btn'); check('album plays with its published waveform', await until(page, "bobine.player.current()?.title === 'Song 1' && bobine.player.engine.state === 'playing'"))
        check('straight from the machine that holds it', await page.evaluate('bobine.player.engine.slot.direct && bobine.player.engine.analysable'))
        await page.keyboard.press('3'); check('15 ips prefers the lossless file', await until(page, "bobine.player.engine.variant.id === 'flac'"))
        await page.keyboard.press('2'); await page.evaluate("bobine.player.next()"); check('a file that has moved is found at the front door', await until(page, "bobine.player.current()?.title === 'Song 2' && bobine.player.engine.state === 'playing' && !bobine.player.engine.slot.direct && bobine.player.engine.analysable"), await st())

        print('composers')
        await page.goto(base + '#q=巴赫'); check('a Chinese name finds the composer', await until(page, "document.querySelector('.best-name')?.textContent === '巴赫' && document.querySelectorAll('.best .links a').length >= 5"))
        check('with a portrait', await until(page, "document.querySelector('.best .face-art img')?.src.includes('upload.wikimedia.org')"))
        await page.click('.best-name'); check('works are listed', await until(page, "document.querySelectorAll('.works li').length >= 8"))
        check('B, A, C, H', await page.evaluate("document.querySelectorAll('.motif .note').length") == 4)
        await page.click('.works a'); check('a work opens a search for it', await until(page, "decodeURIComponent(location.hash) === '#q=Bach Goldberg Variations'"))
        await page.goto(base + '#/composers'); check('everybody has a box', await until(page, "document.querySelectorAll('.tile.composer .stave').length > 75"))
        await page.goto(base + '#q=tape&t=shows'); check('shows arrive', await until(page, "document.querySelectorAll('.rows .row').length >= 1 && document.querySelector('.crawl-say').textContent.startsWith('找到')", 9000))
        check('re-uploaded songs stay out of the podcasts', await page.evaluate("[...document.querySelectorAll('.rows .row')].map(r => r.textContent).join().includes('抖音') || document.querySelectorAll('.rows .row').length > 1") is False, await page.inner_text('.results'))

        print('radio')
        await page.goto(base + '#/radio'); here = "document.querySelector('.here-name')?.textContent"
        check('the needle starts at home', await until(page, f"{here} === '赫尔辛基' && document.querySelectorAll('.here .row').length === 2"), await page.evaluate(here))
        check('every station is listed', await page.evaluate("document.querySelectorAll('.air-list .row').length") == 4)
        await page.click('.styles .chip:has-text("爵士")'); check('a style narrows the list', await until(page, "document.querySelectorAll('.air-list .row').length === 2 && location.hash === '#/radio?s=jazz'"))
        await page.click('.pickbtn >> nth=0'); await until(page, "document.querySelectorAll('.pick-list .menu-item').length >= 3"); await page.fill('.picker input', 'jap'); await page.press('.picker input', 'Enter')
        check('a country moves the dial there', await until(page, f"{here} === '东京' && document.querySelectorAll('.air-list .row').length === 1"), await page.evaluate(here))
        await page.click('.here .row-hit'); check('live radio plays, with real meters', await until(page, "bobine.player.engine.state === 'playing' && bobine.player.engine.analysable && bobine.player.engine.level()?.l.rms > -40"), await st())
        check('it says where, and what time it is there', await page.evaluate("/日本东京/.test(document.querySelector('#now-artist').textContent) && !!document.querySelector('#now-artist .clock') && /\\d\\d:\\d\\d/.test(document.querySelector('#now-artist').textContent)"))
        check('and which song', await until(page, "document.querySelector('#now-song')?.textContent === 'Tape Trio – So What'", 4000))
        await page.click('#now-share'); await page.wait_for_timeout(250); link = await page.evaluate('navigator.clipboard.readText()'); check('a station is shared as a spot on the dial', '#/radio?i=03030303-' in link, link)
        c5, p5 = await fresh(); await p5.goto(link); check('and the link turns the dial there, cued', await until(p5, f"{here} === '东京' && bobine.player.current()?.title === 'Tokyo Jazz' && bobine.player.engine.state === 'cued' && document.querySelector('.here .row-title')?.textContent === 'Tokyo Jazz'"), await p5.evaluate(here))
        await p5.keyboard.press(' '); check('one key and it plays', await until(p5, "bobine.player.engine.state === 'playing' && bobine.player.engine.analysable")); await c5.close()
        await page.click('.air-head .btn-quiet'); await until(page, "document.querySelectorAll('.air-list .row').length === 4")
        await page.fill('.air-q', 'samba'); check('looking for a name turns the dial to it', await until(page, f"{here} === '里约热内卢' && document.querySelectorAll('.air-list .row').length === 1"), await page.evaluate(here)); await page.fill('.air-q', ''); await until(page, "document.querySelectorAll('.air-list .row').length === 4")
        await page.click('.pickbtn >> nth=0'); await until(page, "document.querySelectorAll('.pick-list .menu-item').length >= 3"); await page.fill('.picker input', 'jap'); await page.press('.picker input', 'Enter'); await until(page, f"{here} === '东京' && document.querySelectorAll('.air-list .row').length === 1"); await page.click('.air-head .btn-quiet'); await until(page, "document.querySelectorAll('.air-list .row').length === 4")
        await page.focus('.dial'); await page.keyboard.press('ArrowLeft'); check('an arrow key tunes to the next town and plays it', await until(page, f"{here} !== '东京' && bobine.player.current()?.town?.zh === {here} && bobine.player.engine.state === 'playing'", 8000), await st())
        box = await page.locator('.dial').bounding_box(); x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2; before = (await st())['title']; await page.mouse.move(x, y + 60); await page.mouse.down()
        for k in range(8): await page.mouse.move(x + 8 * k, y + 60); await page.wait_for_timeout(20)
        check('between stations there is noise', await page.evaluate('bobine.player.engine.hiss.x > 0.3 && bobine.player.engine.near < 0.7')); await page.wait_for_timeout(200); await page.mouse.up()
        check('letting go falls back to the station', await until(page, 'bobine.player.engine.near === 1 && bobine.player.engine.hiss.x === 0') and (await st())['title'] == before, await st())
        await page.focus('.dial'); await page.keyboard.press('ArrowLeft'); await page.wait_for_timeout(60); await page.click('.air-list .row:has-text("Tokyo") .row-hit'); await page.wait_for_timeout(1900); check('a station chosen while the dial is turning is the one that stays', (await st())['title'] == 'Tokyo Jazz' and await page.evaluate(here) == '东京', await st())
        # Moving across the map must never change the size of the picture: not while a hand is on it, not on the way to another town.
        watch = "(()=>{const el=document.querySelector('.dial'),d=el.dial;window.sizes=[];window.look=1;const f=()=>{sizes.push([el.offsetWidth,el.offsetHeight,+d.cam.s.toFixed(5),d.w]);if(look)requestAnimationFrame(f)};f()})()"
        async def steady(act, wait=900):
            await page.evaluate(watch); await act(); await page.wait_for_timeout(wait); s = await page.evaluate('(window.look=0,sizes)'); return len(s) > 10 and all(v == s[0] for v in s), [s[0], next((v for v in s if v != s[0]), None)]
        async def pull(dx, dy=0):
            await page.mouse.move(x, y + 60); await page.mouse.down()
            for k in range(1, 13): await page.mouse.move(x + dx * k / 12, y + 60 + dy * k / 12); await page.wait_for_timeout(12)
            await page.mouse.up()
        async def swipe():
            await page.mouse.move(x, y)
            for k in range(10): await page.mouse.wheel(40, 0); await page.wait_for_timeout(14)
        for what, act in (('dragging', lambda: pull(190)), ('dragging at a slant', lambda: pull(-170, 40)), ('a sideways swipe', swipe), ('a click at the edge', lambda: page.mouse.click(box['x'] + box['width'] * .93, y)), ('the next town', lambda: page.click('.here-tools .icon-btn >> nth=1')), ('a random station', lambda: page.click('.here-tools .btn'))):
            ok, info = await steady(act); check(f'the map keeps its size: {what}', ok, info)
        await page.evaluate("bobine.player.playList([{ ...bobine.player.current(), key: 'radio:other' }], 0)"); await page.click('.air-list .row:has-text("Samba") .row-hit'); check('a host without permission still plays', await until(page, "bobine.player.current()?.title === 'Rádio Samba' && bobine.player.engine.state === 'playing' && !bobine.player.engine.analysable"), await st())

        await page.evaluate("bobine.player.playList([{ ...bobine.player.current(), key: 'radio:hush', title: 'Hush', variants: [{ id: 'live', codec: 'WAV', url: 'https://air.example/hush.wav', mime: '', cors: true, live: true }] }], 0)")
        await until(page, "bobine.player.engine.state === 'playing' && bobine.player.engine.analysable"); check('a stream that Web Audio only hears as silence is played plainly', await until(page, "bobine.player.current()?.title === 'Hush' && bobine.player.engine.state === 'playing' && !bobine.player.engine.analysable", 12000), await st())

        print('the past')
        await page.click('.mode >> nth=1'); check('channels are running', await until(page, "document.querySelectorAll('.channel').length >= 2 && /Programme \\d+/.test(document.querySelector('.channel .era-what').textContent)"))
        check('recordings are listed', await until(page, "document.querySelectorAll('.air-list .row').length === 3"))
        await page.evaluate("(()=>{const r=document.querySelector('.band-range');r.value=1977;r.dispatchEvent(new Event('input'))})()"); check('the year scale picks a year', await until(page, "document.querySelectorAll('.air-list .row').length === 1 && location.hash.includes('y=1977')"))
        words = "/\\b(null|undefined|NaN)\\b|\\[object/.test(document.querySelector('#view').innerText)"; check('nothing unfinished in the text', not await page.evaluate(words))
        await page.click('.air-list .row-hit'); check('an old broadcast plays', await until(page, "bobine.player.current()?.title === 'Radio Moscow' && bobine.player.engine.state === 'playing'"))
        await page.click('#now-share'); await page.wait_for_timeout(250); link = await page.evaluate('navigator.clipboard.readText()'); c6, p6 = await fresh(); await p6.goto(link); check('a shared broadcast keeps its place and year', await until(p6, "bobine.player.current()?.title === 'Radio Moscow' && bobine.player.current().town?.zh === '莫斯科' && document.querySelector('.art.era b')?.textContent === '1977'"), link)
        await p6.keyboard.press(' '); check('and plays', await until(p6, "bobine.player.engine.state === 'playing'")); await c6.close()
        await page.goto(base + '#/radio/channel/coldwar'); check('a channel that loops', await until(page, "document.querySelectorAll('.channel-page .row').length === 3 && /1977 年 12 月 23 日/.test(document.querySelector('.channel-page .row').textContent)") and not await page.evaluate(words), await page.inner_text('#view'))
        await page.goto(base + '#/radio/channel/dday'); check('a channel shows its day', await until(page, "document.querySelectorAll('.day-hours button').length === 24 && document.querySelectorAll('.row.airing').length === 1"))
        await page.click('.channel-page .acts .btn-quiet >> nth=0'); check('from the top', await until(page, "bobine.player.current()?.title === 'Programme 0' && bobine.player.engine.state === 'playing' && bobine.player.queue.items.length === 24"))
        await page.goto(base + '#/radio/station/wuvtfm?d=2025-03-04'); check('an archive opens on a day', await until(page, "document.querySelectorAll('.hour:not(:disabled)').length > 15"))
        await page.click('.hour:not(:disabled) >> nth=2'); check('an hour plays', await until(page, "/^WUVT-FM 2025-03-04/.test(bobine.player.current()?.title) && bobine.player.engine.state === 'playing' && !!document.querySelector('.hour.on')"), await st())

        await page.goto(base + '#/radio/station/wuvtfm?d=2016-12-22'); check('older recordings go by the hour on the wall', await until(page, "document.querySelectorAll('.hour:not(:disabled)').length === 24 && document.querySelector('.hour').dataset.key === 'archive:WUVTFM_2016122200'"), await page.inner_text('#view'))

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
        await page.keyboard.press('n'); check('night light', await until(page, "document.documentElement.dataset.lamp === 'night'"))
        await page.keyboard.press('v'); check('meter changes', await page.evaluate("document.querySelector('#deck').dataset.meter === 'phase'"))

        print('own files')
        await page.click('#find-btn'); await page.click('#open-btn'); await page.set_input_files('#open input[type=file]', [{'name': 'mine.wav', 'mimeType': 'audio/wav', 'buffer': SONG}, {'name': 'list.m3u', 'mimeType': 'audio/x-mpegurl', 'buffer': '#EXTM3U\n#EXTINF:5,A - B\nhttps://api.audius.co/v1/tracks/t1/stream?x=.mp3'.encode()}])
        check('a local file plays', await until(page, "bobine.player.current()?.src === 'local' && bobine.player.engine.state === 'playing'")); check('the sheet closes', not await page.evaluate("document.querySelector('#open').open"))
        await page.click('#settings-btn'); await page.click('#settings .sheet-foot .btn'); check('settings close with their button', not await page.evaluate("document.querySelector('#settings').open"))

        print('coming back')
        await page.click('#settings-btn'); await page.click('.for-night .swatch >> nth=1'); ice = "getComputedStyle(document.documentElement).getPropertyValue('--cobalt').trim()"; check('another colour for the lamp', await until(page, f"{ice} === '#9db7ff'"), await page.evaluate(ice)); await page.evaluate("(() => { const i = document.querySelector('.for-night input'); i.value = '#ff66aa'; i.dispatchEvent(new Event('input')); })()"); check('or any colour at all', await until(page, f"{ice} !== '#9db7ff' && {ice} !== '#ff9d3c' && document.querySelector('.for-night .own').classList.contains('on')"), await page.evaluate(ice)); pink = await page.evaluate(ice)
        await page.click('#settings .seg button:has-text("English")'); check('English', await until(page, "document.querySelector('[data-tab=records]').textContent === 'Records'")); await page.keyboard.press('Escape')
        await page.goto(base + '#/library'); await page.reload(); check('language, light and playlists survive a reload', await until(page, "document.documentElement.lang === 'en' && document.documentElement.dataset.lamp === 'night' && !!document.querySelector('.reel-item')")); check('and so does the colour', await page.evaluate(ice) == pink, await page.evaluate(ice))
        await page.evaluate("document.querySelector('#settings-btn').click()"); await page.click('.for-night .swatch >> nth=0'); check('the lamp is black and orange to begin with', await until(page, f"{ice} === '#ff9d3c'")); await page.keyboard.press('Escape')

        print('phone')
        c3, p3 = await fresh(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); await p3.goto(base + '#q=tape'); await until(p3, "document.querySelectorAll('.results .row').length >= 3")
        check('nothing wider than the screen', await p3.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        await p3.tap('.results .row .row-hit'); check('the small bar appears', await until(p3, "!document.querySelector('#mini').hidden"))
        await c3.close()
        for size, loc in ((360, 'zh-CN'), (390, 'en-GB')):
            c3, p3 = await fresh(viewport={'width': size, 'height': 800}, is_mobile=True, has_touch=True, locale=loc)
            for where, ready in (('#/markets?i=SPX', "document.querySelectorAll('.brief .head-row').length > 0"), ('#/markets/past?y=1929&m=10', "document.querySelectorAll('.brief .clip').length > 0"), ('#/markets/funds', "document.querySelectorAll('.fn-prices div').length > 2 && document.querySelectorAll('.fn-rows .fn-row').length === 9"), ('#/markets/funds/FI0000000011?w=FI0000000021', "document.querySelectorAll('.fd-top li').length === 10 && document.querySelectorAll('.pickd').length === 2"), ('#/news', "document.querySelectorAll('.story').length > 0"), ('#/news/past?y=1933', "document.querySelectorAll('.clip').length > 0"), ('#/records?y=1959', "document.querySelectorAll('.year-list .row').length > 0"), ('#/pictorial', "document.querySelectorAll('.tale').length > 0 && document.querySelectorAll('.leaf').length === 6"), ('#/pictorial/index', "document.querySelectorAll('.leaf-tile').length > 300")):
                await p3.goto(base + where); ok = await until(p3, ready, 9000); await p3.wait_for_timeout(350); wide = await p3.evaluate(WIDE); check(f'{where} fits a phone, {size} {loc[:2]}', ok and not wide, [ok, wide])
            await c3.close()

        print('offline')
        c4, p4 = await fresh(sw='allow'); await p4.goto(base)
        check('one visit is enough to keep the app', await until(p4, "caches.keys().then(async (k) => { const name = k.find((x) => x.startsWith('bobine')); if (!name) return false; const c = await caches.open(name); const n = (await c.keys()).map((r) => r.url); return !!navigator.serviceWorker.controller && n.length > 50 && ['app/core/session.js', 'app/ui/library.js', 'css/deck.css', 'data/known.json'].every((f) => n.some((u) => u.endsWith(f))); })", 12000))
        await c4.set_offline(True); await p4.reload(); check('it opens without a connection', await until(p4, "!!bobine.router.current() && !!document.querySelector('.d-reel')")); check('with the timeline', await until(p4, "document.querySelectorAll('.tape-name').length === 11 && !document.querySelector('.multitrack').classList.contains('waiting') && document.querySelector('.multitrack').tracks.n.length === 11")); await c4.close()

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
