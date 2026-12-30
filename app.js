/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Interfața și mersul jocului.
{
const $ = i => document.getElementById(i), $$ = q => [...document.querySelectorAll(q)];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const CFG = window.FIERBINTE, DEMO = CFG.demo || /[?&]demo\b/.test(location.search);
const CARC = ['#d9372b', '#1f6fd0', '#1d8a55', '#e2a400', '#7a48b5', '#e06a1b', '#12a0ab', '#5c656d'];
const ic = i => `<svg class="ic" aria-hidden="true"><use href="#${i}"/></svg>`, plate = (c, n) => `<div class="plate" style="--c:${c}"><i></i><span>${esc(n)}</span></div>`;
window.plateHtml = plate;
// Actualizează o listă fără s-o rescrie: butoanele rămân aceleași, deci o apăsare nu se mai pierde când se schimbă un număr pe ecran.
function morph(el, html) {
  if (el._h === html) return; el._h = html;
  const t = document.createElement('template'); t.innerHTML = html; sync(el, t.content);
}
function sync(a, b) {
  const A = [...a.childNodes], B = [...b.childNodes];
  B.forEach((n, i) => {
    const o = A[i];
    if (!o) return a.append(n);
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) return o.replaceWith(n);
    if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
    for (const x of [...o.attributes]) if (!n.hasAttribute(x.name)) o.removeAttribute(x.name);
    for (const x of n.attributes) if (o.getAttribute(x.name) !== x.value) o.setAttribute(x.name, x.value);
    sync(o, n);
  });
  A.slice(B.length).forEach(n => n.remove());
}
document.body.classList.toggle('demo', DEMO);

// ---------- memorie locală ----------
const store = { get(k) { try { return JSON.parse(localStorage.getItem('fb2.' + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('fb2.' + k) : localStorage.setItem('fb2.' + k, JSON.stringify(v)); } catch (e) { } } };

// ---------- starea ----------
const ME = { id: store.get('id') || Math.random().toString(36).slice(2, 12), name: store.get('name') || '', role: 's', joined: 0, found: null, lock: null, asg: null, ev: [], cd: {}, scan: 0, bait: 0 };
store.set('id', ME.id);
let S = null;            // starea camerei, aceeași pe toate telefoanele
let net = null, solo = false, code = '', offset = 0, offs = [];
const peers = new Map(); // id -> ultimul mesaj + când a sosit
const gps = new G.GpsFilter();
let gpsErr = '', gpsAt = 0, watch = null;
let trail = [], target = null, near = null, claim = null, declined = {}, lastPhase = '', joinT = 0;
const now = () => Date.now() + offset;
const alive = p => Date.now() - p.at < 15000 && !p.w; // altfel e în așteptare: a ieșit din joc pe moment, dar rămâne în cameră
const live = p => p.f && p.rd === S.round;
// caută: cei cu rolul ăsta, plus cei găsiți, dacă regula „cel găsit caută și el” e pornită
const hunts = p => p.r === 's' || !!(S && S.inf && live(p)), hunting = () => ME.role === 's' || !!(S && S.inf && ME.found);
const isHost = () => S && S.host === ME.id;

function foundIds() {
  const f = new Set();
  if (!S) return f;
  for (const [id, p] of peers) if (p.f && p.rd === S.round) f.add(id);
  if (ME.found && ME.role === 'h') f.add(ME.id);
  for (const id in S.fnd || {}) f.add(id);
  return f;
}
const ph = () => G.phase(S, now(), foundIds());

function setState(patch) { // doar gazda (sau cine preia rolul ei) schimbă starea
  S = { ...S, ...patch, rev: (S.rev || 0) + 1, by: ME.id };
  save(); net && net.send({ k: 's', s: S, t: now() }); render();
}
function save() {
  if (!S || solo) return; saveT = Date.now();
  store.set('room', { code, S, role: ME.role, found: ME.found, joined: ME.joined, lock: ME.lock, asg: ME.asg, cd: ME.cd, scan: ME.scan, bait: ME.bait, vault, at: saveT, peers: [...peers.values()].map(p => ({ id: p.id, n: p.n, r: p.r, j: p.j })) });
  if (trail.length && saveT - trailT > 15000) { trailT = saveT; store.set('trail', { k: S.start, t: trail }); }
}
let trailT = 0;
let saveT = 0;

function validState(s) {
  return s && Number.isInteger(s.rev) && typeof s.by === 'string' && typeof s.host === 'string' && (s.zone == null || G.validZone(s.zone)) &&
    [s.hide, s.seek, s.diff, s.hint, s.round].every(Number.isFinite) && s.hide > 0 && s.hide <= 600 && s.seek > 0 && s.seek <= 600 && (!s.asg || Number.isFinite(s.asg.n) && s.asg.r && typeof s.asg.r === 'object') && (!s.start || [s.start, s.hideEnd, s.seekEnd].every(Number.isFinite) && s.roster && typeof s.roster === 'object');
}

// ---------- mesaje ----------
function onMsg(m) {
  const at = Date.now();
  if (m.k === 's') {
    if (validState(m.s) && G.newer(m.s, S)) {
      const old = S; S = m.s;
      if (old && old.round !== S.round) newRound();
      if (S.out && S.out[ME.id] > ME.joined) { leave(true); $('homeErr').textContent = 'Gazda te-a scos din cameră. Poți intra din nou cu codul.'; return; }
      for (const i in S.out || {}) { const p = peers.get(i); if (p && p.j < S.out[i]) peers.delete(i); }
      if (old && old.host !== S.host) toast(isHost() ? 'Acum ești tu gazda.' : ((peers.get(S.host) || {}).n || 'Altcineva') + ' e gazda acum.');
      applyRoles(!old);
      const fn = S.start && !S.ended && (S.fnd || {})[ME.id]; if (fn && ME.role === 'h' && !ME.found && old) setFound(fn.by, fn.at, fn.bi); // l-au găsit cât era în așteptare
      if (!old) toast('Ai intrat în cameră.');
      save(); soon();
    }
    return;
  }
  if (m.k === 't') return onTrack(m);
  if (m.k === 'f') return onPic(m);
  if (m.k !== 'p') return;
  if (m.x) { const p = peers.get(m.id); peers.delete(m.id); delete vault[m.id]; if (p) toast(p.n + ' a ieșit.'); if (S && S.host === m.id && !m.w) heir(); dropOut(m.id); soon(); return; }
  if (+m.v > CFG.v) checkVer(60000);
  const isNew = !peers.has(m.id), before = peers.get(m.id);
  if (peers.size > 30 && isNew || S && S.out && S.out[m.id] > (+m.j || 0)) return;
  const p = { id: m.id, n: String(m.n || 'Mașină').slice(0, 18), r: m.r === 'h' ? 'h' : 's', j: +m.j || 0, a: Number.isFinite(m.a) ? m.a : null, g: G.isPt(m.g) ? m.g : null, w: m.w ? 1 : 0, v: +m.v || 0, h: Number.isFinite(m.h) ? m.h : 0, sc: +m.sc || 0, e: Array.isArray(m.e) ? m.e.slice(0, 6).filter(G.validEv) : [], cl: m.cl, b: Math.min(20, Math.max(0, m.b | 0)), sv: m.sv, rd: m.rd, dd: null, f: null, at };
  const d = m.dd && m.dd[ME.id]; if (Array.isArray(d) && Number.isFinite(d[0]) && d[0] >= 0) p.dd = d;
  if (m.f && Number.isFinite(m.f.at)) p.f = { at: m.f.at, by: String(m.f.by || '').slice(0, 18), bi: String(m.f.bi || '').slice(0, 16) };
  peers.set(m.id, p);
  if (p.r === 'h' && S && p.rd === S.round && G.isPt(m.l)) vault[p.id] = { p: m.l, a: p.a || 10, rd: p.rd, at };
  // toate telefoanele merg după ceasul gazdei
  if (S && m.id === S.host && Number.isFinite(m.t) && !solo) { offs.push(m.t - at); if (offs.length > 12) offs.shift(); offset = Math.max(...offs); }
  if (isNew && S && net) { pulseSend(); if (!solo) toast(p.n + ' a intrat.'); }
  if (S && !solo && (isNew || before.w && !p.w)) setTimeout(resend, 1500); // cine revine primește traseul și poza
  if (before && S && !solo && before.w !== p.w) toast(p.n + (!p.w ? ' s-a întors.' : hunting() && vault[p.id] && ph() === 'seeking' && !foundIds().has(p.id) ? ' e în așteptare. Radarul merge mai departe.' : ' e în așteptare.'));
  if (S && isHost() && p.f && p.rd === S.round && S.start && !(S.fnd || {})[p.id]) setState({ fnd: { ...S.fnd, [p.id]: p.f } }); // reținem cine a fost găsit, chiar dacă telefonul lui dispare
  // cine are starea veche o primește pe cea nouă
  if (S && !solo && (m.sv || 0) < S.rev && (isHost() || Math.random() < .3)) net.send({ k: 's', s: S, t: now() });
  if (p.f && !(before && before.f) && S && p.rd === S.round && ph() !== 'lobby') { toast(p.n + ' a fost găsit de ' + p.f.by + (S.inf ? '. Acum caută și el.' : '.')); say(p.n + ' a fost găsit' + (S.inf ? ' și caută și el' : '')); buzz([200, 80, 200]); }
  if (p.r === 'h' && p.rd === S?.round) p.e.forEach(e => newEv(e, p));
  if (p.cl && p.cl !== ME.id && isHost() && ph() === 'seeking' && hunts(p)) awayFound(p.cl, p.n, p.id);
  if (p.sc && ME.role === 'h' && !ME.found && ph() === 'seeking') answerScan(p);
  if (p.g && ME.role === 'h' && ph() === 'seeking') dirty = true;
  if (m.no === ME.id && claim && claim.id === p.id) { claim = null; toast(p.n + ' spune că nu l-ai găsit încă.'); }
  if (p.dd) onDist(p);
  if (p.cl === ME.id && ME.role === 'h' && !ME.found && ph() === 'seeking' && Date.now() > (declined[m.id] || 0)) {
    // lângă noi: se confirmă singur; departe: întrebăm
    if (p.g && gps.pos && G.dist(gps.pos, p.g) <= G.claimRange(gps.acc, p.a)) setFound(p.n, 0, p.id); else if (!$('dlg').open) askFound(p);
  }
  soon();
}
// mai multe mesaje la rând înseamnă o singură redesenare
let soonT = 0; const soon = () => { if (!soonT) soonT = setTimeout(() => { soonT = 0; render(); }, 90); };
let dirty = false, lastSend = 0, bg = false; // bg: aplicația Android merge în fundal

// Cel ascuns primește poziția căutătorilor, calculează distanța și trimite înapoi metrii.
// Lasă și locul lui (m.l), criptat ca restul, ca radarul să meargă și cât e plecat din joc. Vezi standIn().
function pulseSend(quit) {
  if (!net || !S && !quit) { if (net) net.send({ k: 'p', n: ME.name, r: ME.role, j: ME.joined, t: now(), sv: 0, v: 11 }); return; }
  const f = ph(), m = { k: 'p', v: 11, n: ME.name, r: ME.role, j: ME.joined, t: now(), sv: S.rev, rd: S.round, a: gps.acc && fresh() ? Math.round(gps.acc) : null };
  if (quit) m.x = 1;
  if (document.visibilityState === 'hidden') m.w = 1;
  if (gps.pos && S.zone) m.z = G.inZone(gps.pos, zoneNow());
  if (hunting() && f === 'seeking' && gps.pos && fresh()) { m.g = gps.pos.map(x => +x.toFixed(6)); if (heading != null) m.h = Math.round(heading); if (now() - ME.scan < 12000) m.sc = ME.scan; }
  if (claim && claim.until > Date.now()) m.cl = claim.id;
  if (denied && denied.until > Date.now()) m.no = denied.id;
  if (ME.role === 'h') {
    if (ME.found) m.f = ME.found;
    if (ME.bait) m.b = ME.bait;
    if (f === 'seeking') { ME.ev = ME.ev.filter(e => e.u > now()); if (ME.ev.length) m.e = ME.ev; }
    if ((f === 'hiding' || f === 'seeking') && gps.pos && !ME.found) m.l = gps.pos.map(x => +x.toFixed(6));
    if (f === 'done' && gps.pos) m.g = (ME.lock || gps.pos).map(x => +x.toFixed(6)); // la final arătăm unde am fost
    if (f === 'seeking' && gps.pos && !ME.found) {
      m.dd = {};
      for (const p of peers.values()) if (hunts(p) && p.g && alive(p)) m.dd[p.id] = [Math.round(G.dist(gps.pos, p.g)), Math.round(gps.acc), hintFor(S, now(), p.g, gps.pos)];
    }
  }
  lastSend = Date.now(); dirty = false; net.send(m);
}
// indiciul: la fiecare N minute, timp de 25 s, se vede din ce parte vine căldura
window.hintFor = (s, t, from, to) => {
  if (!s.hint) return null;
  const e = t - s.hideEnd, k = s.hint * 60000;
  return e >= k && e % k < 25000 ? G.sector(G.bearing(from, to)) : null;
};
// parcat, telefonul poate tăcea: ultima poziție rămâne bună mai mult timp decât în mers
const fresh = () => Date.now() - gpsAt < (gps.speed < 1 ? 90000 : 20000);

// ---------- radar ----------
const radar = {}; // pe fiecare ascuns: {d, l, trend}
function onDist(p) {
  if (!hunting() || ph() !== 'seeking') return;
  const r = radar[p.id] || (radar[p.id] = { tr: new G.Trend(), l: null });
  r.d = p.dd[0]; r.a = p.dd[1] || 0; r.at = Date.now(); r.h = p.dd[2];
  r.l = G.level(r.d, G.zoneRadius(S.zone), r.l);
  r.t = r.tr.push(r.d, Date.now(), (gps.acc || 0) * .6);
}
// ---------- locul păstrat ----------
// Cel ascuns a intrat în WhatsApp, i s-a stins ecranul sau nu are semnal: telefonul lui nu mai răspunde, așa că fiecare
// căutător își calculează singur distanța până la ultimul lui loc. Locul nu se desenează nicăieri, nici în mesaje.
const vault = {};
const hash = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
function standRing(p, q, k, rad, until, n) { // același cerc pe toate telefoanele: deplasarea vine din id și număr, nu din zaruri
  const i = p.id + k + n; if (until <= now()) return;
  if (!p.e.some(x => x.i === i)) p.e = [...p.e.filter(x => x.u > now()), { i, k, c: G.move(q.p, rad * (.2 + .4 * hash(i)), 360 * hash('b' + i)), r: rad, u: until }];
  newEv(p.e.find(x => x.i === i), p);
}
function standIn() {
  if (!S || solo || ph() !== 'seeking') return;
  if (claim && claim.until > Date.now() && isHost() && awayFound(claim.id, ME.name, ME.id)) claim = null;
  const fd = foundIds();
  for (const h of hiders()) {
    const q = vault[h.id], p = peers.get(h.id); if (!q || !p || h.id === ME.id || q.rd !== S.round || fd.has(h.id)) continue;
    const off = !alive(p); if (!off && Date.now() - q.at < 6000) { q.out = 0; continue; }
    if (hunting() && gps.pos && fresh() && Date.now() - (q.t || 0) > 1100) { q.t = Date.now(); onDist({ id: h.id, dd: [Math.round(G.dist(q.p, gps.pos)), q.a, hintFor(S, now(), gps.pos, q.p)] }); }
    if (!off) continue;
    // „Arată zonele” îl prinde și pe el
    if (S.scan) for (const sc of [hunting() ? ME.scan : 0, ...[...peers.values()].filter(hunts).map(x => x.sc)]) if (sc && now() - sc < 10000 && !p.e.some(x => x.k === 'r' && x.u > now())) standRing(p, q, 'r', 100, sc + 10000, sc);
    // la fel și marginea zonei care se micșorează: un minut răgaz, apoi 15 secunde din fiecare minut
    if (G.shrinkStep(S, now()) >= 0 && !G.inZone(q.p, zoneNow())) { q.out = q.out || now(); const n = Math.floor((now() - q.out) / 60000), st = q.out + n * 60000; if (n > 0 && now() - st < 15000) standRing(p, q, 'o', 120, st + 15000, n); } else q.out = 0;
  }
}
const hidePos = id => (peers.get(id) || {}).g || (vault[id] || {}).p;
function current() { // ținta activă: cea aleasă sau cea mai apropiată
  const f = foundIds();
  const c = Object.keys(radar).filter(i => !f.has(i) && peers.has(i) && peers.get(i).r === 'h');
  if (!c.length) return null;
  if (target && c.includes(target)) return target;
  c.sort((a, b) => radar[a].d - radar[b].d);
  if (near && c.includes(near) && radar[near].d < radar[c[0]].d * 1.15) return near;
  return near = c[0];
}
// Cel ascuns vede pe hartă căutătorul intrat în raza lui: 15 s da, un minut pauză, apoi iar, separat pentru fiecare căutător.
const SEE = 15000, SEEGAP = 60000;
const seeing = id => ME.role === 'h' && !ME.found && now() - ((ME.cd.see || {})[id] || 0) < SEE;
function lookout() {
  if (!S.see || !gps.pos || bg || document.visibilityState === 'hidden') return null; // cu ecranul stins nu consumăm cele 15 secunde
  const t = now(), c = ME.cd.see || (ME.cd.see = {}); let on = null, wait = null;
  for (const p of peers.values()) {
    if (!hunts(p) || !p.g || !alive(p)) continue;
    const d = G.dist(gps.pos, p.g);
    if (d <= S.see && t - (c[p.id] || 0) >= SEE + SEEGAP) {
      c[p.id] = t; save(); toast(p.n + ' e aproape. Îl vezi pe hartă 15 secunde.'); say(p.n + ' e aproape. Uită-te pe hartă.'); buzz([100, 60, 100]);
      if (!placing) focus = { c: p.g, r: 40, k: 's', until: Date.now() + SEE };
    }
    const e = t - (c[p.id] || 0);
    if (e < SEE) { if (!on || d < on.d) on = { d, p, left: SEE - e }; } else if (d <= S.see && (!wait || SEE + SEEGAP - e < wait)) wait = SEE + SEEGAP - e;
  }
  if (on && focus && focus.k === 's') focus.c = on.p.g; // harta îl ține în cadru cât se mișcă
  return on ? on.p.n + ' se vede încă ' + Math.ceil(on.left / 1000) + ' s' : wait ? 'îl vezi iar în ' + G.fmtT(wait) : null;
}
function hunter() { // pentru cel ascuns: cel mai apropiat căutător
  let b = null;
  for (const p of peers.values()) if (hunts(p) && p.g && alive(p) && gps.pos) { const d = G.dist(gps.pos, p.g); if (!b || d < b.d) b = { d, p }; }
  return b;
}

// ---------- GPS ----------
function gpsFix(lat, lng, acc, speed, h) {
  gpsErr = '';
  // unele telefoane dau aceeași oră la citiri diferite, deci folosim ceasul nostru
  if (gps.push(lat, lng, acc, Date.now(), speed)) onFix(h);
}
const NATIVE = window.FBNative && FBNative.track ? FBNative : null; // aplicația își ia singură GPS-ul și îl ține și în fundal
window.fbFix = (a, b, c, d, e) => gpsFix(a, b, c, d < 0 ? null : d, e < 0 ? null : e);
window.fbGps = code => { gpsErr = code === 'deny' ? 'Locația e blocată. Dă-i voie din setările telefonului, la aplicația Fierbinte.' : code === 'off' ? 'Locația telefonului e oprită. Pornește-o din setările rapide.' : ''; soon(); };
window.fbBg = v => { bg = v; if (!v) back(); };
function startGps() {
  if (sim.on) return sim.start();
  if (NATIVE) return NATIVE.track(true);
  if (watch != null) return;
  if (!navigator.geolocation) { gpsErr = 'Browserul nu are GPS.'; return; }
  const got = p => { const c = p.coords; gpsFix(c.latitude, c.longitude, c.accuracy, c.speed, c.heading); }, bad = e => {
    gpsErr = e.code === 1 ? 'Locația e blocată. Dă-i voie din setările browserului pentru acest site, apoi revino aici.' : e.code === 2 ? 'Nu prind semnal GPS. Ieși de sub acoperiș.' : 'GPS-ul răspunde greu. Mai aștept.';
    if (e.code === 1) stopGps();
    soon();
  }, o = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
  watch = navigator.geolocation.watchPosition(got, bad, o); watchT = Date.now();
  // unele telefoane tac cât stai pe loc: după 6 s fără citiri cerem noi poziția, iar după 20 s repornim GPS-ul
  clearInterval(poll); poll = setInterval(() => {
    if (!net || watch == null || document.visibilityState === 'hidden' || Date.now() - gpsAt < 6000) return;
    if (Date.now() - Math.max(gpsAt, watchT) > 20000) { stopGps(); return startGps(); }
    navigator.geolocation.getCurrentPosition(got, () => { }, o);
  }, 6000);
}
let watchT = 0;
function stopGps() { if (NATIVE) return NATIVE.track(false); if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; clearInterval(poll); }
// Întoarcerea în joc după WhatsApp, apel sau ecran stins: GPS-ul, legătura și ecranul pornesc la loc, fără să ieși din cameră.
let goneAt = 0;
function back() {
  checkVer(); if (!net) return; const away = Date.now() - goneAt;
  keepAwake(); try { ac && ac.resume(); } catch (e) { }
  if (!NATIVE && !sim.on) { stopGps(); }
  startGps(); if (goneAt) net.kick(away > 4000 && !NATIVE || Date.now() - (net.last || 0) > 10000 && peers.size > 0);
  grace = Date.now() + 10000; // primele citiri după pauză sunt slabe
  goneAt = 0; pulseSend(); render(); fixMaps();
}
let poll = 0, heading = null, prevPos = null, courseAt = 0;
// Busola telefonului: folosită doar pe loc. În mers, direcția vine din GPS, care e mult mai sigur într-o mașină.
function onTurn(e) {
  let h = Number.isFinite(e.webkitCompassHeading) ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha + ((screen.orientation && screen.orientation.angle) || 0) : null;
  if (h == null || Date.now() - courseAt < 45000) return;
  heading = heading == null ? h : (heading + G.turn(heading, h) * .2 + 360) % 360;
}
let turnOn = false;
function startCompass() { // pe iPhone cere voie, iar cererea merge doar dintr-o atingere
  if (turnOn || sim.on) return; const D = window.DeviceOrientationEvent; if (!D) return;
  const on = () => { turnOn = true; addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', onTurn); };
  if (D.requestPermission) D.requestPermission().then(x => x === 'granted' && on()).catch(() => { }); else on();
}
addEventListener('click', () => net && startCompass());
function onFix(h) {
  gpsAt = Date.now();
  if (prevPos && G.dist(prevPos, gps.pos) > 6) { heading = Number.isFinite(h) && h !== null ? h : G.bearing(prevPos, gps.pos); prevPos = gps.pos; courseAt = Date.now(); } else if (!prevPos) prevPos = gps.pos;
  const f = ph();
  if (ME.role === 'h' && f === 'seeking' && !ME.found) {
    if (!ME.lock) { ME.lock = gps.pos; save(); }
    else if (Date.now() < grace) { offN = 0; if (G.dist(ME.lock, gps.pos) < 25) ME.lock = gps.pos; } // GPS-ul se liniștește după parcare
    else if (moving) offN = 0; // se mută pentru că îl prinde marginea zonei
    else if (S.mv) {
      // regula de 5 m, plus eroarea GPS-ului de acum, altfel ar suna și la mașinile parcate
      offN = G.dist(ME.lock, gps.pos) > 5 + gps.acc ? offN + 1 : 0;
      if (offN >= 3 && !ME.ev.some(e => e.k === 'm' && e.u - now() > 3000)) { offN = 0; ME.lock = gps.pos; addEv('m', 120, 15000); toast('Te-ai mișcat. Căutătorii îți văd zona 15 secunde.'); say('Te-ai mișcat. Îți văd zona.'); save(); }
    }
  }
  if (hunting() && f === 'seeking') {
    const l = trail[trail.length - 1], c = current();
    if (!l || G.dist(l.p, gps.pos) > 12) { trail.push({ p: gps.pos.map(x => +x.toFixed(6)), l: c ? radar[c].l : null, t: now() }); if (trail.length > 1500) trail = trail.filter((x, i) => i > 900 || i % 2 === 0); }
  }
  drawMap();
}
let offN = 0, grace = 0;
// ---------- ajutoare: indiciu, momeală, căutare ----------
// Cercul conține mereu mașina, dar nu e centrat pe ea.
function addEv(k, rad, ms, at) { ME.ev.push({ i: ME.id + now(), k, c: (at || G.move(gps.pos, Math.random() * rad * .6, Math.random() * 360)).map(x => +x.toFixed(6)), r: rad, u: now() + ms }); pulseSend(); }
// Indiciul e o zonă largă: mașina e undeva în cerc, niciodată lângă centru. Cât stai pe loc, cercul rămâne același,
// altfel din mai multe indicii suprapuse s-ar afla locul exact.
function hintZone() {
  const rad = Math.round(Math.min(300, Math.max(150, G.zoneRadius(S.zone) / 2))), o = ME.cd.hz;
  if (o && o.r === rad && G.dist(o.p, gps.pos) < 40) return o;
  return ME.cd.hz = { p: gps.pos, r: rad, c: G.move(gps.pos, rad * (.35 + .55 * Math.sqrt(Math.random())), Math.random() * 360) };
}
const cdLeft = (k, m) => Math.max(0, (ME.cd[k] || 0) + m * 60000 - now());
function answerScan(p) { // telefonul celui ascuns verifică singur că au trecut minutele
  const l = scans[p.id] || 0; if (!S.scan || p.sc <= l || now() - p.sc > 15000 || l && p.sc - l < S.scan * 60000 - 3000 || !gps.pos) return;
  scans[p.id] = p.sc; if (!ME.ev.some(e => e.k === 'r' && e.u - now() > 4000)) addEv('r', 100, 10000);
  toast('Un căutător a folosit căutarea. Zona ta se vede 10 secunde.'); say('Ți-au văzut zona.');
}
let scans = {}, seen = new Set(), focus = null, placing = false;
function newEv(e, p) {
  if (seen.has(e.i) || e.u <= now()) return; seen.add(e.i);
  if (!hunting() || ph() !== 'seeking') return;
  const t = { h: p.n + ' a dat un indiciu.', m: p.n + ' s-a mișcat.', o: p.n + ' e în afara zonei.', r: 'Zona celor ascunși e pe hartă.', d: 'O mașină a apărut pe hartă.' }[e.k];
  toast(t); if (!(e.k === 'r' && focus && focus.k === 'r')) say(t); tone(1320, .1); tone(990, .16, .5, .13); buzz([100, 60, 100]);
  focus = { c: e.c, r: e.r || 60, k: e.k, until: Date.now() + 7000 };
}
const evs = () => { const o = []; if (!S) return o; const t = now(); for (const p of peers.values()) if (p.r === 'h' && p.rd === S.round && !live(p)) for (const e of p.e) if (e.u > t) o.push(e); if (ME.role === 'h' && !ME.found) for (const e of ME.ev) if (e.u > t) o.push(e); return o; };
const waitTxt = ms => 'Mai ai de așteptat ' + G.fmtT(ms) + '.';
const mayHint = () => { const l = cdLeft('help', S.help); if (l) toast(waitTxt(l)); else if (!gps.pos) toast('Aștept GPS-ul.'); else if (ph() === 'seeking' && ME.role === 'h' && !ME.found) return true; return false; };
function zoneHint() { if (!mayHint()) return; ME.cd.help = now(); const z = hintZone(); addEv('h', z.r, 30000, z.c); toast('Căutătorii văd un cerc de ' + z.r + ' m. Ești undeva în el, nu în centru.'); save(); render(); }
function giveHint() {
  if (!mayHint()) return;
  if (!S.pic) return ask('Le arăți căutătorilor zona ta 30 de secunde?', 'Da, dau indiciu', 'Nu', zoneHint);
  sheet('Ce indiciu dai?', [['Arată zona pe hartă, 30 de secunde', zoneHint], ['Fă o poză din mașină', takePic]]); $('shN').textContent = 'Alegi unul. Următorul indiciu îl poți da peste ' + mins(S.help) + '.';
}
// ---------- poza-indiciu ----------
// Poza se micșorează pe telefon (dispar și datele ascunse din ea, ca locul), apoi pleacă criptată, în bucăți.
const pics = new Map(), parts = {}, PART = 12000;
let picAsk = null;
function takePic() { if (APP && APP.photo) return APP.photo(); $('cam').value = ''; $('cam').click(); }
window.fbPhoto = src => usePic(src); window.fbNoCam = () => toast('Camera nu a trimis poza. Mai încearcă.');
$('cam').onchange = e => { const f = e.target.files[0]; if (f) usePic(URL.createObjectURL(f)); };
function usePic(src) {
  const im = new Image(); im.onerror = () => toast('Nu pot citi poza. Mai încearcă.');
  im.onload = () => {
    let w = 720, q = .6, d = ''; const c = document.createElement('canvas');
    for (let i = 0; i < 6; i++) { const k = Math.min(1, w / Math.max(im.width, im.height)); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); d = c.toDataURL('image/jpeg', q); if (d.length < 110000) break; w *= .82; q -= .05; }
    if (src.startsWith('blob:')) URL.revokeObjectURL(src);
    showPic(d, 'Trimiți poza asta căutătorilor?', () => { if (!mayHint()) return; ME.cd.help = now(); ME.pic = { i: ME.id + now(), d: d.split(',')[1] }; sendPic(); setTimeout(sendPic, 6000); toast('Poza a plecat la căutători.'); save(); render(); });
  };
  im.src = src;
}
function showPic(src, title, send) { $('pT').textContent = title; $('pImg').src = src; picAsk = send || null; $('pY').hidden = !send; $('pN').textContent = send ? 'Renunță' : 'Închide'; if (!$('pdlg').open) $('pdlg').showModal(); }
$('pN').onclick = () => $('pdlg').close(); $('pY').onclick = () => { $('pdlg').close(); picAsk && picAsk(); };
function sendPic() { const p = ME.pic; if (!p || !net || !S || solo || ME.found || ph() !== 'seeking') return; const of = Math.ceil(p.d.length / PART); for (let n = 0; n < of; n++) net.send({ k: 'f', i: p.i, rd: S.round, n, of, d: p.d.slice(n * PART, (n + 1) * PART) }); }
function onPic(m) {
  if (!S || m.rd !== S.round || typeof m.i !== 'string' || typeof m.d !== 'string' || m.d.length > PART || !/^[A-Za-z0-9+/=]+$/.test(m.d) || !(m.of > 0 && m.of <= 12) || !Number.isInteger(m.n) || m.n < 0 || m.n >= m.of) return;
  if ((pics.get(m.id) || {}).i === m.i) return;
  let q = parts[m.id]; if (!q || q.i !== m.i) q = parts[m.id] = { i: m.i, a: [] }; q.a[m.n] = m.d;
  if (Array.from({ length: m.of }, (_, n) => q.a[n]).some(x => !x)) return;
  delete parts[m.id]; pics.set(m.id, { i: m.i, d: 'data:image/jpeg;base64,' + q.a.join(''), at: Date.now() });
  if (hunting() && ph() === 'seeking') { const n = (S.roster[m.id] || {}).n || 'Cineva'; toast(n + ' a trimis o poză. O găsești pe hartă.'); say(n + ' a trimis o poză.'); tone(1320, .1); tone(990, .16, .5, .13); buzz([100, 60, 100]); }
  soon();
}
const lastPic = () => { const fd = foundIds(); let b = null; for (const [id, p] of pics) if (!fd.has(id) && (!b || p.at > b.at)) b = { id, ...p }; return b; };
const openPic = id => { const p = pics.get(id); if (p) showPic(p.d, 'Poza de la ' + ((S.roster[id] || {}).n || '?')); };
$('thumb').onclick = () => { const p = lastPic(); if (p) openPic(p.id); };
// ---------- zona care se micșorează ----------
const zoneNow = (t = 0) => S && S.zone ? G.zoneAt(S, now() + t) : null;
let moving = false, outAt = 0, outShown = 0, still = null, shk = null, guard = '';
function shrinkNews() {
  const k = G.shrinkStep(S, now()); if (k === shk) return; const first = shk === null || shk < 0; shk = k; if (k < 0) return;
  if (first && k === 0) { toast('Zona se micșorează în fiecare minut. Cercul punctat arată unde ajunge.'); say('Zona începe să se micșoreze.'); } else toast('Zona s-a micșorat.');
  tone(520, .12); tone(390, .2, .5, .14);
}
function zoneGuard() { // pentru cel ascuns: când îl prinde marginea are voie să se mute, dar dacă rămâne afară i se vede locul
  if (!gps.pos || G.shrinkStep(S, now()) < 0) return '';
  const t = now(), out = !G.inZone(gps.pos, zoneNow()), soon1 = !G.inZone(gps.pos, zoneNow(60000)); let w = '', g = '';
  if (out || soon1) { moving = true; still = null; }
  if (out) {
    outAt = outAt || t; const left = 60000 - (t - outAt); g = 'out';
    if (left > 0) w = 'Ești în afara zonei. Ai ' + Math.ceil(left / 1000) + ' s să intri.';
    else { w = 'Ești în afara zonei. Căutătorii îți văd locul din minut în minut.'; if (t - outShown > 60000 && fresh()) { outShown = t; addEv('o', 120, 15000); toast('Căutătorii îți văd zona 15 secunde.'); } }
  } else {
    outAt = 0;
    if (soon1) { g = 'soon'; w = 'Într-un minut rămâi în afara zonei. Te poți muta în cercul punctat.'; }
    else if (moving) {
      g = 'park'; w = 'Ești în zonă. Parchează.';
      if (!still || G.dist(still.p, gps.pos) > 15) still = { p: gps.pos, t }; else if (t - still.t > 15000) { moving = false; still = null; ME.lock = gps.pos; offN = 0; w = g = ''; toast('Gata, ești ascuns din nou.'); save(); }
    }
  }
  if (g !== guard) { guard = g; if (g === 'out') { say('Ești în afara zonei. Ai un minut să intri.'); buzz([200, 80, 200]); } if (g === 'soon') { say('Zona se apropie de tine. Te poți muta.'); buzz([200, 80, 200]); } }
  return w;
}
// momeala reușită: un căutător care era departe ajunge la ea în două minute
let bait = null;
function checkBait() {
  if (!bait) return; if (now() - bait.at > 120000) { bait = null; return; }
  for (const p of peers.values()) if (hunts(p) && p.g && alive(p) && bait.far.has(p.id) && G.dist(p.g, bait.p) < 40) { bait = null; ME.bait++; toast(p.n + ' a venit la momeală. Ai 5 puncte.'); save(); pulseSend(); return; }
}
function decoy() {
  if (placing) { placing = false; return render(); }
  const l = cdLeft('dec', S.help); if (l) return toast(waitTxt(l)); if (!gps.pos) return toast('Aștept GPS-ul.');
  placing = true; follow = false; map.fit([0, 90, 180, 270].map(b => G.move(gps.pos, S.dec, b)), 40, 300, 18.5); render(); drawMap();
}
function placeDecoy(p) {
  placing = false; const d = G.dist(gps.pos, p); if (d > S.dec) p = G.move(gps.pos, S.dec, G.bearing(gps.pos, p)); // atins în afara cercului: o punem pe margine
  ME.cd.dec = now(); addEv('d', 0, 30000, p); bait = { p, at: now(), far: new Set([...peers.values()].filter(x => hunts(x) && x.g && G.dist(x.g, p) > 80).map(x => x.id)) }; toast('Momeala se vede 30 de secunde.'); follow = true; save(); render(); drawMap();
}
function scan() { const l = cdLeft('scan', S.scan); if (l) return toast(waitTxt(l)); ME.cd.scan = ME.scan = now(); pulseSend(); toast('Caut zonele celor ascunși…'); save(); render(); }

// GPS simulat, pentru demo: mașina merge unde atingi harta
const sim = {
  on: DEMO, p: null, to: null,
  start() {
    if (this.iv) return; this.p = this.p || [48.7665, 11.4258];
    const step = () => {
      let v = 0;
      if (this.to) { const d = G.dist(this.p, this.to), m = Math.min(d, 28); if (d < 3) this.to = null; else { this.p = G.move(this.p, m, G.bearing(this.p, this.to)); v = m / .5; } }
      const n = G.move(this.p, Math.random() * 3, Math.random() * 360);
      if (gps.push(n[0], n[1], 5, Date.now(), v)) onFix(null);
    }; step(); this.iv = setInterval(step, 500);
  }
};

// ---------- sunet, voce, vibrație, ecran aprins ----------
let primed = false, ac = null, sound = store.get('snd') !== false, voice = store.get('voc') !== false, nextBeep = 0, lock = null;
function wakeAudio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { } // iPhone: bipul se aude și cu butonul pe silențios
  if (!primed && 'speechSynthesis' in window) try { primed = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { } // iPhone: vocea trebuie pornită dintr-o atingere
}
function tone(f, len, vol = .5, at = 0) {
  if (!ac || ac.state !== 'running') return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
  o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.setValueAtTime(vol, t + len * .7); g.gain.linearRampToValueAtTime(0, t + len);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + .02);
}
const buzz = p => { try { if (window.FBNative && FBNative.buzz) return FBNative.buzz(); navigator.vibrate && navigator.vibrate(p); } catch (e) { } };
function say(t) {
  if (!voice) return;
  if (window.FBNative) return FBNative.speak(t); // în aplicație vorbește telefonul, nu browserul
  if (!('speechSynthesis' in window)) return;
  try { const u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices().find(v => /^ro/i.test(v.lang)); u.lang = 'ro-RO'; if (v) u.voice = v; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { }
}
async function keepAwake() { if (document.visibilityState !== 'visible' || !S) return; try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch (e) { } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') back(); else { goneAt = Date.now(); save(); if (net && S) pulseSend(); } });
addEventListener('pageshow', e => e.persisted && back());
addEventListener('pagehide', () => { goneAt = goneAt || Date.now(); save(); });
addEventListener('online', () => net && net.kick());
addEventListener('pointerdown', () => ac && ac.state !== 'running' && ac.resume());

// ---------- intrare / ieșire ----------
function defaults() { return { rev: 1, by: ME.id, host: ME.id, zone: store.get('zone'), hide: 5, seek: 30, diff: 2, hint: 0, round: 1, start: 0, inf: 1, help: 5, dec: 30, scan: 3, mv: 1, see: 300, shr: 1, pic: 1, ...(store.get('opts') || {}) }; }
function go(c, state, asSolo) {
  wakeAudio(); code = c; solo = !!asSolo; S = state; peers.clear(); offs = []; offset = 0; joinT = Date.now(); lastPhase = '';
  if (!ME.joined) ME.joined = Date.now();
  net = solo ? new BotNet(ME.id, onMsg, onStatus, () => ({ state: S, phase: ph(), pos: gps.pos, role: ME.role })) : new Net(ME.id, onMsg, onStatus);
  net.open(c).catch(() => { $('homeErr').textContent = 'Browserul nu poate cripta mesajele. Deschide pagina prin https.'; leave(true); });
  if (!solo) try { history.replaceState(null, '', '#' + c); } catch (e) { }
  goneAt = 0; grace = Date.now() + 15000; startGps(); keepAwake(); startCompass(); render(); if (!solo) drawQR();
}
function readName() { ME.name = $('name').value.trim().slice(0, 18); if (!ME.name) { $('homeErr').textContent = 'Scrie întâi un nume.'; $('name').focus(); return false; } $('homeErr').textContent = ''; store.set('name', ME.name); return true; }
function fresher() { for (const k in vault) delete vault[k]; ME.found = null; ME.lock = null; ME.joined = 0; ME.role = 's'; ME.asg = null; ME.ev = []; ME.cd = {}; ME.scan = 0; ME.bait = 0; ME.pic = null; bait = null; pics.clear(); tracks.clear(); moving = false; outAt = outShown = 0; still = null; shk = null; guard = ''; scans = {}; trail = []; for (const k in radar) delete radar[k]; }
$('create').onclick = () => { if (!readName()) return; fresher(); if (DEMO) return startSolo(); go(G.newCode(), defaults()); save(); };
$('joinf').onsubmit = e => { e.preventDefault(); const c = G.cleanCode($('code').value); if (!readName()) return; if (DEMO) { $('homeErr').textContent = 'Aici e demonstrația, cu GPS simulat. Camerele merg pe site-ul urcat.'; return; } if (c.length !== 6) { $('homeErr').textContent = 'Codul are 6 caractere.'; return; } fresher(); go(c, null); };
function startSolo() { const d = defaults(); d.hide = 1; if (DEMO) { sim.start(); d.zone = { c: sim.p, r: 1500 }; d.diff = 1; } go('SOLO', d, true); }
$('solo').onclick = () => { ME.name = $('name').value.trim().slice(0, 18) || 'Tu'; fresher(); startSolo(); };
function leave(silent) {
  if (net) { if (!silent && S) { if (isHost() && !solo) { const c = heirs()[0]; if (c) setState({ host: c.id }); } pulseSend(true); } net.close(); net = null; }
  stopGps(); placing = false; focus = null; seen.clear(); $$('dialog').forEach(d => d.open && d.close());
  S = null; store.set('room', null); store.set('trail', null); rpStop(); peers.clear(); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
  if (lock) { lock.release().catch(() => { }); lock = null; }
  trail = []; target = claim = near = null; speechOff(); render();
}
const speechOff = () => { try { if (window.FBNative) FBNative.hush(); speechSynthesis.cancel(); } catch (e) { } };
$$('.leave').forEach(b => b.onclick = () => ask(solo ? 'Oprești antrenamentul?' : isHost() && heirs()[0] ? 'Ieși de tot din cameră? Gazdă devine ' + heirs()[0].n + '.' : 'Ieși de tot din cameră?', 'Ies', 'Rămân', () => leave()));

function onStatus(n, was) { if (n && !was) { pulseSend(); if (S && !solo) net.send({ k: 's', s: S, t: now() }); } render(); }
// Gazda rămâne gazdă și când e în așteptare. Rolul trece mai departe doar dacă iese de tot, dacă îl dă cuiva sau dacă
// lipsește peste un minut și altcineva apasă „Preia rolul de gazdă”.
const heirs = () => [...peers.values()].filter(p => p.id !== 'bot').sort((a, b) => alive(b) - alive(a) || a.j - b.j);
function heir() { const c = [{ id: ME.id, j: ME.joined }, ...[...peers.values()].filter(alive)].sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1)); if (c[0].id === ME.id) { setState({ host: ME.id }); toast('Gazda a ieșit. Acum ești tu gazda.'); } }
// Cine iese de tot în timpul jocului nu mai ține runda pe loc: gazda îl scoate de pe listă, iar dacă nu mai are cine
// să se ascundă sau cine să caute, runda se termină.
function dropOut(id) {
  if (!S || !isHost() || !S.roster || !S.roster[id] || S.ended || !['hiding', 'seeking'].includes(ph())) return;
  const f = foundIds(), roster = { ...S.roster }, was = roster[id].r; if (was === 'h' && f.has(id)) return; // cel găsit rămâne în clasament
  delete roster[id]; const v = Object.entries(roster), hid = v.some(([i, p]) => p.r === 'h' && !f.has(i)), seek = hunting() || [...peers.values()].some(hunts);
  setState({ roster }); if (!hid || !seek) finish();
}
// Sfârșitul rundei, o singură dată, la gazdă: cine a fost găsit și câte puncte ia fiecare.
function finish() {
  if (!S || !isHost() || S.ended) return;
  const fnd = { ...S.fnd }, b = { [ME.id]: ME.bait }; if (ME.found && ME.role === 'h') fnd[ME.id] = ME.found;
  for (const p of peers.values()) if (p.rd === S.round) { b[p.id] = p.b; if (p.f && !fnd[p.id]) fnd[p.id] = p.f; }
  const gain = G.score({ ...S, fnd }, Math.min(now(), S.seekEnd), b), score = { ...S.score };
  for (const id in gain) score[id] = { n: (S.roster[id] || peers.get(id) || { n: id === ME.id ? ME.name : (score[id] || {}).n || '?' }).n, p: ((score[id] || {}).p || 0) + gain[id] };
  setState({ ended: now(), fnd, gain, score });
}
const pts = n => n === 1 ? '1 punct' : n + (n === 0 || n % 100 > 0 && n % 100 < 20 ? ' puncte' : ' de puncte');
function board(el) {
  const l = Object.entries((S && S.score) || {}).map(([id, x]) => ({ id, n: String(x.n || '?').slice(0, 18), p: +x.p || 0, g: S.ended && S.gain ? +S.gain[id] || 0 : null })).sort((a, b) => b.p - a.p);
  $(el).hidden = !l.length; morph($(el + 'L'), l.map(x => `<li>${plate(colorOf(x.id), x.n)}${x.g != null ? `<small>+${x.g} în runda asta</small>` : ''}<span class="r"><b>${pts(x.p)}</b></span></li>`).join(''));
}
$('wipe').onclick = () => ask('Ștergi punctele tuturor?', 'Le șterg', 'Nu', () => isHost() && setState({ score: null }));
const hostGone = () => { if (!S || solo || isHost()) return false; const h = peers.get(S.host); return Date.now() - Math.max(h ? h.at : 0, joinT) > 60000; };
$$('.take').forEach(b => b.onclick = () => ask('Preiei rolul de gazdă? Îl poți da înapoi oricând.', 'Da, preiau', 'Nu', () => S && setState({ host: ME.id })));
// Gazda poate da roluri: S.asg = {n: numărul schimbării, r: {id: 's' | 'h'}}. Fiecare telefon aplică o schimbare o singură dată.
function applyRoles(first) {
  const a = S.asg; if (!a || a.n === ME.asg) return;
  const skip = first && ME.asg == null; ME.asg = a.n; if (skip) return;
  const v = a.r[ME.id]; if (v && v !== ME.role) { ME.role = v; toast(v === 's' ? 'Acum cauți tu.' : 'Acum te ascunzi.'); }
  for (const [id, p] of peers) if (a.r[id]) p.r = a.r[id];
}
function giveRoles(r) { const a = { n: ((S.asg && S.asg.n) || 0) + 1, r }; ME.asg = a.n; if (r[ME.id]) ME.role = r[ME.id]; for (const [id, p] of peers) if (r[id]) p.r = r[id]; return a; }
function newRound() {
  hunter.l = null; lastSaid = null; ME.ev = []; ME.cd = {}; ME.scan = 0; ME.bait = 0; ME.pic = null; bait = null; pics.clear(); tracks.clear(); rpStop(); rp.t = null; moving = false; outAt = outShown = 0; still = null; shk = null; guard = ''; scans = {}; seen.clear(); focus = null; placing = false; offN = 0;
  picks = null; ME.found = null; ME.lock = null; trail = []; target = near = claim = null; declined = {}; lastPhase = '';
  for (const k in vault) delete vault[k];
  for (const k in radar) delete radar[k]; for (const p of peers.values()) { p.f = p.dd = p.g = null; p.e = []; }
  follow = true; map && map.set('trail', []);
}

// ---------- lobby ----------
function opt(k, v) { if (!isHost()) return toast('Doar gazda schimbă setările.'); setState({ [k]: v }); if (!solo) { const o = {}; for (const x in RULES) o[x] = S[x]; store.set('opts', o); } }
const mins = n => n === 1 ? '1 minut' : n + (n % 100 === 0 || n % 100 > 19 ? ' de minute' : ' minute');
// regulile: titlu, variante, explicație
const RULES = {
  hide: ['Cât timp au la ascuns?', [1, 3, 5, 10, 15].map(n => [n, mins(n)])],
  seek: ['Cât timp are căutarea?', [15, 30, 45, 60].map(n => [n, mins(n)])],
  inf: ['Ce face cel găsit?', [[1, 'Caută și el'], [0, 'Iese din rundă']]],
  diff: ['Cât arată radarul?', [[1, 'Ușor'], [2, 'Normal'], [3, 'Greu']], 'Ușor arată și metrii. Normal arată treapta și dacă te apropii. Greu arată doar treapta.'],
  hint: ['Cât de des vine un indiciu?', [[0, 'Niciodată'], [5, 'La 5 minute'], [10, 'La 10 minute']], 'Indiciul spune din ce parte vine căldura: nord, sud-est și așa mai departe.'],
  help: ['Cât de des poate da un indiciu cel ascuns?', [[0, 'Niciodată'], [3, 'La 3 minute'], [5, 'La 5 minute'], [10, 'La 10 minute']], 'Apare 30 de secunde un cerc roșu larg, cu raza de până la 300 m. Mașina e undeva în el, nu în centru. La fel de des poate pune și o momeală.'],
  dec: ['Cât de departe poate pune momeala?', [[0, 'Fără momeală'], [30, 'Până la 30 m'], [100, 'Până la 100 m'], [300, 'Până la 300 m']], 'O mașină falsă, fără nume, apare 30 de secunde pe harta căutătorilor. La 30 m arată aproape locul adevărat.'],
  scan: ['Cât de des pot căuta pe hartă?', [[0, 'Niciodată'], [3, 'La 3 minute'], [5, 'La 5 minute'], [10, 'La 10 minute']], 'Căutătorul vede 10 secunde câte un cerc în jurul celor ascunși.'],
  see: ['De la ce distanță îl vede cel ascuns pe căutător?', [[0, 'Niciodată'], [150, 'Sub 150 m'], [300, 'Sub 300 m']], 'Când un căutător intră în rază, cel ascuns îl vede pe hartă 15 secunde, apoi e un minut pauză.'],
  shr: ['Se micșorează zona spre final?', [[1, 'Ultimele 15 minute'], [0, 'Nu']], 'Când au rămas 15 minute de căutare, zona scade în fiecare minut, până la un sfert din rază. Cine e prins de margine are voie să se mute.'],
  pic: ['Poate trimite cel ascuns o poză?', [[1, 'Da'], [0, 'Nu']], 'În loc de cercul de pe hartă, cel ascuns poate face o poză din mașină. O văd doar cei din cameră, iar la runda nouă dispare.'],
  mv: ['Ce se întâmplă dacă cel ascuns se mișcă?', [[1, 'I se arată zona'], [0, 'Nimic']], 'Regula pornește de la 5 m. GPS-ul greșește și el câțiva metri, așa că în practică sare pe la 8-15 m.']
};
const ruleText = k => { const v = S[k] == null ? 0 : S[k], o = RULES[k][1].find(x => x[0] === v); return o ? o[1] : k === 'help' || k === 'scan' ? 'La ' + mins(v) : mins(v); };
for (const k in RULES) $(k).onclick = () => {
  if (!isHost()) return toast('Doar gazda schimbă regulile.');
  const [t, o, n] = RULES[k], own = LIM[k] && !o.some(x => x[0] === (S[k] || 0));
  $('shT').textContent = t; $('shN').textContent = n || '';
  $('shL').innerHTML = [...o, ...(LIM[k] ? [['x', own ? 'Alt timp: ' + mins(S[k]) : 'Alt timp']] : [])].map(([v, l]) => `<button class="srow" role="radio" data-v="${v}" aria-checked="${v === 'x' ? !!own : (S[k] || 0) === v}"><span>${l}</span>${ic('i-ok')}</button>`).join('');
  $('shL').onclick = e => { const b = e.target.closest('button'); if (!b || !S) return; $('sheet').close(); b.dataset.v === 'x' ? askTime(k) : opt(k, +b.dataset.v); };
  $('sheet').showModal();
};
for (const [b, d] of [['shX', 'sheet'], ['qX', 'qdlg'], ['oX', 'odlg']]) $(b).onclick = () => $(d).close();
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d && d.id !== 'dlg') d.close(); }));
$('role').onclick = e => { const b = e.target.closest('button'); if (b) { ME.role = b.dataset.v; save(); pulseSend(); render(); } };
const LIM = { hide: [1, 120, 'Timp de ascundere, în minute'], seek: [1, 240, 'Timp de căutare, în minute'], help: [1, 60, 'Un indiciu la câte minute?'], scan: [1, 60, 'O căutare la câte minute?'] };
function askTime(k) {
  const [lo, hi, t] = LIM[k], v = $('tv'), fit = x => Math.min(hi, Math.max(lo, Math.round(x) || lo));
  $('tT').textContent = t; $('tN').textContent = `Între ${lo} și ${hi} de minute.`; v.min = lo; v.max = hi; v.value = S[k];
  $('tm').onclick = () => v.value = fit(+v.value - 1); $('tp').onclick = () => v.value = fit(+v.value + 1); $('tc').onclick = () => $('tdlg').close();
  $('tform').onsubmit = e => { e.preventDefault(); $('tdlg').close(); if (S) opt(k, fit(+v.value)); };
  $('tdlg').showModal(); v.select();
}
let siteOk = false;
const seg = (i, v) => $(i).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
// în aplicația Android pagina nu are adresă publică: invitația folosește site-ul din config.js, dacă e trecut
const APP = window.FBNative || null, site = () => APP ? (siteOk ? CFG.site : '') : location.href.split(/[?#]/)[0], link = () => site() ? site() + '#' + code : '';
function drawQR() { $('qrBtn').hidden = !link(); }
$('qrBtn').onclick = async () => { await loadJs('vendor/qrcode.js'); const q = qrcode(0, 'M'); q.addData(link()); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 2, margin: 0, scalable: true }); $('qdlg').showModal(); };
async function shareText(title, text, url) {
  if (APP) return APP.share(text + (url ? ' ' + url : ''));
  try { if (navigator.share) return await navigator.share(url ? { title, text, url } : { title, text }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + (url ? ' ' + url : '')); toast('Copiat. Lipește-l în mesaj.'); } catch (e) { toast(url || 'Nu pot copia aici.'); }
}
$('share').onclick = () => shareText('Fierbinte', `Hai la ascunselea cu mașinile! Codul camerei: ${code}`, link());

function blocker() { // ce împiedică pornirea
  if (!S.zone) return 'Alege întâi zona de joc.';
  const all = present();
  if (all.length < 2) return 'Mai trebuie cel puțin o mașină.';
  if (!all.some(p => p.r === 'h')) return 'Nu se ascunde nimeni. Alegeți rolurile.';
  if (!all.some(p => p.r === 's')) return 'Nu caută nimeni. Alegeți rolurile.';
  return '';
}
function worry() { // ce nu e gata, dar nu oprește jocul
  const w = [...peers.values()].filter(p => !alive(p)), g = [...peers.values()].filter(p => alive(p) && p.a == null);
  if (!gps.pos || !fresh()) return gpsErr || 'Aștept semnalul tău GPS.';
  if (w.length) return w.map(p => p.n).join(', ') + (w.length > 1 ? ' sunt în așteptare.' : ' e în așteptare.');
  return g.length ? g.map(p => p.n).join(', ') + (g.length > 1 ? ' nu au încă GPS.' : ' nu are încă GPS.') : '';
}
const sure = f => { const w = worry(); w ? ask(w + ' Pornești oricum?', 'Pornesc', 'Mai aștept', f) : f(); };
$('start').onclick = () => { if (!isHost()) return; const w = blocker(); if (w) return toast(w); sure(() => { if (S && ph() === 'lobby') { newRound(); launch({}); } }); };
function launch(extra) {
  const roster = {}; byJoin().forEach((p, c) => roster[p.id] = { n: p.n, r: p.r, c }); extra = { q: G.pickInside(S.zone), gain: null, ...extra };
  const t = now(); setState({ start: t, hideEnd: t + S.hide * 60000, seekEnd: t + (S.hide + S.seek) * 60000, ended: 0, fnd: {}, roster, ...extra }); pulseSend();
}
// Runda următoare, în aceeași cameră: gazda bifează cine caută. Propunerea: caută cel găsit primul.
let picks = null;
const byJoin = () => [{ id: ME.id, n: ME.name, r: ME.role, j: ME.joined }, ...peers.values()].sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1));
const present = () => [{ id: ME.id, n: ME.name, r: ME.role }, ...[...peers.values()].sort((a, b) => a.j - b.j)];
function pickBlock() { const all = present(), s = all.filter(p => picks && picks.has(p.id)).length; return all.length < 2 ? 'Mai trebuie cel puțin o mașină.' : !s ? 'Alege cine caută.' : s === all.length ? 'Cineva trebuie să se și ascundă.' : ''; }
function drawPicks(first) {
  const all = present(); if (!picks) picks = new Set(first && all.some(p => p.id === first) ? [first] : all.filter(p => p.r === 's').map(p => p.id));
  const h = all.map(p => `<button class="srow" data-i="${esc(p.id)}" aria-pressed="${picks.has(p.id)}">${plate(colorOf(p.id), p.n)}<b>${picks.has(p.id) ? 'caută' : 'se ascunde'}${p.id !== ME.id && !alive(p) ? ', în așteptare' : ''}</b>${ic('i-ok')}</button>`).join('');
  morph($('picks'), h); $('againTxt').textContent = pickBlock();
}
$('picks').onclick = e => { const b = e.target.closest('button'); if (!b || !isHost()) return; const i = b.dataset.i; if (solo) picks = new Set(picks.has(i) ? present().filter(p => p.id !== i).map(p => p.id) : [i]); else picks.has(i) ? picks.delete(i) : picks.add(i); drawPicks(); };
function rematch(now1) {
  if (!isHost()) return toast('Doar gazda poate face asta.'); const pb = pickBlock(); if (now1 && pb) return toast(pb);
  if (!picks) picks = new Set();
  const r = {}; if (!pb) for (const p of present()) r[p.id] = picks.has(p.id) ? 's' : 'h';
  newRound(); const asg = giveRoles(r), round = S.round + 1;
  if (now1) launch({ round, asg }); else { setState({ round, asg, start: 0, ended: 0, fnd: {}, roster: null }); pulseSend(); }
}
$('again').onclick = () => { const w = pickBlock(); if (w) return toast(w); sure(() => S && ph() === 'done' && rematch(true)); }; $('tolobby').onclick = () => rematch(false);
// gazda apasă pe o mașină: rol, gazdă nouă, scos din cameră
function sheet(title, items) {
  $('shT').textContent = title; $('shN').textContent = '';
  $('shL').innerHTML = items.map(([t], i) => `<button class="srow" data-i="${i}"><span>${esc(t)}</span></button>`).join('');
  $('shL').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('sheet').close(); S && items[+b.dataset.i][1](); }; $('sheet').showModal();
}
const giveHost = p => ask(p.n + ' devine gazda camerei?', 'Da', 'Nu', () => { if (isHost() && peers.has(p.id)) { setState({ host: p.id }); toast(p.n + ' e gazda acum.'); } });
$('players').onclick = e => {
  const b = e.target.closest('.rb'), p = b && peers.get(b.dataset.i); if (!p || !isHost()) return;
  sheet(p.n, [...(p.v < 11 && alive(p) ? [['Trimite-i linkul de actualizare', sendInst]] : []), [p.r === 'h' ? 'Pune-l să caute' : 'Pune-l să se ascundă', () => setState({ asg: giveRoles({ [p.id]: p.r === 'h' ? 's' : 'h' }) })], ['Fă-l gazdă', () => giveHost(p)],
    ['Scoate-l din cameră', () => ask('Îl scoți pe ' + p.n + ' din cameră?', 'Îl scot', 'Nu', () => { peers.delete(p.id); setState({ out: { ...S.out, [p.id]: now() } }); dropOut(p.id); })]]);
};
$('hostRow').onclick = () => { $('odlg').close(); if (!isHost()) return toast('Doar gazda poate da rolul mai departe.'); const h = heirs(); if (!h.length) return toast('Nu mai e nimeni în cameră.'); sheet('Cui dai rolul de gazdă?', h.map(p => [p.n + (alive(p) ? '' : ', în așteptare'), () => giveHost(p)])); };

// ---------- acțiuni în joc ----------
const acts = {}; for (const i of ['act', 'act2', 'act3']) $(i).onclick = () => acts[i] && acts[i]();
function setAct(i, a) { const b = $(i); acts[i] = a && a[1]; b.hidden = !a; if (a) { if (b.textContent !== a[0]) b.textContent = a[0]; b.classList.toggle('off', !!a[2]); } }
function askFound(p) {
  buzz([300, 100, 300]); tone(880, .15); tone(660, .2, .5, .2);
  ask(`${p.n} spune că te-a găsit. Așa e?`, 'Da, m-a găsit', 'Nu încă', () => setFound(p.n, 0, p.id), () => { declined[p.id] = Date.now() + 8000; denied = { id: p.id, until: Date.now() + 8000 }; pulseSend(); });
}
function setFound(by, at, bi) {
  ME.found = { at: at || now(), by, bi: bi || '' }; if (moving && gps.pos) ME.lock = gps.pos; moving = false; bait = null; store.set('trail', null); if ($('dlg').open) $('dlg').close(); save(); pulseSend(); buzz([300, 100, 300, 100, 300]);
  if (ph() === 'seeking') { // ceilalți încă se ascund
    ME.ev = []; placing = false;
    if (S.inf) { trail = []; map && map.set('trail', []); lastSaid = null; toast('Te-a găsit ' + by + '. Acum cauți și tu!'); say('Ai fost găsit. Acum cauți și tu.'); tone(660, .15); tone(990, .3, .5, .2); }
    else { toast('Te-a găsit ' + by + '.'); say('Ai fost găsit'); }
  }
  render();
}
// secțiunea „Găsiți” a căutătorului
const claimFor = h => ask('Ai găsit ' + h.n + '?', 'Da, l-am găsit', 'Nu', () => { if (!S || foundIds().has(h.id)) return; if (isHost() && awayFound(h.id, ME.name, ME.id)) return render(); claim = { id: h.id, until: Date.now() + 45000 }; pulseSend(); render(); });
// Telefonul celui ascuns e în așteptare și nu poate confirma: confirmă gazda în locul lui, iar el află când revine.
function awayFound(id, by, bi) {
  const p = peers.get(id), q = S.roster && S.roster[id]; if (!q || q.r !== 'h' || foundIds().has(id) || p && alive(p)) return false;
  setState({ fnd: { ...S.fnd, [id]: { at: now(), by, bi } } }); toast(q.n + ' a fost găsit de ' + by + '.'); return true;
}
let denied = null;
function drawFound() {
  if (!$('fdlg').open) return; const fd = foundIds(), hs = hiders();
  const h = hs.map(h => { const p = peers.get(h.id), ok = fd.has(h.id), f = h.id === ME.id ? ME.found : p && live(p) ? p.f : (S.fnd || {})[h.id], w = claim && claim.id === h.id && claim.until > Date.now(); return `<li>${plate(colorOf(h.id), h.n)}<small>${ok ? 'găsit de ' + esc(f ? f.by : '?') + (S.inf ? ', caută și el' : '') : w ? 'aștept confirmarea' : 'încă ascuns'}</small>${!ok && pics.has(h.id) ? `<button class="rb" data-p="${esc(h.id)}">Vezi poza</button>` : ''}<span class="r">${ok ? (f ? G.fmtT(f.at - S.hideEnd) : '') : `<button class="btn" data-i="${esc(h.id)}" ${w ? 'disabled' : ''}>L-am găsit</button>`}</span></li>`; }).join('');
  morph($('flist'), h); $('fT').textContent = `Găsiți: ${hs.filter(h => fd.has(h.id)).length} din ${hs.length}`;
}
$('flist').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.p) { $('fdlg').close(); return openPic(b.dataset.p); } const h = b && hiders().find(x => x.id === b.dataset.i); if (h) { $('fdlg').close(); claimFor(h); } };
$('fclose').onclick = () => $('fdlg').close();
function ask(t, y, n, ok, no) { const d = $('dlg'); if (d.open) d.close(); $('dlgT').textContent = t; $('dlgY').textContent = y; $('dlgN').textContent = n; $('dlgY').onclick = () => { d.close(); ok(); }; $('dlgN').onclick = () => { d.close(); no && no(); }; d.oncancel = () => no && no(); d.showModal(); }
let tt; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3200); }
const tog = (i, get, set) => { const p = () => $(i).setAttribute('aria-checked', !!get()); p(); $(i).onclick = () => { set(!get()); p(); wakeAudio(); }; };
tog('snd', () => sound, v => { sound = v; store.set('snd', v); }); tog('voc', () => voice, v => { voice = v; store.set('voc', v); if (v) say('Vocea e pornită'); else speechOff(); });
let big = store.get('big') !== false; const setBig = v => { big = v; store.set('big', v); $('play').classList.toggle('big', v); setTimeout(() => { fixMaps(); }, 30); }; tog('size', () => !big, v => setBig(!v));
// noaptea ecranul se întunecă singur (după telefon sau după oră); alegerea făcută de mână rămâne
const hr = new Date().getHours(), saved = store.get('night'); let dim = saved == null ? matchMedia('(prefers-color-scheme:dark)').matches || hr >= 18 || hr < 7 : saved;
const setDim = v => { dim = v; document.documentElement.dataset.theme = v ? 'night' : 'day'; document.querySelector('meta[name=theme-color]').content = v ? '#22272a' : '#ffffff'; if (window.FBNative && FBNative.night) FBNative.night(v); FMap.night(v); }; setDim(dim); tog('dim', () => dim, v => { store.set('night', v); setDim(v); });
$('opts').onclick = () => { $('hostRow').hidden = solo; $('hostName').textContent = isHost() ? 'tu' : ((peers.get(S.host) || {}).n || '?'); $('odlg').showModal(); };

// ---------- hărți ----------
const HEATC = ['#1f4e8c', '#2b7a9b', '#f2c230', '#ee8a1d', '#d4401c', '#a31024'];
let map, follow = true, turnMap = store.get('turn') !== false;
// culoarea rămâne aceeași toată runda, pe toate telefoanele, chiar dacă cineva intră sau iese
const colorOf = id => {
  const ids = Object.keys((S && S.roster) || {}).sort((a, b) => S.roster[a].c - S.roster[b].c);
  for (const p of byJoin()) if (!ids.includes(p.id)) ids.push(p.id);
  const c = S && S.roster && S.roster[id] ? S.roster[id].c : null;
  return CARC[(Number.isFinite(c) ? c : Math.max(0, ids.indexOf(id))) % CARC.length];
};
function ensureMap() {
  if (map) return;
  map = new FMap('map', { center: gps.pos, zoom: 15.6, rotate: true, turn: b => drawRose(b), grab: () => { if (!placing) { follow = false; focus = null; $('center').hidden = false; } }, click: p => { if (placing && gps.pos) placeDecoy(p); else if (sim.on) sim.to = p; } });
  $('center').onclick = () => { follow = true; focus = null; $('center').hidden = true; drawMap(); }; $('center').hidden = true;
  $('zoneFit').onclick = () => { if (!S || !S.zone) return; follow = false; $('center').hidden = false; map.fitZone(zoneNow(), 24, 400); };
  $('compass').onclick = () => { turnMap = !turnMap; store.set('turn', turnMap); follow = true; focus = null; $('center').hidden = true; toast(turnMap ? 'Harta se rotește după mașină.' : 'Nordul rămâne sus.'); drawMap(); };
}
function fixMaps() { if (map && document.body.dataset.screen === 'play') { map.resize(); drawMap(); } if (emap && document.body.dataset.screen === 'done') emap.resize(); if (zm && !$('zone').hidden) zm.resize(); }
// roza busolei: se rotește invers față de hartă, iar sectorul roșu arată de unde vine indiciul
let roseH = null;
function drawRose(b) { $('rose').style.transform = `rotate(${-(b || 0)}deg)`; }
function roseHint(h) { if (h === roseH) return; roseH = h; $('wedge').style.display = h == null ? 'none' : ''; if (h != null) $('wedge').setAttribute('transform', `rotate(${h * 45})`); }
function trailFeats() { // urma, colorată după temperatură; bucățile de aceeași culoare se unesc într-o singură linie
  const o = []; let cur = null;
  for (let i = 1; i < trail.length; i++) {
    const c = trail[i].l == null || S.diff === 3 ? '#5c656d' : HEATC[trail[i].l];
    if (!cur || cur.properties.c !== c) { cur = FMap.feat({ type: 'LineString', coordinates: [FMap.ll(trail[i - 1].p)] }, { c }); o.push(cur); }
    cur.geometry.coordinates.push(FMap.ll(trail[i].p));
  }
  return o;
}
const last = {}; const once = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(); } }; // nu redesenăm ce nu s-a schimbat
function drawMap() {
  if (!map || !S || bg || document.body.dataset.screen !== 'play') return;
  const z = zoneNow(), zn = ph() === 'seeking' && G.shrinkStep(S, now()) >= 0 ? zoneNow(60000) : null;
  once('zone', JSON.stringify(z), () => map.set('zone', z ? [FMap.feat(FMap.zoneGeo(z))] : []));
  once('next', zn ? JSON.stringify(zn) : '', () => map.set('next', zn ? [FMap.feat(FMap.zoneGeo(zn))] : []));
  once('trail', S.round + '.' + trail.length + (hunting() ? 'h' : ''), () => map.set('trail', hunting() ? trailFeats() : []));
  const ids = new Set(), e = evs(), rings = e.filter(x => x.k !== 'd' && x.r > 0);
  once('ring', rings.map(x => x.i).join(), () => map.set('ring', rings.map(x => FMap.feat(FMap.circle(x.c, x.r)))));
  for (const x of e) if (x.k === 'd') { ids.add(x.i); map.mark(x.i, x.c, '#5c656d', (x.u / 1000 | 0) % 360, ''); }
  if (gps.pos) {
    ids.add('me'); map.mark('me', gps.pos, colorOf(ME.id), heading, '');
    once('acc', gps.pos.map(x => x.toFixed(5)).join() + Math.round(gps.acc), () => map.set('acc', gps.acc > 12 ? [FMap.feat(FMap.circle(gps.pos, gps.acc))] : []));
    once('near', placing ? gps.pos.map(x => x.toFixed(5)).join() : '', () => map.set('near', placing ? [FMap.feat(FMap.circle(gps.pos, S.dec))] : []));
  }
  // căutătorii se văd între ei; cel ascuns îi vede doar câte 15 s, când intră în raza lui
  for (const p of peers.values()) if ((hunting() || ph() === 'seeking' && seeing(p.id)) && hunts(p) && p.g && Date.now() - p.at < 60000) { ids.add(p.id); map.mark(p.id, p.g, colorOf(p.id), p.h, p.n + (alive(p) ? '' : ' (pauză)')); }
  map.keep(ids);
  if (focus && Date.now() > focus.until) { focus = null; if (follow) last.cam = ''; }
  if (focus && follow && !placing) once('cam', 'f' + focus.until + (focus.k === 's' ? focus.c.map(x => x.toFixed(3)).join() : ''), () => map.fit([...(gps.pos ? [gps.pos] : []), ...[0, 90, 180, 270].map(b => G.move(focus.c, focus.r || 60, b))], 50, 500, 16.5));
  else if (follow && gps.pos && !placing) {
    const b = turnMap ? Math.round((heading || 0) / 3) * 3 : 0, back = /^f|^$/.test(last.cam || '');
    once('cam', gps.pos.map(x => x.toFixed(5)).join() + b, () => map.go(gps.pos, { bearing: b, ms: 450, zoom: back ? 15.6 : 0, offset: turnMap && heading != null ? [0, Math.round($('map').clientHeight * .16)] : [0, 0] }));
  }
}
setInterval(() => { if (map && !bg && document.body.dataset.screen === 'play') map.pulse(); }, 600);
// ---------- reluarea rundei: traseele celor care au căutat ----------
// La final fiecare căutător își trimite traseul, criptat ca restul. Punctele sunt diferențe față de cel dinainte, ca să încapă.
const tracks = new Map(), rp = { t: null, iv: 0 };
let emap, sentT = 0;
function sendTrack() {
  if (!net || !S || ph() !== 'done' || trail.length < 2 || Date.now() - sentT < 2500) return; sentT = Date.now();
  let l = trail; while (l.length > 900) l = l.filter((x, i) => i % 2 === 0 || i === l.length - 1);
  let a = [0, 0, 0]; const c = []; for (const x of l) { const n = [Math.round(x.p[0] * 1e5), Math.round(x.p[1] * 1e5), Math.round((x.t - S.hideEnd) / 1000)]; c.push(n[0] - a[0], n[1] - a[1], n[2] - a[2]); a = n; }
  net.send({ k: 't', rd: S.round, c });
}
function resend() { if (!S) return; if (ph() === 'done') sendTrack(); else sendPic(); }
function onTrack(m) {
  if (!S || m.rd !== S.round || !Array.isArray(m.c) || m.c.length % 3 || m.c.length > 2800 || !m.c.every(Number.isFinite)) return;
  const l = []; let a = 0, b = 0, t = 0; for (let i = 0; i < m.c.length; i += 3) { a += m.c[i]; b += m.c[i + 1]; t += m.c[i + 2]; const p = [a / 1e5, b / 1e5]; if (!G.isPt(p)) return; l.push({ p, t }); }
  if (l.length > 1) { tracks.set(m.id, l); drawnEnd = ''; soon(); }
}
const allTracks = () => { const o = [...tracks]; if (trail.length > 1 && S.hideEnd) o.push([ME.id, trail.map(x => ({ p: x.p, t: (x.t - S.hideEnd) / 1000 }))]); return o; };
const endT = () => Math.max(1, (Math.min(S.ended || S.seekEnd, S.seekEnd) - S.hideEnd) / 1000);
function drawEnd() {
  if (!emap) emap = new FMap('endmap', { center: gps.pos }); emap.resize();
  const pp = allTracks().flatMap(([, l]) => l.map(x => x.p)); for (const h of hiders()) { const q = h.id === ME.id ? ME.lock || gps.pos : hidePos(h.id); if (q) pp.push(q); }
  if (tracks.size + (trail.length > 1) && pp.length > 2) emap.fit(pp, 46, 0, 16.5); else emap.fitZone(S.zone, 14); drawReplay();
}
function drawReplay() {
  if (!S || !emap) return; const T = rp.t == null ? endT() : rp.t, tr = allTracks(), ids = new Set(), feats = [], z = G.zoneAt(S, S.hideEnd + T * 1000);
  $('replay').hidden = !tr.length || emap.dead; $('rpAt').value = Math.round(T / endT() * 1000); $('rpT').textContent = G.fmtT(T * 1000); $('rpGo').textContent = rp.iv ? 'Oprește' : 'Vezi reluarea';
  emap.set('zone', z ? [FMap.feat(FMap.zoneGeo(z))] : []);
  const put = (i, p, h, n) => { ids.add(i); emap.mark(i, p, colorOf(i.slice(2)), h, n); };
  const nameOf = id => (S.roster[id] || peers.get(id) || { n: id === ME.id ? ME.name : '?' }).n;
  for (const [id, l] of tr) {
    let i = l.findIndex(x => x.t > T); if (i < 0) i = l.length; if (!i) { if (l[0].t < 30) put('s.' + id, l[0].p, 0, nameOf(id)); continue; }
    const a = l[i - 1], b = l[i], k = b ? (T - a.t) / Math.max(1, b.t - a.t) : 0, p = b ? [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k] : a.p, from = b ? a : l[i - 2] || a, line = l.slice(0, i).map(x => FMap.ll(x.p)); line.push(FMap.ll(p));
    feats.push(FMap.feat({ type: 'LineString', coordinates: line }, { c: colorOf(id) })); put('s.' + id, p, G.bearing(from.p, b ? b.p : a.p), nameOf(id));
  }
  emap.set('trail', feats);
  for (const h of hiders()) { const me = h.id === ME.id, q = me ? ME.lock || gps.pos : hidePos(h.id), f = (S.fnd || {})[h.id]; if (q) put('h.' + h.id, q, 0, h.n + (f && (f.at - S.hideEnd) / 1000 <= T ? ', găsit' : ', ascuns')); }
  emap.keep(ids);
}
function rpStop() { clearInterval(rp.iv); rp.iv = 0; }
$('rpGo').onclick = () => {
  if (rp.iv) { rpStop(); return drawReplay(); }
  if (rp.t == null || rp.t >= endT() - 1) rp.t = 0;
  const step = endT() / Math.min(40, Math.max(12, endT() / 45)) * .08; // o rundă întreagă trece în 12-40 de secunde
  rp.iv = setInterval(() => { if (!S || document.body.dataset.screen !== 'done') return rpStop(); rp.t = Math.min(endT(), rp.t + step); if (rp.t >= endT()) rpStop(); drawReplay(); }, 80); drawReplay();
};
$('rpAt').oninput = e => { rpStop(); rp.t = +e.target.value / 1000 * endT(); drawReplay(); };

// ---------- editorul de zonă ----------
let zm, zz, zmode = 'c';
const r2v = r => Math.log(r / 300) / Math.log(15000 / 300) * 100, v2r = v => { const r = 300 * Math.pow(50, v / 100); return r < 1000 ? Math.round(r / 50) * 50 : Math.round(r / 100) * 100; };
$('zoneBtn').onclick = () => {
  if (!isHost()) return toast('Doar gazda alege zona.');
  $('zone').hidden = false; $('find').hidden = DEMO;
  zz = S.zone ? JSON.parse(JSON.stringify(S.zone)) : gps.pos ? { c: gps.pos, r: 2000 } : null; zmode = zz && zz.p ? 'p' : 'c';
  if (!zm) zm = new FMap('zmap', { edit: true, center: gps.pos || [48, 15], zoom: gps.pos ? 13 : 4, click: p => { if (zmode === 'c') zz = { c: p, r: zz && zz.c ? zz.r : 2000 }; else { zz = zz && zz.p ? zz : { p: [] }; if (zz.p.length < 40) zz.p.push(p); } zdraw(); } });
  zm.resize(); if (zz) zfit(); zdraw();
};
const zfit = () => zz.c || zz.p.length ? zm.fitZone(zz, 26) : 0;
function zdraw() {
  seg('zmode', zmode); $('radl').hidden = zmode !== 'c' || !zz; $('polyb').hidden = zmode !== 'p';
  if (zz && zz.c) { $('rad').value = r2v(zz.r); $('rado').textContent = G.fmtD(zz.r); }
  const pts = zz ? zz.c ? [zz.c] : zz.p : [];
  zm.set('zone', zz && (zz.c || zz.p.length > 2) ? [FMap.feat(FMap.zoneGeo(zz))] : pts.length === 2 ? [FMap.feat({ type: 'LineString', coordinates: pts.map(FMap.ll) })] : []);
  zm.set('dots', pts.map(p => FMap.feat({ type: 'Point', coordinates: FMap.ll(p) })));
  if (gps.pos) zm.mark('me', gps.pos, colorOf(ME.id), 0, 'Tu');
  const ok = G.validZone(zz); $('zok').disabled = !ok;
  $('ztip').textContent = zmode === 'c' ? (zz ? 'Atinge harta ca să muți centrul.' : 'Atinge harta acolo unde vrei centrul zonei.') : ok ? `${zz.p.length} colțuri, ${G.zoneArea(zz).toFixed(1).replace('.', ',')} km²` : 'Atinge harta în colțurile zonei, pe rând. Trebuie minimum trei.';
}
$('zmode').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === zmode) return; zmode = b.dataset.v; const c = zz ? (zz.c || (zz.p.length ? G.zoneCenter(zz) : null)) : gps.pos; zz = zmode === 'c' ? (c ? { c, r: 2000 } : null) : { p: [] }; zdraw(); };
$('rad').oninput = e => { zz.r = v2r(+e.target.value); zdraw(); }; $('rad').onchange = zfitSafe; function zfitSafe() { if (zz) zfit(); }
$('undo').onclick = () => { if (zz && zz.p) zz.p.pop(); zdraw(); }; $('clr').onclick = () => { zz = { p: [] }; zdraw(); };
$('zcancel').onclick = () => $('zone').hidden = true;
$('zok').onclick = () => { $('zone').hidden = true; if (!isHost()) return toast('Doar gazda schimbă zona.'); if (!solo) store.set('zone', zz); setState({ zone: zz }); };
$('find').onsubmit = async e => {
  e.preventDefault(); const q = $('place').value.trim(); if (!q) return; $('ztip').textContent = 'Caut…';
  try { const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q))).json(); if (!r[0]) { $('ztip').textContent = 'Nu găsesc locul acesta.'; return; } const p = [+r[0].lat, +r[0].lon]; if (zmode === 'c') { zz = { c: p, r: zz && zz.r || 2000 }; zfit(); } else zm.go(p, { zoom: 13 }); zdraw(); $('place').blur(); } catch (x) { $('ztip').textContent = 'Căutarea nu merge acum. Mută harta cu degetul.'; }
};

// ---------- desenarea ecranelor ----------
function render() {
  const f = S ? ph() : net ? 'join' : 'home', scr = { home: 'home', join: 'lobby', lobby: 'lobby', hiding: 'play', seeking: 'play', done: 'done' }[f];
  if (document.body.dataset.screen !== scr) { document.body.dataset.screen = scr; scrollTo(0, 0); if (scr === 'play') { ensureMap(); setTimeout(fixMaps, 30); } }
  if (scr === 'home') return home();
  const n = net ? net.up : 0; $$('.net').forEach(e => { e.textContent = !solo && !n ? 'Se conectează…' : scr === 'play' ? '' : solo ? 'Antrenament' : 'Conectat'; e.classList.toggle('off', !n); });
  if (f !== lastPhase) { enter(f, lastPhase); lastPhase = f; }
  if (scr === 'lobby') lobby(f); else if (scr === 'play') play(f); else done();
}
// camera ținută minte: șase ore, cât n-ai ieșit tu din ea
const kept = () => { const r = store.get('room'); return r && r.code && validState(r.S) && Date.now() - r.at < 6 * 3600e3 ? r : null; };
function rejoin(r) {
  fresher(); Object.assign(ME, { role: r.role === 'h' ? 'h' : 's', found: r.found || (r.S.fnd || {})[ME.id] || null, joined: r.joined, lock: r.lock, asg: r.asg == null ? null : r.asg, cd: r.cd || {}, scan: r.scan || 0, bait: r.bait || 0 });
  const tr = store.get('trail'); if (tr && r.S.start && tr.k === r.S.start && Array.isArray(tr.t)) trail = tr.t.filter(x => x && G.isPt(x.p) && x.t);
  for (const k in r.vault || {}) { const q = r.vault[k]; if (q && G.isPt(q.p) && q.rd === r.S.round) vault[k] = { p: q.p, a: +q.a || 10, rd: q.rd, at: 0 }; }
  go(r.code, r.S); lastPhase = ph(); if (lastPhase === 'done') setTimeout(sendTrack, 4000);
  for (const p of r.peers || []) if (p.id !== ME.id && !peers.has(p.id)) peers.set(p.id, { ...p, at: r.at - 60000, e: [], a: null, g: null, dd: null, f: null, w: 1, v: 5 });
  render();
}
function home() {
  const r = kept(); $('resume').hidden = !r;
  if (r) { $('resume').textContent = 'Revino în camera ' + r.code; $('resume').onclick = () => { if (readName()) rejoin(r); }; }
}
function lobby(f) {
  // zona pornește ca un cerc de 2 km în jurul gazdei; se poate schimba
  if (S && isHost() && !S.zone && gps.pos && fresh() && gps.acc < 60) return setState({ zone: { c: gps.pos.map(x => +x.toFixed(6)), r: 2000 } });
  $('codeBig').textContent = code; $('invite').hidden = solo; seg('role', ME.role);
  const h = isHost(), li = (p, me) => {
    const gp = me ? (gps.pos && fresh() ? Math.round(gps.acc) : null) : p.a, off = !me && !alive(p), old = !me && p.id !== 'bot' && p.v < 11 && !off;
    return `<li>${plate(colorOf(p.id), p.n)}<small>${p.r === 'h' ? 'Se ascunde' : 'Caută'}${me ? ', tu' : ''}${S && S.host === p.id ? ', gazdă' : ''}${old ? ', versiune veche: să actualizeze' : ''}</small>${!me && h && !solo ? `<button class="rb" data-i="${esc(p.id)}">Opțiuni</button>` : ''}<span class="r ${off || gp == null || gp > 40 ? 'bad' : ''}">${off ? 'În așteptare' : gp == null ? 'Fără GPS' : 'GPS ±' + gp + ' m'}</span></li>`;
  };
  const ps = [...peers.values()].sort((a, b) => a.j - b.j); morph($('players'), li({ id: ME.id, n: ME.name, r: ME.role }, true) + ps.map(p => li(p)).join(''));
  board('board2'); $('wipe').hidden = !h;
  $('gpsHelp').hidden = !gpsErr; $('gpsHelp').textContent = gpsErr;
  $('count').textContent = 'Mașini: ' + (peers.size + 1); $('settings').classList.toggle('locked', !h);
  for (const k in RULES) $('v-' + k).textContent = S ? ruleText(k) : '';
  const z = S && S.zone; $('zoneTxt').textContent = z ? (z.c ? 'Cerc, ' + G.fmtD(z.r) : 'Desenată, ' + G.zoneArea(z).toFixed(1).replace('.', ',') + ' km²') : h ? 'Alege pe hartă' : 'Nealeasă';
  let w = '';
  if (f === 'join') w = !net.up ? (Date.now() - joinT > 12000 ? 'Nu mă pot conecta. Verifică internetul.' : 'Mă conectez…') : Date.now() - joinT > 9000 ? 'Nu răspunde nimeni în camera asta. Verifică codul sau roagă gazda să deschidă jocul.' : 'Caut camera…';
  else w = !net.up ? 'Fără conexiune. Încerc din nou singur.' : h ? blocker() || worry() : hostGone() ? 'Gazda lipsește. O poți înlocui.' : 'Gazda pornește jocul.';
  $('why').textContent = w; $('start').hidden = !h; $('start').classList.toggle('off', !!(h && S && blocker())); $('take1').hidden = !hostGone();
}
function enter(f, old) {
  if (f === 'hiding') { const t = ME.role === 'h' ? 'Ascunde-te! Ai ' + mins(S.hide) + '.' : 'Rămâneți pe loc până se ascund ceilalți.'; say(t); tone(660, .15); tone(880, .25, .5, .2); }
  if (f === 'seeking') grace = Date.now() + 10000;
  if (f === 'seeking' && old) { say(ME.role === 'h' ? 'Gata, nu te mai mișca. Vin după tine.' : 'Porniți! Căutarea a început.'); tone(880, .12); tone(880, .12, .5, .2); tone(1175, .4, .5, .4); buzz([200, 100, 400]); if (ME.role === 'h' && gps.pos && !ME.lock) { ME.lock = gps.pos; save(); } }
  if (f === 'done') { speechOff(); say('Joc terminat'); tone(784, .15); tone(988, .15, .5, .17); tone(1319, .45, .5, .34); drawnEnd = ''; if (moving && gps.pos) ME.lock = gps.pos; moving = false; rp.t = null; pulseSend(); for (const t of [300, 4000, 12000]) setTimeout(sendTrack, t); }
}
let lastSaid = null;
function play(f) {
  const P = $('play'); let a3 = null; const hid = !hunting() || f === 'hiding' && ME.role === 'h', left = (f === 'hiding' ? S.hideEnd : S.seekEnd) - now();
  $('clock').textContent = f === 'hiding' ? '' : G.fmtT(left);
  let k = '', w = '', sub = '', l = '', warn = '', a = null, a2 = null, hint = '', long = false, sec = null;
  const zoneOut = gps.pos && S.zone && !G.inZone(gps.pos, zoneNow()); if (f === 'seeking') shrinkNews();
  if (!gps.pos || !fresh()) warn = gpsErr || 'Am pierdut semnalul GPS. Îl caut.';
  if (f === 'hiding') {
    w = G.fmtT(left); k = hid ? 'Ascunde-te și parchează' : 'Rămâneți pe loc'; sub = hid ? (zoneOut ? 'Ești în afara zonei!' : 'Ești în zonă') : 'Ceilalți se ascund acum'; if (hid && zoneOut) warn = 'Întoarce-te în zonă înainte să înceapă căutarea.';
    if (isHost()) a2 = ['Începe căutarea acum', () => ask('Sunt toți ascunși?', 'Da, începem', 'Mai așteptăm', () => setState({ hideEnd: now(), seekEnd: now() + S.seek * 60000 }))];
  } else if (hid) {
    if (ME.found) { k = ''; w = 'Găsit'; sub = 'Te-a găsit ' + ME.found.by + '. Ceilalți încă joacă.'; }
    else {
      const h = hunter(); a = ['M-au găsit', () => pickFinder()];
      if (S.help) a2 = [cdLeft('help', S.help) ? 'Indiciu în ' + G.fmtT(cdLeft('help', S.help)) : 'Dă un indiciu', giveHint, cdLeft('help', S.help)];
      if (S.help && S.dec) a3 = placing ? ['Renunță', decoy] : [cdLeft('dec', S.help) ? 'Momeală în ' + G.fmtT(cdLeft('dec', S.help)) : 'Pune momeală', decoy, cdLeft('dec', S.help)];
      if (h) { l = G.level(h.d, G.zoneRadius(S.zone), hunter.l); if (hunter.l != null && l > hunter.l && l >= 2) { say('Atenție, se apropie. ' + G.LEVELS[l]); buzz(l > 3 ? [150, 80, 150, 80, 150] : [150, 80, 150]); } hunter.l = l; w = G.LEVELS[l]; k = 'Cel mai apropiat căutător'; sub = S.diff === 3 ? '' : 'e la ' + G.fmtD(h.d); const lk = lookout(); if (lk) sub = sub ? sub + ', ' + lk : lk[0].toUpperCase() + lk.slice(1); } else { w = 'Liniște'; k = 'Stai ascuns'; sub = 'Niciun căutător cu semnal'; }
      checkBait(); const zg = zoneGuard(); if (zg) warn = zg; else if (zoneOut) warn = 'Ești în afara zonei de joc.'; else if (ME.ev.some(e => e.k === 'm' && e.u > now())) warn = 'Te-ai mișcat. Căutătorii îți văd zona.';
    }
  } else {
    const id = current(), r = id && radar[id], p = id && peers.get(id);
    if (r) {
      const old = Date.now() - r.at; l = r.l; w = G.LEVELS[l];
      k = peers.size > 1 && hiders().length > 1 ? (target === id ? 'Urmărești: ' : 'Cel mai aproape: ') + p.n : 'Ești';
      const tr = S.diff === 3 ? '' : r.t > 0 ? 'Te apropii' : r.t < 0 ? 'Te depărtezi' : 'Distanță constantă';
      sub = S.diff === 1 ? G.fmtD(r.d) + (tr ? ', ' + tr.toLowerCase() : '') : tr;
      if (old > 8000) warn = (alive(p) ? 'Fără semnal de la ' + p.n : p.n + ' e în așteptare') + ` de ${G.fmtT(old)}. Radarul arată ultima distanță.`;
      if (r.h != null && old < 8000) { hint = 'Indiciu: vine dinspre ' + G.SECTORS[r.h]; sec = r.h; }
      const inR = r.d <= G.claimRange(gps.acc, r.a), pend = claim && claim.id === id && claim.until > Date.now();
      if (inR) a = pend ? ['Aștept confirmarea…', null] : ['L-am găsit!', () => claimFor({ id, n: p.n })];
      if (zoneOut) warn = 'Ai ieșit din zona de joc.';
      if (l !== lastSaid && old < 8000) { if (lastSaid !== null) { say(l > lastSaid ? (l === 5 ? 'Arde! Ești lângă el' : 'Mai cald. ' + G.LEVELS[l]) : 'Mai rece. ' + G.LEVELS[l]); buzz(l > lastSaid ? [120, 60, 120] : 80); } lastSaid = l; }
    } else { w = 'Caut…'; k = 'Radarul pornește'; sub = 'Aștept semnal de la cei ascunși'; long = true; }
  }
  if (f === 'seeking' && !hid) { const hs = hiders(), fd = foundIds(); a2 = [`Găsiți ${hs.filter(h => fd.has(h.id)).length}/${hs.length}`, () => { $('fdlg').showModal(); drawFound(); }]; if (S.scan) { const c = cdLeft('scan', S.scan); a3 = [c ? 'Căutare în ' + G.fmtT(c) : 'Arată zonele', scan, c]; } drawFound(); } else if ($('fdlg').open) $('fdlg').close();
  const pc = f === 'seeking' && !hid ? lastPic() : null; $('thumb').hidden = !pc; if (pc && $('thumbI').dataset.i !== pc.i) { $('thumbI').src = pc.d; $('thumbI').dataset.i = pc.i; }
  if (hint && hint !== play.h) { say(hint); } play.h = hint;
  P.dataset.l = l; $('kicker').textContent = k; if ($('word').textContent !== w) $('word').textContent = w; $('word').classList.toggle('long', long || w.length > (f === 'hiding' ? 5 : 8)); $('sub').textContent = sub; $('hintTxt').textContent = hint; $('warn').textContent = warn;
  $('scale').hidden = l === ''; [...$('scale').children].forEach((e, i) => e.classList.toggle('on', l !== '' && i <= l));
  setAct('act', a && [a[0], a[1], !a[1]]); setAct('act2', a2); setAct('act3', a3); roseHint(sec);
  const tip = placing ? 'Atinge în cerc locul unde apare mașina falsă.' : sim.on ? 'GPS simulat: atinge harta și mașina merge acolo.' : ''; $('simTip').hidden = !tip; if ($('simTip').textContent !== tip) $('simTip').textContent = tip;
  chips(f);
}
const hiders = () => Object.entries(S.roster || {}).filter(([, v]) => v.r === 'h').map(([id, v]) => ({ id, n: v.n }));
function chips(f) {
  const hs = hunting() && f === 'seeking' ? hiders().filter(h => h.id !== ME.id) : [], fd = foundIds(); let k = '';
  if (hs.length > 1) k = `<button data-i="" aria-pressed="${!target || fd.has(target)}">Cel mai aproape</button>` + hs.map(h => `<button data-i="${esc(h.id)}" aria-pressed="${target === h.id && !fd.has(h.id)}" ${fd.has(h.id) ? 'disabled' : ''}>${esc(h.n)}: ${fd.has(h.id) ? 'găsit' : radar[h.id] ? G.LEVELS[radar[h.id].l] : 'fără semnal'}</button>`).join('');
  const had = !!$('chips')._h; morph($('chips'), k); if (had !== !!k) fixMaps();
}
$('chips').onclick = e => { const b = e.target.closest('button'); if (b) { target = b.dataset.i || null; lastSaid = null; render(); } };
function pickFinder() { const h = hunter(); ask('Confirmi că te-au găsit?', 'Da', 'Nu', () => setFound(h ? h.p.n : 'căutători', 0, h ? h.p.id : '')); }

let drawnEnd = '';
function done() {
  const hs = hiders().map(h => { const p = peers.get(h.id), f = h.id === ME.id ? ME.found : (p && p.rd === S.round && p.f) || (S.fnd || {})[h.id]; return { ...h, f }; }), fd = hs.filter(h => h.f).sort((a, b) => a.f.at - b.f.at), un = hs.filter(h => !h.f);
  $('winner').textContent = un.length ? (un.length === 1 ? un[0].n + ' a scăpat' : 'Cei ascunși câștigă') : 'Căutătorii câștigă';
  $('winSub').textContent = un.length ? `Mașini găsite: ${fd.length} din ${hs.length}.` : fd.length ? 'Ultima mașină a fost găsită după ' + G.fmtT(fd[fd.length - 1].f.at - S.hideEnd) + '.' : '';
  const rh = [...fd, ...un].map(h => `<li>${plate(colorOf(h.id), h.n)}<small>${h.f ? 'găsit de ' + esc(h.f.by) : 'negăsit'}</small><span class="r">${h.f ? G.fmtT(h.f.at - S.hideEnd) : 'a scăpat'}</span></li>`).join(''); morph($('results'), rh);
  $('copyRes').onclick = () => shareText('Fierbinte', `Fierbinte: ${$('winner').textContent}. ` + hs.map(h => h.n + (h.f ? ' găsit în ' + G.fmtT(h.f.at - S.hideEnd) : ' a scăpat')).join(', ') + '. Joc creat de Vlad Medrea.');
  $('next').hidden = $('again').hidden = $('tolobby').hidden = !isHost(); if (isHost()) drawPicks(fd[0] && fd[0].id); else $('againTxt').textContent = hostGone() ? 'Gazda lipsește. O poți înlocui.' : 'Gazda alege cine caută și pornește runda următoare.'; $('take2').hidden = !hostGone();
  const k = S.round + [...peers.values()].map(p => p.id + p.g).join() + tracks.size + !!S.ended; if (k !== drawnEnd) { drawnEnd = k; if (!rp.iv) drawEnd(); }
  board('board'); finish();
}

// ---------- bipurile ----------
let blink = 0;
setInterval(() => {
  if (document.body.dataset.screen !== 'play' || !S) return;
  const t = performance.now(); if (t < nextBeep) return; const f = ph(); let h = null, low = false; nextBeep = t + 200;
  if (f === 'seeking' && ME.role === 'h' && !ME.found) { const x = hunter(); if (x && G.level(x.d, G.zoneRadius(S.zone)) >= 2) { h = G.heat(x.d, G.zoneRadius(S.zone)); low = true; } } // cel ascuns: bipul începe când căutătorul e destul de aproape
  if (f === 'seeking' && hunting()) { const id = current(); if (id && Date.now() - radar[id].at < 8000) h = S.diff === 3 ? radar[id].l / 5 : G.heat(radar[id].d, G.zoneRadius(S.zone)); }
  if (h !== null) { nextBeep = t + G.beepGap(h); if (sound && !(window.speechSynthesis && speechSynthesis.speaking && h < .85)) { const l = .07 + .05 * (1 - h); if (low) { tone(520 + 200 * h, l); tone(390 + 150 * h, l, .5, l + .02); } else tone(420 + 780 * h, l); } $('scale').classList.add('b'); clearTimeout(blink); blink = setTimeout(() => $('scale').classList.remove('b'), 90); }
}, 60);

// ---------- ritmul ----------
setInterval(() => {
  if (!net) return;
  const f = S ? ph() : 'join', gap = f === 'seeking' ? (hunting() ? 1200 : dirty ? 700 : 2000) : 2500;
  if (Date.now() - lastSend >= gap || !S) { if (!S) { if (Date.now() - lastSend < 1500) return; lastSend = Date.now(); } pulseSend(); }
}, 250);
setInterval(() => { if (!net) return; if (S && ME.role === 'h' && ph() === 'done' && !ME.lock && gps.pos) ME.lock = gps.pos; if (Date.now() - saveT > 5000) save(); standIn(); render(); drawMap(); }, 500);

// ---------- pornire ----------
$('name').value = ME.name; if (location.hash) $('code').value = G.cleanCode(decodeURIComponent(location.hash.slice(1)));
if (DEMO) { $('create').textContent = 'Joacă demonstrația'; $('solo').hidden = $('joinf').hidden = true; if (!ME.name) $('name').value = 'Mașina mea'; }
setBig(big);
// dacă telefonul a închis pagina cât erai plecat, intri singur înapoi în aceeași cameră, cu același rol
{ const r = kept(), h = G.cleanCode(decodeURIComponent(location.hash.slice(1))); if (r && !DEMO && ME.name && (!h || h === r.code)) rejoin(r); else render(); }
// ---------- versiunea nouă ----------
// Și aplicația, și pagina se uită pe site la versiune.json: la pornire, la revenirea în joc și când în cameră e cineva cu o versiune mai nouă.
let latest = null, verT = 0;
const stale = () => !!latest && (latest.v > CFG.v || latest.b > (CFG.b || 0));
function checkVer(gap = 300000) {
  if (DEMO || Date.now() - verT < gap) return; verT = Date.now();
  fetch((APP ? CFG.site : '') + 'versiune.json?t=' + verT, { cache: 'no-store' }).then(r => r.json()).then(v => {
    if (v.joc !== 'fierbinte') return; latest = { v: +v.v || 0, b: +v.b || 0, n: String(v.nume || '') };
    if (APP) { siteOk = true; $('sharegame').hidden = false; if (net && !solo) drawQR(); }
    drawVer();
  }).catch(() => { });
}
function drawVer() {
  const o = stale(); $$('.upd').forEach(e => { e.hidden = !o; e.querySelector('p').textContent = `Ai o versiune veche${CFG.nume ? ', ' + CFG.nume : ''}. ${latest && latest.n ? 'A apărut ' + latest.n + '.' : 'A apărut una nouă.'}`; });
  $$('.ver').forEach(e => e.textContent = CFG.nume || ''); $('instV').textContent = !APP ? (latest && latest.n || CFG.nume ? 'Cea mai nouă versiune e ' + (latest && latest.n || CFG.nume) + '.' : '') : o ? `Ai versiunea ${CFG.nume}. Cea nouă e ${latest.n}.` : latest ? `Ai ultima versiune, ${CFG.nume}.` : `Ai versiunea ${CFG.nume}.`;
  $('apk').href = (APP ? CFG.site : '') + (CFG.apk || '') + '?b=' + ((latest && latest.b) || CFG.b || 0);
}
// pe site ajunge o reîncărcare; în aplicație trebuie descărcat fișierul nou
$$('.updb').forEach(b => b.onclick = () => APP ? openPage('inst', b) : (save(), location.reload()));
const instLink = () => (site() || CFG.site || '') + '?instalare', sendInst = () => shareText('Fierbinte', 'Ai nevoie de ultima versiune a jocului Fierbinte. Aici o descarci și vezi pașii:', instLink());
$('instShare').onclick = sendInst;
$$('.addr').forEach(e => e.textContent = String(CFG.site || '').replace(/^https:\/\/|\/$/g, ''));
const osPick = v => { seg('osSeg', v); $$('.os').forEach(e => e.hidden = e.dataset.os !== v); $('apk').hidden = v === 'ios' || !CFG.apk; };
$('osSeg').onclick = e => { const b = e.target.closest('button'); if (b) osPick(b.dataset.v); };
{ // pornim direct pe telefonul celui care se uită
  const ua = navigator.userAgent, by = m => /SM-|Samsung/i.test(m) ? 'sam' : /Redmi|POCO|Xiaomi|\bMi\b|\b2\d{3}[\dA-Z]{5,}/i.test(m) ? 'xia' : '';
  osPick(/iPhone|iPad/.test(ua) ? 'ios' : by(ua) || (/Android/.test(ua) ? 'and' : 'sam'));
  if (/Android/.test(ua) && !by(ua) && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) navigator.userAgentData.getHighEntropyValues(['model']).then(x => by(x.model || '') && osPick(by(x.model))).catch(() => { });
}
drawVer(); checkVer(0);
$('sharegame').hidden = !!APP || DEMO; addEventListener('load', () => setTimeout(() => DEMO || loadJs('vendor/mqtt.min.js').catch(() => { }), 300)); $('sharegame').onclick = () => shareText('Fierbinte', 'Hai la ascunselea cu mașinile! Instalează jocul de aici:', site());
// instalare
let inst = null; const standalone = APP || matchMedia('(display-mode:standalone)').matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent), droid = /Android/.test(navigator.userAgent);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst = e; $('install').hidden = droid && !!CFG.apk; }); $('install').onclick = async () => { if (!inst) return; inst.prompt(); await inst.userChoice; inst = null; $('install').hidden = true; };
// paginile întregi („Cum se joacă”, „Instalare”): se deschid din orice ecran, jocul merge mai departe dedesubt
let pageFrom = null;
const pageOn = () => $$('.full').find(e => !e.hidden);
function openPage(id, from) { const e = $(id); if ($('odlg').open) $('odlg').close(); const o = pageOn(); if (o) o.hidden = true; pageFrom = from || null; e.hidden = false; e.scrollTop = 0; e.querySelector('.fullX').focus({ preventScroll: true }); document.documentElement.style.overflow = 'hidden'; if (id === 'inst') checkVer(30000); }
function closePage() { const e = pageOn(); if (!e) return; e.hidden = true; document.documentElement.style.overflow = ''; if (pageFrom && pageFrom.offsetParent) pageFrom.focus({ preventScroll: true }); }
$$('.pgb').forEach(b => b.onclick = () => openPage(b.dataset.pg, b)); $$('.fullX').forEach(b => b.onclick = closePage);
addEventListener('keydown', e => { if (e.key === 'Escape' && pageOn() && !$('dlg').open) closePage(); });
if (/[?&]instalare\b/.test(location.search)) { openPage('inst'); try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { } }
// butonul Înapoi din Android
window.fbBack = () => { if ($('dlg').open) { $('dlgN').click(); return 'stay'; } if (pageOn()) { closePage(); return 'stay'; } if (placing) { placing = false; render(); return 'stay'; } for (const d of ['pdlg', 'fdlg', 'tdlg', 'sheet', 'qdlg', 'odlg']) if ($(d).open) { $(d).close(); return 'stay'; } if (!$('zone').hidden) { $('zone').hidden = true; return 'stay'; } if (!net) return 'exit'; const b = $$('.leave').find(x => x.offsetParent); b && b.click(); return 'stay'; };
if ('serviceWorker' in navigator && !APP && !DEMO && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
