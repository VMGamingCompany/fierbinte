/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Legătura dintre telefoane. Mesajele sunt criptate pe telefon cu o cheie făcută din codul camerei,
// deci serverul public vede doar date de neînțeles. Nimic nu e păstrat pe server.
(function () {
  const enc = new TextEncoder(), dec = new TextDecoder();

  // biblioteci încărcate la nevoie, o singură dată
  const js = {}; window.loadJs = u => js[u] || (js[u] = new Promise((ok, no) => { const e = document.createElement('script'); e.src = u; e.onload = ok; e.onerror = () => { delete js[u]; no(new Error(u)); }; document.head.append(e); }));

  async function keys(code) {
    const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('fierbinte-v2'), iterations: 250000 }, base, 384));
    const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { key, topic: 'fierbinte2/' + [...bits.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('') };
  }

  class Net {
    constructor(id, onMsg, onStatus) { this.id = id; this.onMsg = onMsg; this.onStatus = onStatus; this.cs = []; this.seq = Date.now() * 10; this.seen = {}; this.tags = new Set(); this.up = 0; }
    async open(code) {
      const [{ key, topic }] = await Promise.all([keys(code), loadJs('vendor/mqtt.min.js')]);
      if (this.closed) return;
      this.key = key; this.topic = topic;
      for (const url of window.FIERBINTE.brokers) {
        const c = mqtt.connect(url, { clientId: 'fb' + Math.random().toString(36).slice(2, 14), clean: true, keepalive: 20, reconnectPeriod: 2500, connectTimeout: 9000 });
        c.on('connect', () => c.subscribe(topic, { qos: 0 }, () => this._st()));
        c.on('close', () => this._st()); c.on('offline', () => this._st()); c.on('error', () => this._st());
        c.on('message', (_, buf) => this._in(buf));
        this.cs.push(c);
      }
    }
    _st() { if (this.closed) return; const n = this.cs.filter(c => c.connected).length; if (n !== this.up) { const was = this.up; this.up = n; this.onStatus(n, was); } }
    async _in(buf) {
      try {
        const u = new Uint8Array(buf); if (u.length < 30 || u.length > 20000) return;
        // același mesaj vine de pe toate serverele: îl recunoaștem după început și nu-l mai decriptăm încă o dată
        const tag = String.fromCharCode(...u.subarray(0, 12)); if (this.tags.has(tag)) return; this.tags.add(tag); if (this.tags.size > 400) this.tags.delete(this.tags.values().next().value);
        const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, this.key, u.slice(12))));
        if (this.closed || typeof m.id !== 'string' || m.id === this.id) return;
        const k = m.id + m.k; if (m.k !== 'f' && !(m.q > (this.seen[k] || 0))) return; // același mesaj vine de pe mai multe servere
        this.seen[k] = m.q; this.last = Date.now(); this.onMsg(m);
      } catch (e) { /* mesaj străin sau stricat */ }
    }
    async send(m) {
      if (!this.key) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(JSON.stringify({ ...m, id: this.id, q: ++this.seq }))));
      const out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12);
      for (const c of this.cs) if (c.connected) c.publish(this.topic, out, { qos: 0 });
    }
    // la revenirea în joc legătura poate fi moartă fără să știe: dacă n-a venit nimic de câteva secunde, o refacem
    kick(hard) { for (const c of this.cs) { if (hard || !c.connected) { try { c.end(true, {}, () => { if (!this.closed) c.reconnect(); }); } catch (e) { } } } }
    close() { this.closed = true; setTimeout(() => this.cs.forEach(c => c.end(true)), 400); }
  }

  // Antrenament: o mașină virtuală care se ascunde sau te caută, fără internet și fără al doilea jucător.
  class BotNet {
    constructor(id, onMsg, onStatus, ctx) { this.id = id; this.onMsg = onMsg; this.onStatus = onStatus; this.ctx = ctx; this.f = null; this.last = Date.now(); }
    async open() { this.up = 1; setTimeout(() => this.onStatus(1, 0), 50); this.iv = setInterval(() => this.tick(), 700); }
    async send(m) { if (m.k === 'p') this.me = { ...m, id: this.id }; }
    tick() {
      const { state: s, phase, pos, role } = this.ctx(), now = Date.now(), dt = (now - this.last) / 1000; this.last = now;
      if (!s) return;
      const br = role === 'h' ? 's' : 'h';
      const m = { k: 'p', id: 'bot', n: 'Mașina fantomă', r: br, j: 1e15, t: now, a: 5, sv: s.rev, rd: s.round, z: true, v: 10 };
      if (this.round !== s.start) { this.round = s.start; this.f = null; this.p = null; this.e = []; this.help = now; this.tr = []; }
      if (s.start && s.zone) {
        const c = G.zoneCenter(s.zone), r = G.zoneRadius(s.zone);
        if (!this.p) { let i = 0; do this.p = G.move(c, r * (.35 + Math.random() * .5), Math.random() * 360); while (!G.inZone(this.p, s.zone) && ++i < 200); }
        if (br === 'h') {
          if (phase === 'seeking' && !this.f && !G.inZone(this.p, G.zoneAt(s, now + 60000))) this.p = G.move(this.p, 10 * dt, G.bearing(this.p, s.q)); // fuge de marginea zonei
          if (phase === 'done') m.g = this.p;
          else if (phase === 'seeking' && this.me && G.isPt(this.me.g)) {
            m.dd = { [this.me.id]: [Math.round(G.dist(this.p, this.me.g)), 5, window.hintFor(s, now, this.me.g, this.p)] };
            if (this.me.cl === 'bot' && !this.f) this.f = { at: now, by: this.me.n };
          }
          // răspunde la căutare și mai dă câte un indiciu, ca un jucător adevărat
          if (phase === 'seeking' && !this.f) {
            const ring = (k, r, ms) => this.e.push({ i: 'b' + now + k, k, c: G.move(this.p, r * (k === 'h' ? .35 + .55 * Math.sqrt(Math.random()) : .6 * Math.random()), Math.random() * 360), r, u: now + ms });
            this.e = this.e.filter(x => x.u > now);
            if (this.me && this.me.sc && this.me.sc !== this.sc) { this.sc = this.me.sc; ring('r', 100, 10000); }
            if (s.help && now - Math.max(this.help, s.hideEnd) > s.help * 60000) { this.help = now; ring('h', 300, 30000); }
            if (this.e.length) m.e = this.e;
          }
          if (this.f) m.f = this.f;
        } else if (phase === 'seeking' && pos) {
          // te caută pe bâjbâite: în mare spre tine, cu ocolișuri
          const d = G.dist(this.p, pos);
          if (!this.b || Math.random() < .12) this.b = G.bearing(this.p, pos) + (Math.random() - .5) * 190;
          if (d > 30) this.p = G.move(this.p, Math.min(13 * dt, d), this.b);
          this.tr.push(this.p, now); m.g = this.p; if (d < 45) m.cl = this.me && this.me.id;
        }
      }
      this.onMsg(m);
      if (br === 's' && phase === 'done' && this.tr && this.tr.length > 4) { const c = []; let a = [0, 0, 0]; const st = Math.max(1, Math.ceil(this.tr.length / 1600)) * 2; for (let i = 0; i < this.tr.length; i += st) { const b = [Math.round(this.tr[i][0] * 1e5), Math.round(this.tr[i][1] * 1e5), Math.round((this.tr[i + 1] - s.hideEnd) / 1000)]; c.push(b[0] - a[0], b[1] - a[1], b[2] - a[2]); a = b; } this.tr = null; this.onMsg({ k: 't', id: 'bot', rd: s.round, c }); }
    }
    kick() {} close() { clearInterval(this.iv); }
  }
  window.Net = Net; window.BotNet = BotNet;
})();
