// Ține aplicația pe telefon, ca să pornească și cu semnal slab. Întâi rețeaua, apoi copia salvată.
const C = 'fierbinte-7';
const F = ['./', 'style.css?v=5', 'config.js?v=5', 'game.js?v=5', 'net.js?v=5', 'map.js?v=5', 'app.js?v=5', 'mapstyle.js?v=5', 'img/oras.jpg', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.js', 'vendor/mqtt.min.js', 'vendor/qrcode.js', 'fonts/overpass-latin-ext-wght-normal.woff2', 'fonts/overpass-latin-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rețeaua are 2 secunde; cu semnal slab pornim din copia salvată
  const net = fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; });
  const saved = () => caches.match(e.request.mode === 'navigate' ? './' : e.request);
  e.respondWith(Promise.race([net, new Promise(r => setTimeout(r, 2000))]).catch(() => null).then(async r => r || await saved() || net));
});
