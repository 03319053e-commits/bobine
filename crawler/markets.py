#!/usr/bin/env python3
"""Where markets went: share prices, bond yields, currencies and goods, month by month.

    pip install pandas openpyxl xlrd
    python3 crawler/markets.py [--cache /tmp/bobine-markets]

Writes data/markets/{stocks,bonds,money,goods}.json, macro.json with what surrounds a price
(trade, interest rates, inflation, slumps), and long.json with the years before the 1950s.
Everything is published for reuse, and each series says where it comes from:

  oecd     OECD, Financial market statistics (CC BY 4.0): 48 share price indices, 46 bond yields
  shiller  Robert Shiller's S&P composite and long rate from 1871, as kept current by
           github.com/datasets/s-and-p-500 (PDDL)
  nyse     Goetzmann, Ibbotson and Peng: New York price index 1815-1870 (Yale ICF)
  sse      Fan, Goetzmann and others: Shanghai share prices 1871-1940 (Yale ICF)
  boe      Bank of England, A millennium of macroeconomic data v3.1: share prices from 1709,
           consol yields from 1753
  jst      Jordà, Schularick and Taylor, Macrohistory Database R6 (CC BY-NC-SA 4.0), yearly
           from 1870. Kept apart in long.json because of its licence.
  bis      Bank for International Settlements: US dollar exchange rates, the pound from 1791,
           and what central banks charge, most of them from 1946
  wb       World Bank (CC BY 4.0): Commodity markets "Pink Sheet"; value of shares traded in a
           year, from 1975; consumer prices, from 1960
  nber     National Bureau of Economic Research, by way of FRED: shares sold in New York from
           1875 to 1966, the New York Fed's discount rate from 1914, dates of US recessions
"""
import csv, io, json, os, sys, time, urllib.request, warnings, zipfile
import numpy as np, pandas as pd
warnings.filterwarnings('ignore')
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); arg = lambda k, d: sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
CACHE = arg('cache', '/tmp/bobine-markets'); OUT = os.path.join(arg('out', os.path.join(ROOT, 'data')), 'markets'); os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
YALE = 'https://som.yale.edu/sites/default/files/'; OECD = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_FINMARK,4.0/.M.%s......?startPeriod=1900&format=csvfile'
URLS = {'oecd-SHARE.csv': OECD % 'SHARE', 'oecd-IRLT.csv': OECD % 'IRLT', 'sp500.csv': 'https://raw.githubusercontent.com/datasets/s-and-p-500/main/data/data.csv', 'ny-index.xls': YALE + '2021-12/Price-Weighted-Index-Returns-2020-08-20.xls', 'sse.xls': YALE + '2022-01/sseindices.xls',
        'boe.xlsx': 'https://www.bankofengland.co.uk/-/media/boe/files/statistics/research-datasets/a-millennium-of-macroeconomic-data-for-the-uk.xlsx', 'jst.dta': 'https://www.macrohistory.net/app/download/9834512469/JSTdatasetR6.dta', 'bis-xru.zip': 'https://data.bis.org/static/bulk/WS_XRU_csv_col.zip',
        'wb-m.xlsx': 'https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx',
        'cbpol.zip': 'https://data.bis.org/static/bulk/WS_CBPOL_csv_col.zip', **{f: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + i for f, i in {'nyse.csv': 'M11002USM444NNBR', 'nyfed.csv': 'M13009USM156NNBR', 'slump.csv': 'USREC'}.items()},
        **{f: f'https://api.worldbank.org/v2/country/all/indicator/{i}?format=json&per_page=30000' for f, i in {'traded.json': 'CM.MKT.TRAD.CD', 'cpi.json': 'FP.CPI.TOTL.ZG'}.items()}}
def path(name):
    f = os.path.join(CACHE, name)
    if not os.path.exists(f):
        req = urllib.request.Request(URLS[name], headers={'User-Agent': 'Mozilla/5.0 (bobine-crawler; +https://github.com/03319053e-commits/bobine)'}); open(f, 'wb').write(urllib.request.urlopen(req, timeout=300).read()); print('fetched', name); time.sleep(15 if 'oecd' in name else 0)
    return f

M = lambda y, m: y * 12 + m - 1            # months as one number
def series(points):                         # {month: value} → start and a list without holes in the index
    points = {k: float(v) for k, v in points.items() if v == v and v is not None and np.isfinite(v)}
    a, b = min(points), max(points); sig = lambda v: float(f'{v:.4g}'); out = [sig(points[k]) if k in points else None for k in range(a, b + 1)]
    return f'{a // 12}-{a % 12 + 1:02d}', [int(v) if v is not None and v == int(v) else v for v in out]
def splice(old, new):                       # an older index, scaled to meet the newer one where they overlap
    both = sorted(set(old) & set(new)); assert both, 'nothing in common'
    k = np.exp(np.mean([np.log(new[m] / old[m]) for m in both[:12]])); return {**{m: v * k for m, v in old.items() if m < min(new)}, **new}
def oecd(kind):
    out = {}
    for r in csv.DictReader(open(path(f'oecd-{kind}.csv'), encoding='utf-8-sig')): y, m = r['TIME_PERIOD'].split('-'); out.setdefault(r['REF_AREA'], {})[M(int(y), int(m))] = float(r['OBS_VALUE'])
    return out
ISO = dict(AUS='AU', AUT='AT', BEL='BE', BGR='BG', BRA='BR', CAN='CA', CHE='CH', CHL='CL', CHN='CN', COL='CO', CRI='CR', CZE='CZ', DEU='DE', DNK='DK', EA20='EA', ESP='ES', EST='EE', FIN='FI', FRA='FR', GBR='GB', GRC='GR', HRV='HR', HUN='HU', IDN='ID', IND='IN', IRL='IE', ISL='IS', ISR='IL', ITA='IT', JPN='JP', KOR='KR', LTU='LT', LUX='LU', LVA='LV', MEX='MX', NLD='NL', NOR='NO', NZL='NZ', POL='PL', PRT='PT', ROU='RO', RUS='RU', SVK='SK', SVN='SI', SWE='SE', TUR='TR', USA='US', ZAF='ZA')
def save(name, obj): t = json.dumps(obj, ensure_ascii=False, separators=(',', ':')); open(os.path.join(OUT, name), 'w', encoding='utf8').write(t); print(name, len(obj['list']), 'series', len(t) // 1024, 'KB')
made = time.strftime('%Y-%m-%d')

# ---- the Bank of England's three centuries
sheet = {}
def boe(name, col, first):
    if name not in sheet:
        cache = os.path.join(CACHE, f'boe_{name[:3]}.pkl')
        if os.path.exists(cache): sheet[name] = pd.read_pickle(cache)
        else: x = pd.ExcelFile(path('boe.xlsx'), engine='openpyxl'); sheet[name] = x.parse(next(s for s in x.sheet_names if s.startswith(name)), header=None); sheet[name].to_pickle(cache)
    d = sheet[name].iloc[first:]; y = pd.to_numeric(d[0], errors='coerce').ffill(); mo = d[1].astype(str).str[:3].map({m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}); v = pd.to_numeric(d[col], errors='coerce')
    return {M(int(a), int(b)): float(c) for a, b, c in zip(y, mo, v) if a == a and b == b and c == c}

# ---- shares
share = oecd('SHARE'); sp = {}; gs = {}
for r in csv.DictReader(open(path('sp500.csv'))): y, m, _ = r['Date'].split('-'); k = M(int(y), int(m)); sp[k] = float(r['SP500']); gs[k] = float(r['Long Interest Rate'] or 'nan')
ny = {}; level = 100.0; ny[M(1815, 1)] = level
for r in list(csv.reader(open(path('ny-index.xls'))))[1:]:
    mo, y = r[0].split('-'); level *= 1 + float(r[2] or r[1]); ny[M(int(y), 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split().index(mo) + 1)] = level
us = splice(ny, sp); uk = boe('M13', 23, 4); gb = share['GBR']; end = max(uk); k = np.mean([uk[m] / gb[m] for m in sorted(uk)[-12:] if m in gb]); uk.update({m: v * k for m, v in gb.items() if m > end})
stocks = [dict(id='US', src=['nyse', 'shiller'], unit='S&P'), dict(id='GB', src=['boe', 'oecd'], unit='1962')]
for s, d in zip(stocks, (us, uk)): s['start'], s['v'] = series(d)
for a, d in share.items():
    if a not in ('USA', 'GBR'): s = dict(id=ISO[a], src=['oecd'], unit='2015'); s['start'], s['v'] = series(d); stocks.append(s)
sh = pd.read_excel(path('sse.xls')); s = dict(id='XS', src=['sse'], unit='1871', every=12); s['start'] = '1871-12'; s['v'] = [float(f'{v:.4g}') for v in sh['PWINX']]; stocks.append(s)
save('stocks.json', dict(made=made, list=stocks))

# ---- bonds: ten years or so, percent a year
bonds = []; ten = oecd('IRLT'); consol = boe('M10', 10, 6)
for a, d in ten.items():
    s = dict(id=ISO[a], src=['oecd'])
    if a == 'USA': first = min(d); d = {**{m: v for m, v in gs.items() if m < first}, **d}; s['src'] = ['shiller', 'oecd']
    if a == 'GBR': first = min(d); d = {**{m: v for m, v in consol.items() if m < first}, **d}; s['src'] = ['boe', 'oecd']
    s['start'], s['v'] = series(d); bonds.append(s)
save('bonds.json', dict(made=made, list=bonds))

# ---- currencies: how many for a dollar
z = zipfile.ZipFile(path('bis-xru.zip')); b = pd.read_csv(z.open(z.namelist()[0]), low_memory=False); b = b[(b.FREQ == 'M') & (b.COLLECTION == 'A')]; cols = [c for c in b.columns if len(c) == 7 and c[4] == '-' and c[5:].isdigit()]
want = dict(XM='EUR', GB='GBP', JP='JPY', CN='CNY', CH='CHF', SE='SEK', NO='NOK', DK='DKK', CA='CAD', AU='AUD', NZ='NZD', IN='INR', KR='KRW', HK='HKD', SG='SGD', TW='TWD', TH='THB', ID='IDR', MX='MXN', BR='BRL', AR='ARS', ZA='ZAR', TR='TRY', RU='RUB', PL='PLN', CZ='CZK', HU='HUF', IL='ILS', DE='EUR', FI='EUR', FR='EUR', IT='EUR', ES='EUR')
FIX = dict(DE=1.95583, FI=5.94573, FR=6.55957, IT=1936.27, ES=166.386); OLD = dict(DE='DEM', FI='FIM', FR='FRF', IT='ITL', ES='ESP'); money = []; monthly = {}
for _, r in b.iterrows():
    if want.get(r.REF_AREA) != r.CURRENCY: continue
    v = pd.to_numeric(r[cols], errors='coerce').dropna(); d = {M(int(c[:4]), int(c[5:])): float(x) for c, x in v.items()}
    if r.REF_AREA in FIX: d = {m: x * FIX[r.REF_AREA] for m, x in d.items() if m < M(2002, 1)}        # as people counted at the time, until the notes went
    if r.REF_AREA == 'XM': d = {m: x for m, x in d.items() if m >= M(1999, 1)}
    s = dict(id=OLD.get(r.REF_AREA, r.CURRENCY), land=r.REF_AREA, src=['bis']); s['start'], s['v'] = series(d); money.append(s); monthly[s['id']] = min(d)
save('money.json', dict(made=made, list=money))

# ---- goods
w = pd.read_excel(path('wb-m.xlsx'), sheet_name='Monthly Prices', header=None); top = next(i for i in range(12) if 'Crude oil, average' in [str(x).strip() for x in w.iloc[i]]); names = [str(x).strip().rstrip('*').strip() for x in w.iloc[top]]; units = [str(x).strip('() ') for x in w.iloc[top + 1]]
pick = {'gold': 'Gold', 'silver': 'Silver', 'platinum': 'Platinum', 'copper': 'Copper', 'aluminium': 'Aluminum', 'oil': 'Crude oil, average', 'gas': 'Natural gas, Europe', 'coal': 'Coal, Australian', 'wheat': 'Wheat, US HRW', 'maize': 'Maize', 'rice': 'Rice, Thai 5%', 'soy': 'Soybeans', 'sugar': 'Sugar, world', 'coffee': 'Coffee, Arabica', 'cocoa': 'Cocoa', 'cotton': 'Cotton, A Index', 'rubber': 'Rubber, RSS3', 'timber': 'Sawnwood, Malaysian'}
goods = []; dates = w.iloc[top + 2:, 0].astype(str)
for key, n in pick.items():
    if n not in names: print('no', n, [x for x in names if n.split(',')[0] in x]); continue
    c = names.index(n); v = pd.to_numeric(w.iloc[top + 2:, c], errors='coerce'); d = {M(int(t[:4]), int(t[5:7])): float(x) for t, x in zip(dates, v) if len(t) >= 7 and t[4] == 'M' and x == x}; s = dict(id=key, unit=units[c], src=['wb']); s['start'], s['v'] = series(d); goods.append(s)
save('goods.json', dict(made=made, list=goods))

# ---- what surrounds a price: how much was traded, what money cost, how fast prices rose, and slumps
lands = {x['id'] for x in stocks} | {x['id'] for x in bonds} | {'EA'}; fred = lambda f: {M(int(d[:4]), int(d[5:7])): float(v) for d, v in list(csv.reader(open(path(f))))[1:] if v not in ('', '.')}
def yearly(name, scale=1, keep=lands):
    out = {}
    for r in json.load(open(path(name)))[1]:
        i = {'XC': 'EA', 'EMU': 'EA'}.get(r['country']['id'], r['country']['id'])
        if i in keep and r['value'] is not None: out.setdefault(i, {})[int(r['date'])] = r['value'] * scale
    return out
def years(d, n): a, b = min(d), max(d); return dict(start=f'{a}-12', every=12, v=[(lambda x: int(x) if x == int(x) else x)(float(f'{d[y]:.{n}g}')) if y in d else None for y in range(a, b + 1)])
def monthly_series(d): a, v = series(d); return dict(start=a, v=v)
def growth(p): return {m: round((v / p[m - 12] - 1) * 100, 1) for m, v in p.items() if m - 12 in p}                    # against the same month a year before
z = zipfile.ZipFile(path('cbpol.zip')); b = pd.read_csv(z.open(z.namelist()[0]), low_memory=False); b = b[b.FREQ == 'M']; cols = [c for c in b.columns if len(c) == 7 and c[4] == '-' and c[5:].isdigit()]; policy = {}
for _, r in b.iterrows():
    i = {'XM': 'EA'}.get(r.REF_AREA, r.REF_AREA)
    if i in lands: v = pd.to_numeric(r[cols], errors='coerce').dropna(); policy[i] = {M(int(c[:4]), int(c[5:])): round(float(x), 3) for c, x in v.items()}
for i, old in (('GB', boe('M9.', 2, 7)), ('US', fred('nyfed.csv'))): first = min(policy[i]); policy[i] = {**{m: round(v, 3) for m, v in old.items() if m < first}, **policy[i]}
steps = {}                                      # a rate stays what it is until somebody changes it, so only the changes are kept; null is the end or a hole
for i, d in policy.items():
    out = []; last = None
    for m in range(min(d), max(d) + 2):
        v = d.get(m)
        if v != last or not out: out += [m, int(v) if v is not None and v == int(v) else v]; last = v
    if m > max(policy['US']) and out[-1] is None: out = out[:-2]
    steps[i] = out
price = {M(int(r['Date'][:4]), int(r['Date'][5:7])): float(r['Consumer Price Index']) for r in csv.DictReader(open(path('sp500.csv'))) if r['Consumer Price Index']}; dear = {M(int(r['Date'][:4]), int(r['Date'][5:7])): float(r['PE10']) for r in csv.DictReader(open(path('sp500.csv'))) if r['PE10']}
cpi = {i: years(d, 3) for i, d in yearly('cpi.json').items()}; cpi['US'] = monthly_series(growth(price)); uk = growth(boe('M6', 18, 7)); late = {M(y, 12): v for y, v in yearly('cpi.json', keep={'GB'})['GB'].items() if M(y, 12) > max(uk)}; cpi['GB'] = {**monthly_series(uk), 'late': years({m // 12: v for m, v in late.items()}, 3)}
r = fred('slump.csv'); slump = []
for m in sorted(r):
    if r[m] and (not slump or slump[-1][1] < m - 1): slump.append([m, m])
    elif r[m]: slump[-1][1] = m
macro = dict(made=made, volume=dict(US=monthly_series(fred('nyse.csv'))), traded={i: years(d, 3) for i, d in yearly('traded.json', 1e-9).items() if len(d) > 4}, policy=steps, cpi=cpi, cape=dict(US=monthly_series({m: round(v, 1) for m, v in dear.items()})), slump=slump)
t = json.dumps(macro, ensure_ascii=False, separators=(',', ':')); open(os.path.join(OUT, 'macro.json'), 'w', encoding='utf8').write(t); print('macro.json', len(t) // 1024, 'KB:', len(macro['traded']), 'turnovers,', len(steps), 'policy rates,', len(cpi), 'inflation rates,', len(slump), 'recessions')

# ---- before the monthly numbers begin: one a year, from 1870
j = pd.read_stata(path('jst.dta')); LAND = {'Australia': 'AU', 'Belgium': 'BE', 'Canada': 'CA', 'Denmark': 'DK', 'Finland': 'FI', 'France': 'FR', 'Germany': 'DE', 'Ireland': 'IE', 'Italy': 'IT', 'Japan': 'JP', 'Netherlands': 'NL', 'Norway': 'NO', 'Portugal': 'PT', 'Spain': 'ES', 'Sweden': 'SE', 'Switzerland': 'CH', 'UK': 'GB', 'USA': 'US'}
long = []; start = lambda l, i: next((M(int(s['start'][:4]), int(s['start'][5:])) for s in l if s['id'] == i), None); value = lambda l, i, m: next(s for s in l if s['id'] == i)['v'][m - start(l, i)]
for country, d in j.groupby('country'):
    i = LAND[country]; d = d.set_index('year')
    m0 = start(stocks, i)
    if m0 and i not in ('US', 'GB') and d.eq_capgain.notna().any():
        g = d.eq_capgain.copy()
        if i == 'JP': g = g.fillna(d.eq_capgain_interp)
        year = m0 // 12 if m0 % 12 == 11 else m0 // 12; dec = M(year, 12); level = float(value(stocks, i, dec)); out = {year: level}; y = year
        while y in g.index and g[y] == g[y]:
            level /= 1 + g[y]; y -= 1; out[y] = level
            if i == 'DE' and y == 1923: # a mark of 1923 was a billionth of a mark: 1914-1923 can't be drawn, what came before is counted in gold marks
                for q in range(1923, 1913, -1): level /= 1 + g[q]
                level *= 1e12; del out[1923]; y = 1913; out[y] = level; print(f'Germany: shares of 1913 were worth {out[1924] / level:.2f} of that in 1924')
        a, b2 = min(out), max(out)
        if b2 - a > 3: long.append(dict(kind='stocks', id=i, start=f'{a}-12', every=12, v=[float(f'{out[y]:.4g}') if y in out else None for y in range(a, b2)]))
    m0 = start(bonds, i)
    if m0 and i not in ('US', 'GB'):
        r = d.ltrate[d.index < m0 // 12].dropna()
        if i == 'DE': r = r[(r.index < 1920) | (r.index > 1924)]
        if len(r) > 3: long.append(dict(kind='bonds', id=i, start=f'{r.index[0]}-12', every=12, v=[round(float(r[y]), 2) if y in r.index else None for y in range(r.index[0], r.index[-1] + 1)]))
    if i in cpi and 'late' not in cpi[i] and cpi[i].get('every') == 12:
        first = int(cpi[i]['start'][:4]); p = d.cpi.dropna(); r = ((p / p.shift(1) - 1) * 100)[lambda x: (x.index < first) & (x.index == p.index[p.index.get_indexer(x.index)])].dropna()
        if i == 'DE': r = r[(r.index < 1920) | (r.index > 1924)]   # nothing on this scale fits 1922 and 1923
        if len(r) > 3: long.append(dict(kind='cpi', id=i, start=f'{r.index[0]}-12', every=12, v=[round(float(r[y]), 1) if y in r.index else None for y in range(r.index[0], r.index[-1] + 1)]))
    cur = {'JP': 'JPY', 'CH': 'CHF', 'SE': 'SEK', 'NO': 'NOK', 'DK': 'DKK', 'CA': 'CAD', 'AU': 'AUD', 'DE': 'DEM', 'FI': 'FIM', 'FR': 'FRF', 'IT': 'ITL', 'ES': 'ESP'}.get(i); m0 = start(money, cur) if cur else None
    if m0:
        r = d.xrusd[d.index < m0 // 12].dropna()
        if i == 'DE': r = r[r.index > 1923]
        if len(r) > 3: long.append(dict(kind='money', id=cur, start=f'{r.index[0]}-12', every=12, v=[float(f'{r[y]:.4g}') if y in r.index else None for y in range(r.index[0], r.index[-1] + 1)]))
save('long.json', dict(made=made, licence='CC BY-NC-SA 4.0', by='Òscar Jordà, Moritz Schularick and Alan M. Taylor, Macrohistory Database, release 6. www.macrohistory.net', list=long))
