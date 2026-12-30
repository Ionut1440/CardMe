// Offline support: network first (updates show up right away), the saved copy when offline.
const CACHE = 'cardme-v3';
const FILES = ['./', 'index.html', 'baza.css', 'cardme.css', 'app.js', 'gesturi.js', 'marci.js', 'icons.js', 'manifest.webmanifest',
  'vendor/zxing.js', 'vendor/zxing_full.wasm', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...'bershka mango massimodutti pullbear sinsay stradivarius zara 5togo altex animax annabella auchan bodyshop bricodepot burgerking ca calzedonia carrefour catena ccc cinemacity cineplexx decathlon dedeman deichmann diverta dm dona douglas drmax emag flanco helpnet hervis hm hornbach humanic humanitas ikea intersport intimissimi jumbo jysk kaufland kfc ladoipasi leroymerlin lidl lukoil mcdonalds mega metro milesmore minifarm mobexpert mol newyorker noriel notino officeshoes omv otter peekcloppenburg penny pepco petrom profi reserved rituals rompetrol ropharma selgros sephora smyk socar springfarma starbucks takko tedscoffee tei tezyo waikiki worldclass xxxlutz yvesrocher'.split(' ').map(k => `logo/${k}.webp`)];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith('cardme-')).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // icons and the barcode engine never change under the same name: straight from the saved copy
    if (e.request.destination === 'image' || e.request.url.includes('/vendor/')) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
    }
    try {
      const res = await Promise.race([
        fetch(e.request, { cache: 'no-cache' }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
      ]);
      if (res.ok && !e.request.url.includes('?u=')) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
