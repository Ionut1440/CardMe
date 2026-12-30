'use strict';
/* CardMe – loyalty cards, supermarket offers and one basket per store. Everything you save stays on this device. */
const KEY = 'cardme.data.v1';
const VERSION = '2.1';
const BUILD_DATE = '30 decembrie 2026';
const BUILD_ID = '20261230-170957';   // set by tools/publish.ps1 on every publish
const TRASH_DAYS = 30;

// ---------- helpers ----------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// search that guesses: "hm" finds H&M, "mcdonalds" finds McDonald’s, "decatlon" finds Decathlon
const tight = s => norm(s).replace(/[^a-z0-9]/g, '');
const oneOff = (a, b) => {   // the same word up to one wrong, missing, extra or swapped letter
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
};
const near = (word, q) => q.length > 3 && [q.length - 1, q.length, q.length + 1].some(n => n <= word.length && oneOff(word.slice(0, n), q));
function matchName(name, q) {   // 0 = no, more = better
  const t = tight(name), k = tight(norm(q).replace(/ (and|si) /g, ' ')),   // "pull and bear" = Pull&Bear
    ws = norm(name).split(/[^a-z0-9]+/).filter(Boolean);
  if (!k) return 0;
  if (t.startsWith(k)) return 5;
  if (ws.some(w => w.startsWith(k))) return 4;
  if (ws.length > 1 && ws.map(w => w[0]).join('').startsWith(k)) return 3;
  if (k.length > 1 && t.includes(k)) return 2;
  return near(t, k) || ws.some(w => near(w, k)) ? 1 : 0;
}
const bestNames = (l, q, floor = BRANDS.some(b => matchName(b.name, q) > 2) ? 3 : 1) => l.map(b => [matchName(b.name, q), b]).filter(x => x[0] >= floor).sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name, 'ro')).map(x => x[1]);
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const fMonth = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long' });
function dayText(s) {
  if (s === today()) return 'azi';
  if (s === iso(new Date(Date.now() + 864e5))) return 'mâine';
  const [y, m, d] = s.split('-').map(Number);
  return fMonth.format(new Date(y, m - 1, d));
}
const f0 = new Intl.NumberFormat('ro-RO'), f2 = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = v => `${Number.isInteger(Math.round(v * 100) / 100) ? f0.format(Math.round(v)) : f2.format(v)} RON`;
const count = (n, one, many) => `${f0.format(n)} ${n === 1 ? one : (n % 100 >= 20 || (n % 100 === 0 && n > 0) ? 'de ' : '') + many}`;
const g = (k, st = 'linie') => glyphSvg(k, st);
const ICON = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.4 4.4"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M5 12h14"/></svg>',
};

// ---------- data ----------
let db = load();
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* unreadable: start fresh */ }
  return fix(d || {});
}
function fix(d) {
  d.cards = Array.isArray(d.cards) ? d.cards : [];
  d.baskets = d.baskets || {};
  d.trash = (d.trash || []).filter(t => Date.now() - t.at < TRASH_DAYS * 864e5);
  d.settings = d.settings || {};
  d.recents = d.recents || { offers: d.recent || [] }; delete d.recent;   // recent searches, separate for each screen
  return d;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { toast('Memoria telefonului e plină'); return false; }
}
const ui = { tab: 'cards', store: '', ocat: '', sort: 'd', when: 'now', basket: null, shop: null, sheet: null, searching: false, searchQ: '', searchFilter: null, searchMore: {}, limit: 60 };
const cardById = id => db.cards.find(c => c.id === id);
const basketOf = k => (db.baskets[k] ||= []);
const catOf = k => CARD_CATS.find(c => c[0] === k) || CARD_CATS[CARD_CATS.length - 1];
function look(c) {   // how a card (or a brand / store) looks
  const b = brandOf(c.brand || c.key);
  if (b && LOGOS.has(b.key)) return { bg: LOGO_BG[b.key] || '#fff', fg: LOGO_BG[b.key] ? '#fff' : '#3A3A3E', logo: b.key, mark: b.name };
  if (b) return { bg: b.bg, fg: b.fg, st: b.st, mark: c.name && c.name !== b.name ? c.name : b.mark };
  return { bg: c.color || '#5F7286', fg: '#fff', st: 'heavy', mark: c.name || '' };
}
const mark = c => { const l = look(c); return l.logo ? `<img class="lg" src="logo/${l.logo}.webp" alt="${esc(l.mark)}" draggable="false">` : `<span class="wm ${l.st}">${esc(l.mark)}</span>`; };
const tileStyle = c => { const l = look(c); return `background:${l.bg};color:${l.fg}`; };
const iconBox = (glyph, color) => `<div class="caticon gl-${iconStyle()}" style="--c:${color}">${glyphSvg(glyph, iconStyle())}</div>`;

// ---------- barcodes (ZXing, bundled with the app) ----------
ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => (p.endsWith('.wasm') ? new URL('vendor/zxing_full.wasm', document.baseURI).href : p) } });
const FORMATS = [['QRCode', 'Cod QR'], ['EAN13', 'EAN-13'], ['EAN8', 'EAN-8'], ['UPCA', 'UPC-A'], ['Code128', 'Code 128'], ['Code39', 'Code 39'], ['ITF', 'ITF (perechi de cifre)'],
  ['Codabar', 'Codabar'], ['PDF417', 'PDF417'], ['AztecCode', 'Aztec'], ['DataMatrix', 'Data Matrix']];
const SQUARE = ['QRCode', 'AztecCode', 'DataMatrix'];
const svgCache = new Map();
function eanOk(t, n) {
  if (!new RegExp(`^\\d{${n}}$`).test(t)) return false;
  const d = [...t].map(Number), chk = d.pop();
  return (10 - d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === chk;
}
const guessFormat = t => (eanOk(t, 13) ? 'EAN13' : eanOk(t, 8) ? 'EAN8' : eanOk(t, 12) ? 'UPCA' : 'Code128');
// the drawing library silently pads short numbers, which would change the card's code: such codes are refused here
const DIGITS = { EAN13: 13, EAN8: 8, UPCA: 12 };
const codeFits = (fmt, t) => (DIGITS[fmt] ? eanOk(t, DIGITS[fmt]) : fmt === 'ITF' ? /^(\d\d)+$/.test(t) : true);
async function codeSvg(fmt, code) {
  if (!codeFits(fmt, code)) throw new Error('cod');
  const k = fmt + '|' + code;
  if (svgCache.has(k)) return svgCache.get(k);
  const r = await ZXingWASM.writeBarcode(code, { format: fmt, addQuietZones: true, scale: 1 });
  if (r.error || !r.svg) throw new Error(r.error || 'cod');
  let s = r.svg.slice(r.svg.indexOf('<svg'));
  // the drawing gets a viewBox, so it fills whatever box it is put in
  s = s.replace(/<svg[^>]*>/, t => {
    const n = k => parseFloat((t.match(new RegExp(`\\s${k}="([\\d.]+)`)) || [])[1]), vb = (t.match(/viewBox="([^"]+)"/) || [])[1] || `0 0 ${n('width')} ${n('height')}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${SQUARE.includes(fmt) || fmt === 'PDF417' ? '' : ' preserveAspectRatio="none"'}>`;
  });
  svgCache.set(k, s);
  return s;
}
const codeCls = fmt => (SQUARE.includes(fmt) ? 'sq' : 'lin');
// fills every [data-code] box once the drawing is ready; the last good drawing is kept with the card, so it opens instantly
function drawCodes(root) {
  root.querySelectorAll('[data-fmt]').forEach(async el => {
    const { fmt, code } = el.dataset, c = el.dataset.id && cardById(el.dataset.id);
    try {
      const s = await codeSvg(fmt, code);
      if (el.dataset.code !== code) return;
      if (el.innerHTML !== s) el.innerHTML = s;
      if (c && c.code === code && c.fmt === fmt && c.svg !== s) { c.svg = s; save(); }
    } catch (e) { if (!c?.svg) el.innerHTML = '<div class="warn">Codul nu se potrivește cu tipul ales</div>'; }
  });
}
const codeBox = (c, extra = '') => `<div class="ocode ${codeCls(c.fmt)}" data-fmt="${esc(c.fmt)}" data-code="${esc(c.code)}" data-id="${esc(c.id || '')}" ${extra}>${c.svg || ''}</div>`;
const spaced = t => (/^\d{13}$/.test(t) ? `${t[0]} ${t.slice(1, 7)} ${t.slice(7)}` : /^\d{9,}$/.test(t) ? t.replace(/(\d{4})(?=\d)/g, '$1 ') : t);
const READ = { tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 1 };
async function readImage(src) {
  const url = URL.createObjectURL(src);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    for (const max of [1600, 2800, 900]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
      const r = (await ZXingWASM.readBarcodes(x.getImageData(0, 0, c.width, c.height), READ)).find(b => b.isValid && b.text);
      if (r) return r;
      if (k === 1) break;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}
function formatOf(r) {
  const f = norm(r.format).replace(/[^a-z0-9]/g, '');
  const hit = FORMATS.find(([k]) => k.toLowerCase() === f || f.startsWith(k.toLowerCase()));
  return hit ? hit[0] : f.startsWith('aztec') ? 'AztecCode' : guessFormat(r.text);
}

// ---------- moving cards between devices: a QR code read inside the app (nothing goes through the internet) ----------
const MOVE = 'CARDME1:';
const packCards = list => {
  const out = []; let cur = [];
  for (const c of list) {
    const b = brandOf(c.brand), row = [c.brand || '', c.fmt || '', c.code || ''];
    if (!b || c.name !== b.name || c.cat !== b.cat || c.note || c.holder) row.push(c.name, c.cat, c.color || '', c.note || '', c.holder || '');
    cur.push(row);
    if (JSON.stringify(cur).length > 900) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out.map(p => MOVE + JSON.stringify(p));
};
function unpackCards(text) {
  const rows = JSON.parse(text.slice(MOVE.length));
  let added = 0;
  for (const [brand, fmt, code, name, cat, color, note, holder] of rows) {
    const b = brandOf(brand);
    if (!b && !name) continue;
    const same = db.cards.find(c => (b ? c.brand === brand : c.name === name) && (c.code === code || !c.code));
    if (same) { if (!same.code && code) { Object.assign(same, { fmt, code, svg: '' }); added++; } continue; }
    db.cards.push({ id: uid(), brand: b ? brand : '', name: name || b.name, cat: cat || b?.cat || 'altele', color: color || '', fmt, code, note: note || '', holder: holder || '', photos: [] });
    added++;
  }
  save();
  return added;
}

// ---------- photos of the cards (kept in this device's database) ----------
function idb(mode, fn) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('cardme-poze', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('p');
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction('p', mode), r = fn(t.objectStore('p'));
      t.oncomplete = () => { ok(r?.result); o.result.close(); };
      t.onerror = () => { no(t.error); o.result.close(); };
    };
  });
}
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, 1500 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .82);
  } finally { URL.revokeObjectURL(url); }
}
function fillPhotos(root) { root.querySelectorAll('img[data-photo]').forEach(async i => { try { i.src = await idb('readonly', s => s.get(i.dataset.photo)); } catch (e) { /* missing */ } }); }

// ---------- offers ----------
const offers = { items: [], byId: new Map(), meta: {}, catalogs: {}, loaded: false, at: 0 };
async function loadOffers() {
  const res = await Promise.all(STORES.map(async s => {
    try { const r = await fetch(`oferte/${s.key}.json`); return r.ok ? [s.key, await r.json()] : null; } catch (e) { return null; }
  }));
  if (!res.some(Boolean)) { offers.loaded = true; if (ui.tab !== 'cards') render(); return; }
  const now = today(), items = [];
  for (const [k, d] of res.filter(Boolean)) {
    offers.meta[k] = { updated: d.updated, link: d.link };
    offers.catalogs[k] = (d.catalogs || []).filter(c => c.t >= now);
    for (const x of d.items) if (!x.t || x.t >= now) { x.s = k; x.q = norm(x.n); x.z = tight(x.n); items.push(x); }
  }
  offers.items = items; offers.byId = new Map(items.map(x => [x.i, x])); offers.loaded = true; offers.at = Date.now();
  if (ui.searching) updateSearchLayer(); else if (!ui.sheet && !document.body.classList.contains('typing')) render();
}
const running = x => !x.f || x.f <= today();
const SORTS = { d: ['Reducere', (a, b) => (b.d || 0) - (a.d || 0)], p: ['Preț', (a, b) => a.p - b.p], n: ['Nume', (a, b) => a.n.localeCompare(b.n, 'ro')] };
function offerList() {
  return offers.items.filter(x => (ui.when === 'now') === running(x) && (!ui.store || x.s === ui.store) && (!ui.ocat || x.c === ui.ocat)).sort(SORTS[ui.sort][1]);
}
const inBasket = x => basketOf(x.s).find(b => b.oid === x.i);
function qtyHtml(act, id, q) {
  return `<div class="qty"><button data-act="${act}" data-id="${esc(id)}" data-v="-1" aria-label="Mai puțin">${ICON.minus}</button><span>${q}</span><button data-act="${act}" data-id="${esc(id)}" data-v="1" aria-label="Mai mult">${ICON.plus}</button></div>`;
}
const picHtml = x => { const c = offerCat(x.c); return x.m ? `<div class="opic"><img src="${esc(x.m)}" data-c="${c[0]}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>` : `<div class="opic">${iconBox(c[2], c[3])}</div>`; };
const priceHtml = x => `<div class="oprice"><b>${money(x.p)}</b>${x.o ? `<s>${money(x.o)}</s>` : ''}${x.d ? `<em>−${x.d}%</em>` : ''}</div>`;
function whenText(x) {
  if (x.t && x.t < today()) return '<span class="warn">Oferta a expirat</span>';
  if (x.f && x.f > today()) return `De ${dayText(x.f) === 'mâine' ? 'mâine' : 'pe ' + dayText(x.f)}${x.t ? ' până pe ' + dayText(x.t) : ''}`;
  return x.t ? (x.t === today() ? 'Doar azi' : `Până ${dayText(x.t) === 'mâine' ? 'mâine' : 'pe ' + dayText(x.t)}`) : '';
}
const storeTag = k => `<span class="stag" style="${tileStyle({ key: k })}">${mark({ key: k })}</span>`;
function offerRow(x, showStore) {
  const b = inBasket(x), w = whenText(x);
  return `<div class="offer">${picHtml(x)}<div class="obody"><div class="oname">${esc(x.n)}</div>${x.u ? `<div class="ounit">${esc(x.u)}</div>` : ''}${priceHtml(x)}
    ${x.w ? '<div class="ometa"><span class="k">Dacă iei două</span></div>' : ''}${x.k ? `<div class="ometa"><span class="k">${esc(storeOf(x.s).card || 'Cu cardul magazinului')}</span></div>` : ''}<div class="ometa">${showStore ? storeTag(x.s) : ''}${w}</div></div>
    ${b ? qtyHtml('oqty', x.i, b.q) : `<button class="oadd" data-act="oadd" data-id="${esc(x.i)}" aria-label="Adaugă în coș">${ICON.plus.replace('<svg', '<svg class="glyph"')}</button>`}</div>`;
}

// ---------- screens ----------
function mainHead(title, right) {
  return `<div class="mainhead"><div class="hrow"><h1>${esc(title)}</h1><div class="right">${right || ''}</div></div>
    <div class="sbar"><label class="sfield">${ICON.search}<input id="gsearch" type="search" placeholder="${SEARCH_HINT[ui.tab] || 'Caută'}" autocomplete="off" autocorrect="off" enterkeyhint="search" value="${esc(ui.searchQ)}"></label>
      <button class="scancel" data-act="search-cancel">Anulează</button></div></div><div class="screen-body">`;
}
const emptyHtml = (glyph, title, extra = '') => `<div class="empty">${g(glyph)}<b>${title}</b>${extra}</div>`;
// buttons on full rows: never one alone on the last row
const addedAt = c => parseInt(String(c.id).slice(0, 8), 36) || 0;   // the id starts with the moment the card was added
const CARD_SORTS = {
  own: ['Ordinea mea', () => 0], az: ['Alfabetic', (a, b) => a.name.localeCompare(b.name, 'ro')],
  new: ['Data adăugării', (a, b) => addedAt(b) - addedAt(a)], use: ['Cele mai utilizate', (a, b) => (b.uses || 0) - (a.uses || 0)],
};
const cardSort = () => (CARD_SORTS[db.settings.cardSort] ? db.settings.cardSort : 'own');
function screenCards() {
  const list = [...db.cards].sort(CARD_SORTS[cardSort()][1]);
  return mainHead('Carduri', '')
    + (list.length > 1 ? `<div class="barrow one"><button class="fbtn" data-act="card-sort">${g('setari')}<span>${CARD_SORTS[cardSort()][0]}</span></button></div>` : '')
    + `<div class="cgrid">${list.map(c => `<button class="ctile" data-act="card" data-id="${c.id}" style="${tileStyle(c)}"><span class="cg">${g(c.icon || catOf(c.cat)[2])}</span>${mark(c)}${c.code ? (look(c).logo && c.name !== look(c).mark ? `<span class="nocode">${esc(c.name)}</span>` : '') : '<span class="nocode">Fără cod</span>'}</button>`).join('')}<button class="ctadd ${list.length % 2 ? '' : 'wide'}" data-act="new">${g('plus')}<span>Adaugă card</span></button></div>`;
}
function screenOffers() {
  if (!ui.shop) {   // the shops, one under the other
    const now = offers.items.filter(running), row = (key, name, tile, sub) => `<button class="brow shop" data-act="shop" data-v="${key}">${tile}<span class="bn">${name}<small>${sub}</small></span><span class="chev">${ICON.chev}</span></button>`;
    const sub = s => { const n = now.filter(x => x.s === s.key).length; return !offers.loaded ? 'Se încarcă' : s.leaflet ? (offers.catalogs[s.key]?.length ? count(offers.catalogs[s.key].length, 'catalog', 'cataloage') : 'Niciun catalog acum') : n ? count(n, 'ofertă', 'oferte') : 'Nicio ofertă acum'; };
    return mainHead('Oferte', '') + `<div class="group">${STORES.map(s => row(s.key, s.name, `<span class="stile" style="${tileStyle(s)}">${mark(s)}</span>`, sub(s))).join('')}</div>`
      + (now.length ? `<div class="group mt">${row('all', 'Toate magazinele', `<span class="stile all">${g('raion')}</span>`, count(now.length, 'ofertă', 'oferte'))}</div>` : '');
  }
  const s = storeOf(ui.store);
  let h = `<div class="topbar"><button class="back" data-act="back">${ICON.back}Oferte</button><div class="right"></div></div><h1>${s ? `<span class="stile" style="${tileStyle(s)}">${mark(s)}</span>${s.name}` : 'Toate magazinele'}</h1>`;
  if (!offers.loaded) return h + emptyHtml('raion', 'Se încarcă ofertele');
  const pages = s && !s.leaflet && offers.catalogs[s.key]?.length;   // the shop has offers and the whole leaflet too
  const whenSeg = `<div class="seg">${[['now', 'Acum'], ['next', 'Urmează'], ...(pages ? [['leaf', 'Catalog']] : [])].map(([k, l]) => `<button class="${ui.when === k ? 'on' : ''}" data-act="when" data-v="${k}">${l}</button>`).join('')}</div>`;
  if (s?.leaflet || (pages && ui.when === 'leaf')) {
    const cs = offers.catalogs[s.key] || [];
    if (pages) h += whenSeg;
    if (!cs.length) return h + emptyHtml('raion', 'Niciun catalog acum');
    ui.leaf = Math.min(ui.leaf || 0, cs.length - 1);
    const c = cs[ui.leaf];
    return h + (cs.length > 1 ? `<div class="seg">${cs.map((x, i) => `<button class="${i === ui.leaf ? 'on' : ''}" data-act="leaf" data-v="${i}">${esc(x.n)}</button>`).join('')}</div>` : '')
      + `<div class="info"><span>${whenText(c)}</span><span>${count(c.pages.length, 'pagină', 'pagini')}</span></div><div class="lgrid">${c.pages.map((p, i) => `<button data-act="page" data-i="${i}" aria-label="Pagina ${i + 1}"><img src="${esc(p.s)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>`;
  }
  const list = offerList();
  if (ui.when === 'leaf') ui.when = 'now';
  h += whenSeg;
  const oc = ui.ocat && offerCat(ui.ocat);
  h += `<div class="barrow"><button class="fbtn ${oc ? 'on' : ''}" data-act="ocat">${g(oc ? oc[2] : 'liste')}<span>${oc ? oc[1] : 'Toate categoriile'}</span></button><button class="fbtn" data-act="sort">${g('setari')}<span>${SORTS[ui.sort][0]}</span></button></div>`;
  if (!list.length) return h + emptyHtml('raion', 'Nicio ofertă aici');
  return h + `<div class="info"><span>${count(list.length, 'ofertă', 'oferte')}</span></div><div class="group" id="olist">${list.slice(0, ui.limit).map(x => offerRow(x, !ui.store)).join('')}</div>${list.length > ui.limit ? '<div class="more"></div>' : ''}`;
}
const quickHtml = k => `<div class="quick"><input id="quick" data-store="${k}" type="text" placeholder="Produs, preț (ex. lapte 7,49)" autocomplete="off" enterkeyhint="done"><button data-act="quick" aria-label="Adaugă">${ICON.plus.replace('<svg', '<svg class="glyph"')}</button></div>`;
const totals = l => ({ n: l.reduce((s, b) => s + b.q, 0), sum: l.reduce((s, b) => s + (b.p || 0) * b.q, 0), old: l.reduce((s, b) => s + (b.o || b.p || 0) * b.q, 0), left: l.filter(b => !b.done).length });
function screenBaskets() {
  if (ui.basket) return screenBasket(ui.basket);
  const used = STORES.filter(s => basketOf(s.key).length).sort((a, b) => totals(basketOf(b.key)).left - totals(basketOf(a.key)).left || a.name.localeCompare(b.name));
  const rest = STORES.filter(s => !used.includes(s));
  const all = totals(used.flatMap(s => basketOf(s.key)));
  const row = s => { const t = totals(basketOf(s.key)); return `<button class="brow shop" data-act="basket" data-v="${s.key}"><span class="stile" style="${tileStyle(s)}">${mark(s)}</span><span class="bn">${s.name}${t.n ? `<small>${t.left ? `${t.left} de luat` : 'Totul e luat'}</small>` : ''}</span>${t.n ? `<span class="bt">${money(t.sum)}</span>` : ''}<span class="chev">${ICON.chev}</span></button>`; };
  return mainHead('Coșuri', '') + (used.length ? `<div class="group">${used.map(row).join('')}</div>${used.length > 1 ? `<div class="group mt"><div class="bsk-total"><span>Total</span><span>${money(all.sum)}</span></div></div>` : ''}<div class="sec-title">Coșuri goale</div>` : '')
    + (rest.length ? `<div class="group">${rest.map(row).join('')}</div>` : '');
}
function basketRow(k, b) {
  const w = b.oid ? whenText(b) : '';
  return `<div class="swipe" data-swipe="item" data-id="${b.id}"><button class="swipe-del" data-act="item-del" data-id="${b.id}">${g('trash')}Șterge</button><div class="swipe-content"><div class="offer ${b.done ? 'done' : ''}">
    <button class="check ${b.done ? 'on' : ''}" data-act="tick" data-id="${b.id}" aria-label="Luat">${ICON.check}</button><div class="obody"><div class="oname">${esc(b.n)}</div>${b.u ? `<div class="ounit">${esc(b.u)}</div>` : ''}
    ${b.p ? priceHtml({ p: b.p * b.q, o: b.o ? b.o * b.q : 0, d: b.d }) : ''}${b.w ? '<div class="ometa"><span class="k">Dacă iei două</span></div>' : ''}${b.k ? `<div class="ometa"><span class="k">${esc(storeOf(k).card || '')}</span></div>` : ''}${w ? `<div class="ometa">${w}</div>` : ''}</div>${qtyHtml('bqty', b.id, b.q)}</div></div></div>`;
}
function screenBasket(k) {
  const s = storeOf(k), l = basketOf(k), t = totals(l), card = db.cards.find(c => c.brand === k && c.code);
  const open = l.filter(b => !b.done), done = l.filter(b => b.done);
  return `<div class="topbar"><button class="back" data-act="back">${ICON.back}Coșuri</button><div class="right"></div></div><h1>${iconBox('cumparaturi', brandOf(k).bg)}${s.name}</h1>`
    + (card ? `<button class="btn block" style="margin-bottom:12px" data-act="card" data-id="${card.id}">${g('carduri')}Arată cardul</button>` : '')
    + quickHtml(k)
    + (l.length ? `<div class="group"><div class="bsk-total"><span>Total</span><span>${money(t.sum)}</span></div>${t.old - t.sum > .005 ? `<div class="bsk-sub"><span>Economisești</span><span>${money(t.old - t.sum)}</span></div>` : ''}</div>` : emptyHtml('cumparaturi', 'Coșul e gol'))
    + (open.length ? `<div class="sec-title">De luat</div><div class="group">${open.map(b => basketRow(k, b)).join('')}</div>` : '')
    + (done.length ? `<div class="sec-title">Luate</div><div class="group">${done.map(b => basketRow(k, b)).join('')}</div>` : '')
    + (l.length ? `<button class="btn red block mt" data-act="basket-clear">${g('trash')}Golește coșul</button>` : '');
}
function themePref() { try { return localStorage.getItem('cardme.theme') || 'auto'; } catch (e) { return 'auto'; } }
function applyTheme(t) {
  try { if (t === 'auto') localStorage.removeItem('cardme.theme'); else localStorage.setItem('cardme.theme', t); } catch (e) { /* ignore */ }
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="apple-mobile-web-app-status-bar-style"]').forEach(m => { m.content = dark ? 'black-translucent' : 'default'; });
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = dark ? '#000000' : '#F2F2F7'; });
}
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function usedSpace() {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('cardme.')) n += (k.length + localStorage.getItem(k).length) * 2; }
  return n < 1048576 ? `${f0.format(Math.max(1, Math.round(n / 1024)))} KB` : `${f0.format(Math.round(n / 104857.6) / 10)} MB`;
}
function screenSettings() {
  const th = themePref(), st = iconStyle(), link = (act, glyph, label, red) => `<button class="linkrow" data-act="${act}" ${red ? 'style="color:var(--red)"' : ''}>${g(glyph)}${label}</button>`;
  const upd = STORES.map(s => { const m = offers.meta[s.key]; return `<div class="kv"><span>${s.name}</span><span>${m ? `${dayText(m.updated.slice(0, 10)).replace(/^./, c => c.toUpperCase())}, ${m.updated.slice(11, 16)}` : 'Indisponibil'}</span></div>`; }).join('');
  return mainHead('Setări', '') + `<div class="sec-title">Aspect</div><div class="group"><div class="setrow2"><b>Temă</b><div class="seg">${[['auto', 'Automat'], ['light', 'Luminos'], ['dark', 'Întunecat']].map(([k, l]) => `<button class="${th === k ? 'on' : ''}" data-act="theme" data-v="${k}">${l}</button>`).join('')}</div></div>
    <div class="setrow2"><b>Iconițe</b><div class="iconpick2">${ICON_STYLES.map(([k, l]) => `<button class="${st === k ? 'on' : ''}" data-act="icons" data-v="${k}"><div class="caticon gl-${k}" style="--c:var(--accent)">${glyphSvg('raion', k)}</div>${l}</button>`).join('')}</div></div></div>
    ${isStandalone() ? '' : `<div class="sec-title">Instalare</div><div class="group">${link('install', 'install', 'Pune pe ecranul telefonului')}</div>`}
    <div class="sec-title">Datele mele</div><div class="group">${link('export', 'download', 'Salvează o copie a datelor')}${link('import', 'upload', 'Încarcă o copie a datelor')}${link('bring', 'scan', 'Adu cardurile dintr-un cod')}${db.cards.length ? link('move', 'carduri', 'Mută cardurile pe alt telefon') : ''}${link('trash', 'trash', `Șterse recent${db.trash.length ? ` (${db.trash.length})` : ''}`)}<div class="kv" style="border-top:.5px solid var(--line)"><span>Spațiu folosit</span><span>${usedSpace()}</span></div></div>
    <div class="sec-title">Ofertele, actualizate</div><div class="group">${upd}</div>
    <div class="sec-title">Ștergere</div><div class="group">${link('wipe', 'trash', 'Șterge toate datele', true)}</div>
    <div class="sec-title">Despre</div><div class="about"><img class="about-ico" src="icons/icon-192.png" alt=""><div class="about-name">CardMe</div><div class="about-ver">Versiunea ${VERSION} · ${BUILD_DATE}</div><div class="about-dev">Dezvoltată de <b>Ionuț Mătanie</b></div><div class="about-copy">© 2026 Ionuț Mătanie</div></div>`;
}

// ---------- search (cards + offers) ----------
const S_FILTERS = [
  ['half', 'Reduceri peste 50%', x => (x.d || 0) >= 50], ['last', 'Expiră azi sau mâine', x => x.t && x.t <= iso(new Date(Date.now() + 864e5))], ['card', 'Preț doar cu card', x => x.k], ['cheap', 'Sub 5 RON', x => x.p < 5],
].map(([k, label, fn]) => ({ k, label, items: () => offers.items.filter(x => running(x) && fn(x)).sort(SORTS.d[1]) }));
const cardRow = c => `<button class="brow" data-act="card" data-id="${c.id}"><span class="stile" style="${tileStyle(c)}">${mark(c)}</span><span class="bn">${esc(c.name)}<small>${catOf(c.cat)[1]}</small></span><span class="chev">${ICON.chev}</span></button>`;
// each screen searches its own things; Settings, which has none, searches everything
const inScope = k => ui.tab === k || ui.tab === 'settings';
const recents = () => (db.recents[ui.tab] ||= []);
const SEARCH_HINT = { cards: 'Caută un card', offers: 'Caută o ofertă', baskets: 'Caută în coșuri' };
const basketHits = ok => STORES.map(st => { const l = basketOf(st.key).filter(b => ok(b, st)); return l.length ? `<div class="sl-title">${st.name}</div><div class="group">${l.map(b => basketRow(st.key, b)).join('')}</div>` : ''; }).join('');
// found offers, one group per shop, so a shop with thousands of products does not hide the others; l is already sorted
const FEW = 5;
const offerGroups = l => STORES.map(st => ({ st, own: l.filter(x => x.s === st.key) })).filter(x => x.own.length).map(({ st, own }) => {
  const most = ui.searchMore[st.key] || FEW, n = own.length <= most + 2 ? own.length : most;
  return `<div class="sl-title">${st.name}</div><div class="group">${own.slice(0, n).map(x => offerRow(x, false)).join('')}${own.length > n ? `<button class="linkrow smore" data-act="smore" data-v="${st.key}">Încă ${count(own.length - n, 'ofertă', 'oferte')}</button>` : ''}</div>`;
}).join('');
function searchLayerHtml() {
  if (ui.searchFilter) {
    const f = S_FILTERS.find(x => x.k === ui.searchFilter), l = f.items();
    return `<div class="sl-in"><button class="sl-active" data-act="filter-clear">${f.label} <span>✕</span></button></div>${l.length ? offerGroups(l) : emptyHtml('raion', 'Nicio ofertă aici')}`;
  }
  const words = norm(ui.searchQ).split(/\s+/).filter(Boolean);
  if (words.length) {
    const byName = inScope('cards') ? bestNames(db.cards, ui.searchQ) : [], cs = !inScope('cards') ? [] : [...byName, ...db.cards.filter(c => !byName.includes(c) && words.every(w => norm(catOf(c.cat)[1] + ' ' + (c.note || '')).includes(w)))];
    const more = !inScope('cards') ? [] : bestNames(BRANDS.filter(b => !db.cards.some(c => c.brand === b.key)), ui.searchQ).slice(0, 5);
    // "bere" is a word of the name, and most names that begin with it are drinks -> beers first, "bere" inside other products after
    const asWord = new RegExp('(^|[^a-z])' + words[0].replace(/[^a-z0-9]/g, '.'));
    const all = tight(ui.searchQ);
    const joined = new RegExp('(^|[^a-z0-9])' + all.split('').join('[^a-z0-9]*'));      // "cocacola" is "coca-cola", but "coca" is not "delaCO CAscaval"
    const pool = inScope('offers') ? offers.items : [];
    let hits = pool.filter(x => words.every(w => (w.length < 3 ? (' ' + x.q).includes(' ' + w) : x.q.includes(w))) || (all.length > 3 && x.z.includes(all) && joined.test(x.q)));
    if (!hits.length) hits = pool.filter(x => words.every(w => (w.length > 2 && x.q.includes(w)) || x.q.split(/[^a-z0-9]+/).some(v => near(v, w))));
    const kinds = {};
    hits.forEach(x => { if (x.q.startsWith(words[0])) kinds[x.c] = (kinds[x.c] || 0) + 1; });
    const kind = Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a])[0];
    const score = new Map(hits.map(x => [x, (running(x) ? 4 : 0) + (asWord.test(x.q) ? 1 + (x.c === kind) : 0)]));
    const os = hits.sort((a, b) => score.get(b) - score.get(a) || (b.d || 0) - (a.d || 0));
    const shops = bestNames(STORES, ui.searchQ, 3);
    const inB = (b, st) => shops.includes(st) || words.every(w => { const q = norm(b.n); return (w.length < 3 ? (' ' + q).includes(' ' + w) : q.includes(w)) || q.split(/[^a-z0-9]+/).some(v => near(v, w)); });
    const part = (title, html) => (html ? `<div class="sl-title">${title}</div>${html}` : '');
    return part('Carduri', cs.length && `<div class="group">${cs.map(cardRow).join('')}</div>`)
      + part('Card nou', more.length && `<div class="group">${more.map(brandRow).join('')}</div>`)
      + offerGroups(os) + (inScope('baskets') ? basketHits(inB) : '') || emptyHtml('search', 'Nimic găsit');
  }
  const chips = inScope('offers') ? S_FILTERS.map(f => [f, f.items().length]).filter(x => x[1]) : [], rec = recents();
  return (chips.length ? `<div class="sl-in"><div class="sl-title">Sugestii</div><div class="sl-chips">${chips.map(([f, n]) => `<button data-act="sugg" data-v="${f.k}">${f.label} <b>${f0.format(n)}</b></button>`).join('')}</div></div>` : '')
    + (rec.length ? `<div class="sl-in" style="--i:1"><div class="sl-head"><span>Căutări recente</span><button data-act="recent-clear">Șterge tot</button></div><div class="group">${rec.map((t, i) => `<div class="sl-recent" data-act="recent" data-v="${esc(t)}"><span class="sl-ico">${g('ora')}</span><span class="sl-txt">${esc(t)}</span><button class="sl-x" data-act="recent-del" data-i="${i}" aria-label="Șterge">✕</button></div>`).join('')}</div></div>` : '')
    + (ui.tab === 'baskets' ? `<div class="sl-in" style="--i:2">${basketHits(b => !b.done)}</div>` : '')
    + (inScope('cards') && db.cards.length ? `<div class="sl-in" style="--i:2"><div class="sl-title" style="margin-top:22px">Carduri</div><div class="group">${db.cards.map(cardRow).join('')}</div></div>` : '');
}
function updateSearchLayer() { const l = document.getElementById('slayer'); if (l && ui.searching) { l.innerHTML = searchLayerHtml(); glueHyphens(l); } }
function enterSearch() {
  if (ui.searching) return;
  ui.searching = true; scroller().scrollTo(0, 0);
  document.getElementById('app').classList.add('searching'); document.body.classList.add('searching');
  updateSearchLayer();
}
function exitSearch() {
  ui.searching = false; ui.searchQ = ''; ui.searchFilter = null; ui.searchMore = {};
  document.getElementById('gsearch')?.blur();
  render();
  const b = document.querySelector('#app .screen-body');
  if (b) b.classList.add('fadein');
}
function addRecent() {
  const q = ui.searchQ.trim();
  if (q.length < 3) return;
  db.recents[ui.tab] = [q, ...recents().filter(x => norm(x) !== norm(q))].slice(0, 6); save();
}
document.addEventListener('focusin', ev => { if (ev.target.id === 'gsearch') enterSearch(); });
document.addEventListener('focusout', ev => { if (ev.target.id === 'gsearch') addRecent(); });

// ---------- drawing the page ----------
const TABS = [['cards', 'Carduri', 'carduri'], ['offers', 'Oferte', 'raion'], ['baskets', 'Coșuri', 'cumparaturi'], ['settings', 'Setări', 'setari']];
let moreObs = null;
function render() {
  const app = document.getElementById('app'), y = scroller().scrollTop;
  let html = { cards: screenCards, offers: screenOffers, baskets: screenBaskets, settings: screenSettings }[ui.tab]();
  const main = !(ui.tab === 'baskets' ? ui.basket : ui.tab === 'offers' && ui.shop);
  if (main) html += `</div><div class="searchlayer" id="slayer">${ui.searching ? searchLayerHtml() : ''}</div>`;
  else ui.searching = false;
  app.innerHTML = html;
  app.classList.toggle('searching', main && ui.searching); document.body.classList.toggle('searching', main && ui.searching);
  pinHeader(app); glueHyphens(app); glueHyphens(document.getElementById('fixhead'));
  openSwipeEl = null;
  scroller().scrollTo(0, y);
  requestAnimationFrame(markScrolled);
  renderTabbar(); initSegs(app);
  moreObs?.disconnect();
  const m = app.querySelector('.more');
  if (m) { moreObs = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) moreOffers(); }, { rootMargin: '900px' }); moreObs.observe(m); }
}
function moreOffers() {   // the next offers are added at the end, nothing already on screen is redrawn
  const l = offerList(), box = document.getElementById('olist'), from = ui.limit;
  if (!box || from >= l.length) return;
  ui.limit += 60;
  box.insertAdjacentHTML('beforeend', l.slice(from, ui.limit).map(x => offerRow(x, !ui.store)).join(''));
  if (ui.limit >= l.length) { moreObs?.disconnect(); document.querySelector('.more')?.remove(); }
  else { const m = document.querySelector('.more'); moreObs.unobserve(m); moreObs.observe(m); }
}
const tabIcon = k => { const st = iconStyle(); return glyphSvg(k, st === 'insigna' ? 'linie' : st, 'tabglyph'); };
function renderTabbar() {
  const bar = document.getElementById('tabbar');
  if (!bar.querySelector('.pill')) bar.innerHTML = '<span class="pill"></span>' + TABS.map(([id, l, ic]) => `<button data-tab="${id}">${tabIcon(ic)}<span>${l}</span><span class="tbadge accentbadge hidden"></span></button>`).join('');
  const n = Object.values(db.baskets).flat().filter(b => !b.done).length;
  bar.querySelectorAll('button[data-tab]').forEach(b => {
    b.classList.toggle('on', b.dataset.tab === ui.tab);
    const t = b.querySelector('.tbadge'), v = b.dataset.tab === 'baskets' ? n : 0;
    t.textContent = v || ''; t.classList.toggle('hidden', !v);
  });
  if (!tabDrag) placePill(bar.querySelector(`button[data-tab="${ui.tab}"]`));
}
function switchTab(id) {
  if (ui.tab === id && !ui.basket && !ui.shop && !ui.searching) { scroller().scrollTo({ top: 0, behavior: 'smooth' }); return; }
  Object.assign(ui, { tab: id, basket: null, shop: null, store: '', ocat: '', searching: false, searchQ: '', searchFilter: null, limit: 60 });
  render(); scroller().scrollTo(0, 0);
}
const openCategory = () => {};

// ---------- sheets ----------
let sheetGen = 0;
function openSheet(s) { stopCamera(); ui.sheet = s; renderSheet(); }
function closeSheet() { stopCamera(); const p = ui.sheet?.prev; ui.sheet = p || null; renderSheet(); if (!p) render(); }
function ask(title, actions, opts = {}) { ui.sheet = { type: 'actions', title, actions, ...opts, prev: ui.sheet && ui.sheet.type !== 'actions' ? ui.sheet : null }; renderSheet(); }
function actionsHtml() {
  const { title, actions, grid } = ui.sheet;
  return `<div class="overlay" data-act="close"></div><div class="asheet"><div class="agroup ascroll ${grid ? 'agrid' : ''}">${title ? `<div class="atitle">${esc(title)}</div>` : ''}<div class="aitems">${actions.map((a, i) => `<button class="${a.danger ? 'danger' : ''} ${a.selected ? 'sel' : ''}" data-act="action" data-i="${i}">${grid && a.icon ? `<span class="ag-ico">${a.icon}</span><span class="ag-lbl">${esc(a.label)}</span>` : esc(a.label)}</button>`).join('')}</div></div><div class="agroup"><button class="cancel" data-act="close">Renunță</button></div></div>`;
}
const panel = (left, title, right, body) => `<div class="overlay"></div><div class="panel"><div class="panel-head"><button data-act="close">${left}</button><div class="t">${esc(title)}</div>${right || '<button disabled style="opacity:0">.</button>'}</div><div class="panel-body">${body}</div></div>`;
const SHEETS = {
  actions: actionsHtml,
  card() {
    const c = cardById(ui.sheet.id), l = look(c);
    return panel('Închide', c.name, '', `<div class="ocard"><div class="oh" style="background:${l.bg};color:${l.fg}">${mark(c)}</div>${codeBox(c, 'data-act="full"')}<div class="onum">${esc(spaced(c.code))}</div>${c.holder ? `<div class="oholder">${esc(c.holder)}</div>` : ''}</div>
      ${c.note ? `<div class="sec-title">Notiță</div><div class="group"><div class="note">${esc(c.note)}</div></div>` : ''}
      ${c.photos?.length ? `<div class="sec-title">Poze</div><div class="photos">${c.photos.map(p => `<button data-act="photo-open" data-id="${p}"><img data-photo="${p}" alt=""></button>`).join('')}</div>` : ''}
      <div class="group mt"><button class="linkrow oedit" data-act="edit">${g('pencil')}Editează cardul</button>${(c.photos?.length || 0) < 4 ? `<button class="linkrow" data-act="photo-add">${g('camera')}Adaugă o poză</button>` : ''}<button class="linkrow" style="color:var(--red)" data-act="card-del">${g('trash')}Șterge cardul</button></div>`);
  },
  'new'() {
    return panel('Renunță', 'Card nou', '', `
      <div class="quick" style="padding-right:14px"><input id="bq" type="search" placeholder="Caută magazinul" autocomplete="off" value="${esc(ui.sheet.q || '')}"></div>
      <div id="blist">${brandListHtml()}</div>`);
  },
  edit() {
    const d = ui.sheet.d, b = brandOf(d.brand), sel = (f, opts, v) => `<select data-bind="${f}">${opts.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return panel('Renunță', d.id ? 'Editează cardul' : b ? b.name : 'Card nou', '<button class="save" data-act="edit-save">Salvează</button>', `<div class="btnrow" style="margin-top:4px"><button class="btn" data-act="scan">${g('scan')}Scanează</button><button class="btn light" data-act="photo">${g('image')}Poză</button></div>
      <div class="form"><div class="field"><span class="lbl">Cod</span><input class="right" type="text" data-bind="code" value="${esc(d.code)}" placeholder="Scrie codul" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"></div>
      <div class="field"><span class="lbl">Tip de cod</span>${sel('fmt', FORMATS, d.fmt || guessFormat(d.code))}</div></div><div class="preview" id="prev">${prevHtml(d)}</div>
      <div class="form"><div class="field"><span class="lbl">Nume</span><input class="right" type="text" data-bind="holder" value="${esc(d.holder || '')}" placeholder="Opțional" autocomplete="off" autocapitalize="words"></div>
      <div class="field"><span class="lbl">Magazin</span><input class="right" type="text" data-bind="name" value="${esc(d.name)}" placeholder="Numele magazinului" autocomplete="off"></div>
      <div class="field"><span class="lbl">Categorie</span>${sel('cat', CARD_CATS, d.cat)}</div>
      <div class="field"><textarea data-bind="note" rows="2" placeholder="Notiță">${esc(d.note)}</textarea></div></div>
      ${b ? '' : `<div class="sec-title">Culoare</div><div class="form"><div class="colors">${COLORS.map(c => `<button data-act="color" data-v="${c}" class="${d.color === c ? 'on' : ''}" style="background:${c}" aria-label="Culoare"></button>`).join('')}</div></div>
      <div class="sec-title">Iconiță</div><div class="form"><div class="colors">${CARD_GLYPHS.map(k => `<button data-act="cicon" data-v="${k}" class="${(d.icon || catOf(d.cat)[2]) === k ? 'on' : ''}" style="border-radius:10px;border:0;display:grid;place-items:center;color:var(--accent)" aria-label="Iconiță">${g(k)}</button>`).join('')}</div></div>`}
      ${d.id ? `<div class="group mt"><button class="linkrow" style="color:var(--red)" data-act="card-del">${g('trash')}Șterge cardul</button></div>` : ''}`);
  },
  scan: () => panel('Renunță', 'Scanează', '', `<div class="scanbox"><video id="cam" playsinline muted autoplay></video><i></i></div><div class="scanmsg" id="scanmsg"></div><button class="btn light block" data-act="scan-photo">${g('image')}Poză</button>`),
  move() {
    const p = packCards(db.cards), i = Math.min(ui.sheet.i || 0, p.length - 1);
    return panel('Închide', 'Mută cardurile', '', `<div class="shareqr" id="mv" data-t="${esc(p[i])}"></div><div class="scanmsg">Pe celălalt telefon, în CardMe: Setări, „Adu cardurile dintr-un cod”</div>${p.length > 1 ? `<div class="seg">${p.map((_, k) => `<button class="${k === i ? 'on' : ''}" data-act="move-i" data-v="${k}">Codul ${k + 1}</button>`).join('')}</div>` : ''}`);
  },
  trash: () => panel('Închide', 'Șterse recent', '', db.trash.length ? `<div class="group">${db.trash.map((t, i) => `<div class="field trashrow"><span class="lbl">${esc(t.v.name || t.v.n)}<small>${t.kind === 'card' ? 'Card' : `Coșul ${storeOf(t.store).name}`} · se șterge definitiv pe ${dayText(iso(new Date(t.at + TRASH_DAYS * 864e5)))}</small></span><button class="restore" data-act="restore" data-i="${i}">Recuperează</button></div>`).join('')}</div><button class="btn red block mt" data-act="trash-clear">${g('trash')}Golește</button>` : emptyHtml('trash', 'Nimic șters recent')),
  page() {
    const c = offers.catalogs[ui.store][ui.leaf || 0];
    return panel('Închide', c.n === 'Catalog' ? storeOf(ui.store).name : `${storeOf(ui.store).name} ${c.n}`, '', `<div class="lview" id="lview">${c.pages.map(p => `<img src="${esc(p.b)}" alt="" loading="lazy" referrerpolicy="no-referrer">`).join('')}</div>${quickHtml(ui.store)}`);
  },
  photo: () => panel('Închide', 'Poză', '<button class="save" style="color:var(--red)" data-act="photo-del">Șterge</button>', `<img data-photo="${ui.sheet.pid}" alt="" style="width:100%;border-radius:16px;display:block">`),
};
const COLORS = ['#E8650A', '#EB4240', '#D9467A', '#8C1D18', '#B7791F', '#F2A51A', '#17924F', '#2EB87A', '#0E9AA7', '#1AA3B8', '#2F80ED', '#0F3277', '#5F7286', '#7A5A3C', '#3A3A3E', '#111111'];
const CARD_GLYPHS = ['carduri', 'cumparaturi', 'cross', 'shirt', 'lipstick', 'home', 'plug', 'fuel', 'dumbbell', 'game', 'book', 'forkknife', 'film', 'paw', 'vacante', 'gift', 'car', 'cup', 'boot', 'leaf', 'heart', 'star', 'wrench', 'music'];
const prevHtml = d => (d.code.trim() ? `<div class="ocard">${codeBox({ fmt: d.fmt || guessFormat(d.code.trim()), code: d.code.trim() })}</div>` : '');
const brandRow = b => `<button class="brand" data-act="brand" data-v="${b.key}"><span class="stile" style="${tileStyle(b)}">${mark(b)}</span><span>${esc(b.name)}</span></button>`;
function brandListHtml() {
  const q = norm(ui.sheet.q), hit = q ? bestNames(BRANDS, q) : BRANDS;
  const other = `<div class="group ${hit.length ? 'mt' : ''}"><button class="linkrow" data-act="brand" data-v="">${g('plus')}${q ? `Card nou: ${esc(ui.sheet.q.trim())}` : 'Alt magazin'}</button></div>`;
  if (q) return (hit.length ? `<div class="group">${hit.map(brandRow).join('')}</div>` : '') + other;
  return other.replace(' mt', '') + CARD_CATS.map(c => { const l = BRANDS.filter(b => b.cat === c[0]); return l.length ? `<div class="sec-title">${c[1]}</div><div class="group">${l.map(brandRow).join('')}</div>` : ''; }).join('');
}
function renderSheet() {
  const el = document.getElementById('sheet'), s = ui.sheet;
  sheetGen++;
  if (!s) { el.innerHTML = ''; delete el.dataset.t; document.body.style.overflow = ''; releaseWake(); return; }
  const same = el.dataset.t === s.type, y = same ? el.querySelector('.panel-body')?.scrollTop : 0;
  el.innerHTML = SHEETS[s.type]();
  el.dataset.t = s.type;
  const nb = el.querySelector('.panel-body');
  if (nb && y) nb.scrollTop = y;
  if (same) el.querySelectorAll('.panel, .overlay').forEach(x => { x.style.animation = 'none'; });
  document.body.style.overflow = 'hidden';
  initSegs(el); glueHyphens(el); drawCodes(el); fillPhotos(el);
  if (s.type === 'scan') startCamera();
  if (s.type === 'card') keepAwake(); else releaseWake();
  if (s.type === 'move') { const m = el.querySelector('#mv'); codeSvg('QRCode', m.dataset.t).then(x => { m.innerHTML = x; }).catch(() => toast('Codul nu a putut fi creat')); }
  if (s.type === 'page') { const v = el.querySelector('#lview'); v.scrollLeft = v.clientWidth * s.i; }
}
// the screen stays on while a card is open
let wake = null;
async function keepAwake() { try { wake ||= await navigator.wakeLock?.request('screen'); } catch (e) { /* not available */ } }
function releaseWake() { wake?.release?.().catch(() => {}); wake = null; }

// ---------- camera ----------
let cam = null;
function stopCamera() { if (cam) { cam.stop = true; cam.stream?.getTracks().forEach(t => t.stop()); cam = null; } }
async function startCamera() {
  stopCamera();
  const me = cam = { stop: false, stream: null }, msg = t => { const m = document.getElementById('scanmsg'); if (m) m.textContent = t; };
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) { msg(e.name === 'NotAllowedError' ? 'Camera nu are permisiune. Alege o poză.' : 'Camera nu e disponibilă. Alege o poză.'); return; }
  if (me.stop) { me.stream.getTracks().forEach(t => t.stop()); return; }
  const v = document.getElementById('cam');
  if (!v) return stopCamera();
  v.srcObject = me.stream;
  v.play().catch(() => {});
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  let last = '';
  while (!me.stop) {
    if (v.videoWidth) {
      const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height);
      try {
        const r = (await ZXingWASM.readBarcodes(x.getImageData(0, 0, c.width, c.height), READ)).find(b => b.isValid && b.text);
        if (me.stop) return;
        // a code counts only when read identically twice in a row
        if (r && r.text === last) { try { navigator.vibrate?.(20); } catch (e) { /* ignore */ } return gotCode(r); }
        last = r ? r.text : '';
      } catch (e) { msg('Codul nu poate fi citit pe acest telefon'); return; }
    }
    await new Promise(ok => setTimeout(ok, 90));
  }
}
function gotCode(r) {
  const s = ui.sheet;
  stopCamera();
  const link = r.text.match(/\/CardMe\/#c=([\w-]+)$/);   // the personal link, scanned inside the app
  if (link || r.text.startsWith(MOVE)) {
    let n = 0;
    try { n = unpackCards(link ? linkCards(link[1]) : r.text); } catch (e) { toast('Codul nu e complet'); return; }
    ui.sheet = null; ui.tab = 'cards'; renderSheet(); render();
    toast(n ? (n === 1 ? 'Un card adăugat' : `${count(n, 'card adăugat', 'carduri adăugate')}`) : 'Cardurile erau deja aici');
    return;
  }
  const d = s?.d;
  if (d) { Object.assign(d, { code: r.text, fmt: formatOf(r) }); openSheet({ type: 'edit', d }); toast('Cod găsit'); return; }
  toast('Acesta e codul unui singur card');   // Settings only takes the code that holds all the cards
  if (s?.type === 'scan') setTimeout(() => { if (ui.sheet === s) renderSheet(); }, 2600);
}
// the file button must be pressed inside the tap itself, otherwise iPhone ignores it
function pickFile(accept, fn, multiple) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.style.display = 'none';
  document.body.appendChild(i);
  i.onchange = () => { const f = [...i.files]; i.remove(); if (f.length) fn(multiple ? f : f[0]); };
  i.click();
}
const fromPhoto = () => pickFile('image/*', async f => {
  toast('Se citește codul', true);
  await new Promise(ok => setTimeout(ok, 60));   // lets the message appear before the reading starts
  let r = null;
  try { r = await readImage(f); } catch (e) { /* not an image */ }
  if (r) gotCode(r); else toast('Niciun cod găsit în poză');
});

// ---------- actions ----------
const draftOf = c => ({ id: c.id, brand: c.brand || '', name: c.name, cat: c.cat, color: c.color || COLORS[0], icon: c.icon || '', fmt: c.fmt || '', code: c.code || '', note: c.note || '', holder: c.holder || '' });
// what can tell that a code belongs to another shop: it is already saved there, it starts like that shop's code, or it is another kind of code
function wrongShop(d, code, fmt) {
  const others = db.cards.filter(c => c.id !== d.id && c.code && (c.brand || c.name) !== (d.brand || d.name.trim())), b = brandOf(d.brand);
  const same = others.find(c => c.code === code);
  if (same) return `Codul acesta e deja salvat la ${same.name}. Sigur e de la ${d.name.trim()}?`;
  const alike = code.length > 7 && others.find(c => c.fmt === fmt && c.code.length === code.length && c.code.slice(0, 5) === code.slice(0, 5));
  if (alike) return `Codul seamănă cu cel de la ${alike.name}. Sigur e de la ${d.name.trim()}?`;
  if (b?.fmt && fmt !== b.fmt) return `Cardurile ${b.name} au alt tip de cod. Sigur e de la ${b.name}?`;
  return '';
}
function newDraft(key) {
  const b = brandOf(key);
  return { id: '', brand: key, name: b ? b.name : (ui.sheet?.q || '').trim(), cat: b ? b.cat : 'altele', color: COLORS[db.cards.length % COLORS.length], icon: '', fmt: b?.fmt || '', code: '', note: '' };
}
function trash(kind, v, store) { db.trash.unshift({ kind, v, store, at: Date.now() }); }
let undoFn = null, undoTimer = null;
function showUndo(text, fn) {
  const u = document.getElementById('undo'); undoFn = fn;
  u.querySelector('span').textContent = text; u.classList.add('show');
  clearTimeout(undoTimer); undoTimer = setTimeout(() => u.classList.remove('show'), 6000);
}
const itemById = id => { for (const s of STORES) { const b = basketOf(s.key).find(x => x.id === id); if (b) return [s.key, b]; } return []; };
function removeItem(id, quiet) {
  const [k, b] = itemById(id);
  if (!b) return;
  const l = basketOf(k), at = l.indexOf(b);
  l.splice(at, 1); trash('item', b, k); save(); refresh();
  if (!quiet) showUndo(`${b.n}: scos din coș`, () => { db.trash = db.trash.filter(t => t.v !== b && t.v.id !== b.id); b.q = b.q || 1; basketOf(k).splice(at, 0, b); save(); refresh(); });
}
function confirmSwipeDelete(kind, id) {
  const [, b] = itemById(id);
  if (b) ask(`Ștergi „${b.n}” din coș?`, [{ label: 'Șterge', danger: true, run: () => removeItem(id, true) }]);
}
function refresh() { if (ui.searching) { updateSearchLayer(); renderTabbar(); } else if (!ui.sheet) render(); else renderTabbar(); }
function quickAdd(el) {
  const k = el.dataset.store, t = el.value.trim();
  if (!t) { el.focus(); return; }
  for (const part of t.split(/[,;]\s+|\n/).map(x => x.trim()).filter(Boolean)) {
    const m = part.match(/^(.*?)[\s,]+(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:lei|ron)?$/i);
    const priced = m && m[1].trim() && (/[.,]\d/.test(m[2]) || /(lei|ron)$/i.test(part));
    basketOf(k).push({ id: uid(), n: (priced ? m[1] : part).trim().replace(/^./, c => c.toUpperCase()), p: priced ? parseFloat(m[2].replace(',', '.')) : 0, q: 1 });
  }
  save(); el.value = '';
  toast(`Adăugat în coșul ${storeOf(k).name}`);
  if (!ui.sheet) { render(); document.getElementById('quick')?.focus(); } else renderTabbar();
}
async function exportData() {
  const photos = {};
  for (const id of db.cards.flatMap(c => c.photos || [])) { try { photos[id] = await idb('readonly', s => s.get(id)); } catch (e) { /* skip */ } }
  const file = new File([JSON.stringify({ app: 'CardMe', data: db, photos })], `CardMe ${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const importData = () => pickFile('.json,application/json', async f => {
  let d;
  try { d = JSON.parse(await f.text()); if (d.app !== 'CardMe' || !Array.isArray(d.data?.cards)) throw 0; } catch (e) { toast('Fișierul nu e o copie CardMe'); return; }
  ask('Înlocuiești datele de acum cu cele din copie?', [{ label: 'Înlocuiește', danger: true, run: async () => {
    for (const [id, v] of Object.entries(d.photos || {})) if (typeof v === 'string' && v.startsWith('data:image/')) { try { await idb('readwrite', s => s.put(v, id)); } catch (e) { /* skip */ } }
    db = fix(d.data); db.cards.forEach(c => { c.svg = ''; }); save(); render(); toast('Datele au fost încărcate');
  } }]);
});
const ACT = {
  close: closeSheet,
  action(el) { const a = ui.sheet.actions[+el.dataset.i], p = ui.sheet.prev; ui.sheet = p; if (!p) renderSheet(); a.run(); if (p && ui.sheet === p) renderSheet(); },
  undo() { document.getElementById('undo').classList.remove('show'); undoFn?.(); undoFn = null; },
  'new': () => openSheet({ type: 'new', q: '' }),
  brand(el) {   // a code already read is kept when the shop was the wrong one
    const k = ui.sheet?.keep, d = newDraft(el.dataset.v);
    if (k) Object.assign(d, { id: k.id, code: k.code, fmt: k.fmt, note: k.note, holder: k.holder });
    openSheet({ type: 'edit', d });
  },
  'card-sort': () => ask('Ordonează după', Object.entries(CARD_SORTS).map(([k, v]) => ({ label: v[0], selected: cardSort() === k, run: () => { db.settings.cardSort = k; save(); render(); } }))),
  card(el) {
    const c = cardById(el.dataset.id); if (!c) return;
    if (c.code) { c.uses = (c.uses || 0) + 1; save(); if (cardSort() === 'use') render(); }
    openSheet(c.code ? { type: 'card', id: c.id } : { type: 'edit', d: draftOf(c) });
  },
  edit: () => openSheet({ type: 'edit', d: draftOf(cardById(ui.sheet.id)) }),
  color(el) { ui.sheet.d.color = el.dataset.v; renderSheet(); },
  cicon(el) { ui.sheet.d.icon = el.dataset.v; renderSheet(); },
  async 'edit-save'(el, sure) {
    const d = ui.sheet.d, code = d.code.trim(), fmt = d.fmt || guessFormat(code), name = d.name.trim();
    if (!name) { toast('Scrie numele'); return; }
    if (!code && !d.id) { toast('Scanează sau scrie codul'); return; }
    if (code) { try { await codeSvg(fmt, code); } catch (e) { toast('Codul nu se potrivește cu tipul ales'); return; } }
    const was = d.id && cardById(d.id), doubt = code && !sure && !(was && was.code === code && was.name === name) && wrongShop(d, code, fmt);
    if (doubt) {
      ask(doubt, [{ label: 'Alege alt magazin', run: () => openSheet({ type: 'new', q: '', keep: d }) }, { label: 'Salvează oricum', run: () => ACT['edit-save'](null, true) }]);
      return;
    }
    const v = { brand: d.brand, name, cat: d.cat, color: d.color, icon: d.icon, fmt, code, note: d.note.trim(), holder: (d.holder || '').trim(), svg: '' };
    let c = d.id && cardById(d.id);
    if (c) Object.assign(c, v); else { c = { id: uid(), photos: [], ...v }; db.cards.push(c); }
    if (!save()) return;
    ui.sheet = code ? { type: 'card', id: c.id } : null; renderSheet(); render();
  },
  'card-del'() {
    const c = cardById(ui.sheet.id || ui.sheet.d?.id);
    ask(`Ștergi cardul ${c.name}?`, [{ label: 'Șterge', danger: true, run: () => { db.cards = db.cards.filter(x => x !== c); trash('card', c); save(); ui.sheet = null; renderSheet(); render(); toast('Card șters'); } }]);
  },
  full() { const c = cardById(ui.sheet?.id); if (!c?.svg) return; const f = document.getElementById('full'); f.innerHTML = `<div class="${codeCls(c.fmt)}">${c.svg}</div>`; f.className = 'on'; },
  scan: () => openSheet({ type: 'scan', d: ui.sheet.d, prev: { type: 'edit', d: ui.sheet.d } }),
  bring: () => openSheet({ type: 'scan' }),
  photo: fromPhoto, 'scan-photo': fromPhoto,
  'photo-add'() {
    const c = cardById(ui.sheet.id);
    pickFile('image/*', async f => { try { const id = uid(), v = await shrink(f); await idb('readwrite', s => s.put(v, id)); (c.photos ||= []).push(id); save(); renderSheet(); } catch (e) { toast('Poza nu a putut fi salvată'); } });
  },
  'photo-open': el => openSheet({ type: 'photo', pid: el.dataset.id, prev: ui.sheet }),
  'photo-del'() {
    const { pid, prev } = ui.sheet;
    ask('Ștergi poza? Nu se poate anula.', [{ label: 'Șterge', danger: true, run: async () => { const c = cardById(prev.id); c.photos = c.photos.filter(x => x !== pid); save(); ui.sheet = prev; renderSheet(); try { await idb('readwrite', s => s.delete(pid)); } catch (e) { /* ignore */ } } }]);
  },
  shop(el) { const v = el.dataset.v; Object.assign(ui, { shop: v, store: v === 'all' ? '' : v, ocat: '', when: 'now', leaf: 0, limit: 60 }); render(); scroller().scrollTo(0, 0); },
  when(el) { ui.when = el.dataset.v; ui.limit = 60; render(); },
  leaf(el) { ui.leaf = +el.dataset.v; render(); },
  page: el => openSheet({ type: 'page', i: +el.dataset.i }),
  ocat() {
    const base = offers.items.filter(x => (ui.when === 'now') === running(x) && (!ui.store || x.s === ui.store));
    const cs = OFFER_CATS.filter(c => base.some(x => x.c === c[0])), pick = v => () => { ui.ocat = v; ui.limit = 60; render(); scroller().scrollTo(0, 0); };
    const list = cs.map(c => ({ label: c[1], icon: iconBox(c[2], c[3]), selected: ui.ocat === c[0], run: pick(c[0]) }));
    if (cs.length % 2) list.unshift({ label: 'Toate categoriile', icon: iconBox('liste', '#E8650A'), selected: !ui.ocat, run: pick('') });
    else if (ui.ocat) list.unshift({ label: 'Toate categoriile', icon: iconBox('liste', '#E8650A'), run: pick('') });
    ask('Categorie', list, { grid: true });
  },
  sort: () => ask('Ordonează după', Object.entries(SORTS).map(([k, v]) => ({ label: v[0], selected: ui.sort === k, run: () => { ui.sort = k; ui.limit = 60; render(); } }))),
  oadd(el) {
    const x = offers.byId.get(el.dataset.id);
    basketOf(x.s).push({ id: uid(), oid: x.i, n: x.n, u: x.u, p: x.p, o: x.o, d: x.d, k: x.k, w: x.w, f: x.f, t: x.t, c: x.c, q: x.w ? 2 : 1 });
    save(); swapRow(el, x); try { navigator.vibrate?.(8); } catch (e) { /* ignore */ }
  },
  oqty(el) {
    const x = offers.byId.get(el.dataset.id), b = inBasket(x);
    b.q += +el.dataset.v;
    if (b.q < 1) { const l = basketOf(x.s); l.splice(l.indexOf(b), 1); }
    save(); swapRow(el, x);
  },
  basket(el) { ui.basket = el.dataset.v; render(); scroller().scrollTo(0, 0); },
  back() { ui.basket = null; ui.shop = null; ui.store = ''; ui.ocat = ''; render(); scroller().scrollTo(0, 0); },
  quick: () => quickAdd(document.getElementById('quick')),
  tick(el) {
    const [, b] = itemById(el.dataset.id); b.done = !b.done; save(); refresh();
    if (b.done) showUndo(`${b.n}: luat`, () => { b.done = false; save(); refresh(); });
  },
  bqty(el) { const [, b] = itemById(el.dataset.id); if (b.q + +el.dataset.v < 1) { removeItem(b.id); return; } b.q += +el.dataset.v; save(); refresh(); },
  'item-del': el => confirmSwipeDelete('item', el.dataset.id),
  'basket-clear'() {
    const k = ui.basket, l = basketOf(k);
    ask(l.length === 1 ? `Ștergi produsul din coșul ${storeOf(k).name}?` : `Ștergi ${l.length < 20 ? 'cele ' : ''}${count(l.length, 'produs', 'produse')} din coșul ${storeOf(k).name}?`, [{ label: 'Golește coșul', danger: true, run: () => { l.forEach(b => trash('item', b, k)); db.baskets[k] = []; save(); render(); } }]);
  },
  theme(el) { applyTheme(el.dataset.v); render(); },
  icons(el) { db.settings.iconStyle = el.dataset.v; save(); render(); document.querySelectorAll('#tabbar button[data-tab]').forEach((b, i) => { b.querySelector('svg').outerHTML = tabIcon(TABS[i][2]); }); },
  install: () => ask('În Safari apasă butonul de partajare, apoi „Adaugă pe ecranul principal”', []),
  'export': exportData, 'import': importData,
  move: () => openSheet({ type: 'move', i: 0 }),
  'move-i'(el) { ui.sheet.i = +el.dataset.v; renderSheet(); },
  trash: () => openSheet({ type: 'trash' }),
  restore(el) {
    const t = db.trash.splice(+el.dataset.i, 1)[0];
    if (t.kind === 'card') db.cards.push(t.v); else { t.v.q = t.v.q || 1; basketOf(t.store).push(t.v); }
    save(); renderSheet(); toast('Recuperat');
  },
  'trash-clear': () => ask('Ștergi definitiv tot ce e aici? Nu se poate anula.', [{ label: 'Șterge definitiv', danger: true, run: async () => {
    const ids = db.trash.flatMap(t => t.v.photos || []); db.trash = []; save();
    for (const id of ids) { try { await idb('readwrite', s => s.delete(id)); } catch (e) { /* ignore */ } }
  } }]),
  wipe: () => ask('Ștergi toate cardurile, coșurile și setările? Nu se poate anula.', [{ label: 'Șterge toate datele', danger: true, run: async () => {
    db = fix({}); save(); applyTheme('auto'); try { await idb('readwrite', s => s.clear()); } catch (e) { /* ignore */ } render(); toast('Datele au fost șterse');
  } }]),
  'search-cancel': exitSearch,
  sugg(el) { ui.searchMore = {}; ui.searchFilter = el.dataset.v; document.getElementById('gsearch')?.blur(); updateSearchLayer(); },
  'filter-clear'() { ui.searchMore = {}; ui.searchFilter = null; updateSearchLayer(); },
  smore(el) { ui.searchMore[el.dataset.v] = (ui.searchMore[el.dataset.v] || FEW) + 60; updateSearchLayer(); },
  recent(el) { ui.searchMore = {}; ui.searchQ = el.dataset.v; document.getElementById('gsearch').value = ui.searchQ; updateSearchLayer(); },
  'recent-del'(el) { recents().splice(+el.dataset.i, 1); save(); updateSearchLayer(); },
  'recent-clear'() { db.recents[ui.tab] = []; save(); updateSearchLayer(); },
};
function swapRow(el, x) {   // only this row changes; the list stays where it is
  const row = el.closest('.offer'), showStore = !!row.querySelector('.stag');
  row.outerHTML = offerRow(x, showStore); renderTabbar();
}
document.addEventListener('click', ev => {
  const f = document.getElementById('full');
  if (f.classList.contains('on')) { f.className = ''; f.innerHTML = ''; return; }
  const el = ev.target.closest('[data-act]');
  if (!el) { const t = ev.target.closest('#tabbar button[data-tab]'); if (t && ev.detail === 0) switchTab(t.dataset.tab); return; }
  ACT[el.dataset.act]?.(el);
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'gsearch') { ui.searchQ = t.value; ui.searchFilter = null; ui.searchMore = {}; updateSearchLayer(); return; }
  if (t.id === 'bq') { ui.sheet.q = t.value; document.getElementById('blist').innerHTML = brandListHtml(); return; }
  if (t.dataset.bind && ui.sheet?.type === 'edit') {
    const d = ui.sheet.d, k = t.dataset.bind;
    d[k] = t.value;
    if (k === 'code') { if (!brandOf(d.brand)?.fmt) { d.fmt = guessFormat(d.code.trim()); const s = document.querySelector('[data-bind="fmt"]'); if (s) s.value = d.fmt; } }
    if (k === 'code' || k === 'fmt') { const p = document.getElementById('prev'); p.innerHTML = prevHtml(d); drawCodes(p); }
  }
});
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter') return;
  if (ev.target.id === 'quick') { ev.preventDefault(); quickAdd(ev.target); }
  else if (ev.target.id === 'gsearch') ev.target.blur();
});
// a product picture that can't be loaded becomes the category drawing
document.addEventListener('error', ev => {
  const i = ev.target;
  if (i.tagName === 'IMG' && i.dataset.c) { const c = offerCat(i.dataset.c); i.parentElement.innerHTML = iconBox(c[2], c[3]); }
}, true);
let toastTimer;
function toast(msg, stay) {
  const t = document.getElementById('toast');
  t.textContent = String(msg).replace(GLUE_RE, '$1\u2011'); t.classList.add('show');
  clearTimeout(toastTimer); if (!stay) toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- hold a card and drag it to another place ----------
let hold = null, cdrag = null;
document.addEventListener('pointerdown', ev => {
  const t = ev.target.closest('.ctile');
  if (!t || ui.sheet) return;
  hold = { t, x: ev.clientX, y: ev.clientY, id: ev.pointerId, timer: setTimeout(() => {
    const grid = t.parentElement; if (grid.children.length < 2) { hold = null; return; }
    const r = t.getBoundingClientRect();
    cdrag = { t, grid, id: hold.id, dx: hold.x - r.left, dy: hold.y - r.top, w: r.width, h: r.height, x: hold.x, y: hold.y }; hold = null;
    t.classList.add('lifted'); t.style.transform = 'scale(1.04)'; try { navigator.vibrate?.(15); } catch (e) { /* ignore */ }
  }, 450) };
});
document.addEventListener('pointermove', ev => {
  if (hold && ev.pointerId === hold.id && Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) > 8) { clearTimeout(hold.timer); hold = null; }
  if (!cdrag || ev.pointerId !== cdrag.id) return;
  const { t, grid } = cdrag;
  t.style.transform = '';
  const over = [...grid.children].find(k => { if (k === t) return false; const r = k.getBoundingClientRect(); return ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom; });
  if (over && performance.now() - (cdrag.last || 0) > 160) {
    cdrag.last = performance.now();
    const l = [...grid.children]; if (l.indexOf(over) > l.indexOf(t)) over.after(t); else over.before(t);
  }
  const r = t.getBoundingClientRect();
  t.style.transform = `translate(${ev.clientX - r.left - r.width * cdrag.dx / cdrag.w}px, ${ev.clientY - r.top - r.height * cdrag.dy / cdrag.h}px) scale(1.04)`;
});
document.addEventListener('touchmove', ev => { if (cdrag) ev.preventDefault(); }, { passive: false });
function endHold() {
  if (hold) { clearTimeout(hold.timer); hold = null; }
  if (!cdrag) return;
  const { t, grid } = cdrag; cdrag = null;
  suppressClick = true; setTimeout(() => { suppressClick = false; }, 350);
  t.classList.remove('lifted'); t.style.transform = '';
  const ids = [...grid.querySelectorAll('.ctile')].map(k => k.dataset.id).filter(cardById), rest = db.cards.filter(c => !ids.includes(c.id)), by = new Map(db.cards.map(c => [c.id, c]));
  const before = [...db.cards].sort(CARD_SORTS[cardSort()][1]).map(c => c.id).join();
  if (ids.join() !== before) { db.cards = [...ids.map(id => by.get(id)), ...rest]; db.settings.cardSort = 'own'; }   // moved by hand: from now on it is your own order
  save(); render();
}
document.addEventListener('pointerup', endHold);
document.addEventListener('pointercancel', endHold);

// ---------- start ----------
(function restore() {   // after an automatic update, come back to the same screen
  try { const s = JSON.parse(sessionStorage.getItem('cardme.ui') || 'null'); sessionStorage.removeItem('cardme.ui'); if (s) { Object.assign(ui, s.ui); setTimeout(() => scroller().scrollTo(0, s.y || 0), 60); } } catch (e) { /* ignore */ }
})();
// a personal link brings the cards along (the part after # never leaves the phone). Each link is used once, so deleted cards stay deleted.
const linkCards = h => MOVE + new TextDecoder().decode(Uint8Array.from(atob(h.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
function cardsFromLink() {
  const m = location.hash.match(/^#c=([\w-]+)$/);
  if (!m) return;
  try {
    if (localStorage.getItem('cardme.link') === m[1]) return;
    const n = unpackCards(linkCards(m[1]));
    localStorage.setItem('cardme.link', m[1]);
    if (n) setTimeout(() => toast(n === 1 ? 'Un card adăugat' : count(n, 'card adăugat', 'carduri adăugate')), 500);
  } catch (e) { toast('Linkul nu e complet'); }
}
cardsFromLink();
window.addEventListener('hashchange', () => { cardsFromLink(); render(); });
save();
render();
loadOffers();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
try { navigator.storage?.persist?.(); } catch (e) { /* ignore */ }
async function checkForUpdate() {
  if (Date.now() - offers.at > 36e5) loadOffers();
  if (BUILD_ID === 'dev' || ui.sheet || document.body.classList.contains('typing')) return;
  try {
    const m = (await (await fetch('app.js?u=' + Date.now(), { cache: 'no-store' })).text()).match(/const BUILD_ID = '([^']+)'/);
    if (m && m[1] !== BUILD_ID && !ui.sheet) {
      sessionStorage.setItem('cardme.ui', JSON.stringify({ ui: { tab: ui.tab, basket: ui.basket, shop: ui.shop, store: ui.store, when: ui.when, ocat: ui.ocat, sort: ui.sort }, y: scroller().scrollTop }));
      location.reload();
    }
  } catch (e) { /* offline */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); else if (ui.sheet?.type === 'scan') closeSheet(); });
window.addEventListener('pageshow', () => setTimeout(checkForUpdate, 1500));
window.addEventListener('resize', () => { if (!tabDrag) placePill(document.querySelector(`#tabbar button[data-tab="${ui.tab}"]`)); });
