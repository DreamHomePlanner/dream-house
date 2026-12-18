#!/usr/bin/env python3
"""Monthly price data updater for the Dream House Planner budget.

Pulls only free, public-domain US government data:
  * BLS Producer Price Index (material price trends, monthly)
  * BLS Occupational Employment and Wage Statistics (trade wages by state and metro, yearly)
  * BLS OEWS area definitions (county -> metro area)
  * Census ZCTA-to-county relationship file (ZIP code -> county)
  * BEA Regional Price Parities (price level by state and metro, yearly)

Writes data/prices.json, data/regions.json and data/zip/NN.json.
Each source is independent: if one fails or looks wrong, the previous data for
that source is kept and the problem is written to data/update-log.json.
"""
import csv, datetime as dt, io, json, os, re, sys, time, urllib.request, urllib.error, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
UA = 'DreamHousePlanner/1.0 (planmydreamhouse@gmail.com; free public budgeting tool)'
LOG = []
TODAY = dt.date.today()


def log(msg):
    print(msg, flush=True)
    LOG.append(msg)


def fetch(url, data=None, headers=None, tries=3):
    h = {'User-Agent': UA, 'Accept': '*/*'}
    h.update(headers or {})
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=h)
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (404, 410):
                break
        except Exception as e:  # network hiccup
            last = e
        time.sleep(3 * (i + 1))
    raise RuntimeError(f'{url}: {last}')


def load(name, default):
    try:
        with open(os.path.join(DATA, name)) as f:
            return json.load(f)
    except Exception:
        return default


def save(name, obj, compact=False):
    p = os.path.join(DATA, name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w') as f:
        if compact:
            json.dump(obj, f, separators=(',', ':'), sort_keys=True)
        else:
            json.dump(obj, f, indent=1, sort_keys=True)
        f.write('\n')


COSTS = load('costs.json', {})
PRICES = load('prices.json', {'ppi': {}, 'wage': {'nat': {}}, 'updated': None})
REGIONS = load('regions.json', {'states': {}, 'areas': {}})

STATE_FIPS = {'01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY'}
STATE_NAMES = {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware', 'DC': 'District of Columbia', 'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming'}
SOCS = sorted({v[0] for v in COSTS.get('trades', {}).values()})


# ---------------------------------------------------------------- PPI
def update_ppi():
    ids = sorted(COSTS.get('ppi', {}).keys())
    key = os.environ.get('BLS_API_KEY', '').strip()
    url = 'https://api.bls.gov/publicAPI/v2/timeseries/data/' if key else 'https://api.bls.gov/publicAPI/v1/timeseries/data/'
    start = 2024
    old = PRICES.get('ppi', {})
    new = {}
    chunk = 50 if key else 25
    for i in range(0, len(ids), chunk):
        body = {'seriesid': ids[i:i + chunk], 'startyear': str(start), 'endyear': str(TODAY.year)}
        if key:
            body['registrationkey'] = key
        raw = fetch(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
        res = json.loads(raw)
        if res.get('status') != 'REQUEST_SUCCEEDED':
            raise RuntimeError(f"BLS API: {res.get('status')} {res.get('message')}")
        for m in res.get('message') or []:
            if m:
                log(f'BLS note: {m}')
        for s in res['Results']['series']:
            sid = s['seriesID']
            hist = {}
            for d in s.get('data', []):
                if not re.fullmatch(r'M(0[1-9]|1[0-2])', d.get('period', '')):
                    continue
                try:
                    v = float(d['value'])
                except Exception:
                    continue
                if v > 0:
                    hist[f"{d['year']}-{d['period'][1:]}"] = v
            if not hist:
                log(f'PPI {sid}: no data returned, keeping previous')
                if sid in old:
                    new[sid] = old[sid]
                continue
            # sanity: reject a series whose latest month jumps more than 35% from the month before
            ks = sorted(hist)
            if len(ks) > 1 and abs(hist[ks[-1]] / hist[ks[-2]] - 1) > 0.35:
                log(f'PPI {sid}: latest month moved more than 35%, keeping previous')
                if sid in old:
                    new[sid] = old[sid]
                continue
            new[sid] = {'t': COSTS['ppi'].get(sid, sid), 'h': hist, 'latest': ks[-1]}
    if len(new) < len(ids) * 0.6:
        raise RuntimeError(f'only {len(new)} of {len(ids)} PPI series came back')
    PRICES['ppi'] = new
    latest = max(v['latest'] for v in new.values())
    log(f'PPI: {len(new)} series, latest month {latest}')


# ---------------------------------------------------------------- OEWS wages
def num(v):
    if v is None:
        return None
    s = str(v).strip().replace(',', '')
    if s in ('', '*', '**', '#', '~', 'N/A', 'nan'):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def read_xlsx_rows(data):
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    ws = wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    head = None
    for r in rows:
        cells = [str(c).strip().upper() if c is not None else '' for c in r]
        if head is None:
            if 'OCC_CODE' in cells or any('MSA' in c or 'COUNTY' in c for c in cells):
                head = cells
            continue
        yield dict(zip(head, r))


def fetch_zipfile(url):
    raw = fetch(url)
    if raw[:2] != b'PK':
        raise RuntimeError(f'{url}: not a zip/xlsx file (got {raw[:40]!r})')
    return raw


def oews_zip(kind, year):
    yy = str(year)[-2:]
    err = None
    for base in ('https://www.bls.gov/oes/special-requests/', 'https://www.bls.gov/oes/special.requests/'):
        try:
            return fetch_zipfile(f'{base}oesm{yy}{kind}.zip')
        except Exception as e:
            err = e
    raise err


def parse_oews(raw, keep):
    z = zipfile.ZipFile(io.BytesIO(raw))
    names = [n for n in z.namelist() if n.lower().endswith('.xlsx') and 'field' not in n.lower() and 'desc' not in n.lower()]
    out = {}
    for r in (row for n in names for row in read_xlsx_rows(z.read(n))):
        occ = str(r.get('OCC_CODE') or '').strip()
        if occ not in keep:
            continue
        ig = str(r.get('I_GROUP') or 'cross-industry').lower()
        if 'cross' not in ig:
            continue
        own = str(r.get('OWN_CODE') or '1235').strip()
        if own not in ('1235', '123', ''):
            pass
        area = str(r.get('AREA') or '').strip()
        hm = num(r.get('H_MEDIAN'))
        if hm is None:
            am = num(r.get('A_MEDIAN'))
            hm = am / 2080 if am else None
        if hm is None:
            continue
        out.setdefault(area, {})[occ] = round(hm, 2)
        out[area]['_n'] = str(r.get('AREA_TITLE') or '').strip()
        st = str(r.get('PRIM_STATE') or '').strip()
        if st:
            out[area]['_st'] = st
    return out


def update_wages():
    """National medians for the base years and the newest year, plus state and metro medians for the newest year."""
    nat = PRICES.setdefault('wage', {}).setdefault('nat', {})
    want_years = sorted(set(COSTS.get('wageBase', {}).values()))
    newest = None
    for y in range(TODAY.year - 1, TODAY.year - 4, -1):
        try:
            raw = oews_zip('nat', y)
        except Exception as e:
            log(f'OEWS national {y}: not available ({e})')
            continue
        p = parse_oews(raw, set(SOCS))
        vals = next(iter(p.values()), {})
        nat[str(y)] = {k: v for k, v in vals.items() if not k.startswith('_')}
        newest = newest or y
        log(f'OEWS national {y}: {len(nat[str(y)])} trades')
        if all(str(w) in nat for w in want_years) and newest:
            break
    for y in want_years:
        if str(y) not in nat:
            try:
                p = parse_oews(oews_zip('nat', y), set(SOCS))
                nat[str(y)] = {k: v for k, v in next(iter(p.values()), {}).items() if not k.startswith('_')}
            except Exception as e:
                log(f'OEWS national {y}: {e}')
    if not newest:
        raise RuntimeError('no OEWS national file found')
    PRICES['wage']['year'] = newest
    # state and metro files for the newest year
    st = parse_oews(oews_zip('st', newest), set(SOCS))
    ma = parse_oews(oews_zip('ma', newest), set(SOCS))
    if len(st) < 45 or len(ma) < 300:
        raise RuntimeError(f'OEWS area files look incomplete ({len(st)} states, {len(ma)} metro areas)')
    states = REGIONS.setdefault('states', {})
    for area, v in st.items():
        fips = area[-2:] if len(area) >= 2 else ''
        ab = STATE_FIPS.get(fips) or STATE_FIPS.get(area.zfill(7)[:2])
        if not ab:
            # OEWS state AREA codes are the 2-digit FIPS (sometimes padded)
            ab = STATE_FIPS.get(area.lstrip('0').zfill(2))
        if not ab:
            continue
        s = states.setdefault(ab, {'n': STATE_NAMES[ab]})
        s['w'] = {k: x for k, x in v.items() if not k.startswith('_')}
    areas = REGIONS.setdefault('areas', {})
    for area, v in ma.items():
        a = areas.setdefault(area.zfill(7), {})
        a['n'] = v.get('_n', '')
        if v.get('_st'):
            a['st'] = v['_st'].split('-')[0]
        a['w'] = {k: x for k, x in v.items() if not k.startswith('_')}
    REGIONS['wageYear'] = newest
    log(f'OEWS {newest}: {len(st)} states, {len(ma)} metro and rural areas')


# ---------------------------------------------------------------- ZIP -> county -> OEWS area
def update_geo(year):
    yy = str(year)
    # County -> OEWS area
    defs = None
    for y in (year, year - 1):
        for base in ('https://www.bls.gov/oes/', 'https://www.bls.gov/oes/special-requests/'):
            try:
                defs = fetch_zipfile(f'{base}area_definitions_m{y}.xlsx')
                break
            except Exception:
                continue
        if defs:
            break
    if not defs:
        raise RuntimeError('OEWS area definitions file not found')
    county_area = {}
    heads_logged = False
    for r in read_xlsx_rows(defs):
        keys = {str(k).upper(): v for k, v in r.items() if k}
        if not heads_logged:
            log('Area definitions columns: ' + ', '.join(keys))
            heads_logged = True
        stf = next((v for k, v in keys.items() if 'FIPS' in k and 'STATE' in k), None) or next((v for k, v in keys.items() if k.startswith('FIPS')), None)
        cty = next((v for k, v in keys.items() if 'COUNTY CODE' in k or k == 'COUNTY'), None)
        area = next((v for k, v in keys.items() if ('MSA CODE' in k or 'AREA CODE' in k or 'BOS CODE' in k) and v), None)
        if stf is None or cty is None or area is None:
            continue
        try:
            fips = f'{int(float(stf)):02d}{int(float(cty)):03d}'
        except Exception:
            continue
        county_area[fips] = str(int(float(area))).zfill(7)
    if len(county_area) < 2500:
        raise RuntimeError(f'area definitions parsed only {len(county_area)} counties')
    # ZCTA -> county with the most land
    rel = fetch('https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt').decode('utf-8-sig')
    best = {}
    rd = csv.DictReader(io.StringIO(rel), delimiter='|')
    for r in rd:
        z = (r.get('GEOID_ZCTA5_20') or '').strip()
        c = (r.get('GEOID_COUNTY_20') or '').strip()
        if len(z) != 5 or len(c) != 5:
            continue
        land = float(r.get('AREALAND_PART') or 0)
        if z not in best or land > best[z][1]:
            best[z] = (c, land)
    if len(best) < 30000:
        raise RuntimeError(f'ZCTA file parsed only {len(best)} ZIP codes')
    shards = {}
    miss = 0
    for z, (c, _) in best.items():
        st = STATE_FIPS.get(c[:2])
        if not st:
            continue
        a = county_area.get(c)
        if not a:
            miss += 1
        shards.setdefault(z[:2], {})[z] = [st, a or '']
    for k, v in shards.items():
        save(f'zip/{k}.json', v, compact=True)
    REGIONS['zipYear'] = yy
    log(f'ZIP lookup: {len(best)} ZIP codes in {len(shards)} files ({miss} without a metro match use state data)')


# ---------------------------------------------------------------- BEA regional price parities
def bea_csv(name):
    raw = fetch_zipfile(f'https://apps.bea.gov/regional/zip/{name}.zip')
    z = zipfile.ZipFile(io.BytesIO(raw))
    rows = []
    for fn in z.namelist():
        if not fn.lower().endswith('.csv') or 'definition' in fn.lower() or 'footnote' in fn.lower():
            continue
        text = z.read(fn).decode('latin-1')
        part = list(csv.DictReader(io.StringIO(text)))
        log(f'BEA {name}/{fn}: {len(part)} rows; descriptions: ' + '; '.join(sorted({str(r.get("Description", "")).strip() for r in part})[:8]))
        rows += part
    return rows


def rpp_table(rows):
    years = [k for k in rows[0].keys() if k and k.strip().isdigit()]
    out = {}
    for r in rows:
        d = str(r.get('Description', '')).strip().lower()
        if 'rpp' not in d and 'price parit' not in d:
            continue
        if 'all items' in d:
            code = '1'
        elif d.endswith('goods') or ': goods' in d:
            code = '2'
        else:
            continue
        g = str(r.get('GeoFIPS', '')).strip().strip('"').strip()
        val, yr = None, None
        for y in sorted(years, reverse=True):
            v = num(r.get(y))
            if v:
                val, yr = v, y
                break
        if val:
            out.setdefault(g, {})['all' if code == '1' else 'goods'] = val
            out[g]['y'] = yr
    return out


def update_rpp():
    st = rpp_table(bea_csv('SARPP'))
    ma = rpp_table(bea_csv('MARPP'))
    new_st = {}
    for g, v in st.items():
        ab = STATE_FIPS.get(g[:2])
        if ab and g.endswith('000'):
            new_st[ab] = v
    if len(new_st) < 45:
        raise RuntimeError(f'RPP parsed only {len(new_st)} states')
    vals = sorted(v.get('all', 0) for v in new_st.values())
    if vals[0] < 70 or vals[-1] > 130:
        raise RuntimeError(f'RPP values out of range ({vals[0]}..{vals[-1]}), not a price parity table')
    for ab, v in new_st.items():
        REGIONS['states'].setdefault(ab, {'n': STATE_NAMES[ab]})['rpp'] = v
    m = 0
    for code, a in REGIONS.get('areas', {}).items():
        a.pop('rpp', None)
        cbsa = code[-5:]
        if cbsa in ma and 70 < ma[cbsa].get('all', 0) < 160:
            a['rpp'] = ma[cbsa]
            m += 1
    REGIONS['rppYear'] = max(v.get('y', '') for v in new_st.values())
    log(f'RPP: {len(new_st)} states, {m} metro areas, year {REGIONS["rppYear"]}, states range {vals[0]}..{vals[-1]}')


def main():
    status = {}
    for name, fn in (('ppi', update_ppi), ('wages', update_wages), ('rpp', update_rpp)):
        try:
            fn()
            status[name] = 'ok'
        except Exception as e:
            status[name] = f'failed: {e}'
            log(f'{name} FAILED, keeping previous data: {e}')
    try:
        if REGIONS.get('zipYear') is None or TODAY.month == 6 or os.environ.get('FORCE_GEO'):
            update_geo(PRICES.get('wage', {}).get('year') or TODAY.year - 1)
        status['geo'] = 'ok'
    except Exception as e:
        status['geo'] = f'failed: {e}'
        log(f'geo FAILED, keeping previous data: {e}')
    PRICES['updated'] = TODAY.isoformat()
    PRICES['status'] = status
    save('prices.json', PRICES)
    save('regions.json', REGIONS, compact=True)
    save('update-log.json', {'date': TODAY.isoformat(), 'status': status, 'log': LOG})
    if all(v != 'ok' for v in status.values()):
        sys.exit(1)


if __name__ == '__main__':
    main()
