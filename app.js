// Interfața și mersul jocului.
{
const $ = i => document.getElementById(i), $$ = q => [...document.querySelectorAll(q)];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const CFG = window.FIERBINTE, DEMO = CFG.demo || /[?&]demo\b/.test(location.search);
const CARC = ['#d9372b', '#1f6fd0', '#1d8a55', '#e2a400', '#7a48b5', '#e06a1b', '#12a0ab', '#5c656d'];
const ic = i => `<svg class="ic" aria-hidden="true"><use href="#${i}"/></svg>`, plate = (c, n) => `<div class="plate" style="--c:${c}"><i></i><span>${esc(n)}</span></div>`;
document.body.classList.toggle('demo', DEMO);

// ---------- memorie locală ----------
const store = { get(k) { try { return JSON.parse(localStorage.getItem('fb2.' + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('fb2.' + k) : localStorage.setItem('fb2.' + k, JSON.stringify(v)); } catch (e) { } } };

// ---------- starea ----------
const ME = { id: store.get('id') || Math.random().toString(36).slice(2, 12), name: store.get('name') || '', role: 's', joined: 0, found: null, lock: null, moved: false, asg: null };
store.set('id', ME.id);
let S = null;            // starea camerei, aceeași pe toate telefoanele
let net = null, solo = false, code = '', offset = 0, offs = [];
const peers = new Map(); // id -> ultimul mesaj + când a sosit
const gps = new G.GpsFilter();
let gpsErr = '', gpsAt = 0, watch = null;
let trail = [], target = null, near = null, claim = null, declined = {}, lastPhase = '', joinT = 0;
const now = () => Date.now() + offset;
const alive = p => Date.now() - p.at < 15000;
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
function save() { if (S && !solo) store.set('room', { code, S, role: ME.role, found: ME.found, joined: ME.joined, lock: ME.lock, asg: ME.asg, at: Date.now() }); }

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
      applyRoles(!old);
      if (!old) toast('Ai intrat în cameră.');
      save(); render();
    }
    return;
  }
  if (m.k !== 'p') return;
  if (m.x) { const p = peers.get(m.id); peers.delete(m.id); if (p) toast(p.n + ' a ieșit.'); hostCheck(); render(); return; }
  const isNew = !peers.has(m.id);
  if (peers.size > 30 && isNew) return;
  const p = { id: m.id, n: String(m.n || 'Mașină').slice(0, 18), r: m.r === 'h' ? 'h' : 's', j: +m.j || 0, a: Number.isFinite(m.a) ? m.a : null, g: G.isPt(m.g) ? m.g : null, z: m.z, mv: !!m.mv, cl: m.cl, sv: m.sv, rd: m.rd, dd: null, f: null, at };
  const d = m.dd && m.dd[ME.id]; if (Array.isArray(d) && Number.isFinite(d[0]) && d[0] >= 0) p.dd = d;
  if (m.f && Number.isFinite(m.f.at)) p.f = { at: m.f.at, by: String(m.f.by || '').slice(0, 18) };
  const before = peers.get(m.id); peers.set(m.id, p);
  // toate telefoanele merg după ceasul gazdei
  if (S && m.id === S.host && Number.isFinite(m.t) && !solo) { offs.push(m.t - at); if (offs.length > 12) offs.shift(); offset = Math.max(...offs); }
  if (isNew && S && net) { pulseSend(); if (!solo) toast(p.n + ' a intrat.'); }
  // cine are starea veche o primește pe cea nouă
  if (S && !solo && (m.sv || 0) < S.rev && (isHost() || Math.random() < .3)) net.send({ k: 's', s: S, t: now() });
  if (p.f && !(before && before.f) && S && p.rd === S.round && ph() !== 'lobby') { toast(p.n + ' a fost găsit de ' + p.f.by + (S.inf ? '. Acum caută și el.' : '.')); say(p.n + ' a fost găsit' + (S.inf ? ' și caută și el' : '')); buzz([200, 80, 200]); }
  if (p.mv && before && !before.mv) toast(p.n + ' s-a mutat din ascunzătoare.');
  if (p.g && ME.role === 'h' && ph() === 'seeking') dirty = true;
  if (m.no === ME.id && claim && claim.id === p.id) { claim = null; toast(p.n + ' spune că nu l-ai găsit încă.'); }
  if (p.dd) onDist(p);
  if (p.cl === ME.id && ME.role === 'h' && !ME.found && ph() === 'seeking' && Date.now() > (declined[m.id] || 0)) {
    // lângă noi: se confirmă singur; departe: întrebăm
    if (p.g && gps.pos && G.dist(gps.pos, p.g) <= G.claimRange(gps.acc, p.a)) setFound(p.n); else if (!$('dlg').open) askFound(p);
  }
  render();
}
let dirty = false, lastSend = 0;

// Poziția celui ascuns NU pleacă de pe telefonul lui cât timp e căutat. El primește poziția căutătorilor,
// calculează distanța și trimite înapoi doar metrii.
function pulseSend(quit) {
  if (!net || !S && !quit) { if (net) net.send({ k: 'p', n: ME.name, r: ME.role, j: ME.joined, t: now(), sv: 0 }); return; }
  const f = ph(), m = { k: 'p', n: ME.name, r: ME.role, j: ME.joined, t: now(), sv: S.rev, rd: S.round, a: gps.acc && fresh() ? Math.round(gps.acc) : null };
  if (quit) m.x = 1;
  if (gps.pos && S.zone) m.z = G.inZone(gps.pos, S.zone);
  if (hunting() && f === 'seeking' && gps.pos && fresh()) m.g = gps.pos.map(x => +x.toFixed(6));
  if (claim && claim.until > Date.now()) m.cl = claim.id;
  if (denied && denied.until > Date.now()) m.no = denied.id;
  if (ME.role === 'h') {
    if (ME.found) m.f = ME.found;
    if (ME.moved) m.mv = 1;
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
function current() { // ținta activă: cea aleasă sau cea mai apropiată
  const f = foundIds();
  const c = Object.keys(radar).filter(i => !f.has(i) && peers.has(i) && peers.get(i).r === 'h');
  if (!c.length) return null;
  if (target && c.includes(target)) return target;
  c.sort((a, b) => radar[a].d - radar[b].d);
  if (near && c.includes(near) && radar[near].d < radar[c[0]].d * 1.15) return near;
  return near = c[0];
}
function hunter() { // pentru cel ascuns: cel mai apropiat căutător
  let b = null;
  for (const p of peers.values()) if (hunts(p) && p.g && alive(p) && gps.pos) { const d = G.dist(gps.pos, p.g); if (!b || d < b.d) b = { d, p }; }
  return b;
}

// ---------- GPS ----------
function startGps() {
  if (sim.on) return sim.start();
  if (watch != null) return;
  if (!navigator.geolocation) { gpsErr = 'Browserul nu are GPS.'; return; }
  const got = p => {
    const c = p.coords; gpsErr = '';
    // unele telefoane dau aceeași oră la citiri diferite, deci folosim ceasul nostru
    if (gps.push(c.latitude, c.longitude, c.accuracy, Date.now(), c.speed)) onFix(c.heading);
  }, bad = e => {
    gpsErr = e.code === 1 ? 'Locația e blocată. ' + (window.FBNative ? 'Dă-i voie din setările telefonului, la aplicația Fierbinte, apoi redeschide jocul.' : 'Dă-i voie din setările browserului pentru acest site, apoi reîncarcă pagina.') : e.code === 2 ? 'Nu prind semnal GPS. Ieși de sub acoperiș.' : 'GPS-ul răspunde greu. Mai aștept.';
    if (e.code === 1) { navigator.geolocation.clearWatch(watch); watch = null; }
    render();
  }, o = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
  watch = navigator.geolocation.watchPosition(got, bad, o);
  // unele telefoane tac cât stai pe loc: după 6 s fără citiri cerem noi poziția
  clearInterval(poll); poll = setInterval(() => { if (net && watch != null && Date.now() - gpsAt > 6000) navigator.geolocation.getCurrentPosition(got, () => { }, o); }, 6000);
}
let poll = 0, heading = null, prevPos = null;
function onFix(h) {
  gpsAt = Date.now();
  if (prevPos && G.dist(prevPos, gps.pos) > 6) { heading = Number.isFinite(h) && h !== null ? h : G.bearing(prevPos, gps.pos); prevPos = gps.pos; } else if (!prevPos) prevPos = gps.pos;
  const f = ph();
  if (ME.role === 'h' && f === 'seeking' && !ME.found) {
    if (!ME.lock) { ME.lock = gps.pos; save(); }
    else if (!ME.moved && G.dist(ME.lock, gps.pos) > 80 + gps.acc) { ME.moved = true; toast('Te-ai mutat. Căutătorii au fost anunțați.'); }
  }
  if (hunting() && f === 'seeking') {
    const l = trail[trail.length - 1], c = current();
    if (!l || G.dist(l.p, gps.pos) > 12) { trail.push({ p: gps.pos, l: c ? radar[c].l : null }); if (trail.length > 1500) trail.splice(0, 300); drawTrail(); }
  }
  drawMap();
}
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
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } };
function say(t) {
  if (!voice) return;
  if (window.FBNative) return FBNative.speak(t); // în aplicație vorbește telefonul, nu browserul
  if (!('speechSynthesis' in window)) return;
  try { const u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices().find(v => /^ro/i.test(v.lang)); u.lang = 'ro-RO'; if (v) u.voice = v; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { }
}
async function keepAwake() { if (document.visibilityState !== 'visible' || !S) return; try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch (e) { } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); ac && ac.resume(); net && net.kick(); pulseSend(); } });
addEventListener('online', () => net && net.kick());
addEventListener('pointerdown', () => ac && ac.state !== 'running' && ac.resume());

// ---------- intrare / ieșire ----------
function defaults() { return { rev: 1, by: ME.id, host: ME.id, zone: store.get('zone'), hide: 5, seek: 30, diff: 2, hint: 0, round: 1, start: 0, inf: 1, ...(store.get('opts') || {}) }; }
function go(c, state, asSolo) {
  wakeAudio(); code = c; solo = !!asSolo; S = state; peers.clear(); offs = []; offset = 0; joinT = Date.now(); lastPhase = '';
  if (!ME.joined) ME.joined = Date.now();
  net = solo ? new BotNet(ME.id, onMsg, onStatus, () => ({ state: S, phase: ph(), pos: gps.pos, role: ME.role })) : new Net(ME.id, onMsg, onStatus);
  net.open(c).catch(() => { $('homeErr').textContent = 'Browserul nu poate cripta mesajele. Deschide pagina prin https.'; leave(true); });
  if (!solo) try { history.replaceState(null, '', '#' + c); } catch (e) { }
  startGps(); keepAwake(); render(); if (!solo) drawQR();
}
function readName() { ME.name = $('name').value.trim().slice(0, 18); if (!ME.name) { $('homeErr').textContent = 'Scrie întâi un nume.'; $('name').focus(); return false; } $('homeErr').textContent = ''; store.set('name', ME.name); return true; }
function fresher() { ME.found = null; ME.lock = null; ME.moved = false; ME.joined = 0; ME.role = 's'; ME.asg = null; trail = []; for (const k in radar) delete radar[k]; }
$('create').onclick = () => { if (!readName()) return; fresher(); if (DEMO) return startSolo(); go(G.newCode(), defaults()); save(); };
$('joinf').onsubmit = e => { e.preventDefault(); const c = G.cleanCode($('code').value); if (!readName()) return; if (DEMO) { $('homeErr').textContent = 'Aici e demonstrația, cu GPS simulat. Camerele merg pe site-ul urcat.'; return; } if (c.length !== 6) { $('homeErr').textContent = 'Codul are 6 caractere.'; return; } fresher(); go(c, null); };
function startSolo() { const d = defaults(); d.hide = 1; if (DEMO) { sim.start(); d.zone = { c: sim.p, r: 1500 }; d.diff = 1; } go('SOLO', d, true); }
$('solo').onclick = () => { ME.name = $('name').value.trim().slice(0, 18) || 'Tu'; fresher(); startSolo(); };
function leave(silent) {
  if (net) { if (!silent && S) pulseSend(true); net.close(); net = null; }
  S = null; store.set('room', null); peers.clear(); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
  if (lock) { lock.release().catch(() => { }); lock = null; }
  trail = []; target = claim = near = null; speechOff(); render();
}
const speechOff = () => { try { if (window.FBNative) FBNative.hush(); speechSynthesis.cancel(); } catch (e) { } };
$$('.leave').forEach(b => b.onclick = () => ask(solo ? 'Oprești antrenamentul?' : 'Ieși din joc? Ceilalți pot continua fără tine.', 'Ies', 'Rămân', () => leave()));

function onStatus(n, was) { if (n && !was) { pulseSend(); if (S && !solo) net.send({ k: 's', s: S, t: now() }); } render(); }
function hostCheck() { // dacă gazda dispare, preia cea mai veche mașină rămasă
  if (!S || solo || isHost()) return;
  const h = peers.get(S.host); if (h && Date.now() - h.at < 30000) return;
  if (!h && Date.now() - joinT < 30000 && !peers.size) return;
  if (!h && Date.now() - joinT < 12000) return;
  const c = [{ id: ME.id, j: ME.joined }, ...[...peers.values()].filter(alive)].sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1));
  if (c[0].id === ME.id && net.up) { setState({ host: ME.id }); toast('Gazda a plecat. Acum ești tu gazda.'); }
}
// Gazda poate da roluri: S.asg = {n: numărul schimbării, r: {id: 's' | 'h'}}. Fiecare telefon aplică o schimbare o singură dată.
function applyRoles(first) {
  const a = S.asg; if (!a || a.n === ME.asg) return;
  const skip = first && ME.asg == null; ME.asg = a.n; if (skip) return;
  const v = a.r[ME.id]; if (v && v !== ME.role) { ME.role = v; toast(v === 's' ? 'Acum cauți tu.' : 'Acum te ascunzi.'); }
  for (const [id, p] of peers) if (a.r[id]) p.r = a.r[id];
}
function giveRoles(r) { const a = { n: ((S.asg && S.asg.n) || 0) + 1, r }; ME.asg = a.n; if (r[ME.id]) ME.role = r[ME.id]; for (const [id, p] of peers) if (r[id]) p.r = r[id]; return a; }
function newRound() {
  hunter.l = null; lastSaid = null;
  picks = null; ME.found = null; ME.lock = null; ME.moved = false; trail = []; target = near = claim = null; declined = {}; lastPhase = '';
  for (const k in radar) delete radar[k]; for (const p of peers.values()) p.f = p.dd = p.g = null;
  if (trailLayer) trailLayer.clearLayers();
}

// ---------- lobby ----------
function opt(k, v) { if (!isHost()) return toast('Doar gazda schimbă setările.'); setState({ [k]: v }); if (!solo) store.set('opts', { hide: S.hide, seek: S.seek, diff: S.diff, hint: S.hint, inf: S.inf }); }
const mins = n => n === 1 ? '1 minut' : n + (n % 100 === 0 || n % 100 > 19 ? ' de minute' : ' minute');
// regulile: titlu, variante, explicație
const RULES = {
  hide: ['Cât timp au la ascuns?', [1, 3, 5, 10, 15].map(n => [n, mins(n)])],
  seek: ['Cât timp are căutarea?', [15, 30, 45, 60].map(n => [n, mins(n)])],
  inf: ['Ce face cel găsit?', [[1, 'Caută și el'], [0, 'Iese din rundă']]],
  diff: ['Cât arată radarul?', [[1, 'Ușor'], [2, 'Normal'], [3, 'Greu']], 'Ușor arată și metrii. Normal arată treapta și dacă te apropii. Greu arată doar treapta.'],
  hint: ['Cât de des vine un indiciu?', [[0, 'Niciodată'], [5, 'La 5 minute'], [10, 'La 10 minute']], 'Indiciul spune din ce parte vine căldura: nord, sud-est și așa mai departe.']
};
const ruleText = k => { const v = S[k] == null ? 0 : S[k], o = RULES[k][1].find(x => x[0] === v); return o ? o[1] : mins(v); };
for (const k in RULES) $(k).onclick = () => {
  if (!isHost()) return toast('Doar gazda schimbă regulile.');
  const [t, o, n] = RULES[k], own = LIM[k] && !o.some(x => x[0] === S[k]);
  $('shT').textContent = t; $('shN').textContent = n || '';
  $('shL').innerHTML = [...o, ...(LIM[k] ? [['x', own ? 'Alt timp: ' + mins(S[k]) : 'Alt timp']] : [])].map(([v, l]) => `<button class="srow" role="radio" data-v="${v}" aria-checked="${v === 'x' ? !!own : S[k] === v}"><span>${l}</span>${ic('i-ok')}</button>`).join('');
  $('shL').onclick = e => { const b = e.target.closest('button'); if (!b || !S) return; $('sheet').close(); b.dataset.v === 'x' ? askTime(k) : opt(k, +b.dataset.v); };
  $('sheet').showModal();
};
for (const [b, d] of [['shX', 'sheet'], ['qX', 'qdlg'], ['oX', 'odlg']]) $(b).onclick = () => $(d).close();
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d && d.id !== 'dlg') d.close(); }));
$('role').onclick = e => { const b = e.target.closest('button'); if (b) { ME.role = b.dataset.v; save(); pulseSend(); render(); } };
const LIM = { hide: [1, 120, 'Timp de ascundere, în minute'], seek: [1, 240, 'Timp de căutare, în minute'] };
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

function blocker() {
  if (!S.zone) return 'Alege întâi zona de joc.';
  const all = [{ r: ME.role }, ...[...peers.values()].filter(alive)];
  if (all.length < 2) return 'Mai trebuie cel puțin o mașină.';
  if (!all.some(p => p.r === 'h')) return 'Nu se ascunde nimeni. Alegeți rolurile.';
  if (!all.some(p => p.r === 's')) return 'Nu caută nimeni. Alegeți rolurile.';
  if (!gps.pos || !fresh()) return gpsErr || 'Aștept semnalul GPS…';
  const bad = [...peers.values()].find(p => alive(p) && p.a == null); if (bad) return bad.n + ' nu are încă GPS.';
  return '';
}
$('start').onclick = () => {
  if (!isHost()) return; const w = blocker(); if (w) return toast(w);
  newRound(); launch({});
};
function launch(extra) {
  const roster = { [ME.id]: { n: ME.name, r: ME.role } }; for (const p of peers.values()) if (alive(p)) roster[p.id] = { n: p.n, r: p.r };
  const t = now(); setState({ start: t, hideEnd: t + S.hide * 60000, seekEnd: t + (S.hide + S.seek) * 60000, ended: 0, fnd: {}, roster, ...extra }); pulseSend();
}
// Runda următoare, în aceeași cameră: gazda bifează cine caută. Propunerea: caută cel găsit primul.
let picks = null, pickKey = '';
const present = () => [{ id: ME.id, n: ME.name, r: ME.role }, ...[...peers.values()].filter(alive).sort((a, b) => a.j - b.j)];
function pickBlock() { const all = present(), s = all.filter(p => picks && picks.has(p.id)).length; return all.length < 2 ? 'Mai trebuie cel puțin o mașină.' : !s ? 'Alege cine caută.' : s === all.length ? 'Cineva trebuie să se și ascundă.' : ''; }
function drawPicks(first) {
  const all = present(); if (!picks) picks = new Set(first && all.some(p => p.id === first) ? [first] : all.filter(p => p.r === 's').map(p => p.id));
  const h = all.map(p => `<button class="srow" data-i="${esc(p.id)}" aria-pressed="${picks.has(p.id)}">${plate(colorOf(p.id), p.n)}<b>${picks.has(p.id) ? 'caută' : 'se ascunde'}</b>${ic('i-ok')}</button>`).join('');
  if (h !== pickKey) { pickKey = h; $('picks').innerHTML = h; }
  const w = pickBlock(); $('againTxt').textContent = w; $('again').disabled = $('tolobby').disabled = !!w;
}
$('picks').onclick = e => { const b = e.target.closest('button'); if (!b || !isHost()) return; const i = b.dataset.i; if (solo) picks = new Set(picks.has(i) ? present().filter(p => p.id !== i).map(p => p.id) : [i]); else picks.has(i) ? picks.delete(i) : picks.add(i); drawPicks(); };
function rematch(now1) {
  if (!isHost() || pickBlock()) return;
  const r = {}; for (const p of present()) r[p.id] = picks.has(p.id) ? 's' : 'h';
  newRound(); const asg = giveRoles(r), round = S.round + 1;
  if (now1) launch({ round, asg }); else { setState({ round, asg, start: 0, ended: 0, fnd: {}, roster: null }); pulseSend(); }
}
$('again').onclick = () => rematch(true); $('tolobby').onclick = () => rematch(false);
// în cameră, gazda poate schimba și rolul celorlalți
$('players').onclick = e => { const b = e.target.closest('.rb'), p = b && peers.get(b.dataset.i); if (!p || !isHost()) return; setState({ asg: giveRoles({ [p.id]: p.r === 'h' ? 's' : 'h' }) }); };

// ---------- acțiuni în joc ----------
let onAct = null, onAct2 = null; $('act').onclick = () => onAct && onAct(); $('act2').onclick = () => onAct2 && onAct2();
function askFound(p) {
  buzz([300, 100, 300]); tone(880, .15); tone(660, .2, .5, .2);
  ask(`${p.n} spune că te-a găsit. Așa e?`, 'Da, m-a găsit', 'Nu încă', () => setFound(p.n), () => { declined[p.id] = Date.now() + 25000; denied = { id: p.id, until: Date.now() + 8000 }; pulseSend(); });
}
function setFound(by) {
  ME.found = { at: now(), by }; if ($('dlg').open) $('dlg').close(); save(); pulseSend(); buzz([300, 100, 300, 100, 300]);
  if (ph() === 'seeking') { // ceilalți încă se ascund
    if (S.inf) { trail = []; trailLayer && trailLayer.clearLayers(); lastSaid = null; toast('Te-a găsit ' + by + '. Acum cauți și tu!'); say('Ai fost găsit. Acum cauți și tu.'); tone(660, .15); tone(990, .3, .5, .2); }
    else { toast('Te-a găsit ' + by + '.'); say('Ai fost găsit'); }
  }
  render();
}
// secțiunea „Găsiți” a căutătorului
const claimFor = h => ask('Ai găsit ' + h.n + '?', 'Da, l-am găsit', 'Nu', () => { claim = { id: h.id, until: Date.now() + 45000 }; pulseSend(); render(); });
let foundKey = '', denied = null;
function drawFound() {
  if (!$('fdlg').open) return; const fd = foundIds(), hs = hiders();
  const h = hs.map(h => { const p = peers.get(h.id), ok = fd.has(h.id), f = h.id === ME.id ? ME.found : p && live(p) ? p.f : (S.fnd || {})[h.id], w = claim && claim.id === h.id && claim.until > Date.now(); return `<li>${plate(colorOf(h.id), h.n)}<small>${ok ? 'găsit de ' + esc(f ? f.by : '?') + (S.inf ? ', caută și el' : '') : w ? 'aștept confirmarea' : 'încă ascuns'}</small><span class="r">${ok ? (f ? G.fmtT(f.at - S.hideEnd) : '') : `<button class="btn" data-i="${esc(h.id)}" ${w ? 'disabled' : ''}>L-am găsit</button>`}</span></li>`; }).join('');
  if (h !== foundKey) $('flist').innerHTML = foundKey = h; $('fT').textContent = `Găsiți: ${hs.filter(h => fd.has(h.id)).length} din ${hs.length}`;
}
$('flist').onclick = e => { const b = e.target.closest('button'), h = b && hiders().find(x => x.id === b.dataset.i); if (h) { $('fdlg').close(); claimFor(h); } };
$('fclose').onclick = () => $('fdlg').close();
function ask(t, y, n, ok, no) { const d = $('dlg'); if (d.open) d.close(); $('dlgT').textContent = t; $('dlgY').textContent = y; $('dlgN').textContent = n; $('dlgY').onclick = () => { d.close(); ok(); }; $('dlgN').onclick = () => { d.close(); no && no(); }; d.oncancel = () => no && no(); d.showModal(); }
let tt; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3200); }
const tog = (i, get, set) => { const p = () => $(i).setAttribute('aria-checked', !!get()); p(); $(i).onclick = () => { set(!get()); p(); wakeAudio(); }; };
tog('snd', () => sound, v => { sound = v; store.set('snd', v); }); tog('voc', () => voice, v => { voice = v; store.set('voc', v); if (v) say('Vocea e pornită'); else speechOff(); });
let big = store.get('big') !== false; const setBig = v => { big = v; store.set('big', v); $('play').classList.toggle('big', v); setTimeout(() => { map && map.invalidateSize(); drawMap(); }, 30); }; tog('size', () => !big, v => setBig(!v));
// noaptea ecranul se întunecă singur (după telefon sau după oră); alegerea făcută de mână rămâne
const hr = new Date().getHours(), saved = store.get('night'); let dim = saved == null ? matchMedia('(prefers-color-scheme:dark)').matches || hr >= 18 || hr < 7 : saved; const skins = [];
const setDim = v => { dim = v; document.documentElement.dataset.theme = v ? 'night' : 'day'; document.querySelector('meta[name=theme-color]').content = v ? '#22272a' : '#ffffff'; if (window.FBNative && FBNative.night) FBNative.night(v); skins.forEach(f => f()); }; setDim(dim); tog('dim', () => dim, v => { store.set('night', v); setDim(v); });
$('opts').onclick = () => $('odlg').showModal();

// ---------- hărți ----------
const CITY = [[48.7834692, 11.3936135], [48.7495251, 11.4579865]]; // decupajul din demo
// harta cu străzi (1 MB) se încarcă abia când e nevoie de ea, ca pagina să pornească repede
let gl = null; const loadGL = () => gl || (gl = (async () => { if (!document.createElement('canvas').getContext('webgl2')) return false; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/maplibre-gl.css'; document.head.append(l); await loadJs('vendor/maplibre-gl.js'); await loadJs('vendor/leaflet-maplibre-gl.js'); return true; })().catch(() => false));
function raster(m) { m.getContainer().classList.add('raster'); return L.tileLayer(CFG.tiles, { maxZoom: 19, attribution: CFG.attribution }).addTo(m); }
function mkMap(el, o) {
  const m = L.map(el, { zoomControl: false, maxZoom: 18, center: gps.pos || [48, 15], zoom: 12, ...o }); m.attributionControl.setPrefix('');
  if (DEMO) { m.getContainer().classList.add('raster'); L.imageOverlay('city.jpg', CITY, { pane: 'tilePane', attribution: CFG.attribution }).addTo(m); return m; }
  // harta vectorială; dacă nu răspunde, trecem singuri pe imaginile clasice OpenStreetMap
  loadGL().then(yes => {
    if (!yes) return raster(m);
    const v = L.maplibreGL({ style: mapStyle(CFG.vector, dim), interactive: false }).addTo(m); let ok = false, off = false;
    const back = () => { if (ok || off) return; off = true; gl = Promise.resolve(false); v.getContainer().style.display = 'none'; raster(m); };
    const g = v.getMaplibreMap(); g.on('sourcedata', e => { if (e.sourceId === 'm' && e.tile) ok = true; }); g.on('error', e => { if (e.sourceId === 'm' || /planet|fetch|network/i.test(String(e.error && (e.error.url || '') + e.error.message))) back(); });
    skins.push(() => { if (!off) g.setStyle(mapStyle(CFG.vector, dim)); });
    setTimeout(() => navigator.onLine && back(), 9000);
  });
  return m;
}
const zoneLayer = (z, o) => { o = { className: 'zn', weight: 3, fillOpacity: .05, interactive: false, ...o }; return z.c ? L.circle(z.c, { radius: z.r, ...o }) : L.polygon(z.p, o); };
const carIcon = (c, h, n) => L.divIcon({ className: 'car', iconSize: [24, 46], html: `<svg width="24" height="46" viewBox="-13 -24 26 48" style="transform:rotate(${Math.round(h || 0)}deg)"><path d="M-9-17Q-9-22-4-22.5Q0-23 4-22.5Q9-22 9-17V17Q9 22 4 22.5H-4Q-9 22-9 17Z" fill="${c}" stroke="#fff" stroke-width="2"/><path d="M-6.5-9Q0-13 6.5-9L5.5-3.5H-5.5Z M-5.5 10H5.5L6.5 15Q0 17-6.5 15Z" fill="#16191c"/><path d="M-9-7l-3 1.5v2.5h3z M9-7l3 1.5v2.5h-3z" fill="${c}"/><path d="M-7.5-20h4v2.5h-4z M3.5-20h4v2.5h-4z" fill="#fff"/></svg>${n ? plate(c, n) : ''}` });
let map, zl, meM, accC, trailLayer, follow = true, others = {}, zoneKey = '';
function ensureMap() {
  if (map) return; map = mkMap('map'); trailLayer = L.layerGroup().addTo(map); map.setView(gps.pos || [48, 15], 15);
  map.on('dragstart', () => { follow = false; $('center').hidden = false; });
  map.on('click', e => { if (sim.on) sim.to = [e.latlng.lat, e.latlng.lng]; });
  $('center').onclick = () => { follow = true; $('center').hidden = true; drawMap(); }; $('center').hidden = true; $('zoneFit').onclick = () => { if (!S || !S.zone) return; follow = false; $('center').hidden = false; map.fitBounds(zl.getBounds()); }; $('simTip').hidden = !sim.on;
}
function drawTrail() { // urma pe hartă, colorată după temperatură
  if (!trailLayer || trail.length < 2) return; const a = trail[trail.length - 2], b = trail[trail.length - 1];
  L.polyline([a.p, b.p], { color: b.l == null || S.diff === 3 ? '#5c656d' : ['#1f4e8c', '#2b7a9b', '#f2c230', '#ee8a1d', '#d4401c', '#a31024'][b.l], weight: 6, opacity: 1, interactive: false }).addTo(trailLayer);
}
const colorOf = id => { const ids = [ME.id, ...peers.keys()].sort(); return CARC[ids.indexOf(id) % CARC.length]; };
function drawMap() {
  if (!map || document.body.dataset.screen !== 'play') return;
  const k = JSON.stringify(S.zone); if (k !== zoneKey && S.zone) { zoneKey = k; zl && zl.remove(); zl = zoneLayer(S.zone).addTo(map); }
  if (gps.pos) {
    if (!meM) { meM = L.marker(gps.pos, { icon: carIcon(colorOf(ME.id), 0, ''), interactive: false, zIndexOffset: 500 }).addTo(map); accC = L.circle(gps.pos, { radius: 10, stroke: false, fillColor: '#1f6fd0', fillOpacity: .18, interactive: false }).addTo(map); }
    meM.setLatLng(gps.pos).setIcon(carIcon(colorOf(ME.id), heading, '')); accC.setLatLng(gps.pos).setRadius(gps.acc);
    if (follow) map.panTo(gps.pos, { animate: false });
  }
  const show = {}; // căutătorii se văd între ei; cel ascuns nu îi vede pe hartă
  if (hunting()) for (const p of peers.values()) if (hunts(p) && p.g && alive(p)) show[p.id] = p;
  for (const i in others) if (!show[i]) { others[i].remove(); delete others[i]; }
  for (const i in show) (others[i] || (others[i] = L.marker(show[i].g, { icon: carIcon(colorOf(i), 0, show[i].n), interactive: false }).addTo(map))).setLatLng(show[i].g).setIcon(carIcon(colorOf(i), 0, show[i].n));
}
let emap, elay;
function drawEnd() {
  if (!emap) { emap = mkMap('endmap'); elay = L.layerGroup().addTo(emap); }
  emap.invalidateSize(); elay.clearLayers(); emap.fitBounds(S.zone.c ? L.latLng(S.zone.c).toBounds(S.zone.r * 2.1) : L.polygon(S.zone.p).getBounds()); zoneLayer(S.zone).addTo(elay); 
  if (trail.length > 1) L.polyline(trail.map(t => t.p), { color: '#59626a', weight: 4 }).addTo(elay);
  for (const p of peers.values()) if (p.r === 'h' && p.g) L.marker(p.g, { icon: carIcon(colorOf(p.id), 0, p.n) }).addTo(elay);
  if (ME.role === 'h' && gps.pos) L.marker(ME.lock || gps.pos, { icon: carIcon(colorOf(ME.id), 0, ME.name) }).addTo(elay);
}

// ---------- editorul de zonă ----------
let zm, zd, zz, zmode = 'c';
const r2v = r => Math.log(r / 300) / Math.log(15000 / 300) * 100, v2r = v => { const r = 300 * Math.pow(50, v / 100); return r < 1000 ? Math.round(r / 50) * 50 : Math.round(r / 100) * 100; };
$('zoneBtn').onclick = () => {
  if (!isHost()) return toast('Doar gazda alege zona.');
  $('zone').hidden = false; $('find').hidden = DEMO;
  zz = S.zone ? JSON.parse(JSON.stringify(S.zone)) : gps.pos ? { c: gps.pos, r: 2000 } : null; zmode = zz && zz.p ? 'p' : 'c';
  if (!zm) { zm = mkMap('zmap'); zm.on('click', e => { const p = [e.latlng.lat, e.latlng.lng]; if (zmode === 'c') zz = { c: p, r: zz && zz.c ? zz.r : 2000 }; else { zz = zz && zz.p ? zz : { p: [] }; if (zz.p.length < 40) zz.p.push(p); } zdraw(); }); }
  zm.invalidateSize(); if (zz) zfit(); else zm.setView([48, 15], 4); zdraw();
};
const zfit = () => zm.fitBounds(zz.c ? L.latLng(zz.c).toBounds(zz.r * 2.2) : L.polygon(zz.p).getBounds().pad(.1));
function zdraw() {
  zd && zd.remove(); zd = L.layerGroup().addTo(zm); seg('zmode', zmode); $('radl').hidden = zmode !== 'c' || !zz; $('polyb').hidden = zmode !== 'p';
  if (zz && zz.c) { zoneLayer(zz, { fillOpacity: .15 }).addTo(zd); L.circleMarker(zz.c, { radius: 6, className: 'dot', weight: 3, fillOpacity: 1, interactive: false }).addTo(zd); $('rad').value = r2v(zz.r); $('rado').textContent = G.fmtD(zz.r); }
  if (zz && zz.p) { if (zz.p.length > 1) zoneLayer(zz, { fillOpacity: .15 }).addTo(zd); zz.p.forEach(p => L.circleMarker(p, { radius: 7, className: 'dot', weight: 3, fillOpacity: 1, interactive: false }).addTo(zd)); }
  if (gps.pos) L.marker(gps.pos, { icon: carIcon(colorOf(ME.id), 0, 'Tu'), interactive: false }).addTo(zd);
  const ok = G.validZone(zz); $('zok').disabled = !ok;
  $('ztip').textContent = zmode === 'c' ? (zz ? 'Atinge harta ca să muți centrul.' : 'Atinge harta acolo unde vrei centrul zonei.') : ok ? `${zz.p.length} colțuri, ${G.zoneArea(zz).toFixed(1).replace('.', ',')} km²` : 'Atinge harta în colțurile zonei, pe rând. Trebuie minimum trei.';
}
$('zmode').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === zmode) return; zmode = b.dataset.v; const c = zz ? (zz.c || (zz.p.length ? G.zoneCenter(zz) : null)) : gps.pos; zz = zmode === 'c' ? (c ? { c, r: 2000 } : null) : { p: [] }; zdraw(); };
$('rad').oninput = e => { zz.r = v2r(+e.target.value); zdraw(); }; $('rad').onchange = zfitSafe; function zfitSafe() { if (zz) zfit(); }
$('undo').onclick = () => { if (zz && zz.p) zz.p.pop(); zdraw(); }; $('clr').onclick = () => { zz = { p: [] }; zdraw(); };
$('zcancel').onclick = () => $('zone').hidden = true;
$('zok').onclick = () => { $('zone').hidden = true; if (!solo) store.set('zone', zz); setState({ zone: zz }); };
$('find').onsubmit = async e => {
  e.preventDefault(); const q = $('place').value.trim(); if (!q) return; $('ztip').textContent = 'Caut…';
  try { const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q))).json(); if (!r[0]) { $('ztip').textContent = 'Nu găsesc locul acesta.'; return; } const p = [+r[0].lat, +r[0].lon]; if (zmode === 'c') { zz = { c: p, r: zz && zz.r || 2000 }; zfit(); } else zm.setView(p, 13); zdraw(); $('place').blur(); } catch (x) { $('ztip').textContent = 'Căutarea nu merge acum. Mută harta cu degetul.'; }
};

// ---------- desenarea ecranelor ----------
function render() {
  const f = S ? ph() : net ? 'join' : 'home', scr = { home: 'home', join: 'lobby', lobby: 'lobby', hiding: 'play', seeking: 'play', done: 'done' }[f];
  if (document.body.dataset.screen !== scr) { document.body.dataset.screen = scr; scrollTo(0, 0); if (scr === 'play') { ensureMap(); setTimeout(() => { map.invalidateSize(); drawMap(); }, 30); } }
  if (scr === 'home') return home();
  const n = net ? net.up : 0; $$('.net').forEach(e => { e.textContent = !solo && !n ? 'Se conectează…' : scr === 'play' ? '' : solo ? 'Antrenament' : 'Conectat'; e.classList.toggle('off', !n); });
  if (f !== lastPhase) { enter(f, lastPhase); lastPhase = f; }
  if (scr === 'lobby') lobby(f); else if (scr === 'play') play(f); else done();
}
function home() {
  const r = store.get('room'), ok = r && r.S && Date.now() - r.at < 4 * 3600e3; $('resume').hidden = !ok;
  if (ok) { $('resume').textContent = 'Revino în camera ' + r.code; $('resume').onclick = () => { if (!readName()) return; fresher(); ME.role = r.role; ME.found = r.found; ME.joined = r.joined; ME.lock = r.lock; ME.asg = r.asg == null ? null : r.asg; go(r.code, validState(r.S) ? r.S : null); }; }
}
let plKey = '';
function lobby(f) {
  // zona pornește ca un cerc de 2 km în jurul gazdei; se poate schimba
  if (S && isHost() && !S.zone && gps.pos && fresh() && gps.acc < 60) return setState({ zone: { c: gps.pos.map(x => +x.toFixed(6)), r: 2000 } });
  $('codeBig').textContent = code; $('invite').hidden = solo; seg('role', ME.role);
  const h = isHost(), li = (p, me) => { const gp = me ? (gps.pos && fresh() ? Math.round(gps.acc) : null) : p.a, off = !me && !alive(p); return `<li>${plate(colorOf(p.id), p.n)}<small>${p.r === 'h' ? 'Se ascunde' : 'Caută'}${me ? ', tu' : ''}${S && S.host === p.id ? ', gazdă' : ''}</small>${!me && h && !solo ? `<button class="rb" data-i="${esc(p.id)}">${p.r === 'h' ? 'Pune-l să caute' : 'Pune-l să se ascundă'}</button>` : ''}<span class="r ${off || gp == null || gp > 40 ? 'bad' : ''}">${off ? 'Fără semnal' : gp == null ? 'Fără GPS' : 'GPS ±' + gp + ' m'}</span></li>`; };
  const ps = [...peers.values()].sort((a, b) => a.j - b.j); const ph1 = li({ id: ME.id, n: ME.name, r: ME.role }, true) + ps.map(p => li(p)).join(''); if (ph1 !== plKey) $('players').innerHTML = plKey = ph1;
  $('gpsHelp').hidden = !gpsErr; $('gpsHelp').textContent = gpsErr;
  $('count').textContent = 'Mașini: ' + (peers.size + 1); $('settings').classList.toggle('locked', !h);
  for (const k in RULES) $('v-' + k).textContent = S ? ruleText(k) : '';
  const z = S && S.zone; $('zoneTxt').textContent = z ? (z.c ? 'Cerc, ' + G.fmtD(z.r) : 'Desenată, ' + G.zoneArea(z).toFixed(1).replace('.', ',') + ' km²') : h ? 'Alege pe hartă' : 'Nealeasă';
  let w = '';
  if (f === 'join') w = !net.up ? (Date.now() - joinT > 12000 ? 'Nu mă pot conecta. Verifică internetul.' : 'Mă conectez…') : Date.now() - joinT > 9000 ? 'Nu răspunde nimeni în camera asta. Verifică codul sau roagă gazda să deschidă jocul.' : 'Caut camera…';
  else w = !net.up ? 'Fără conexiune. Încerc din nou singur.' : h ? blocker() : 'Gazda pornește jocul.';
  $('why').textContent = w; $('start').hidden = !h; $('start').disabled = !!w;
}
function enter(f, old) {
  if (f === 'hiding') { const t = ME.role === 'h' ? 'Ascunde-te! Ai ' + mins(S.hide) + '.' : 'Rămâneți pe loc până se ascund ceilalți.'; say(t); tone(660, .15); tone(880, .25, .5, .2); }
  if (f === 'seeking' && old) { say(ME.role === 'h' ? 'Gata, nu te mai mișca. Vin după tine.' : 'Porniți! Căutarea a început.'); tone(880, .12); tone(880, .12, .5, .2); tone(1175, .4, .5, .4); buzz([200, 100, 400]); if (ME.role === 'h' && gps.pos && !ME.lock) { ME.lock = gps.pos; save(); } }
  if (f === 'done') { speechOff(); say('Joc terminat'); tone(784, .15); tone(988, .15, .5, .17); tone(1319, .45, .5, .34); drawnEnd = ''; pulseSend(); }
}
let lastSaid = null;
function play(f) {
  const P = $('play'), hid = !hunting() || f === 'hiding' && ME.role === 'h', left = (f === 'hiding' ? S.hideEnd : S.seekEnd) - now();
  $('clock').textContent = f === 'hiding' ? '' : G.fmtT(left);
  let k = '', w = '', sub = '', l = '', warn = '', a = null, a2 = null, hint = '', long = false;
  const zoneOut = gps.pos && S.zone && !G.inZone(gps.pos, S.zone);
  if (!gps.pos || !fresh()) warn = gpsErr || 'Am pierdut semnalul GPS. Îl caut.';
  if (f === 'hiding') {
    w = G.fmtT(left); k = hid ? 'Ascunde-te și parchează' : 'Rămâneți pe loc'; sub = hid ? (zoneOut ? 'Ești în afara zonei!' : 'Ești în zonă') : 'Ceilalți se ascund acum'; if (hid && zoneOut) warn = 'Întoarce-te în zonă înainte să înceapă căutarea.';
    if (isHost()) a2 = ['Începe căutarea acum', () => ask('Sunt toți ascunși?', 'Da, începem', 'Mai așteptăm', () => setState({ hideEnd: now(), seekEnd: now() + S.seek * 60000 }))];
  } else if (hid) {
    if (ME.found) { k = ''; w = 'Găsit'; sub = 'Te-a găsit ' + ME.found.by + '. Ceilalți încă joacă.'; }
    else {
      const h = hunter(); a = ['M-au găsit', () => pickFinder()];
      if (h) { l = G.level(h.d, G.zoneRadius(S.zone), hunter.l); if (hunter.l != null && l > hunter.l && l >= 2) { say('Atenție, se apropie. ' + G.LEVELS[l]); buzz(l > 3 ? [150, 80, 150, 80, 150] : [150, 80, 150]); } hunter.l = l; w = G.LEVELS[l]; k = 'Cel mai apropiat căutător'; sub = S.diff === 3 ? '' : 'e la ' + G.fmtD(h.d); } else { w = 'Liniște'; k = 'Stai ascuns'; sub = 'Niciun căutător cu semnal'; }
      if (zoneOut) warn = 'Ești în afara zonei de joc.'; else if (ME.moved) warn = 'Te-ai mutat din ascunzătoare. Căutătorii știu.';
    }
  } else {
    const id = current(), r = id && radar[id], p = id && peers.get(id);
    if (r) {
      const old = Date.now() - r.at; l = r.l; w = G.LEVELS[l];
      k = peers.size > 1 && hiders().length > 1 ? (target === id ? 'Urmărești: ' : 'Cel mai aproape: ') + p.n : 'Ești';
      const tr = S.diff === 3 ? '' : r.t > 0 ? 'Te apropii' : r.t < 0 ? 'Te depărtezi' : 'Distanță constantă';
      sub = S.diff === 1 ? G.fmtD(r.d) + (tr ? ', ' + tr.toLowerCase() : '') : tr;
      if (old > 8000) warn = `Fără semnal de la ${p.n} de ${Math.round(old / 1000)} s. Radarul arată ultima distanță.`;
      if (r.h != null && old < 8000) hint = 'Indiciu: vine dinspre ' + G.SECTORS[r.h];
      const inR = r.d <= G.claimRange(gps.acc, r.a), pend = claim && claim.id === id && claim.until > Date.now();
      if (inR) a = pend ? ['Aștept confirmarea…', null] : ['L-am găsit!', () => claimFor({ id, n: p.n })];
      if (zoneOut) warn = 'Ai ieșit din zona de joc.';
      if (l !== lastSaid && old < 8000) { if (lastSaid !== null) { say(l > lastSaid ? (l === 5 ? 'Arde! Ești lângă el' : 'Mai cald. ' + G.LEVELS[l]) : 'Mai rece. ' + G.LEVELS[l]); buzz(l > lastSaid ? [120, 60, 120] : 80); } lastSaid = l; }
    } else { w = 'Caut…'; k = 'Radarul pornește'; sub = 'Aștept semnal de la cei ascunși'; long = true; }
  }
  if (f === 'seeking' && !hid) { const hs = hiders(), fd = foundIds(); a2 = [`Găsiți ${hs.filter(h => fd.has(h.id)).length}/${hs.length}`, () => { foundKey = ''; $('fdlg').showModal(); drawFound(); }]; drawFound(); } else if ($('fdlg').open) $('fdlg').close();
  if (hint && hint !== play.h) { say(hint); } play.h = hint;
  P.dataset.l = l; $('kicker').textContent = k; if ($('word').textContent !== w) $('word').textContent = w; $('word').classList.toggle('long', long || w.length > (f === 'hiding' ? 5 : 8)); $('sub').textContent = sub; $('hintTxt').textContent = hint; $('warn').textContent = warn;
  $('scale').hidden = l === ''; [...$('scale').children].forEach((e, i) => e.classList.toggle('on', l !== '' && i <= l));
  onAct = a && a[1]; $('act').hidden = !a; if (a) { $('act').textContent = a[0]; $('act').disabled = !a[1]; } onAct2 = a2 && a2[1]; $('act2').hidden = !a2; if (a2) $('act2').textContent = a2[0];
  chips(f);
}
const hiders = () => Object.entries(S.roster || {}).filter(([, v]) => v.r === 'h').map(([id, v]) => ({ id, n: v.n }));
let chipKey = '';
function chips(f) {
  const hs = hunting() && f === 'seeking' ? hiders().filter(h => h.id !== ME.id) : [], fd = foundIds(); let k = '';
  if (hs.length > 1) k = `<button data-i="" aria-pressed="${!target || fd.has(target)}">Cel mai aproape</button>` + hs.map(h => `<button data-i="${esc(h.id)}" aria-pressed="${target === h.id && !fd.has(h.id)}" ${fd.has(h.id) ? 'disabled' : ''}>${esc(h.n)}: ${fd.has(h.id) ? 'găsit' : radar[h.id] ? G.LEVELS[radar[h.id].l] : 'fără semnal'}</button>`).join('');
  if (k !== chipKey) { chipKey = k; $('chips').innerHTML = k; map && map.invalidateSize(); }
}
$('chips').onclick = e => { const b = e.target.closest('button'); if (b) { target = b.dataset.i || null; lastSaid = null; render(); } };
function pickFinder() { const h = hunter(); ask('Confirmi că te-au găsit?', 'Da', 'Nu', () => setFound(h ? h.p.n : 'căutători')); }

let drawnEnd = '';
function done() {
  const hs = hiders().map(h => { const p = peers.get(h.id), f = h.id === ME.id ? ME.found : (p && p.rd === S.round && p.f) || (S.fnd || {})[h.id]; return { ...h, f }; }), fd = hs.filter(h => h.f).sort((a, b) => a.f.at - b.f.at), un = hs.filter(h => !h.f);
  $('winner').textContent = un.length ? (un.length === 1 ? un[0].n + ' a scăpat' : 'Cei ascunși câștigă') : 'Căutătorii câștigă';
  $('winSub').textContent = un.length ? `Au fost găsite ${fd.length} din ${hs.length} mașini.` : fd.length ? 'Ultima mașină a fost găsită după ' + G.fmtT(fd[fd.length - 1].f.at - S.hideEnd) + '.' : '';
  const rh = [...fd, ...un].map(h => `<li>${plate(colorOf(h.id), h.n)}<small>${h.f ? 'găsit de ' + esc(h.f.by) : 'negăsit'}</small><span class="r">${h.f ? G.fmtT(h.f.at - S.hideEnd) : 'a scăpat'}</span></li>`).join(''); if (rh !== done.h) $('results').innerHTML = done.h = rh;
  $('copyRes').onclick = () => shareText('Fierbinte', `Fierbinte: ${$('winner').textContent}. ` + hs.map(h => h.n + (h.f ? ' găsit în ' + G.fmtT(h.f.at - S.hideEnd) : ' a scăpat')).join(', ') + '.');
  $('next').hidden = $('again').hidden = $('tolobby').hidden = !isHost(); if (isHost()) drawPicks(fd[0] && fd[0].id); else $('againTxt').textContent = 'Gazda alege cine caută și pornește runda următoare.';
  const k = S.round + [...peers.values()].map(p => p.id + p.g).join(); if (k !== drawnEnd) { drawnEnd = k; drawEnd(); }
  if (isHost() && !S.ended) { const fnd = {}; fd.forEach(h => fnd[h.id] = h.f); setState({ ended: now(), fnd }); }
}

// ---------- bipurile ----------
let blink = 0;
setInterval(() => {
  if (document.body.dataset.screen !== 'play' || !S) return;
  const t = performance.now(), f = ph(); let h = null, low = false;
  if (f === 'seeking' && ME.role === 'h' && !ME.found) { const x = hunter(); if (x && G.level(x.d, G.zoneRadius(S.zone)) >= 2) { h = G.heat(x.d, G.zoneRadius(S.zone)); low = true; } } // cel ascuns: bipul începe când căutătorul e destul de aproape
  if (f === 'seeking' && hunting()) { const id = current(); if (id && Date.now() - radar[id].at < 8000) h = S.diff === 3 ? radar[id].l / 5 : G.heat(radar[id].d, G.zoneRadius(S.zone)); }
  if (h !== null && t >= nextBeep) { nextBeep = t + G.beepGap(h); if (sound && !(window.speechSynthesis && speechSynthesis.speaking && h < .85)) { const l = .07 + .05 * (1 - h); if (low) { tone(520 + 200 * h, l); tone(390 + 150 * h, l, .5, l + .02); } else tone(420 + 780 * h, l); } $('scale').classList.add('b'); clearTimeout(blink); blink = setTimeout(() => $('scale').classList.remove('b'), 90); }
}, 40);

// ---------- ritmul ----------
setInterval(() => {
  if (!net) return;
  const f = S ? ph() : 'join', gap = f === 'seeking' ? (hunting() ? 1200 : dirty ? 700 : 2000) : 2500;
  if (Date.now() - lastSend >= gap || !S) { if (!S) { if (Date.now() - lastSend < 1500) return; lastSend = Date.now(); } pulseSend(); }
}, 250);
setInterval(() => { if (!net) return; hostCheck(); if (S && ME.role === 'h' && ph() === 'done' && !ME.lock && gps.pos) ME.lock = gps.pos; for (const [i, p] of peers) if (Date.now() - p.at > 120000 && ph() === 'lobby') peers.delete(i); render(); drawMap(); }, 500);

// ---------- pornire ----------
$('name').value = ME.name; if (location.hash) $('code').value = G.cleanCode(decodeURIComponent(location.hash.slice(1)));
if (DEMO) { $('create').textContent = 'Joacă demonstrația'; $('solo').hidden = $('joinf').hidden = true; if (!ME.name) $('name').value = 'Mașina mea'; }
render();
setBig(big);
// aplicația verifică dacă site-ul are versiunea nouă; abia atunci pune link și cod QR în invitații
if (APP && CFG.site) fetch(CFG.site + 'versiune.json', { cache: 'no-store' }).then(r => r.json()).then(v => { siteOk = v.joc === 'fierbinte' && v.v >= 3; $('sharegame').hidden = !siteOk; if (siteOk && net && !solo) drawQR(); if (v.v > CFG.v) { $('homeErr').textContent = 'A apărut o versiune nouă. Descarcă aplicația din nou de pe site.'; } }).catch(() => { });
$('sharegame').hidden = !!APP || DEMO; if (!DEMO) addEventListener('load', () => setTimeout(() => loadJs('vendor/mqtt.min.js').catch(() => { }), 300)); $('sharegame').onclick = () => shareText('Fierbinte', 'Hai la ascunselea cu mașinile! Instalează jocul de aici:', site());
// instalare
let inst = null; const standalone = APP || matchMedia('(display-mode:standalone)').matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent), droid = /Android/.test(navigator.userAgent);
const got = !!standalone || DEMO; $('iosTip').hidden = got || droid; $('iosTip').open = ios; $('apk').hidden = got || !droid || !CFG.apk; $('apk').href = CFG.apk || '#';
addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst = e; $('install').hidden = droid && !!CFG.apk; }); $('install').onclick = async () => { if (!inst) return; inst.prompt(); await inst.userChoice; inst = null; $('install').hidden = true; };
// butonul Înapoi din Android
window.fbBack = () => { if ($('dlg').open) { $('dlgN').click(); return 'stay'; } for (const d of ['fdlg', 'tdlg', 'sheet', 'qdlg', 'odlg']) if ($(d).open) { $(d).close(); return 'stay'; } if (!$('zone').hidden) { $('zone').hidden = true; return 'stay'; } if (!net) return 'exit'; const b = $$('.leave').find(x => x.offsetParent); b && b.click(); return 'stay'; };
if ('serviceWorker' in navigator && !APP && !DEMO && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
