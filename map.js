/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Harta: un strat subțire peste MapLibre. Se rotește, ține minte ce are de desenat și revine singură după schimbarea temei.
(function () {
  const CFG = window.FIERBINTE, ll = p => [p[1], p[0]], EMPTY = { type: 'FeatureCollection', features: [] };
  const CITY = [[48.7834692, 11.3936135], [48.7495251, 11.4579865]]; // decupajul din demo
  let gl = null, mode = CFG.demo || /[?&]demo\b/.test(location.search) ? 'demo' : 'vector', night = false;
  const all = new Set();
  const loadGL = () => gl || (gl = (async () => {
    if (!document.createElement('canvas').getContext('webgl2')) return false;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/maplibre-gl.css'; document.head.append(l);
    await loadJs('vendor/maplibre-gl.js'); return true;
  })().catch(() => { gl = null; return false; }));

  function style() {
    if (mode === 'vector') return mapStyle(CFG.vector, night);
    const dark = night ? { 'raster-brightness-max': .42, 'raster-saturation': -.45, 'raster-contrast': .1 } : {};
    const src = mode === 'demo'
      ? { type: 'image', url: new URL('city.jpg', document.baseURI).href, coordinates: [[CITY[0][1], CITY[0][0]], [CITY[1][1], CITY[0][0]], [CITY[1][1], CITY[1][0]], [CITY[0][1], CITY[1][0]]] }
      : { type: 'raster', tiles: [CFG.tiles], tileSize: 256, maxzoom: 19, attribution: CFG.attribution };
    return { version: 8, sources: { r: src }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': night ? '#1f2427' : '#e7e9eb' } }, { id: 'r', type: 'raster', source: 'r', paint: { ...dark, 'raster-fade-duration': 0 } }] };
  }
  const circle = (c, r) => ({ type: 'Polygon', coordinates: [Array.from({ length: 65 }, (_, i) => ll(G.move(c, r, i * 5.625)))] });
  const feat = (geometry, properties = {}) => ({ type: 'Feature', geometry, properties });
  const fc = f => ({ type: 'FeatureCollection', features: f });
  const zoneGeo = z => z.c ? circle(z.c, z.r) : { type: 'Polygon', coordinates: [[...z.p, z.p[0]].map(ll)] };

  class FMap {
    constructor(el, o = {}) {
      this.el = document.getElementById(el); this.o = o; this.d = {}; this.q = []; this.mk = {}; all.add(this);
      loadGL().then(ok => {
        if (!ok) { this.dead = true; this.q = []; this.el.innerHTML = '<p class="nomap">Harta nu merge pe acest telefon. Radarul funcționează normal.</p>'; return; }
        const m = this.m = new maplibregl.Map({ container: this.el, style: style(), center: ll(o.center || [48.77, 11.42]), zoom: o.zoom || 13, maxZoom: 18.5, maxPitch: 0, pitchWithRotate: false, dragRotate: !!o.rotate, touchPitch: false, fadeDuration: 0, attributionControl: false });
        m.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: mode === 'demo' ? CFG.attribution : undefined }));
        if (!o.rotate) m.touchZoomRotate.disableRotation();
        m.on('style.load', () => this.layers());
        m.on('click', e => o.click && o.click([e.lngLat.lat, e.lngLat.lng]));
        for (const e of ['dragstart', 'rotatestart']) m.on(e, x => x.originalEvent && o.grab && o.grab());
        m.on('rotate', () => o.turn && o.turn(m.getBearing()));
        // dacă serverul hărții nu răspunde, trecem pe imaginile clasice OpenStreetMap
        let seen = false; const back = () => { if (seen || mode !== 'vector') return; mode = 'raster'; for (const x of all) x.m && x.m.setStyle(style()); };
        m.on('sourcedata', e => { if (e.sourceId === 'm' && e.tile) seen = true; });
        m.on('error', e => { if (e.sourceId === 'm' || /planet|fetch|network/i.test(String(e.error && (e.error.url || '') + e.error.message))) back(); });
        setTimeout(() => navigator.onLine && document.visibilityState === 'visible' && this.el.offsetParent && back(), 12000);
        this.q.forEach(f => f(m)); this.q = [];
      });
    }
    run(f) { this.m ? f(this.m) : this.dead || this.q.push(f); }
    layers() {
      const m = this.m, blue = night ? '#7db8ff' : '#0a4fa3';
      for (const k of ['zone', 'next', 'acc', 'trail', 'near', 'ring', 'dots']) if (!m.getSource(k)) m.addSource(k, { type: 'geojson', data: this.d[k] || EMPTY });
      const add = (id, source, type, paint, layout = {}) => m.getLayer(id) || m.addLayer({ id, source, type, paint, layout });
      add('zone-f', 'zone', 'fill', { 'fill-color': blue, 'fill-opacity': this.o.edit ? .15 : .05 }); add('zone-l', 'zone', 'line', { 'line-color': blue, 'line-width': 3 });
      add('next-l', 'next', 'line', { 'line-color': blue, 'line-width': 2.5, 'line-dasharray': [2, 1.6] });
      add('trail-w', 'trail', 'line', { 'line-color': '#fff', 'line-width': 9 }, { 'line-cap': 'round', 'line-join': 'round' });
      add('trail-l', 'trail', 'line', { 'line-color': ['get', 'c'], 'line-width': 5.5 }, { 'line-cap': 'round', 'line-join': 'round' });
      add('near-f', 'near', 'fill', { 'fill-color': blue, 'fill-opacity': .18 }); add('near-l', 'near', 'line', { 'line-color': blue, 'line-width': 2, 'line-dasharray': [2, 1.5] });
      const tr = { duration: 550, delay: 0 };
      add('ring-f', 'ring', 'fill', { 'fill-color': '#e0202c', 'fill-opacity': .3, 'fill-opacity-transition': tr }); add('ring-l', 'ring', 'line', { 'line-color': '#e0202c', 'line-width': 4, 'line-width-transition': tr, 'line-opacity': .95 });
      add('acc-f', 'acc', 'fill', { 'fill-color': '#1f6fd0', 'fill-opacity': .16 });
      add('dots-c', 'dots', 'circle', { 'circle-radius': 7, 'circle-color': blue, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 });
    }
    set(k, features) { this.d[k] = fc(features); const s = this.m && this.m.getSource(k); if (s) s.setData(this.d[k]); }
    pulse() { // cercurile roșii bat încet
      if (!this.m || !this.d.ring || !this.d.ring.features.length || !this.m.getLayer('ring-f')) return;
      this.up = !this.up; this.m.setPaintProperty('ring-f', 'fill-opacity', this.up ? .42 : .12); this.m.setPaintProperty('ring-l', 'line-width', this.up ? 7 : 2.5);
    }
    mark(id, p, c, h, name) {
      this.run(m => {
        let k = this.mk[id]; const key = c + '|' + (name || '');
        if (k && k.key !== key) { this.unmark(id); k = null; }
        if (!k) {
          const e = document.createElement('div'); e.className = 'car'; e.innerHTML = carSvg(c);
          k = this.mk[id] = { key, car: new maplibregl.Marker({ element: e, rotationAlignment: 'map' }).setLngLat(ll(p)).addTo(m) };
          if (name) { const t = document.createElement('div'); t.className = 'tag'; t.innerHTML = plateHtml(c, name); k.tag = new maplibregl.Marker({ element: t, anchor: 'top', offset: [0, 25] }).setLngLat(ll(p)).addTo(m); }
        }
        if (k.p !== p) { k.p = p; k.car.setLngLat(ll(p)); k.tag && k.tag.setLngLat(ll(p)); }
        k.car.setRotation(h || 0);
      });
    }
    unmark(id) { const k = this.mk[id]; if (k) { k.car.remove(); k.tag && k.tag.remove(); delete this.mk[id]; } }
    keep(ids) { this.run(() => { for (const i in this.mk) if (!ids.has(i)) this.unmark(i); }); }
    fit(pts, pad = 24, ms = 0, max = 17) { if (!pts.length) return; this.run(m => { const b = new maplibregl.LngLatBounds(); pts.forEach(p => b.extend(ll(p))); m.fitBounds(b, { padding: pad, duration: ms, maxZoom: max, bearing: m.getBearing() }); }); }
    fitZone(z, pad, ms) { this.fit(z.c ? [0, 90, 180, 270].map(b => G.move(z.c, z.r, b)) : z.p, pad, ms); }
    go(p, o = {}) { this.run(m => m[o.ms ? 'easeTo' : 'jumpTo']({ center: ll(p), ...(o.zoom ? { zoom: o.zoom } : {}), ...(o.bearing != null ? { bearing: o.bearing } : {}), ...(o.offset ? { offset: o.offset } : {}), ...(o.ms ? { duration: o.ms, easing: t => t } : {}) })); }
    resize() { this.run(m => m.resize()); }
  }
  FMap.night = v => { night = v; for (const x of all) x.m && x.m.setStyle(style()); };
  Object.assign(FMap, { circle, feat, zoneGeo, ll });
  const carSvg = c => `<svg width="26" height="48" viewBox="-13 -24 26 48"><path d="M-9-17Q-9-22-4-22.5Q0-23 4-22.5Q9-22 9-17V17Q9 22 4 22.5H-4Q-9 22-9 17Z" fill="${c}" stroke="#fff" stroke-width="2"/><path d="M-6.5-9Q0-13 6.5-9L5.5-3.5H-5.5Z M-5.5 10H5.5L6.5 15Q0 17-6.5 15Z" fill="#16191c"/><path d="M-9-7l-3 1.5v2.5h3z M9-7l3 1.5v2.5h-3z" fill="${c}"/><path d="M-7.5-20h4v2.5h-4z M3.5-20h4v2.5h-4z" fill="#fff"/></svg>`;
  const plateHtml = (c, n) => window.plateHtml(c, n);
  window.FMap = FMap;
})();
