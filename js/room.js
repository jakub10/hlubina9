// HLUBINA 9 – místnost u hostitele: kdo je připojený, přípravna, nastavení
// a spuštění kola. Síť ani grafiku nezná, jen volá send(id, zpráva).
// Zprávy od hráčů jdou VÝHRADNĚ přes message(). Nastavení, spuštění, návrat
// a vyhození hráče jsou metody hostitele a po síti se zavolat nedají.
(function (root) {
  'use strict';
  const H9 = root.H9, d = H9.data, cfg = H9.cfg;
  const FAST = 1 / 12, SLOW = 0.25, STEP = 0.05, COUNTDOWN = 5;
  const r2 = (v) => Math.round(v * 100) / 100;
  const PART = 12000;          // největší část přehrání kola v bajtech (zprávy musí zůstat pod 16 kB)

  // Délka textu v bajtech (UTF-8), bez DOM a Bufferu
  function bytes(s) {
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 0x80) n += 1; else if (c < 0x800) n += 2; else if (c >= 0xd800 && c < 0xdc00) { n += 4; i++; } else n += 3;
    }
    return n;
  }
  // Rozdělí záznam kola (Sim.replay) na zprávy 'rp': první nese hlavičku (h), pak události (ev) a snímky poloh (fr).
  // r = číslo kola, aby se u hráče nesmíchaly části ze dvou kol.
  function replayParts(rp, r) {
    const head = { v: rp.v, map: rp.map, mode: rp.mode, len: rp.len, dt: rp.dt, ps: rp.ps };
    const list = [{ h: head, ev: [], fr: [] }];
    let cur = list[0], size = bytes(JSON.stringify(cur)) + 60;
    const add = (key, item) => {
      const s = bytes(JSON.stringify(item)) + 1;
      if (size + s > PART) { cur = { ev: [], fr: [] }; list.push(cur); size = 80; }
      cur[key].push(item);
      size += s;
    };
    for (const e of rp.ev) add('ev', e);
    for (const f of rp.fr) add('fr', f);
    return list.map((p, i) => ({ t: 'rp', r, i, n: list.length, ...p }));
  }

  class Room {
    constructor(send, settings, rng) {
      this.send = send;
      this.rng = rng || Math.random;
      this.settings = cfg.cleanSettings(settings);
      this.members = new Map();
      this.sim = null;
      this.roster = [];        // složení rozehraného kola (i s boty)
      this.hostId = null;
      this.count = 0;          // odpočet startu
      this.forcedRole = null;
      this.log = [];
      this.code = '';
      this.t = { fast: 0, slow: 0 };
      // Vlastní mód hostitele: { spec (cfg.cleanMod), start() → runtime nebo null }. Nastavuje jen hostitel.
      this.mod = null;
      // Vlastní mapa (uklizená d.cleanMap), nebo null = výchozí stanice. Nastavuje jen hostitel.
      this.map = null;
      this.mapKey = '';
      this.round = 0;          // číslo kola (pro části přehrání)
      this.rp = null;          // rozesílání přehrání kola: { parts, i, to }
    }
    setMap(def) {
      if (this.sim) return false;
      const map = def ? d.cleanMap(def) : null;
      if (def && !map) return false;
      this.map = map;
      this.mapKey = d.keyOf(map);
      this.count = 0;
      return true;
    }
    setMod(mod) {
      if (this.sim) return;
      this.mod = mod && mod.spec ? mod : null;
      this.count = 0;
    }

    // ---------- hráči ----------
    freeColor(want, exceptId) {
      const used = new Set([...this.members.values()].filter((m) => m.id !== exceptId).map((m) => m.look.color));
      for (let i = 0; i < cfg.LOOK.color.length; i++) {
        const c = (want + i) % cfg.LOOK.color.length;
        if (!used.has(c)) return c;
      }
      return want;
    }
    // Vrátí null, když je vše v pořádku, jinak důvod odmítnutí.
    join(id, rawLook, isHost) {
      if (this.members.has(id)) return 'Už jsi připojený.';
      if (this.sim) return 'Hra už běží. Zkus to po skončení kola.';
      if (this.members.size >= this.settings.maxPlayers) return 'Místnost je plná.';
      const look = cfg.cleanLook(rawLook);
      look.color = this.freeColor(look.color, id);
      this.members.set(id, {
        id, look, ready: !!isHost, tp: 1, budget: 3, yaw: 0, emote: 0, emoteT: 0, lastChat: -9, clock: 0, sent: '',
        ...d.LOBBY_SPAWNS[this.members.size % d.LOBBY_SPAWNS.length],
      });
      if (isHost) this.hostId = id;
      this.count = 0;
      this.system(look.name + ' je v přípravně.');
      return null;
    }
    leave(id) {
      const m = this.members.get(id);
      if (!m) return;
      this.members.delete(id);
      if (this.sim) this.sim.takeover(id);
      else { this.count = 0; this.system(m.look.name + ' odešel.'); }
    }
    system(text) { this.pushLog(['', '', text, 0]); }
    pushLog(line) { this.log.push(line); if (this.log.length > 24) this.log.shift(); }

    // ---------- zprávy hráčů ----------
    message(id, m) {
      const p = this.members.get(id);
      if (!p || !m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (m.t === 'chat') {
        const text = cfg.cleanChat(m.text, 100);
        if (!text || p.clock - p.lastChat < 0.8) return;
        if (this.sim && this.sim.state !== 'meeting') return;
        p.lastChat = p.clock;
        if (this.sim) this.sim.chat(id, text); else this.pushLog([id, p.look.name, text, 0]);
        return;
      }
      if (this.sim) { this.sim.input(id, m); return; }
      if (m.t === 'pos') H9.applyMove(p, m);
      else if (m.t === 'look') {
        const look = cfg.cleanLook(m.look);
        look.color = this.freeColor(look.color, id);
        p.look = look;
      } else if (m.t === 'ready' && id !== this.hostId) {
        p.ready = !!m.on;
        if (!p.ready) this.count = 0;
      } else if (m.t === 'emote' && Number.isInteger(m.n) && m.n >= 1 && m.n <= 3) { p.emote = m.n; p.emoteT = 2; }
    }

    // ---------- jen hostitel ----------
    setSettings(change) {
      if (this.sim) return;
      const next = cfg.cleanSettings({ ...this.settings, ...change });
      next.maxPlayers = Math.max(next.maxPlayers, this.members.size, cfg.MIN_PLAYERS);
      next.fillTo = Math.min(next.fillTo, next.maxPlayers);
      this.settings = next;
      this.count = 0;
    }
    // Co se ukáže v seznamu veřejných her (jen čísla a název mapy, žádná jména hráčů)
    publicInfo() {
      const mode = this.settings.mode;
      const sabs = mode === 2 ? 0 : Math.min(this.settings.saboteurs, cfg.maxSaboteurs(Math.max(this.total(), cfg.MIN_PLAYERS)));
      return {
        open: !!this.code && this.settings.public === 1,
        code: this.code, players: this.members.size, max: this.settings.maxPlayers, saboteurs: sabs, mode,
        map: this.map ? this.map.name : '', playing: !!this.sim,
      };
    }
    total() { return Math.max(this.members.size, Math.min(this.settings.fillTo, this.settings.maxPlayers)); }
    startProblem() {
      if (this.total() < cfg.MIN_PLAYERS) return 'Potřebuješ aspoň ' + cfg.MIN_PLAYERS + ' roboty. Přidej boty v nastavení.';
      const wait = [...this.members.values()].filter((m) => !m.ready && m.id !== this.hostId).map((m) => m.look.name);
      return wait.length ? 'Čeká se na: ' + wait.join(', ') : null;
    }
    // Spustí odpočet, druhé zavolání ho zruší. Vrátí případný problém.
    launch() {
      if (this.sim) return null;
      if (this.count > 0) { this.count = 0; return null; }
      const problem = this.startProblem();
      if (!problem) this.count = COUNTDOWN;
      return problem;
    }
    startNow() {
      if (this.sim || this.startProblem()) return false;
      const members = [...this.members.values()].map((m) => ({ id: m.id, look: { ...m.look }, bot: false }));
      const usedNames = new Set(members.map((m) => m.look.name));
      const usedColors = new Set(members.map((m) => m.look.color));
      const names = cfg.shuffle(cfg.BOT_NAMES.filter((n) => !usedNames.has(n)), this.rng);
      const colors = cfg.shuffle(cfg.LOOK.color.map((_, i) => i).filter((i) => !usedColors.has(i)), this.rng);
      const any = (key) => Math.floor(this.rng() * cfg.LOOK[key].length);
      for (let i = 0, n = this.total() - members.length; i < n; i++) {
        members.push({
          id: 'bot' + i, bot: true,
          look: cfg.cleanLook({ name: names[i], color: colors[i], glow: 0, trim: any('trim'), pattern: any('pattern'), hat: any('hat'), mark: any('mark') }),
        });
      }
      // Vybrat si roli jde jen při tréninku bez dalších lidí
      const forced = this.forcedRole && this.members.size === 1 ? { id: this.hostId, role: this.forcedRole } : null;
      this.count = 0;
      this.roster = cfg.shuffle(members, this.rng);
      this.round++;
      this.rp = null;
      let mod = null;
      if (this.mod) {
        let runtime = null;
        try { runtime = this.mod.start ? this.mod.start() : null; } catch (e) { runtime = null; }
        mod = { spec: this.mod.spec, runtime };
      }
      d.load(this.map);       // stanice podle mapy hostitele (null = výchozí)
      this.sim = new H9.Sim(cfg.modSettings(this.settings, mod && mod.spec), this.roster, { forced, rng: this.rng, mod });
      return true;
    }
    toLobby() {
      if (!this.sim) return;
      const run = this.sim.mod && this.sim.mod.runtime;
      if (run && run.stop) try { run.stop(); } catch (e) { /* nic */ }
      this.sim = null;
      this.roster = [];
      this.rp = null;
      let i = 0;
      for (const m of this.members.values()) {
        Object.assign(m, d.LOBBY_SPAWNS[i++ % d.LOBBY_SPAWNS.length], { ready: m.id === this.hostId, budget: 3, emoteT: 0 });
        m.tp += 1000;          // nesmí se potkat s čísly z právě skončeného kola
      }
    }

    // ---------- čas a odesílání ----------
    tick(dt) {
      for (let left = Math.min(dt, 1); left > 1e-6; left -= STEP) {
        const s = Math.min(STEP, left);
        for (const m of this.members.values()) m.clock += s;
        if (this.sim) { this.sim.step(s); continue; }
        for (const m of this.members.values()) { H9.refill(m, s, 1); m.emoteT = Math.max(0, m.emoteT - s); }
        if (this.count > 0) {
          this.count -= s;
          if (this.count <= 0) { this.count = 0; this.startNow(); }
        }
      }
      if (this.sim) {
        const events = this.sim.events.splice(0);
        for (const { to, ev } of events) for (const id of to || this.members.keys()) {
          if (this.members.has(id)) this.send(id, { t: 'e', ev });
        }
        if (this.sim.state === 'end') this.sendReplay();
      }
      this.t.slow -= dt;
      if (this.t.slow <= 0) { this.t.slow = SLOW; this.sendSlow(); }
      this.t.fast -= dt;
      if (this.t.fast <= 0) { this.t.fast = FAST; for (const id of this.members.keys()) this.send(id, this.fastView(id)); }
    }
    // Přehrání kola: AŽ PO KONCI (během kola a porady by prozradilo sabotéry), jen lidem, kteří kolo hráli
    // a jsou pořád připojení. Jedna část za tik, ať se síť (i záložní cesta přes Supabase) nezahltí.
    sendReplay() {
      if (!this.rp) {
        const rp = this.sim.replay();
        this.rp = { parts: rp ? replayParts(rp, this.round) : [], i: 0, to: this.roster.filter((m) => !m.bot).map((m) => m.id) };
      }
      if (this.rp.i >= this.rp.parts.length) return;
      const part = this.rp.parts[this.rp.i++];
      for (const id of this.rp.to) if (this.members.has(id)) this.send(id, part);
    }
    sendSlow() {
      for (const m of this.members.values()) {
        // Vlastní mapu dostane každý jednou, ještě v přípravně (stav pak nese jen její otisk)
        if (this.map && m.mapKey !== this.mapKey) { m.mapKey = this.mapKey; this.send(m.id, { t: 'map', key: this.mapKey, def: this.map }); }
        const view = this.slowView(m.id), text = JSON.stringify(view);
        if (text === m.sent) continue;      // posílá se jen při změně
        m.sent = text;
        this.send(m.id, view);
      }
    }
    slowView(id) {
      const view = {
        t: 's', phase: this.sim ? 'game' : 'lobby', you: id, host: this.hostId, code: this.code,
        settings: this.sim ? this.sim.cfg : this.settings, mod: this.mod ? this.mod.spec.name : null,
        map: this.map ? [this.mapKey, this.map.name] : null,
      };
      if (this.sim) {
        view.roster = this.roster.map((m) => ({ id: m.id, look: m.look }));
        view.game = this.sim.slow(id);
      } else {
        view.roster = [...this.members.values()].map((m) => ({ id: m.id, look: m.look, ready: m.ready }));
        view.log = this.log;
        view.total = this.total();
      }
      return view;
    }
    fastView(id) {
      if (this.sim) return { t: 'f', ...this.sim.fast(id) };
      const me = this.members.get(id);
      return {
        t: 'f', y: [me.tp, me.level, r2(me.x), d.baseY(2), r2(me.z)], count: Math.ceil(this.count),
        ps: [...this.members.values()].filter((m) => m !== me)
          .map((m) => [m.id, m.id, m.level, r2(m.x), d.baseY(2), r2(m.z), r2(m.yaw), 0, m.emoteT > 0 ? m.emote : 0]),
      };
    }
  }

  root.H9 = Object.assign(H9, { Room });
  if (typeof module !== 'undefined' && module.exports) module.exports = { Room };
})(typeof window !== 'undefined' ? window : globalThis);
