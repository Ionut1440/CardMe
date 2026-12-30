"""CardMe - collects the weekly offers from the stores' own websites, once a day (GitHub Actions).
Writes docs/oferte/<store>.json + docs/oferte/index.json. If a store cannot be read, its previous file is kept.
Leaflets (Lidl, La Doi Pasi): a price is kept only when it is certain which product it belongs to."""
import concurrent.futures as cf
import datetime as dt
import html
import json
import math
import pathlib
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'oferte'
UA = {'User-Agent': 'CardMe/1.0 (personal offers list)', 'Accept-Language': 'ro'}
NOW = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=2)
TODAY = NOW.date().isoformat()


def get(url, timeout=60):
    for attempt in (1, 2):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception:
            if attempt == 2:
                raise


def text(url):
    return get(url).decode('utf-8', 'replace')


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s or '') if unicodedata.category(c) != 'Mn').lower()


def ws(s):
    return re.sub(r'\s+', ' ', html.unescape(str(s or '')).replace('\u00ad', '')).strip()


def num(s):
    return float(str(s).replace('.', '').replace(',', '.')) if ',' in str(s) else float(s)


# ---------- categories (keys known by the app) ----------
CATS = [
    ('casa', r'electrocasnic|\bled\b|textil|decorat|mobil|unelte|pijama|sosete|lumanar|tigaie|\boala\b|pahare|farfuri|cutit|baterii|\bbec\b|trotinet|microfon|bluetooth|televizor|brazi|glob\b|asternut|prosop de baie'),
    ('animale', r'pentru (caini|pisici)|\bcaini\b|\bpisici\b|pedigree|whiskas|felix|purina|pet shop|animale'),
    ('copii', r'scutec|pampers|bebe|jucari|lapte praf|\bplus\b.*cm|trenulet|papusa'),
    ('curatenie', r'detergent|balsam (de|pentru) rufe|inalbitor|hartie igienica|prosoape|servetele|odorizant|curatenie|curatare|curatat|vase\b|\bsaci\b|burete|dezinfect|glade|domestos|ariel|persil|lenor|cif\b|fairy|folie'),
    ('ingrijire', r'sampon|gel de dus|deodorant|antiperspirant|sapun|pasta de dinti|periut|crema de (fata|maini|corp)|\bcrema hidrat|cosmetic|ingrijire|absorbant|parfum|after ?shave|ras\b|lotiune|machiaj|ruj|vopsea de par|nivea|dove\b|colgate|vaseline|fixodent|tampoane|igiena'),
    ('congelate', r'congelat|inghetat|pizza'),
    ('peste', r'\bpeste\b|somon|\bton\b|\bton in|hering|macrou|sardin|creveti|fructe de mare|icre|dorada|pastrav|\bcrap\b|cod\b'),
    ('mezeluri', r'salam|sunca|carnat|parizer|crenvurst|mezel|bacon|prosciutto|cabanos|pate\b|pastrama|kaizer|muschi file|chorizo'),
    ('carne', r'\bpui\b|porc\b|\bvita\b|curcan|\bcarne|cotlet|ceafa|pulpe|\bmici\b|piept de|coaste|\brata\b|\bmiel\b|carnuri'),
    ('alcool', r'\bvin\b|\bbere\b|vodka|vodca|whisk|\bgin\b|\brom\b|lichior|spumant|prosecco|sampanie|tuica|palinca|coniac|cognac|aperitiv|cidru|brandy|alcoolic|vermut|tequila|efervescent'),
    ('bauturi', r'\bsuc\b|\bapa\b|racoritoare|\bcola\b|coca|pepsi|fanta|sprite|cafea|\bceai\b|nectar|energizant|bautur|capsule|espresso|limonad|necarbogaz|carbogaz'),
    ('dulciuri', r'ciocolat|biscuit|bomboan|napolitan|chips|snack|covrig|alune|jeleu|praline|croissant|prajitur|desert|baton|\btort\b|popcorn|pufulet|fistic|\bnuci\b|caju|seminte|stick|marshmallow|turta|macarons|guma|rulada|crackers|dulciuri|budinca|acadel|halva|drajeuri'),
    ('lactate', r'lapte|iaurt|branza|cascaval|\bunt\b|smantana|telemea|mozzarella|\boua\b|kefir|lactat|mascarpone|frisca|parmezan|gouda|\bsana\b|cheddar|camembert|\bbrie\b|margarina|ricotta'),
    ('paine', r'\bpaine|bagheta|cozonac|\bchifl|lipie|franzela|placinta|patiser|brutar|toast|foietaj|foitaj'),
    ('fructe', r'\bmere\b|banane|portocal|clementin|mandarin|lamai|limes|struguri|capsuni|\bkiwi\b|ananas|avocado|rosii|cartof|ceap|usturoi|morcov|ardei|castravet|salata|ciuperc|varza|broccoli|conopida|dovlec|vinete|legume|fructe|\bpere\b|\brodi|mango|pomelo|grapefruit|spanac|telina|floare|flori|buchet'),
]
CATS = [(k, re.compile(rx)) for k, rx in CATS]
SURE = [(k, re.compile(rx)) for k, rx in [            # looked at first: words that say what it is, whatever else is in the name
    ('animale', r'^(hrana (uscata|umeda)|recompense) .*(cain|\bcani\b|pisic)'),
    ('casa', r'^(bol|cos|set x? ?\d* ?tavi\w*|caserola) (?!cu )'),
    ('paine', r'^cozonac'),
    ('bauturi', r'^apa (?!micelar|termal|oxigenat|de (toaleta|parfum|gura|calcat|colonie))'),
    ('dulciuri', r'^(panett?one|torta|tiramisu|piscot|arahide|migdale)'),
    ('peste', r'^(hering|sardelut|sprot|midii|biban)'),
    ('lactate', r'^(gorgonzola|parm+igg?iano|grana padano|camembert)'),
    ('mezeluri', r'^(bresaola|jamon|jambon)'),
    ('fructe', r'^(pepene|pastarnac|sfecla|sparanghel|telina)'),
    ('alcool', r'jagermeister'),
]]


def category(name, hint=''):
    n, h = norm(name), norm(hint)
    if not n.startswith('sos '):
        for k, rx in SURE:
            if rx.search(n):
                return k
    if re.search(r'conserv|muraturi|\bsos\b|\bsupa\b', n):
        return 'bacanie'
    for k, rx in CATS:
        if rx.search(n):
            return k
    for k, rx in CATS:
        if rx.search(h):
            return k
    return 'bacanie'


def item(i, name, price, unit='', old=None, card=False, base=None, frm='', to='', img='', hint='', url='', page=None):
    """price = what you pay; card = only with the store's card (base = the price without the card)."""
    price = round(float(price), 2)
    o = {'i': str(i), 'n': ws(re.sub(r'\s*Disponibil din [\d.]+', '', name)), 'p': price, 'c': category(name, hint)}
    if ws(unit):
        o['u'] = ws(unit)
    if old and float(old) > price:
        o['o'] = round(float(old), 2)
        o['d'] = int(100 * (1 - price / float(old)) + 1e-6)
    if card:
        o['k'] = 1
        if base and float(base) > price:
            o['b'] = round(float(base), 2)
    if frm:
        o['f'] = frm[:10]
    if to:
        o['t'] = to[:10]
    if img:
        o['m'] = img
    if url:
        o['l'] = url
    if page:
        o['g'] = page
    return o


def json_after(src, pos):
    return json.JSONDecoder().raw_decode(src[pos:])[0]


# ---------- Kaufland: the offers page carries all its products as JSON ----------
def kaufland():
    out = {}
    for week in ('current', 'next'):
        src = text(f'https://www.kaufland.ro/oferte/prezentare-generala-oferte.html?kloffer-week={week}')
        for m in re.finditer(r"window\.SSR\['[^']+'\] = (?=\{)", src):
            o = json_after(src, m.end())
            if o.get('component') != 'OfferTemplate':
                continue
            for cyc in o['props']['offerData']['cycles']:
                for cat in cyc['categories']:
                    for x in cat['offers']:
                        reg, loy = x.get('formattedPrice'), x.get('loyaltyFormattedPrice')
                        if not (reg or loy):
                            continue
                        name = ws(x['title'])
                        sub = ws((x.get('subtitle') or '').split('\n')[0])
                        if sub and norm(sub) not in norm(name) and not re.match(r'(diverse|calitatea|\d)', norm(sub)):
                            name += ', ' + sub
                        old = x.get('loyaltyFormattedOldPrice') if loy else x.get('formattedOldPrice')
                        out[x['offerId']] = item(
                            'k' + x['offerId'], name, num(loy or reg), x.get('unit', ''), num(old) if old else None,
                            bool(loy), num(reg) if loy and reg else None, x['dateFrom'], x['dateTo'], x.get('listImage', ''),
                            re.sub(r'\s+\d\d\.\d\d\..*', '', cat['displayName']))
    return list(out.values()), 'https://www.kaufland.ro/oferte/prezentare-generala-oferte.html'


# ---------- Penny: product data embedded in each page of the weekly category ----------
def nuxt(src):
    d = json.loads(re.search(r'id="__NUXT_DATA__"[^>]*>(.*?)</script>', src, re.S).group(1))

    def res(i, depth=0):
        v = d[i] if isinstance(i, int) and not isinstance(i, bool) and i >= 0 else i
        if depth > 6:
            return None
        if isinstance(v, dict):
            return {k: res(x, depth + 1) for k, x in v.items()}
        if isinstance(v, list):
            return [res(x, depth + 1) for x in v]
        return v
    prods = [res(i) for i, v in enumerate(d) if isinstance(v, dict) and 'price' in v and 'sku' in v and 'name' in v]
    pages = max([res(v['pages']) or 1 for v in d if isinstance(v, dict) and 'pages' in v and 'facets' in v] or [1])
    return prods, pages


def penny():
    idx = text('https://www.penny.ro/oferte')
    slugs = sorted(set(re.findall(r'/categorie/(oferte-site-kw-\d+)(?=["?])', idx)))
    if not slugs:
        slugs = sorted(set(re.findall(r'/categorie/(oferte-site-kw-\d+)</loc>', text('https://www.penny.ro/sitemap.xml'))))
    out = {}
    for slug in slugs:
        base = 'https://www.penny.ro/categorie/' + slug
        prods, pages = nuxt(text(base))
        with cf.ThreadPoolExecutor(3) as ex:
            for more, _ in ex.map(lambda p: nuxt(text(f'{base}?page={p}')), range(2, pages + 1)):
                prods += more
        for x in prods:
            pr = x['price']
            loy, reg = pr.get('loyalty') or {}, pr.get('regular') or {}
            val = loy.get('value') or reg.get('value')
            if not val:
                continue
            old = reg.get('value') if loy.get('value') else (pr.get('crossed') or 0)
            unit = ws(f"{x.get('amount', '')} {x.get('volumeLabelShort', '')}")
            nm = ws(x['name'])
            nm = nm.capitalize() if nm.isupper() else nm
            imgs = x.get('images') or ['']
            out[x['sku']] = item('p' + x['sku'], nm, val / 100, unit, old / 100 if old else None, bool(loy.get('value')), None,
                                 pr.get('validityStart') or '', pr.get('validityEnd') or '', re.sub(r'\.(\w+)$', r'-medium.\1', imgs[0]), x.get('category', ''))
    return list(out.values()), 'https://www.penny.ro/oferte'


# ---------- Auchan: the shop's public catalogue, only the national-leaflet products with a real discount ----------
def auchan():
    """everything reduced on auchan.ro: each department, biggest reduction first, until the reductions end"""
    api = 'https://www.auchan.ro/api/catalog_system/pub/'
    skip = {'Servicii', 'Excludere pungi', 'Nomenclator offline', 'Sarbatoarea Pastelui'}
    deps = [d['id'] for d in json.loads(get(api + 'category/tree/1')) if d['name'] not in skip]

    def page(q, k):
        for wait in (1, 3, 8, 0):                      # the shop's site fails now and then; asking again works
            try:
                return json.loads(get(f'{api}products/search?{q}&O=OrderByBestDiscountDESC&_from={k * 50}&_to={k * 50 + 49}'))
            except Exception:
                if not wait:
                    raise
                time.sleep(wait)

    def department(q):
        out = {}
        for k in range(50):                            # the shop gives at most 2500 products per question
            prods, some = page(q, k), False
            for x in prods:
                it = x['items'][0]
                o = it['sellers'][0]['commertialOffer']
                if not o['Price'] or o['ListPrice'] <= o['Price']:
                    continue
                some = True
                if not o.get('AvailableQuantity'):
                    continue
                to = (o.get('PriceValidUntil') or '')[:10]
                img = (it.get('images') or [{}])[0].get('imageUrl', '')
                out[x['productId']] = item('a' + x['productId'], x['productName'], o['Price'], '', o['ListPrice'], False, None, '',
                                           '' if to.startswith('20') and to > '2090' else to,
                                           re.sub(r'(/ids/\d+)/', r'\1-240-240/', img), ' '.join(x['categories'][-1:]), x.get('link', ''))
            if not some or len(prods) < 50:
                break
        return out
    out = {}
    with cf.ThreadPoolExecutor(4) as ex:
        for d in ex.map(department, ['fq=productClusterIds:11663'] + [f'fq=C:/{d}/' for d in deps]):
            out.update(d)
    return [x for x in out.values() if x.get('d')], 'https://www.auchan.ro/promotii'


# ---------- leaflets (PDF with real text): product name <-> price by position, checked with the unit price ----------
def spans(page):
    import pymupdf
    text_only = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES      # the pictures are not needed and make it slow
    out = []
    for b in page.get_text('dict', flags=text_only)['blocks']:
        for l in b.get('lines', []):
            for s in l['spans']:
                if s['text'].strip():
                    out.append((s['bbox'], s['size'], s['font'], s['text'].strip()))
    return out


QTY = r'(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b'
MUL = {'kg': 1000, 'g': 1, 'l': 1000, 'ml': 1}


def quantities(t):
    # "(5+1) x 0,5 L": the unit price may count the free one or not
    m = re.search(r'\((\d)\s*\+\s*(\d)\)\s*x', t)
    if m:
        return quantities(t.replace(m[0], m[1] + ' x')) + quantities(t.replace(m[0], str(int(m[1]) + int(m[2])) + ' x'))
    return [int(m[0] or 1) * float(m[1].replace(',', '.')) * MUL[m[2]] for m in re.findall(QTY, t, re.I) for m in [(m[0], m[1], m[2].lower())]]


def unit_price(t):
    """price per 1000 g / ml written in the leaflet"""
    m = re.search(r'\b(100|1)\s*(kg|g|l|ml)\s*=\s*(\d+[.,]\d+)', t, re.I)
    if m:
        return float(m[3].replace(',', '.')) * 1000 / (int(m[1]) * MUL[m[2].lower()])
    m = re.search(r'(\d+[.,]\d+)\s*LEI/\s*(KG|L)\b', t)
    if m:
        return float(m[1].replace(',', '.'))
    m = re.search(r'pre[tțţ]\s*/\s*(kg|l)\s+(\d+[.,]\d+)', t, re.I)
    return float(m[2].replace(',', '.')) if m else None


def gap(a, b):
    dx = max(0, a[0] - b[2], b[0] - a[2])
    dy = max(0, a[1] - b[3], b[1] - a[3])
    return math.hypot(dx, dy)


def union(a, b):
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


def pair(names, prices, reach, loose):
    """names: [{box, text}], prices: [{box, p, extra}] -> certain pairs only.
    ok = the unit price printed under the product confirms the price; otherwise both must be each other's nearest."""
    def check(n, p):
        u = unit_price(n['text'] + ' ' + p.get('note', ''))
        if not u:
            return None
        qs = quantities(re.sub(r'\b(100|1)\s*(kg|g|l|ml)\s*=.*|pre[tțţ]\s*/.*', '', n['text'], flags=re.I))
        if not qs:
            return None
        return any(abs(u * q / 1000 - p['p']) <= max(.02, .012 * p['p']) for q in qs)
    cand = []
    for i, n in enumerate(names):
        for j, p in enumerate(prices):
            g = gap(n['box'], p['box'])
            if g <= reach:
                cand.append((g, i, j, check(n, p)))
    used_n, used_p, out = set(), set(), []
    for g, i, j, ok in sorted(c for c in cand if c[3]):
        if i not in used_n and j not in used_p:
            used_n.add(i); used_p.add(j); out.append((names[i], prices[j], True))
    while True:                                 # each certain pair leaves fewer candidates for the others
        rest = [c for c in cand if c[3] is None and c[0] <= loose and c[1] not in used_n and c[2] not in used_p]
        for g, i, j, _ in sorted(rest, key=lambda c: c[0]):
            other = [c[0] for c in rest if (c[1] == i) != (c[2] == j)]
            if not other or min(other) > g * 1.6 + 6:
                used_n.add(i); used_p.add(j); out.append((names[i], prices[j], False))
                break
        else:
            break
    return out


def text_blocks(spans_, dx, up, down, is_name, stop=False):
    """product texts: lines with the same left edge, one under the other"""
    blocks = []
    for box, size, font, t in sorted(spans_, key=lambda s: (s[0][1], s[0][0])):
        bold = is_name(font)
        near = [b for b in blocks if abs(b['box'][0] - box[0]) < dx and up < box[1] - b['box'][3] < down and not (stop and bold and b['det'])]
        if near:
            b = min(near, key=lambda b: abs(box[1] - b['box'][3]))
            b['box'] = union(b['box'], box)
        else:
            b = {'box': tuple(box), 'nm': [], 'det': []}
            blocks.append(b)
        b['nm' if bold else 'det'].append(t)
    return [{'box': b['box'], 'nm': b['nm'], 'name': title_case(ws(' '.join(b['nm']))), 'text': ' \n '.join(b['det'])} for b in blocks if b['nm']]


def dates_ro(t, year_from):
    """'de duminica, 27.12 pana joi, 31.12' -> ISO dates"""
    m = re.search(r'(\d\d)\.(\d\d)\D+?(\d\d)\.(\d\d)', t)
    if not m:
        return None
    y, mo = int(year_from[:4]), int(year_from[5:7])
    iso = [f'{y + (1 if int(b) < mo - 6 else 0) - (1 if int(b) > mo + 6 else 0)}-{b}-{a}' for a, b in ((m[1], m[2]), (m[3], m[4]))]
    return iso if iso[0] <= iso[1] else None


def title_case(t):
    """LET'S HAVE A PARTY Pufuleti -> Let's Have A Party Pufuleti"""
    return ' '.join(w[0] + w[1:].lower() if len(w) > 1 and w.isupper() else w for w in t.split())


def lidl():
    import pymupdf
    src = text('https://www.lidl.ro/c/cataloage-online/s10019911')
    slugs = sorted(set(re.findall(r'/l/ro/cataloage/(catalogul-saptamanal-[a-z0-9-]+)/', src)))
    out, link = [], 'https://www.lidl.ro/c/cataloage-online/s10019911'
    for slug in slugs:
        fl = json.loads(get(f'https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier={slug}&region_id=0'))['flyer']
        frm, to = fl['offerStartDate'], fl['offerEndDate']
        if to < TODAY:
            continue
        doc = pymupdf.open(stream=get(fl['pdfUrl'], 120), filetype='pdf')
        for pi, page in enumerate(doc):
            sp = spans(page)
            banners = [(s[0], dates_ro(s[3], frm)) for s in sp if s[1] > 9 and re.search(r'\d\d\.\d\d.* p[aâ]n[aă] .*\d\d\.\d\d', s[3])]
            banners = [b for b in banners if b[1]]
            prices = []
            for box, size, font, t in sp:
                m = re.fullmatch(r'(\d{1,4}),(\d\d)\*?', t.replace(' ', ''))
                if m and 'Price' in font and size > 22:
                    # the glyph box is taller than the digits
                    h = box[3] - box[1]
                    prices.append({'box': (box[0], box[1] + h * .1, box[2], box[3] - h * .1), 'p': float(f'{m[1]}.{m[2]}')})
            olds = [(b, float(t.replace(',', '.'))) for b, sz, f, t in sp if re.fullmatch(r'\d{1,4},\d\d', t) and 'Price' not in f and sz < 22]
            pct = [(b, int(t[1:-1])) for b, sz, f, t in sp if re.fullmatch(r'-\d\d?%', t) and sz < 40]
            plus = [b for b, sz, f, t in sp if 'Cu Lidl Plus' in t]
            for p in prices:
                for ob, ov in sorted(olds, key=lambda x: gap(x[0], p['box'])):
                    if gap(ob, p['box']) > 45:
                        break
                    hit = [qb for qb, q in pct if ov > p['p'] and abs(100 * (1 - p['p'] / ov) - q) <= 1.3 and gap(qb, p['box']) < 45]
                    if hit:
                        p['old'] = ov
                        p['plus'] = any(gap(b, hit[0]) < 14 for b in plus)
                        break
            # product text: bold lines (name) followed by regular lines (details), same left edge
            names = text_blocks([s for s in sp if 'CondPro' in s[2] and 6.9 < s[1] < 14], 4, -5, 7, lambda f: 'Bold' in f, True)
            for n, p, sure in pair(names, prices, 75, 60):
                det = [d for d in n['text'].split(' \n ') if d and '=' not in d and 'solid' not in norm(d)]
                q = next((d for d in det if re.search(QTY + r'|\bper\b|\bbuc|\bset\b|role|spăl', d, re.I)), '')
                above = [b for b in banners if b[0][1] < p['box'][1] and b[0][0] < p['box'][2] and p['box'][0] < b[0][2]] or banners[:1]
                per = max(above, key=lambda b: b[0][1])[1] if above else (frm, to)
                if len(n['name']) < 3 or re.search(r'reducere|cumperi|gratis', norm(n['name'])):
                    continue
                out.append(item(f'l{slug[-14:]}-{pi + 1}-{len(out)}', n['name'], p['p'], q.rstrip('*'), p.get('old'), p.get('plus', False), None,
                                per[0], per[1], '', '', f'https://www.lidl.ro/l/ro/cataloage/{slug}/view/flyer/page/{pi + 1}', pi + 1))
                out[-1]['_sure'] = sure
    return out, link


def ladoipasi():
    import pymupdf
    src = text('https://www.la-doi-pasi.ro/rasfoieste-catalog')
    pdf = re.search(r'/var/uploads/offer/[^"\' ]+\.pdf', src).group(0)
    doc = pymupdf.open(stream=get('https://www.la-doi-pasi.ro' + urllib.parse.quote(pdf), 120), filetype='pdf')
    alltext = '\n'.join(p.get_text() for p in doc)
    m = re.search(r'(\d\d)\s*-\s*(\d\d)\.(\d\d)\.(\d{4})', alltext)
    frm, to = f'{m[4]}-{m[3]}-{m[1]}', f'{m[4]}-{m[3]}-{m[2]}'
    link = 'https://www.la-doi-pasi.ro/oferta-curenta.html'
    out = []
    for pi, page in enumerate(doc):
        sp = list(dict.fromkeys(spans(page)))
        prices = []
        ints = [s for s in sp if 'Baloo' in s[2] and s[1] > 24 and re.fullmatch(r'\d{1,3},', s[3])]
        decs = [s for s in sp if 'Baloo' in s[2] and s[1] > 15 and re.fullmatch(r'\d\d', s[3])]
        for a in ints:
            near = [d for d in decs if -25 < d[0][0] - a[0][2] < 12 and abs(d[0][1] - a[0][1]) < 25]
            if len(near) == 1:
                d = near[0]
                h = a[0][3] - a[0][1]
                box = union((a[0][0], a[0][1] + h * .25, a[0][2], a[0][3] - h * .25), d[0])
                note = ' '.join(s[3] for s in sp if 'CondIt' in s[2] and gap(s[0], box) < 40)
                prices.append({'box': box, 'p': float(a[3][:-1] + '.' + d[3]), 'note': note})
        names = text_blocks([s for s in sp if (('Baloo' in s[2] and 8 <= s[1] <= 12.5) or ('Myriad' in s[2] and 6.4 < s[1] <= 9)) and s[0][1] < 750],
                            5, -12, 9, lambda f: 'Baloo' in f)
        for n, p, sure in pair(names, prices, 190, 130):
            det = [ws(d.strip('• ')) for d in n['text'].split(' \n ')]
            q = next((d for d in det if re.search(QTY, d, re.I) and not re.match(r'pre', norm(d))), '')
            f2, t2 = frm, to
            for v in (re.search(r'(\d\d)\s*-\s*(\d\d)\.(\d\d)\.(\d{4})', x[3]) for x in sp if x[1] > 11 and gap(x[0], p['box']) < 75):
                if v:                                  # a shorter period printed next to this price
                    f2, t2 = f'{v[4]}-{v[3]}-{v[1]}', f'{v[4]}-{v[3]}-{v[2]}'
            only_app = any('APLICA' in x[3] and 'DOAR' in x[3] and 0 < p['box'][1] - x[0][3] < 200 for x in sp)
            if len(n['name']) < 3 or 'aplicatia' in norm(n['name']):   # the banner about their own app is not a product
                continue
            out.append(item(f'd{frm}-{pi + 1}-{len(out)}', n['name'], p['p'], q, None, only_app, None, f2, t2, '', '', link, pi + 1))
            out[-1]['_sure'] = sure
    return out, link


# ---------- Mega Image: the shop's own weekly leaflet on Publitas (their website refuses programs) ----------
def mega(pdf=None):
    import pymupdf
    link, leaf = 'https://view.publitas.com/mega-image', []
    if not pdf:
        src = text(link)
        slug = re.search(r'"slug":"([^"]+)"', src)
        if slug:                                       # the pages themselves, to look through in the app
            for sprd in json.loads(get(f'{link}/{slug[1]}/spreads.json')):
                leaf += [{'s': 'https://view.publitas.com' + q['images']['at600'], 'b': 'https://view.publitas.com' + q['images']['at1600']} for q in sprd['pages']]
        m = re.search(r'"downloadPdfUrl":"([^"]+\.pdf)', src)
        pdf = get(m[1], 180)
    doc = pymupdf.open(stream=pdf, filetype='pdf')

    def period(t):
        m = re.search(r'(\d\d)\.(\d\d)(?:\.(\d{4}))?\s*[-–]\s*(\d\d)\.(\d\d)\.(\d{4})', t)
        if not m:
            return None
        y = m[3] or (str(int(m[6]) - 1) if m[2] > m[5] else m[6])
        return f'{y}-{m[2]}-{m[1]}', f'{m[6]}-{m[5]}-{m[4]}'
    out = []
    for pi, page in enumerate(doc):
        sp = list(dict.fromkeys(spans(page)))
        foot = next((period(s[3]) for s in sp if s[3].startswith('Produsele prezentate') and period(s[3])), None) or period(page.get_text())
        if not foot:
            continue
        prices = []
        pic = page.get_pixmap(dpi=72)

        def connect(box):                              # the green "connect" card drawn right next to the price: only with the shop's card
            x0, y0, x1, y1 = (int(v) for v in (box[2] + 4, box[1], box[2] + 34, box[3] - (box[3] - box[1]) * .3))
            px = [pic.pixel(x, y)[:3] for x in range(max(0, x0), min(pic.width, x1)) for y in range(max(0, y0), min(pic.height, y1))]
            return sum(1 for r, g_, b in px if g_ > 120 and 20 < r < 130 and g_ - r > 45 and 0 <= b - r < 70 and g_ - b > 25) > 150
        ints = [s for s in sp if s[1] > 22 and 'Bebas' in s[2] and re.fullmatch(r'\d{1,3}', s[3])]
        for a in ints:
            h = a[1]
            d = [s for s in sp if 'Bebas' in s[2] and re.fullmatch(r'\d\d', s[3]) and .4 * h < s[1] < .75 * h and -3 < s[0][0] - a[0][2] < 6 and abs(s[0][1] - a[0][1]) < h * .3]
            if len(d) != 1:
                continue
            box = union(a[0], d[0][0])
            near = [s for s in sp if s[1] < 11 and gap(s[0], box) < 9]
            old = [num(s[3]) for s in near if re.fullmatch(r'\d+,\d\d', s[3]) and s[0][3] < a[0][1] + h * .45]
            per = [s[3] for s in near if re.match(r'LEI/', s[3]) and s[0][1] > a[0][1] + h * .4]
            pct = [int(s[3][1:]) for s in sp if re.fullmatch(r'-\d\d', s[3]) and gap(s[0], box) < 30]
            prices.append({'box': box, 'k': connect(box), 'p': float(a[3] + '.' + d[0][3]), 'old': old[0] if len(old) == 1 else None, 'pct': pct,
                           'per': per[0] if per else '', 'note': ' '.join(s[3] for s in sp if re.match(r'\d+,\d\d LEI/(KG|L)\b', s[3]) and s[1] < 11 and gap(s[0], box) < 22 and s[0][1] > a[0][1] + h * .6 and s[0][0] < box[2] + 12)})
        lines = [s for s in sp if 'Bebas' in s[2] and 7.6 < s[1] < 12 and re.search(r'[A-ZĂÂÎȘȚ]{2}|^\d+(?:[.,]\d+)?\s*(?:G|L)$', s[3]) and 'LEI/' not in s[3]]
        # "cheaper when two are bought": kept (marked) only if the printed price for two confirms the price of one
        two = []
        for s in sp:
            if 'AL DOILEA' in s[3] and prices:
                q = min(prices, key=lambda q: gap(s[0], q['box']))
                pairs = [num(x[3].split()[0]) for x in sp if re.match(r'\d+,\d\d LEI/2 BUC', x[3]) and gap(x[0], q['box']) < 40]
                if any(abs(2 * q['p'] - v) <= .021 for v in pairs):
                    q['two'] = True
                else:
                    two.append(q)
        prices = [q for q in prices if not any(q is w for w in two)]

        def orphan(n):                                 # only continues a line above it
            b = n['box']
            return any(-4 < b[1] - s[0][3] < 5 and s[0][0] < b[2] and s[0][2] > b[0] and s[0][1] < b[1] - 3 and s[0][0] < b[0] - 1 for s in lines)
        left = text_blocks(lines, 14, -5, 4, lambda f: True)
        names = [n for n in left if not orphan(n)]
        flip = [((-s[0][2], s[0][1], -s[0][0], s[0][3]), *s[1:]) for s in lines]
        for n in text_blocks(flip, 3, -5, 4, lambda f: True):      # texts lined up on the right
            n['box'] = (-n['box'][2], n['box'][1], -n['box'][0], n['box'][3])
            if len(n['nm']) > 1 and any(orphan(x) and gap(x['box'], n['box']) == 0 for x in left):
                names = [x for x in names if gap(x['box'], n['box']) > 0] + [n]
        for n in names:
            own = [s for s in lines if s[0][0] >= n['box'][0] - 1 and s[0][2] <= n['box'][2] + 1 and s[0][1] >= n['box'][1] - 1 and s[0][3] <= n['box'][3] + 1]
            own.sort(key=lambda s: s[0][1])
            n['text'] = ' '.join(s[3] for s in own)
            first = own[0][3].split(',')[0] if own else ''
            nm = re.sub(r"([’'])S\b", r'\1s', first.title()) + (own[0][3][len(first):].lower() if own else '') + ' ' + ' '.join(s[3] for s in own[1:]).lower()
            nm = re.sub(r'\b(Și|De|Cu|Din|La|Pe|În)\b(?!^)', lambda m: m[0].lower() if m.start() else m[0], ws(nm))
            n['name'] = re.sub(r'\bcal\. ?i\b', 'calitatea I', re.sub(r'\s*/\s*', '/', nm), flags=re.I).strip(' ,/')
        names = [n for n in names if re.search(r'[^\W\d]{3}', n['name']) and not re.search(r'achizi|produselor|promo[tț]i|articole|cump[aă]rat|excep[tț]|al doilea|doar cu card', n['name'], re.I)]
        for n, p, sure in pair(names, prices, 95, 70):
            here = gap(n['box'], p['box'])             # its own price is one of those left out
            if any(gap(n['box'], q['box']) < here for q in two):
                continue
            fits = [q for q in prices if q is not p and unit_price(q['note']) and gap(n['box'], q['box']) < here * 2 + 10
                    and any(abs(unit_price(q['note']) * v / 1000 - q['p']) <= .02 for v in quantities(n['text']))]
            if fits:                                   # two prices suit the same size (two wines of 0.75 l): not certain
                continue
            old = p['old']
            if old and p['pct'] and not p.get('two') and not any(abs(100 * (1 - p['p'] / old) - c) < 1.6 for c in p['pct']):
                old = None
            f, t = foot
            for s in sp:                               # a different period printed next to this price
                v = 5 < s[1] < 8 and s[3].startswith('ÎNTRE') and gap(s[0], p['box']) < 60 and period(s[3])
                if v and not any(gap(s[0], q['box']) < gap(s[0], p['box']) for q in prices):
                    f, t = v
            out.append(item(f'm{f}-{pi + 1}-{len(out)}', n['name'], p['p'], 'kg' if 'KG' in p['per'] else '', old, p['k'], None, f, t, '', '', link, pi + 1))
            if p.get('two'):
                out[-1]['w'] = 1
            elif old and p['pct']:
                out[-1]['d'] = min(p['pct'], key=lambda c: abs(c - out[-1].get('d', 0)))
            out[-1]['_sure'] = sure
    return out, link, [{'n': 'Catalog', 'f': min(x['f'] for x in out), 't': max(x['t'] for x in out), 'l': link, 'pages': leaf}] if leaf and out else []


# ---------- Carrefour: the two food leaflets (Hipermarket, Market); the products are read from the pages, see carrefour.py ----------
def carrefour_offers(cats, texts):
    """the pages are read again only when the leaflets change"""
    f = OUT / 'carrefour.json'
    old = json.loads(f.read_text('utf8')) if f.exists() else {}
    try:
        import carrefour as reader
        key = f'{reader.VERSION} ' + ' '.join(c['l'] for c in cats)
        if old.get('read') == key and old['items']:
            return old['items'], key
        found = {}
        for c, tx in zip(cats, texts):
            for g, (page, offers) in enumerate(zip(c['pages'], reader.read([(p['b'].replace('-at1600', '-at2000'), t) for p, t in zip(c['pages'], tx)], get)), 1):
                head = next((s for s in tx[g - 1].split('\n') if s.isupper() and len(s) > 4), '')
                for q in offers:
                    k = (norm(q['name']), q['p'])
                    if k in found:
                        found[k][1].add(c['n'])
                        continue
                    x = item(f"c{c['f']}-{len(found)}", q['name'], q['p'], q['size'], q['o'], False, None, c['f'], c['t'], '', head, c['l'], g)
                    if q.get('d'):
                        x['d'] = q['d']
                    if q.get('w'):
                        x['w'] = 1
                    found[k] = (x, {c['n']})
        whole = {c['n']: (norm(' '.join(' '.join(tx).split())), [reader.text_prices(t) for t in tx]) for c, tx in zip(cats, texts)}
        for x, shops in found.values():               # only in the leaflet of one kind of shop
            lei, bani = f"{x['p']:.2f}".split('.')
            for n, (words, prices) in whole.items():
                if norm(x['n']) in words and any(x['p'] in v or (lei in d and bani in d) for v, d in prices):
                    shops.add(n)
            if len(shops) < len(cats):
                x['u'] = ' · '.join(filter(None, [x.get('u'), *shops]))
        return [x for x, _ in found.values()], key
    except (ImportError, OSError) as e:               # no picture reader on this computer
        print('carrefour pages not read:', e)
        return [x for x in old.get('items', []) if x.get('l') in [c['l'] for c in cats]], old.get('read', '')


def carrefour():
    src = html.unescape(text('https://carrefour.ro/corporate/cataloage/'))
    cats, texts, seen = [], [], set()
    for m in re.finditer(r'\{"id":\d+,"title":"[^"]*","store_type_id"', src):
        c = json_after(src, m.start())
        a, b = ('-'.join(reversed(c[k].split('-'))) for k in ('start_date', 'end_date'))
        if c['id'] in seen or b < TODAY or not re.search(r'\bMR\b|food', c['title'], re.I) or re.search('nonfood', c['title'], re.I):
            continue
        seen.add(c['id'])
        slug = re.sub(r'/page/\d+.*', '', c['catalog_link'])
        pages, tx = [], []
        for s in json.loads(get(slug + '/spreads.json')):
            for p in s['pages']:
                im = p['images']
                pages.append({'s': 'https://view.publitas.com' + im['at600'], 'b': 'https://view.publitas.com' + im['at1600']})
                tx.append(p.get('text') or '')
        texts.append(tx)
        cats.append({'n': 'Hipermarket' if c['type']['name'] == 'Hipermarket' else ws(c['type']['name']), 'f': a, 't': b, 'l': slug, 'pages': pages})
    if not cats:
        raise RuntimeError('no food leaflet found')
    items, key = carrefour_offers(cats, texts)
    return items, 'https://carrefour.ro/corporate/cataloage', cats, {'read': key}


STORES = {'kaufland': kaufland, 'lidl': lidl, 'penny': penny, 'auchan': auchan, 'ladoipasi': ladoipasi, 'mega': mega, 'carrefour': carrefour}


def run(key):
    f = OUT / f'{key}.json'
    old = json.loads(f.read_text('utf8')) if f.exists() else None
    try:
        data, link, *more = STORES[key]()
        data = [x for x in data if not x.get('t') or x['t'] >= TODAY]
        if not data and key not in ('ladoipasi', 'carrefour'):
            raise RuntimeError('no offers found')
        if '--debug' not in sys.argv:
            for x in data:
                x.pop('_sure', None)
        data.sort(key=lambda x: (-x.get('d', 0), x['n']))
        new = {'updated': NOW.isoformat()[:16], 'link': link, 'items': data}
        if more and more[0]:
            new['catalogs'] = more[0]
        if len(more) > 1:
            new.update(more[1])
        f.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')), 'utf8')
        return key, len(data), 'ok'
    except Exception as e:                      # keep yesterday's file; the app hides what has expired
        return key, len(old['items']) if old else 0, f'KEPT OLD: {type(e).__name__}: {e}'


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    want = [a for a in sys.argv[1:] if a in STORES] or list(STORES)
    with cf.ThreadPoolExecutor(6) as ex:
        res = list(ex.map(run, want))
    for r in res:
        print(*r)
    idx = {k: json.loads((OUT / f'{k}.json').read_text('utf8'))['updated'] for k in STORES if (OUT / f'{k}.json').exists()}
    (OUT / 'index.json').write_text(json.dumps({'checked': NOW.isoformat()[:16], 'stores': idx}), 'utf8')
    if all('KEPT' in r[2] for r in res):
        sys.exit(1)
