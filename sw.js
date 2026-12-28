// Ține aplicația pe telefon, ca să pornească și cu semnal slab. Întâi rețeaua, apoi copia salvată.
const C = 'fierbinte-6';
const F = ['./', 'style.css', 'config.js', 'game.js', 'net.js', 'app.js', 'mapstyle.js', 'img/oras.jpg', 'vendor/leaflet-maplibre-gl.js', 'vendor/leaflet.css', 'vendor/leaflet.js', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.js', 'vendor/mqtt.min.js', 'vendor/qrcode.js', 'fonts/overpass-latin-ext-wght-normal.woff2', 'fonts/overpass-latin-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rețeaua are 2 secunde; cu semnal slab pornim din copia salvată
  const net = fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; });
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(Promise.race([net, new Promise(r => setTimeout(r, 2000))]).catch(() => null).then(async r => r || await saved() || net));
});
