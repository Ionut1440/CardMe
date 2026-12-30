"""Carrefour's leaflet is only pictures. Two sources are put together:
- the leaflet's own text says exactly what is written on a page, but not what belongs together;
- the picture reader (tesseract) says where each word and each price box is.
A price is kept only if it is written in the leaflet's own text and suits the printed reduction."""
import concurrent.futures as cf
import csv
import difflib
import io
import os
import re
import subprocess
import unicodedata

import cv2
import numpy as np
from PIL import Image

VERSION = 1             # a new number = the pages are read again

ENV = dict(os.environ, OMP_THREAD_LIMIT='1')


def tess(im):
    b = io.BytesIO(); im.save(b, 'PNG')
    r = subprocess.run(['tesseract', '-', '-', '-l', 'ron', '--psm', '11', 'tsv'], input=b.getvalue(), capture_output=True, env=ENV, check=True).stdout.decode()
    return [[int(w['left']), int(w['top']), int(w['width']), int(w['height']), float(w['conf']), w['text']]
            for w in csv.DictReader(io.StringIO(r), delimiter='\t', quoting=csv.QUOTE_NONE) if w['text'] and w['text'].strip()]


def word(mask,wl):
    # mask: white glyphs = 255 -> dark text on white, with a border, twice the size
    if not mask.any(): return ''
    m=cv2.copyMakeBorder(255-mask,24,24,24,24,cv2.BORDER_CONSTANT,value=255)
    b=io.BytesIO();Image.fromarray(m).save(b,'PNG')
    return subprocess.run(['tesseract','-','-','-l','eng','--psm','8','-c','tessedit_char_whitelist='+wl],input=b.getvalue(),capture_output=True,env=ENV).stdout.decode().strip()
def boxes(a):
    r,g,b=(a[:,:,i].astype(int) for i in range(3))
    red=((r-g>70)&(r-b>45)&(r>105)).astype('uint8')*255
    white=((r>185)&(g>150)&(b>150)).astype('uint8')*255
    # digits are holes in the red: rows/columns closed over them
    n,lab,st,_=cv2.connectedComponentsWithStats(red,connectivity=4)
    out=[]
    for x,y,w,h,ar in st[1:]:
        if not(130<w<520 and 95<h<260 and ar>.45*w*h): continue
        edge=np.concatenate([red[y+3,x+3:x+w-3],red[y+h-4,x+3:x+w-3],red[y+3:y+h-3,x+3],red[y+3:y+h-3,x+w-4]])
        if (edge>0).mean()<.85: continue
        inside=white[y+4:y+h-4,x+4:x+w-4].copy()
        k,l2,s2,_=cv2.connectedComponentsWithStats(inside,connectivity=8)
        big=[i for i in range(1,k) if 58<s2[i][3]<115 and s2[i][2]<90]
        if not big: continue
        top=max(s2[i][3] for i in big); big=sorted([i for i in big if s2[i][3]>top*.88],key=lambda i:s2[i][0])
        rows=[i for i in big if abs(s2[i][1]-s2[big[-1]][1])<9]
        right=max(s2[i][0]+s2[i][2] for i in rows); base=s2[rows[-1]][1]+s2[rows[-1]][3]
        dec=[i for i in range(1,k) if s2[i][0]>=right-6 and 22<s2[i][3]<56 and abs(s2[i][1]+s2[i][3]-base)<9]
        m=lambda ids:np.where(np.isin(l2,ids),255,0).astype('uint8')
        def cut(ids):
            q=m(ids);yy,xx=np.where(q>0);return q[yy.min():yy.max()+1,xx.min():xx.max()+1] if len(yy) else q[:1,:1]*0
        y0=max(0,y-118);tag=a[y0:max(1,y-6),x:x+215]
        dk=((tag.max(axis=2)<95)*255).astype('uint8')
        out.append({'b':[int(v) for v in(x,y,w,h)],'i':word(cut(rows),'0123456789'),'d':word(cut(dec),'0123456789') if dec else '','n':len(rows),'nd':len(dec),'pc':word(dk,'0123456789%-') if dk.any() else '','boxes':len(big)})
    return out

def plain(s): return re.sub(r'[^a-z0-9%&]', '', ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c)))
def like(a, b): return a == b or (len(a) > 2 and difflib.SequenceMatcher(None, a, b).ratio() >= .74)

def text_prices(t):
    t = re.sub(r'\bLEI\b|LEI', '\n', t)
    v = {int(m) / 100 for m in re.findall(r'(?<![\d.,])\d{3,5}(?![\d.,%])', t)}
    d = [m for m in re.findall(r'(?<![\d.,-])\d{1,3}(?![\d.,%])(?!\s*(?:g|kg|l|ml|buc)\b)', t)]
    return v, set(d)

def read_page(pg):
    words = [w for w in pg['dark'] + pg['white']]
    vals, ds = text_prices(pg['text'])
    ok = lambda i, d: round(int(i) + int(d) / 100, 2) in vals or (i in ds and d in ds)
    lei = [w for w in words if plain(w[5]) in ('lei', 'le', 'lel') and 20 < w[3] < 40]
    decs, prices = [], []
    for w in words:
        if re.fullmatch(r'\d\d', w[5]) and 28 < w[3] < 48 and not any(abs(w[0] - q[0]) < 15 and abs(w[1] - q[1]) < 15 and q[5] == w[5] for q in decs):
            if any(abs(l[0] - w[0]) < 25 and 25 < w[1] - l[1] < 60 for l in lei): decs.append(w)
    pcts = [(w[0], w[1], int(m[1])) for w in words if (m := re.fullmatch(r'[-–—]?(\d{1,2})%\S?', w[5])) and 38 < w[3] < 66]
    all_vals = vals | {round(int(a) + int(b) / 100, 2) for a in ds for b in ds if len(b) == 2}
    for w in decs:
        ints = {}
        for q in words:
            if re.fullmatch(r'\d{1,3}', q[5]) and 60 < q[3] < 105 and -6 < w[0] - (q[0] + q[2]) < 40 and abs(q[1] + q[3] - w[1] - w[3]) < 22: ints[q[5]] = q
        near = sorted([p for p in pcts if 40 < w[1] - p[1] < 290 and -30 < w[0] - p[0] < 420], key=lambda p: w[1] - p[1] + abs(w[0] - p[0]) / 3)[:1]
        pc = near[0][2] if near else None
        fit = lambda p: sorted({o for o in all_vals if o > p and abs(100 * (1 - p / o) - pc) <= 1.05}) if pc else []
        good = [i for i in ints if ok(i, w[5])]
        if len(good) == 1:
            p = int(good[0]) + int(w[5]) / 100; left = ints[good[0]][0]
        else:                                    # digits not read well: the only price with these decimals that suits the printed reduction
            c = [v for v in vals if round(v * 100) % 100 == int(w[5]) and fit(v)]
            if len(c) != 1: continue
            p = c[0]; left = w[0] - 55 * len(str(int(p)))
        p = round(p, 2); old = [o for o in fit(p) if o in vals] or fit(p)
        if pc and not old: continue              # the reduction does not confirm it
        prices.append({'p': p, 'o': old[0] if len(old) == 1 else None, 'd': pc, 'x': left, 'y': w[1] + w[3], 'r': w[0] + w[2], 't': w[1] - 45})
    # where each line of the leaflet's own text is
    lines = []
    for ln in dict.fromkeys(l.strip() for l in pg['text'].split('\n')):
        toks = [x for x in ln.split() if plain(x)]
        if not toks or not (re.search(r'[^\W\d]{2}', ln) or re.search(r'\d\s*(g|kg|l|ml)\b', ln, re.I)) or ln == 'LEI': continue
        for a in words:
            if not like(plain(a[5]), plain(toks[0])) or not 14 < a[3] < 75: continue
            cur, hit, box = a, 1, [a[0], a[1], a[0] + a[2], a[1] + a[3]]
            for t in toks[1:]:
                n = [b for b in words if 0 < b[0] - (cur[0] + cur[2]) + 4 < 45 and abs(b[1] + b[3] / 2 - cur[1] - cur[3] / 2) < 18]
                m = [b for b in n if like(plain(b[5]), plain(t))]
                if m: cur = m[0]; hit += 1
                elif n: cur = n[0]
                else: break
                box = [box[0], min(box[1], cur[1]), max(box[2], cur[0] + cur[2]), max(box[3], cur[1] + cur[3])]
            if hit >= max(1, .7 * len(toks)):
                same = [l for l in lines if abs(l['b'][0] - box[0]) < 12 and abs(l['b'][3] - box[3]) < 16]
                if not same: lines.append({'s': ln, 'b': box, 'n': len(toks)})
                elif len(toks) > same[0]['n']: same[0].update(s=ln, b=box, n=len(toks))
    out = []
    for q in prices:
        below = [l for l in lines if q['x'] - 260 < l['b'][0] < q['x'] + 25 and 12 < l['b'][1] - q['y'] < 105]
        right = [l for l in lines if 8 < l['b'][0] - q['r'] < 90 and -45 < l['b'][1] - q['t'] < 60]
        first = min(below + right, key=lambda l: abs(l['b'][1] - (q['y'] if l in below else q['t'])), default=None)
        if not first or not re.search(r'[^\W\d]{3}', first['s']): continue
        blk, last = [first], first
        for l in sorted(lines, key=lambda l: l['b'][1]):
            if l is not first and abs(l['b'][0] - first['b'][0]) < 14 and l['b'][1] > last['b'][1] + 10 and l['b'][1] - last['b'][3] < 34: blk.append(l); last = l
        q.update(first=first, blk=[l['s'] for l in blk], box=first['b']); out.append(q)
    n = {}
    for q in out: n.setdefault(tuple(q['box']), []).append(q)
    res = [v[0] for v in n.values() if len({x['p'] for x in v}) == 1]
    return res, len(decs), len(prices)


def words_in(pg, x0, y0, x1, y1): return [w for w in pg['dark'] + pg['white'] if x0 < w[0] < x1 and y0 < w[1] < y1]

def find_lines(pg):
    words, lines = pg['dark'] + pg['white'], []
    text = re.sub(r'(?m)^\s*(?:[\d ]{1,6}\s*)?LEI(?=\s+[^\W\d])\s*', '', pg['text'])
    paras = [[l.strip() for l in p.split('\n') if l.strip()] for p in re.split(r'\n\s*\n', text)]
    for pi, para in enumerate(paras):
        for li, ln in enumerate(para):
            toks = [x for x in ln.split() if plain(x)]
            if not toks or 'LEI' in ln.split() or re.match(r'Pre[tțţ]\b', ln) or (len(toks) == 1 and ln.isupper()) or not (re.search(r'[^\W\d]{2}', ln) or re.search(r'\d\s*(g|kg|l|ml)\b', ln, re.I)): continue
            for a in words:
                if not 12 < a[3] < 75 or not like(plain(a[5]), plain(toks[0])): continue
                cur, hit, box = a, 1, [a[0], a[1], a[0] + a[2], a[1] + a[3]]
                for t in toks[1:]:
                    n = [b for b in words if -4 < b[0] - (cur[0] + cur[2]) < 41 and abs(b[1] + b[3] / 2 - cur[1] - cur[3] / 2) < 18]
                    m = [b for b in n if like(plain(b[5]), plain(t))]
                    if m: cur = m[0]; hit += 1
                    elif n: cur = n[0]
                    else: break
                    box = [box[0], min(box[1], cur[1]), max(box[2], cur[0] + cur[2]), max(box[3], cur[1] + cur[3])]
                score = hit / len(toks)
                if score >= .7:
                    same = [l for l in lines if abs(l['b'][0] - box[0]) < 12 and abs(l['b'][3] - box[3]) < 16]
                    new = dict(s=ln, b=box, n=len(toks), sc=score, ats=[(pi, li)])
                    if not same: lines.append(new)
                    elif ln == same[0]['s']: same[0]['ats'].append((pi, li)) if (pi, li) not in same[0]['ats'] else None
                    elif (score, len(toks)) > (same[0]['sc'], same[0]['n']): same[0].update(new)
    return lines, paras

def offers(pg):
    pg = dict(pg, text=unicodedata.normalize('NFC', pg['text']))
    vals, ds = text_prices(pg['text'])
    allv = vals | {round(int(a) + int(b) / 100, 2) for a in ds for b in ds if len(b) == 2}
    lines, paras = find_lines(pg)
    bx, res, seen = pg['boxes'], [], []
    def price(b):
        """every price of the leaflet's own text that suits the digits seen in the box"""
        n, nd = b['n'], b['nd']
        if not n or nd != 2: return []
        def suits(seen, true):                    # one digit unread or one read twice is fine, a different one is not
            if len(seen) == len(true): return seen == true
            if not seen: return False
            long, short = (seen, true) if len(seen) > len(true) else (true, seen)
            it = iter(long); return len(long) - len(short) == 1 and all(ch in it for ch in short)
        c = [v for v in allv if len(f'{v:.2f}') == n + 3 and suits(b['i'], f'{v:.2f}'[:-3]) and suits(b['d'], f'{v:.2f}'[-2:])]
        exact = [v for v in c if f'{v:.2f}' == b['i'] + '.' + b['d']]
        return exact or sorted(set(c))
    for b in bx:
        x, y, w, h = b['b']; seen.append(b['b'])
        ps = price(b)
        if not ps: continue
        two = None
        mate = [q for q in bx if q is not b and abs(q['b'][1] - y) < 8 and abs(q['b'][3] - h) < 10 and 0 <= q['b'][0] - (x + w) < 30]
        left = [q for q in bx if q is not b and abs(q['b'][1] - y) < 8 and abs(q['b'][3] - h) < 10 and 0 <= x - (q['b'][0] + q['b'][2]) < 30]
        if left: continue                         # "price of one", next to "price each when you take two"
        m = re.search(r'(\d{1,2})%', b['pc']); pc = int(m[1]) if m else None
        if mate:
            o = price(mate[0])
            sums = [round(int(a) + int(c) / 100, 2) for a, c in re.findall(r'2\s*buc\.?\s*:?\s*(\d+)[.,](\d\d)', pg['text'])]
            ok = [p for p in ps if any(abs(2 * p - s) <= .021 for s in sums)]
            if len(ok) != 1 or len(o) != 1 or o[0] <= ok[0]: continue
            q = dict(p=ok[0], o=o[0], w=1)
        elif words_in(pg, x, y - 5, x + w, y + h * .5) and any(plain(k[5]) in ('pret', 'bucata', 'combinatie', 'reiesit') for k in words_in(pg, x, y - 5, x + w, y + h)): continue
        else:
            printed = {int(k) for k in re.findall(r'-\s?(\d{1,2})%', pg['text'])}
            def olds(p, c): return sorted(o for o in allv if o > p and abs(100 * (1 - p / o) - c) <= 1.05)
            if ps and not (pc in printed and any(olds(p, pc) for p in ps)):      # the percentage was not read well
                c = [k for k in printed if len(ps) == 1 and [o for o in olds(ps[0], k) if o in vals] and (pc is None or set(str(k)) & set(str(pc)))]
                if len(c) == 1 and '%' in b['pc']: pc = c[0]
            if pc in printed and any(olds(p, pc) for p in ps):
                ps = [p for p in ps if olds(p, pc)]
                if len(ps) != 1: continue
                o = [v for v in olds(ps[0], pc) if v in vals] or olds(ps[0], pc)
                q = dict(p=ps[0], o=o[0] if len(o) == 1 else None, d=pc)
            else:
                if len(ps) != 1: continue
                tag = any('%' in k[5] for k in words_in(pg, x - 10, y - 120, x + 215, y - 5)) or '%' in b['pc']
                if tag: 
                    q = dict(p=ps[0], o=None, d=None, unsure=1)
                else: q = dict(p=ps[0], o=None, d=None)
        below = [l for l in lines if abs(l['b'][0] - x) < 18 and 4 < l['b'][1] - (y + h) < 78]
        right = [l for l in lines if 6 < l['b'][0] - (x + w) < 55 and -14 < l['b'][1] - y < 62]
        cand = sorted(below, key=lambda l: l['b'][1]) or sorted(right, key=lambda l: l['b'][1])
        if not cand: continue
        q['b'] = b['b']; q['first'] = cand[0]; res.append(q)
    for q in read_page(pg)[0]:                    # prices without a clean box
        if any(b[0] - 12 < q['x'] < b[0] + b[2] and b[1] - 12 < q['y'] < b[1] + b[3] + 20 for b in seen) or not q['d']: continue
        l = [l for l in lines if l['s'] and abs(l['b'][0] - q['first']['b'][0]) < 5 and abs(l['b'][1] - q['first']['b'][1]) < 8]
        if l: res.append(dict(p=q['p'], o=q['o'], d=q['d'], b=None, first=l[0], loose=1))
    out = []
    for q in res:
        f = q['first']
        same = [r for r in res if r['first'] is f]
        if len(same) > 1: continue                # one name for two prices
        blk, last = [f['s']], f
        for l in sorted(lines, key=lambda l: l['b'][1]):
            if l is not f and abs(l['b'][0] - f['b'][0]) < 14 and l['b'][1] > last['b'][1] + 10 and l['b'][1] - last['b'][3] < 34:
                last = l; blk.append(l['s'])
        def rest(at):
            nm = []
            for s in paras[at[0]][at[1]:]:
                if 'LEI' in s.split() or re.fullmatch(r'[\d\s%.,-]+', s): break
                nm.append(s)
            return nm
        nm = max((rest(a) for a in f['ats']), key=lambda n: (sum(s in blk for s in n) - 2 * sum(s not in blk for s in n)))
        if sum(s not in blk for s in nm) > 1: nm = blk      # this paragraph is about something else
        extra = [s for s in blk if s not in nm]
        if any(re.match(r'[A-ZĂÂÎȘȚŞŢ][^\W\d]+ ', s) and not s.isupper() for s in extra): continue      # two names in one place: not sure which
        nm = nm + extra
        at = f['ats'][0]; before = paras[at[0]][:at[1]]      # the reader missed the first line of the name
        if q.get('b') and f['b'][1] - q['b'][1] - q['b'][3] > 44 and before and re.match(r'[A-ZĂÂÎȘȚŞŢ][^\W\d]', before[-1]) and not before[-1].isupper() and not re.match(r'Pre[tțţ]\b', before[-1]):
            nm = before[-1:] + nm
        nm = [s for s in nm if not re.match(r'Pre[tțţ]\b', s)]
        k = next((k for k, s in enumerate(nm) if k and re.match(r'\d|per\b|vol\.|calibru|diverse', s)), len(nm))
        end = next((j for j in range(k + 1, len(nm)) if re.match(r'[A-ZĂÂÎȘȚŞŢ][^\W\d]+ ', nm[j]) and nm[j - 1][-1] not in ',/'), len(nm))
        if any(nm[j] not in blk and re.match(r'[A-ZĂÂÎȘȚŞŢ][^\W\d]+,? ', nm[j]) and nm[j - 1][-1] not in ',/' for j in range(1, k)): continue
        if any(',' in nm[j - 1][:-1] and nm[j - 1][-1] not in ',/' and re.match(r'[A-ZĂÂÎȘȚŞŢ][^\W\d]+ .*,', nm[j]) for j in range(1, k)): continue
        size, nm = ' '.join(nm[k:end]).rstrip(' ,'), nm[:k]                # another product's name after the size: not ours
        full = ' '.join(nm)
        if not re.match(r'(?!Exemplu)[A-ZĂÂÎȘȚŞŢ]', full) or not re.search(r'[^\W\d]{3}', full): continue
        out.append(dict(q, name=re.sub(r'/ ', '/', full).strip(' ,'), size=size))
    return out


def look(jpg, text):
    im = Image.open(io.BytesIO(jpg)).convert('RGB')
    dark = im.convert('L').point(lambda v: 0 if v < 110 else 255)
    white = im.split()[1].point(lambda v: 0 if v > 200 else 255)       # white digits on red
    return {'text': text, 'dark': tess(dark), 'white': tess(white), 'boxes': boxes(np.array(im))}


def read(pages, get):
    """pages = [(picture address, the page's own text)] -> [[offers of page 1], ...]"""
    def one(p):
        return offers(look(get(p[0]), p[1]))
    with cf.ThreadPoolExecutor(4) as ex:
        return list(ex.map(one, pages))
