'use strict';
/* CardMe – glass bottom bar, fixed header, swipes and sliding buttons: the same behaviour as MindMe. */
let fixObs = null, drag = null;
function markScrolled() { document.body.classList.toggle('scrolled', (scroller().scrollTop || 0) > 4); }
window.addEventListener('scroll', markScrolled, { passive: true });
// Romanian short forms joined by a hyphen ("salvează-l", "într-o", "dintr-un") must never break at the hyphen:
// swap the hyphen for a non-breaking one (looks identical) in everything on screen
const GLUE_RE = /(\p{L})-(?=(?:l|o|i|le|li|lor|mi|ți|ti|și|si|ne|vă|va|un|al|ai|am|ați|au|a|s|n|lea|nd)(?!\p{L}))/gu;
function glueHyphens(root) {
  if (!root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeValue.includes('-') && !n.parentElement?.closest('input,textarea,script,style')) {
      const v = n.nodeValue.replace(GLUE_RE, '$1‑');
      if (v !== n.nodeValue) n.nodeValue = v;
    }
  }
}
function pinHeader(app) {
  const fh = document.getElementById('fixhead');
  fh.innerHTML = '';
  const parts = [];
  if (!document.body.classList.contains('inapp')) {
    const hrow = app.querySelector('.mainhead .hrow');
    if (hrow) { parts.push(hrow); const sb = app.querySelector('.mainhead .sbar'); if (sb) parts.push(sb); }
    else {
      const tb = app.querySelector(':scope > .topbar');
      if (tb) {
        parts.push(tb);
        const h1 = tb.nextElementSibling;
        if (h1 && h1.tagName === 'H1') {
          parts.push(h1);
          // the line under the title (e.g. a trip's dates) belongs to the title: pinned with it, never cut off
          const sub = h1.nextElementSibling;
          if (sub && sub.classList.contains('sub')) parts.push(sub);
        }
      }
    }
  }
  parts.forEach(p => fh.appendChild(p));
  fh.classList.toggle('on', parts.length > 0);
  const fit = () => { app.style.paddingTop = fh.classList.contains('on') ? fh.offsetHeight + 'px' : ''; };
  fit();
  if (!fixObs && window.ResizeObserver) { fixObs = new ResizeObserver(fit); fixObs.observe(fh); }
}

const isTypingField = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(el.type)));
document.addEventListener('focusin', ev => {
  if (!isTypingField(ev.target)) return;
  document.body.classList.add('typing');
  if (ev.target.id === 'quickadd') {
    setTimeout(() => {
      const top = ev.target.getBoundingClientRect().top + scroller().scrollTop - 72;
      scroller().scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }, 250);
  }
});
document.addEventListener('focusout', () => {
  setTimeout(() => { if (!isTypingField(document.activeElement)) document.body.classList.remove('typing'); }, 80);
});
function placePill(btn, x) {
  const bar = document.getElementById('tabbar');
  const pill = bar.querySelector('.pill');
  if (!pill || !btn) return;
  // layout sizes (not affected by the bar's grow/shrink animation)
  const br = bar.getBoundingClientRect();
  const scale = br.width / (bar.offsetWidth || br.width) || 1;
  const w = btn.offsetWidth - 4;
  const left = x === undefined
    ? btn.offsetLeft + 2
    : Math.max(4, Math.min(bar.offsetWidth - w - 4, (x - br.left) / scale - w / 2));
  pill.style.width = w + 'px';
  pill.style.transform = `translateX(${left}px)`;
}
let tabDrag = null;
function tabAt(x) {
  const btns = [...document.querySelectorAll('#tabbar button[data-tab]')];
  return btns.find(b => { const r = b.getBoundingClientRect(); return x >= r.left && x < r.right; })
    || (x < btns[0].getBoundingClientRect().left ? btns[0] : btns[btns.length - 1]);
}
document.addEventListener('pointerdown', ev => {
  const bar = ev.target.closest('#tabbar');
  if (!bar || ui.sheet) return;
  ev.preventDefault();
  tabDrag = { id: ev.pointerId, startX: ev.clientX, moved: false, over: tabAt(ev.clientX) };
  try { bar.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  bar.classList.add('dragging', 'pressing', 'dragstart');
  clearTimeout(bar._ds); bar._ds = setTimeout(() => bar.classList.remove('dragstart'), 170);
  bar.classList.remove('compact');
  placePill(tabDrag.over, ev.clientX);
  markOver(tabDrag.over);
  tintTabs(ev.clientX);
  lensMove(ev.clientX, true);
});
// ---------- liquid-glass lens (like iOS 26 / WhatsApp): while you drag along the bottom bar, a clear lens
// follows the finger and magnifies the icons under it, with bright rim and rainbow edges ----------
function lensMove(x, start) {
  const bar = document.getElementById('tabbar');
  let L = document.getElementById('lens');
  if (!L) {
    L = document.createElement('div'); L.id = 'lens';
    L.innerHTML = '<div class="lensrow"></div><i class="lensrim"></i><i class="lensshine"></i>';
    document.body.appendChild(L);
  }
  const btns = [...bar.querySelectorAll('button[data-tab]')];
  const row = L.querySelector('.lensrow');
  row.innerHTML = btns.map(b => b.outerHTML).join('');
  row.querySelectorAll('button').forEach(b => { b.style.transform = ''; b.removeAttribute('data-tab'); });
  const br = bar.getBoundingClientRect();
  const bw = br.width / btns.length;
  const w = bw + 34, h = br.height + 12;
  const cx = Math.max(br.left + w / 2 - 6, Math.min(br.right - w / 2 + 6, x));
  const left = cx - w / 2, top = br.top + br.height / 2 - h / 2;
  Object.assign(L.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' });
  Object.assign(row.style, { left: (br.left - left) + 'px', top: (br.top - top) + 'px', width: br.width + 'px', height: br.height + 'px',
    transformOrigin: `${cx - br.left}px 50%` });
  if (start) { L.classList.remove('off'); void L.offsetWidth; L.classList.add('on'); bar.classList.add('lensing'); }
}
function lensHide() {
  const L = document.getElementById('lens');
  document.getElementById('tabbar')?.classList.remove('lensing');
  if (L) L.classList.remove('on');
}
function markOver(btn) {
  document.querySelectorAll('#tabbar button[data-tab]').forEach(b => b.classList.toggle('over', b === btn));
}
// "magnifier" while your finger slides along a row of buttons: the one under the finger grows,
// its neighbours a little less, the rest stay normal — changing smoothly with the distance
function magnify(buttons, x, maxScale, reach) {
  buttons.forEach(b => {
    const r = b.getBoundingClientRect();
    const dist = Math.abs(x - (r.left + r.width / 2));
    const k = Math.max(0, 1 - dist / (r.width * reach));
    const s = 1 + (maxScale - 1) * k * k * (3 - 2 * k);   // smooth curve
    b.style.transform = s > 1.001 ? `scale(${s.toFixed(3)})` : '';   // grows in place, stays inside the capsule
  });
}
function unmagnify(buttons) { buttons.forEach(b => { b.style.transform = ''; }); }
// liquid glass: while you drag, the bubble stretches with the finger's speed and settles when it slows down
function stretchPill(pill, drag, x) {
  return;   // stretching turned off: the user wants a plain clear bubble
  // eslint-disable-next-line no-unreachable
  if (!pill) return;
  const now = performance.now();
  const dt = Math.max(16, now - (drag.t || now));
  const v = drag.lx === undefined ? 0 : (x - drag.lx) / dt;
  drag.t = now; drag.lx = x;
  const s = 1 + Math.min(0.3, Math.abs(v) * 0.4);
  pill.style.scale = `${s.toFixed(3)} ${(1 - (s - 1) * 0.35).toFixed(3)}`;
  clearTimeout(pill._settle);
  pill._settle = setTimeout(() => { pill.style.scale = ''; }, 110);
}
document.addEventListener('pointermove', ev => {
  if (!tabDrag || ev.pointerId !== tabDrag.id) return;
  if (Math.abs(ev.clientX - tabDrag.startX) > 6) tabDrag.moved = true;
  const over = tabAt(ev.clientX);
  if (over !== tabDrag.over) { tabDrag.over = over; try { navigator.vibrate?.(6); } catch (e) { /* ignore */ } }
  markOver(over);
  placePill(over, ev.clientX);
  tintTabs(ev.clientX);
  lensMove(ev.clientX);
});
// while dragging: each tab's text and icon turn turquoise gradually as the finger (and the lens) gets closer,
// and fade back as it moves away, in step with the magnifier
function tintTabs(x) {
  document.querySelectorAll('#tabbar button[data-tab]').forEach(b => {
    const r = b.getBoundingClientRect();
    const k = Math.max(0, 1 - Math.abs(x - (r.left + r.width / 2)) / (r.width * .95));
    const e = k * k * (3 - 2 * k);   // smooth curve
    b.style.color = `color-mix(in srgb, var(--accent) ${Math.round(e * 100)}%, color-mix(in srgb, var(--text) 58%, transparent))`;
  });
}
function endTabDrag(ev) {
  if (!tabDrag || (ev && ev.pointerId !== tabDrag.id)) return;
  const target = tabDrag.over;
  tabDrag = null;
  const bar = document.getElementById('tabbar');
  bar.classList.remove('dragging', 'pressing');
  markOver(null);
  lensHide();
  unmagnify([...bar.querySelectorAll('button[data-tab]')]);
  bar.querySelectorAll('button[data-tab]').forEach(b => { b.style.color = ''; });
  if (ev && ev.type === 'pointercancel') { renderTabbar(); return; }
  if (target) { placePill(target); switchTab(target.dataset.tab); }
}
document.addEventListener('pointerup', endTabDrag);
document.addEventListener('pointercancel', endTabDrag);
window.addEventListener('resize', () => { if (!tabDrag) placePill(document.querySelector(`#tabbar button[data-tab="${ui.tab}"]`)); });
// scrolling down: the glass bar gets a little smaller; scrolling up or at the top: back to normal
let lastScrollY = 0;
// (the bar no longer shrinks while scrolling: content now stops right above it)
function scroller() { return document.scrollingElement || document.documentElement; }

// ---------- swipe on a row ----------
// right → red "Șterge" on the left; left (lists only) → "Setări" on the right.
// A long swipe that you let go of runs the action directly (delete still asks for confirmation).
const SWIPE_W = 92;
let sw0 = null, openSwipeEl = null, suppressClick = false;
function resetSwipe(wrap) {
  const c = wrap.querySelector('.swipe-content');
  if (c) { c.style.transition = ''; c.style.transform = ''; }
  wrap.classList.remove('open', 'armed');
  delete wrap.dataset.dir;
  delete wrap.dataset.open;
}
function closeSwipe(except) {
  if (openSwipeEl && openSwipeEl !== except) { resetSwipe(openSwipeEl); openSwipeEl = null; }
}
const isSwipeBtn = t => t.closest('.swipe-del, .swipe-set');
document.addEventListener('pointerdown', ev => {
  if (drag || ui.sheet) return;
  const wrap = ev.target.closest('.swipe[data-swipe]');
  if (!wrap || isSwipeBtn(ev.target)) { if (!isSwipeBtn(ev.target)) closeSwipe(); return; }
  const base = wrap === openSwipeEl ? (wrap.dataset.open === 'l' ? -SWIPE_W : SWIPE_W) : 0;
  sw0 = { wrap, content: wrap.querySelector('.swipe-content'), x: ev.clientX, y: ev.clientY,
          base, active: false, id: ev.pointerId, now: base, canLeft: !!wrap.querySelector('.swipe-set') };
});
document.addEventListener('pointermove', ev => {
  if (!sw0 || ev.pointerId !== sw0.id) return;
  const dx = ev.clientX - sw0.x, dy = ev.clientY - sw0.y;
  if (!sw0.active) {
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      sw0.active = true;
      closeSwipe(sw0.wrap);
      sw0.content.style.transition = 'none';
      sw0.width = sw0.content.getBoundingClientRect().width;
      document.activeElement?.blur?.();
    } else if (Math.abs(dy) > 10) { sw0 = null; return; } else return;
  }
  const w = sw0.width;
  const x = Math.max(sw0.canLeft ? -w : 0, Math.min(w, sw0.base + dx));
  sw0.now = x;
  sw0.content.style.transform = `translateX(${x}px)`;
  sw0.wrap.dataset.dir = x > 0 ? 'r' : x < 0 ? 'l' : '';
  const armed = Math.abs(x) > w * 0.5;
  if (armed !== sw0.wrap.classList.contains('armed')) {
    sw0.wrap.classList.toggle('armed', armed);
    try { navigator.vibrate?.(8); } catch (e) { /* ignore */ }
  }
});
function endSwipe() {
  if (!sw0) return;
  const s = sw0;
  sw0 = null;
  if (!s.active) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 350);
  const w = s.width || 300;
  const id = s.wrap.dataset.id, kind = s.wrap.dataset.swipe;
  if (s.now > w * 0.5) {            // long swipe right → delete (with confirmation)
    resetSwipe(s.wrap); openSwipeEl = null;
    confirmSwipeDelete(kind, id);
    return;
  }
  if (s.now < -w * 0.5) {           // long swipe left → settings
    resetSwipe(s.wrap); openSwipeEl = null;
    openCategory(id);
    return;
  }
  s.content.style.transition = '';
  s.wrap.classList.remove('armed');
  if (s.now > SWIPE_W * 0.5) {
    s.content.style.transform = `translateX(${SWIPE_W}px)`;
    s.wrap.classList.add('open'); s.wrap.dataset.open = 'r'; s.wrap.dataset.dir = 'r';
    openSwipeEl = s.wrap;
  } else if (s.now < -SWIPE_W * 0.5) {
    s.content.style.transform = `translateX(${-SWIPE_W}px)`;
    s.wrap.classList.add('open'); s.wrap.dataset.open = 'l'; s.wrap.dataset.dir = 'l';
    openSwipeEl = s.wrap;
  } else {
    resetSwipe(s.wrap);
    openSwipeEl = null;
  }
}
document.addEventListener('pointerup', endSwipe);
document.addEventListener('pointercancel', endSwipe);
// a tap on an open row just closes it
document.addEventListener('click', ev => {
  if (suppressClick) { ev.stopImmediatePropagation(); ev.preventDefault(); return; }
  if (openSwipeEl && !isSwipeBtn(ev.target)) {
    const inside = openSwipeEl.contains(ev.target);
    closeSwipe();
    if (inside) { ev.stopImmediatePropagation(); ev.preventDefault(); }
  }
}, true);
// ---------- segmented buttons: sliding bubble + drag your finger across (like the bottom bar) ----------
const segPos = {};
const segKey = seg => [...seg.querySelectorAll(':scope > button')].map(b => `${b.dataset.act || ''}:${b.dataset.v || b.dataset.f || ''}`).join('|');
const setSegPill = (p, pos) => { p.style.width = pos.width + 'px'; p.style.transform = `translateX(${pos.left}px)`; };
function initSegs(root) {
  (root || document).querySelectorAll('.seg, .segin').forEach(seg => {
    let pill = seg.querySelector(':scope > .segpill');
    if (!pill) { pill = document.createElement('span'); pill.className = 'segpill'; seg.prepend(pill); }
    const on = seg.querySelector(':scope > button.on');
    if (!on || !on.offsetWidth) { pill.style.opacity = on ? '' : '0'; return; }
    pill.style.opacity = '';
    const key = segKey(seg);
    const to = { left: on.offsetLeft, width: on.offsetWidth };
    const from = segPos[key];
    seg.classList.add('noanim');
    setSegPill(pill, from && from.left !== to.left ? from : to);
    void pill.offsetWidth;
    seg.classList.remove('noanim');
    if (from && from.left !== to.left) requestAnimationFrame(() => setSegPill(pill, to));
    segPos[key] = to;
  });
}
let segDrag = null;
document.addEventListener('pointerdown', ev => {
  const seg = ev.target.closest('.seg, .segin');
  if (!seg || ev.button > 0) return;
  segDrag = { seg, id: ev.pointerId, x: ev.clientX, moved: false, over: null, left: 0, width: 0 };
});
document.addEventListener('pointermove', ev => {
  if (!segDrag || ev.pointerId !== segDrag.id) return;
  const { seg } = segDrag;
  if (!segDrag.moved && Math.abs(ev.clientX - segDrag.x) < 7) return;
  if (!segDrag.moved) {
    seg.classList.add('dragstart');
    clearTimeout(seg._ds); seg._ds = setTimeout(() => seg.classList.remove('dragstart'), 170);
  }
  segDrag.moved = true;
  seg.classList.add('dragging');
  const btns = [...seg.querySelectorAll(':scope > button')];
  const sr = seg.getBoundingClientRect();
  const over = btns.find(b => { const r = b.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX < r.right; })
    || (ev.clientX < sr.left + sr.width / 2 ? btns[0] : btns[btns.length - 1]);
  if (over !== segDrag.over) { segDrag.over = over; try { navigator.vibrate?.(6); } catch (e) { /* ignore */ } }
  btns.forEach(b => b.classList.toggle('over', b === over));
  magnify(btns, ev.clientX, 1.07, 1.1);
  const w = over.offsetWidth;
  const left = Math.max(2, Math.min(seg.offsetWidth - w - 2, ev.clientX - sr.left - w / 2));
  segDrag.left = left; segDrag.width = w;
  const pill = seg.querySelector(':scope > .segpill');
  if (pill) { setSegPill(pill, { left, width: w }); stretchPill(pill, segDrag, ev.clientX); }
});
function endSegDrag(ev) {
  if (!segDrag || (ev && ev.pointerId !== segDrag.id)) return;
  const d = segDrag;
  segDrag = null;
  d.seg.classList.remove('dragging');
  d.seg.querySelectorAll('.over').forEach(b => b.classList.remove('over'));
  unmagnify([...d.seg.querySelectorAll(':scope > button')]);
  if (!d.moved || !d.over) return;
  segPos[segKey(d.seg)] = { left: d.left, width: d.width };   // the bubble continues from where your finger was
  if (d.over.classList.contains('on')) { initSegs(d.seg.parentElement); }
  else d.over.click();
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 350);
}
document.addEventListener('pointerup', endSegDrag);
document.addEventListener('pointercancel', endSegDrag);

// ---------- iPhone: close the keyboard when you start scrolling ----------
// (otherwise the blinking text cursor drifts while the panel scrolls)
let touchY = null;
document.addEventListener('touchstart', ev => { touchY = ev.touches[0]?.clientY ?? null; }, { passive: true });
document.addEventListener('touchmove', ev => {
  if (touchY === null || drag) return;
  const a = document.activeElement;
  if (!a || !['INPUT', 'TEXTAREA'].includes(a.tagName) || a.contains(ev.target)) return;
  if (Math.abs((ev.touches[0]?.clientY ?? touchY) - touchY) > 12) { a.blur(); touchY = null; }
}, { passive: true });
