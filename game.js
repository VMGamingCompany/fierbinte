/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Logica pură a jocului: distanțe, filtru GPS, trepte de temperatură, faze. Fără DOM, ca să poată fi testată.
(function (root) {
  const R = 6371008.8, rad = Math.PI / 180;

  function dist(a, b) { // metri, formula haversine
    const dp = (b[0] - a[0]) * rad, dl = (b[1] - a[1]) * rad;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {
    const dl = (b[1] - a[1]) * rad, y = Math.sin(dl) * Math.cos(b[0] * rad);
    const x = Math.cos(a[0] * rad) * Math.sin(b[0] * rad) - Math.sin(a[0] * rad) * Math.cos(b[0] * rad) * Math.cos(dl);
    return (Math.atan2(y, x) / rad + 360) % 360;
  }
  function move(p, m, brg) {
    const dy = m * Math.cos(brg * rad), dx = m * Math.sin(brg * rad);
    return [p[0] + dy / R / rad, p[1] + dx / (R * Math.cos(p[0] * rad)) / rad];
  }
  const SECTORS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-vest', 'vest', 'nord-vest'];
  const sector = b => Math.round(b / 45) % 8;

  // Filtru Kalman simplu. Pe loc face media citirilor (poziția se strânge), în mers urmărește repede mașina.
  // Aruncă citirile proaste și salturile imposibile.
  class GpsFilter {
    constructor() { this.reset(); }
    reset() { this.pos = null; this.v = 0; this.t = 0; this.speed = 0; this.bad = 0; this.lastRaw = null; this.acc = null; }
    push(lat, lng, acc, t, speed) {
      if (![lat, lng, acc, t].every(Number.isFinite)) return false;
      acc = Math.max(3, acc);
      if (acc > 150 && this.pos) return false;
      const raw = [lat, lng];
      if (!this.pos) return this._init(raw, acc, t);
      const dt = (t - this.t) / 1000;
      if (dt <= 0) return false;
      if (dt > 60) return this._init(raw, acc, t); // pauză lungă: o luăm de la capăt
      const jump = dist(this.pos, raw);
      // 70 m/s (250 km/h) plus marja de eroare: peste asta e salt fals, nu mașină
      if (jump > 70 * dt + 3 * Math.sqrt(this.v) + 3 * acc) {
        if (++this.bad < 4) return false;
        return this._init(raw, acc, t); // patru la rând spun același lucru: chiar ne-am mutat
      }
      this.bad = 0;
      let s = Number.isFinite(speed) && speed >= 0 ? speed : null;
      if (s === null) { // telefonul nu dă viteza: o estimăm, scăzând zgomotul
        const d = this.lastRaw ? dist(this.lastRaw.p, raw) : 0, ddt = this.lastRaw ? (t - this.lastRaw.t) / 1000 : 1;
        s = Math.max(0, d - 0.7 * acc) / Math.max(ddt, .2);
        if (jump > 1.5 * acc) s = Math.max(s, jump / 3);
      }
      this.speed = this.speed * .5 + s * .5;
      const q = this.speed < .8 && jump < 2.5 * acc ? .25 : Math.max(3, this.speed * 1.2);
      this.v += dt * q * q;
      const k = this.v / (this.v + acc * acc);
      this.pos = [this.pos[0] + k * (lat - this.pos[0]), this.pos[1] + k * (lng - this.pos[1])];
      this.v *= 1 - k;
      this.t = t; this.lastRaw = { p: raw, t };
      // erorile GPS seamănă între ele de la o secundă la alta, deci nu ne lăudăm cu precizie sub jumătate din cea raportată
      this.acc = Math.max(Math.sqrt(this.v), acc * .5, 3);
      return true;
    }
    _init(p, acc, t) { this.pos = p; this.v = acc * acc; this.t = t; this.speed = 0; this.bad = 0; this.lastRaw = { p, t }; this.acc = acc; return true; }
  }

  // Zona: {c:[lat,lng], r} sau {p:[[lat,lng],...]}
  function zoneRadius(z) {
    if (!z) return 2000;
    if (z.c) return z.r;
    const c = zoneCenter(z); return Math.max(...z.p.map(q => dist(c, q)));
  }
  function zoneCenter(z) { return z.c || [0, 1].map(i => z.p.reduce((s, q) => s + q[i], 0) / z.p.length); }
  function inZone(p, z) {
    if (z.c) return dist(p, z.c) <= z.r;
    let ins = false;
    for (let i = 0, j = z.p.length - 1; i < z.p.length; j = i++) {
      const a = z.p[i], b = z.p[j];
      if ((a[0] > p[0]) !== (b[0] > p[0]) && p[1] < (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1]) ins = !ins;
    }
    return ins;
  }
  function zoneArea(z) { // km²
    if (z.c) return Math.PI * z.r * z.r / 1e6;
    const c = zoneCenter(z), q = z.p.map(p => [(p[1] - c[1]) * rad * R * Math.cos(c[0] * rad), (p[0] - c[0]) * rad * R]);
    return Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2e6;
  }
  const num = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi;
  const isPt = p => Array.isArray(p) && num(p[0], -90, 90) && num(p[1], -180, 180);
  const validZone = z => !!z && (z.c ? isPt(z.c) && num(z.r, 100, 50000) : Array.isArray(z.p) && z.p.length > 2 && z.p.length < 60 && z.p.every(isPt));

  const LEVELS = ['Înghețat', 'Rece', 'Călduț', 'Cald', 'Fierbinte', 'Arde!'];
  // Treptele se întind după mărimea zonei: 500 m e „cald” într-un oraș și „fierbinte” într-un județ.
  function thresholds(r) { return [Math.max(900, .75 * r), Math.max(550, .4 * r), Math.max(300, .2 * r), Math.max(150, .09 * r), 60]; }
  function level(d, r, prev) {
    const t = thresholds(r); let l = 0;
    while (l < 5 && d <= t[l]) l++;
    // histerezis: la graniță nu sare înainte și înapoi
    if (prev != null && Math.abs(l - prev) === 1) {
      const edge = t[Math.min(l, prev)];
      if (Math.abs(d - edge) < Math.max(8, edge * .06)) return prev;
    }
    return l;
  }
  // 0 = marginea zonei, 1 = lângă ea; pe scară logaritmică, pentru bipuri și termometru
  function heat(d, r) { const a = Math.log(25), b = Math.log(Math.max(1000, r * 1.3)); return Math.min(1, Math.max(0, (b - Math.log(Math.max(d, 1))) / (b - a))); }
  const beepGap = h => 2600 * Math.pow(.05, h); // 2,6 s departe, 0,13 s lângă

  // Tendința: compară distanța de acum cu cea de acum ~8 s, peste zgomot
  class Trend {
    constructor() { this.h = []; this.v = 0; }
    push(d, t, noise) {
      this.h.push([t, d]); while (this.h.length > 2 && t - this.h[0][0] > 9000) this.h.shift();
      const [t0, d0] = this.h[0];
      if (t - t0 < 2500) return this.v;
      const x = d - d0, lim = Math.max(8, noise || 0);
      return this.v = x < -lim ? 1 : x > lim ? -1 : 0;
    }
  }

  const claimRange = (a, b) => 60 + Math.min(40, (a || 0) + (b || 0));

  function phase(s, now, foundIds) {
    if (!s || !s.start) return 'lobby';
    if (s.ended) return 'done';
    if (now < s.hideEnd) return 'hiding';
    const h = Object.keys(s.roster || {}).filter(i => s.roster[i].r === 'h');
    if (h.length && h.every(i => foundIds.has(i))) return 'done';
    return now >= s.seekEnd ? 'done' : 'seeking';
  }
// Spre final zona scade treptat către un punct ales la pornire, același pe toate telefoanele (s.q).
  const SHRINK = 15 * 60000;
  const shrinkFrom = s => Math.max(s.hideEnd, s.seekEnd - SHRINK), shrinkN = s => Math.max(1, Math.floor((s.seekEnd - shrinkFrom(s)) / 60000 + .01) - 1);
  const shrinkStep = (s, t) => s && s.shr && s.q && isPt(s.q) && s.start && t >= shrinkFrom(s) ? Math.min(shrinkN(s), Math.floor((t - shrinkFrom(s)) / 60000)) : -1;
  function zoneAt(s, t) {
    const z = s.zone, k = z ? shrinkStep(s, t) : -1; if (k <= 0) return z;
    const min = Math.min(1, Math.max(.25, 200 / zoneRadius(z))), f = 1 - (1 - min) * k / shrinkN(s), m = p => [s.q[0] + (p[0] - s.q[0]) * f, s.q[1] + (p[1] - s.q[1]) * f];
    return z.c ? { c: m(z.c), r: z.r * f } : { p: z.p.map(m) };
  }
  function pickInside(z) { const c = zoneCenter(z), r = zoneRadius(z); for (let i = 0; i < 60; i++) { const p = move(c, r * .55 * Math.sqrt(Math.random()), Math.random() * 360); if (inZone(p, z)) return p.map(x => +x.toFixed(6)); } return z.c || z.p[0]; }
  // Puncte: 1 pe minut ascuns, 10 dacă scapă, 10 pentru fiecare mașină găsită, 5 pentru o momeală reușită.
  function score(s, end, bait) {
    const g = {}; for (const id in s.roster) g[id] = 0;
    for (const id in s.roster) if (s.roster[id].r === 'h') {
      const f = (s.fnd || {})[id]; g[id] += Math.max(0, Math.floor(((f ? f.at : end) - s.hideEnd) / 60000)) + (f ? 0 : 10) + 5 * ((bait || {})[id] || 0);
      if (f && f.bi && f.bi !== id) g[f.bi] = (g[f.bi] || 0) + 10;
    }
    return g;
  }
  const newer = (a, b) => !b || a.rev > b.rev || (a.rev === b.rev && a.by > b.by);

  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function newCode() { return [...crypto.getRandomValues(new Uint8Array(6))].map(x => ABC[x % 32]).join(''); }
  const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6);
  const fmtD = d => d >= 1000 ? (d / 1000).toFixed(d < 9950 ? 1 : 0).replace('.', ',') + ' km' : Math.round(d / (d > 200 ? 10 : 5)) * (d > 200 ? 10 : 5) + ' m';
  const fmtT = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };

  // diferența cea mai scurtă între două direcții, -180..180
  const turn = (a, b) => ((b - a + 540) % 360) - 180;
  // ce arată un ascuns pe harta căutătorilor: h indiciu, r căutare, m s-a mutat, d momeală
  const validEv = e => !!e && typeof e.i === 'string' && 'hrmdo'.includes(e.k) && isPt(e.c) && num(e.u, 0, 1e15) && num(e.r, 0, 2000);
  const api = { shrinkStep, zoneAt, pickInside, score, turn, validEv, dist, bearing, move, SECTORS, sector, GpsFilter, zoneRadius, zoneCenter, inZone, zoneArea, validZone, isPt, LEVELS, thresholds, level, heat, beepGap, Trend, claimRange, phase, newer, newCode, cleanCode, fmtD, fmtT };
  if (typeof module !== 'undefined') module.exports = api; else root.G = api;
})(typeof self !== 'undefined' ? self : this);
