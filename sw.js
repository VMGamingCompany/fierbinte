/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Ține aplicația pe telefon, ca să pornească și cu semnal slab. Pagina vine din rețea, restul din copia salvată.
const C = 'fierbinte-16';
const F = ['./', 'style.css?v=14', 'config.js?v=14', 'game.js?v=14', 'net.js?v=14', 'map.js?v=14', 'app.js?v=14', 'mapstyle.js?v=14', 'img/oras.jpg', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.js', 'vendor/mqtt.min.js', 'vendor/qrcode.js', 'fonts/overpass-latin-ext-wght-normal.woff2', 'fonts/overpass-latin-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const nav = e.request.mode === 'navigate', p = u.pathname.slice(new URL('./', location).pathname.length) + (nav ? '' : u.search);
  if (!nav && !F.includes(p)) return; // aplicația Android, versiunea și restul merg direct la rețea
  const saved = () => caches.match(nav ? './' : e.request);
  // fișierele au versiunea în nume sau se schimbă odată cu C: copia salvată e bună și nu mai consumă internet
  if (!nav) return e.respondWith(saved().then(r => r || fetch(e.request)));
  // pagina: rețeaua are 2 secunde; cu semnal slab pornim din copia salvată
  const net = fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put('./', k)); } return r; });
  e.respondWith(Promise.race([net, new Promise(r => setTimeout(r, 2000))]).catch(() => null).then(async r => r || await saved() || net));
});
