// HLUBINA 9 – pravidla jednoho kola. Běží JEN u hostitele (i v sólo hře).
// Nezná grafiku ani síť: dostává požadavky hráčů, ověří je a vydává pohledy
// slow(id)/fast(id), ve kterých je jen to, co daný hráč smí vědět.
(function (root) {
  'use strict';
  const H9 = root.H9, d = H9.data, cfg = H9.cfg;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const near = (a, b, r) => a.level === b.level && dist(a, b) < r;
  const r2 = (v) => Math.round(v * 100) / 100;

  const BOT_SPEED = 3.3, RUN = 6.2, VIEW_RANGE = 34;
  const LIFT_TIME = 2.4, DRONE_TIME = 8, PEARL_PAUSE = 18, MIN_TASK = 1.2, MIN_FIX = 2.5;
  const VENT_MAX = 25, VENT_HOP = 0.5;      // nejdéle v průlezu, nejkratší přesun mezi průlezy (s)
  const HIDE_HEAD = 10, HIDE_KILL_CD = 12;  // Na schovávanou: náskok schovávačů, nejdelší čekání Lovce (s)
  const BATTLE_CALM = 6, ITEM_EVERY = 7;    // Jiskrová bitva: klid na začátku, nový nástroj každých n s
  const W = () => cfg.WEAPONS;
  const inVent = (p) => p.vent !== null && p.vent !== undefined;
  const SABOTAGE = {
    lights: 'Výpadek proudu!',
    flood: 'Tunel se zaplavuje!',
    noise: 'Mapa a seznam úkolů jsou rušené!',
  };
  // Místnost, kde se sabotáž opravuje. Na vlastní mapě je jinde a jinak se jmenuje.
  function fixRoom(type) {
    const f = Object.hasOwn(d.FIXES, type) ? d.FIXES[type] : null, room = f && d.byId[f.area];
    return room ? room.name : '';
  }
  // Text poplachu. Vlastní mapa nemusí mít tunel.
  function sabotageText(type) {
    const room = fixRoom(type);
    return (type === 'flood' && d.mapKey ? 'Voda stoupá!' : SABOTAGE[type]) + (room ? ' Oprava: ' + room : '');
  }

  // Záznam kola pro přehrání po konci: polohy každou sekundu (nejvýš REC_FRAMES snímků, pak se zředí na půl),
  // události a věty z porad. Odejde až po konci kola (room.js), nikdy v pohledech slow/fast, jinak by prozradil sabotéry.
  const REC_FRAMES = 600, REC_EVENTS = 700, REC_LINES = 40, REC_ALL_LINES = 400, REC_WINDOW = 20;
  // Tvrzení z porady „byl jsem v…“: slova bez diakritiky, kořen kvůli pádům (Dílna → dílně, Sklad → skladu)
  const words = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const stem = (w) => (w.length > 5 ? w.slice(0, -2) : w.length > 3 ? w.slice(0, -1) : w);
  const fits = (w, s) => w.startsWith(s) && w.length - s.length <= (s.length >= 4 ? 4 : 2);
  const nameWords = (name) => words(name).filter((w) => w.length >= 3);
  // Místnost, ve které podle věty mluvčí byl: věta v první osobě („jsem“) a v ní právě jedna místnost. Jinak ''.
  // Nejdřív se hledají celé názvy (i chodby, aby „chodba k dílně“ nebyla Dílna), pak stačí jedno slovo názvu místnosti.
  function claimedRoom(text) {
    const ws = words(text);
    if (!ws.includes('jsem')) return '';
    const said = (part) => ws.some((w) => fits(w, stem(part)));
    const areas = new Map();             // název → je to místnost
    for (const a of d.AREAS) if ((a.level === 0 || a.level === 1) && a.name) areas.set(a.name, areas.get(a.name) || a.type === 'room' || a.id === 'tunnel');
    let hit = [...areas.keys()].filter((n) => nameWords(n).length && nameWords(n).every(said));
    // Kratší název schovaný v delším (Dílna v „Chodba k dílně“) se nepočítá
    const inside = (n, m) => nameWords(n).every((w) => nameWords(m).some((x) => fits(x, stem(w))));
    hit = hit.filter((n) => !hit.some((m) => nameWords(m).length > nameWords(n).length && inside(n, m)));
    if (!hit.length) hit = [...areas.keys()].filter((n) => areas.get(n) && nameWords(n).some(said));
    return hit.length === 1 && areas.get(hit[0]) ? hit[0] : '';
  }

  // Zmiňuje věta robota toho jména? Snese pády („Šroubku“)
  const saysName = (ws, name) => nameWords(name).length > 0 && nameWords(name).every((n) => ws.some((w) => fits(w, stem(n))));

  // Ověří krok hráče. Platí v kole i v přípravně. Při odmítnutí zvýší p.tp,
  // takže si klient vezme polohu od hostitele a staré zprávy přestanou platit.
  function applyMove(p, m) {
    if (m.tp !== p.tp || ![m.x, m.z, m.yaw].every(Number.isFinite)) return false;
    p.yaw = Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw));
    const len = Math.hypot(m.x - p.x, m.z - p.z);
    if (len < 1e-4) return true;
    const level = len <= p.budget ? d.trace(p.level, p.x, p.z, m.x, m.z, 0.12) : -1;
    if (level < 0) { p.tp++; return false; }
    p.budget -= len;
    Object.assign(p, { x: m.x, z: m.z, level });
    return true;
  }
  const refill = (p, dt, speed) => { p.budget = Math.min(5, p.budget + dt * RUN * speed * 1.15); };

  class Sim {
    // members: [{ id, look, bot }], forced: { id, role } jen pro trénink
    // mod = { spec (z cfg.cleanMod), runtime { emit(jméno, data), drain() → příkazy } } nebo null
    constructor(settings, members, { forced = null, rng = Math.random, mod = null } = {}) {
      this.cfg = settings;
      this.mod = mod && mod.spec ? mod : null;
      this.modT = 0;
      this.roles = { ...cfg.ROLES };
      if (this.mod) for (const r of this.mod.spec.roles) this.roles[r.key] = { ...r, custom: true };
      this.rng = rng;
      this.state = 'play';
      this.time = 0;
      this.events = [];       // { to: null | [id], ev }
      this.bodies = [];
      this.fx = [];
      this.trail = [];
      this.decoys = [];
      this.sab = null;
      this.meeting = null;
      this.result = null;
      this.lift = null;
      this.sabReady = settings.sabCd * 0.6;
      this.nextId = 1;
      this.mode = settings.mode === 1 || settings.mode === 2 ? settings.mode : 0;
      this.items = [];        // Jiskrová bitva: nástroje ležící na stanici
      this.itemT = 0;
      this.tick = { think: 0, trail: 0, bio: 0 };
      const roles = cfg.dealRoles(members.map((m) => m.id), settings, rng, forced);
      if (this.mod) this.dealModRoles(roles, forced, rng);
      this.ps = members.map((m, i) => {
        const role = roles[m.id];
        const hunter = this.mode === 1 && this.roles[role].team === 'sab';
        return {
          id: m.id, look: m.look, bot: !!m.bot, role, team: this.roles[role].team, alive: true, speedMul: 1,
          ...d.SPAWNS[i], y: d.baseY(d.SPAWNS[i].level), yaw: 0, tp: 1, budget: 3,
          killCd: hunter ? HIDE_HEAD + 3 : this.mode === 2 ? 0 : settings.killCd * 0.75, abCd: 8, hatchCd: 0, until: 0, bells: settings.bells, vent: null, ventT: 0, ventHop: 0, ventPlan: null,
          hold: hunter ? HIDE_HEAD : 0, weapon: null, uses: 0, kills: 0, itemId: null, flee: 0,
          fixes: 0, hits: 0, walked: 0,                       // jen pro ocenění na konci kola
          tasks: cfg.shuffle(d.STATIONS.map((s) => s.id), rng).slice(0, settings.tasks), done: [], work: null,
          pearls: 0, pearl: null, pearlAt: 5,
          path: null, wait: 1 + rng() * 3, arrive: 0.2, then: null, goal: null, atGoal: null,
          sus: {}, seen: {}, witness: null, fixing: false, prey: null, repath: 0,
        };
      });
      this.byId = new Map(this.ps.map((p) => [p.id, p]));
      if (this.mode === 2) for (let i = 0; i < this.itemCap(); i++) this.spawnItem();
      // Záznam pro přehrání (viz REC_FRAMES). hist = kde kdo byl v posledních sekundách, jen pro kontrolu tvrzení, neposílá se.
      this.rec = { dt: 1, next: 0, hnext: 0, fr: [], ev: [], hist: [], lines: 0, said: 0 };
      this.record();
      this.hook('start', {});
    }

    // ---------- vlastní mód hráče ----------
    // Vlastní role nahradí běžné role stejného týmu (solo bere z posádky). Vybraná role z tréninku zůstane.
    dealModRoles(roles, forced, rng) {
      for (const r of this.mod.spec.roles) {
        for (let n = 0; n < r.count; n++) {
          const free = Object.keys(roles).filter((id) => !(forced && forced.id === id) && !this.roles[roles[id]].custom);
          let pool = free.filter((id) => this.roles[roles[id]].team === r.team);
          if (!pool.length && r.team === 'solo') pool = free.filter((id) => this.roles[roles[id]].team === 'crew');
          if (!pool.length) break;
          roles[pool[Math.floor(rng() * pool.length)]] = r.key;
        }
      }
    }
    speedOf(p) { return (this.roles[p.role].speed || 1) * p.speedMul; }
    // Pošle událost kódu módu. Kód dostane jen přehled hráčů, ne pohledy ani tajné věci navíc.
    hook(name, data) {
      if (!this.mod || !this.mod.runtime || !this.mod.spec.hooks.includes(name)) return;
      const players = this.ps.map((p) => ({
        id: p.id, name: p.look.name, role: p.role, team: p.team, alive: p.alive, bot: p.bot,
        room: this.room(p), kills: p.kills, tasks: p.tasks.length, done: p.done.length,
      }));
      try { this.mod.runtime.emit(name, { ...data, time: r2(this.time), players }); } catch (e) { /* mód nesmí shodit hru */ }
    }
    // Příkazy od kódu módu. Nic se nebere jako pravda, každý se ověří.
    modCommands() {
      let list = [];
      try { list = this.mod.runtime.drain() || []; } catch (e) { return; }
      for (const c of Array.isArray(list) ? list.slice(0, 60) : []) {
        if (this.state !== 'play') return;
        if (!Array.isArray(c) || typeof c[0] !== 'string') continue;
        const p = typeof c[1] === 'string' ? this.byId.get(c[1]) : null;
        switch (c[0]) {
          case 'say': {
            const text = cfg.cleanText(c[2], 120);
            if (text) this.say(c[1] === null ? null : p ? [p.id] : [], text);
            break;
          }
          case 'kill': if (p && p.alive) { this.zap(null, p); this.checkWin(); } break;
          case 'revive':
            if (p && !p.alive) { p.alive = true; this.bodies = this.bodies.filter((b) => b.victim !== p.id); this.checkWin(); }
            break;
          case 'move': {
            const s = d.STATIONS.find((q) => q.id === c[2]);
            if (p && p.alive && s && !inVent(p) && !(this.lift && this.lift.id === p.id)) this.place(p, s);
            break;
          }
          case 'speed': if (p && Number.isFinite(c[2])) p.speedMul = Math.max(0.3, Math.min(3, c[2])); break;
          case 'cooldown':
            if (p && Number.isFinite(c[3])) {
              const v = Math.max(0, Math.min(300, c[3]));
              if (c[2] === 'kill') p.killCd = v; else if (c[2] === 'ability') p.abCd = v;
            }
            break;
          case 'role':
            if (p && typeof c[2] === 'string' && Object.hasOwn(this.roles, c[2]) && this.roles[c[2]].team !== undefined) {
              p.role = c[2]; p.team = this.roles[c[2]].team;
              if (p.team !== 'crew') p.work = null;
              this.checkWin();
            }
            break;
          case 'task': {
            const t = p && p.team === 'crew' && p.tasks.find((id) => !p.done.includes(id));
            if (t) this.finishTask(p, t);
            break;
          }
          case 'weapon':
            if (p && p.alive && typeof c[2] === 'string' && Object.hasOwn(W(), c[2])) { p.weapon = c[2]; p.uses = W()[c[2]].uses; }
            break;
          case 'win':
            if (['crew', 'sab', 'draw'].includes(c[1])) this.end(c[1], cfg.cleanText(c[2], 120) || 'Konec podle módu.');
            else if (p) this.end('solo', cfg.cleanText(c[2], 120) || p.look.name + ' vyhrává.', p.id);
            break;
          default:
        }
      }
    }

    // ---------- pomocné ----------
    pick(a) { return a[Math.floor(this.rng() * a.length)]; }
    alive() { return this.ps.filter((p) => p.alive); }
    others() { return this.ps.filter((p) => p.alive && p.team !== 'sab'); }
    sabs() { return this.ps.filter((p) => p.alive && p.team === 'sab'); }
    room(p) { const a = d.byId[d.areaAt(p.level, p.x, p.z)]; return a ? a.name : 'Chodba'; }
    say(to, text) { this.events.push({ to, ev: { k: 'toast', text } }); }
    sound(name, at, range) {
      const to = at ? this.ps.filter((p) => near(p, at, range)).map((p) => p.id) : null;
      this.events.push({ to, ev: { k: 'sound', name } });
    }
    bubble(at, seconds) {
      const to = this.ps.filter((p) => dist(p, at) < VIEW_RANGE).map((p) => p.id);
      this.events.push({ to, ev: { k: 'bubble', x: r2(at.x), y: r2(d.baseY(at.level) + 0.6), z: r2(at.z), s: seconds } });
    }
    sight() { return this.sab && this.sab.type === 'lights' ? Math.min(4, this.cfg.botSight) : this.cfg.botSight; }
    // Vidí a na b? Brání stěny a inkoust.
    visible(a, b, range) {
      if (!d.sees(a, b, range)) return false;
      if (dist(a, b) < 1.8) return true;
      return !this.fx.some((f) => {
        if (f.k !== 'ink' || f.level !== a.level) return false;
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(a.x + dx * t - f.x, a.z + dz * t - f.z) < f.r;
      });
    }
    protectedBy(p) { return this.fx.some((f) => f.k === 'buoy' && near(p, f, f.r)); }
    place(p, at) { Object.assign(p, { level: at.level, x: at.x, z: at.z, path: null, work: null }); p.tp++; p.budget = 3; }

    progress() {
      let done = 0, total = 0;
      for (const p of this.ps) if (p.team === 'crew') {
        done += p.done.length;
        total += p.alive || !p.bot ? p.tasks.length : p.done.length;
      }
      return total ? done / total : 0;
    }
    end(winner, why, soloId) {
      if (this.state === 'end') return;
      this.state = 'end';
      this.sab = null;
      this.meeting = null;
      this.result = { winner, why, soloId: soloId || null, roles: Object.fromEntries(this.ps.map((p) => [p.id, p.role])), awards: this.awards() };
      this.recEvent('e', cfg.cleanText(why, 120));
      this.hook('end', { winner, soloId: soloId || null });
    }

    // Ocenění kola: [id robota, druh z cfg.AWARDS, počet], každý robot nejvýš jedno. Počítá se až na konci.
    awards() {
      const out = [], took = new Set();
      for (const [kind, count, min] of [['eye', (p) => p.hits, 1], ['fix', (p) => p.fixes, 1], ['spark', (p) => p.kills, 1],
        ['pearl', (p) => p.pearls, 1], ['work', (p) => p.done.length, 1], ['walk', (p) => Math.round(p.walked), 50]]) {
        const best = this.ps.filter((p) => !took.has(p) && count(p) >= min).sort((a, b) => count(b) - count(a))[0];
        if (best) { took.add(best); out.push([best.id, kind, count(best)]); }
      }
      return out;
    }

    // ---------- záznam kola (přehrání po konci) ----------
    // Snímek: za každého robota [patro, x·2, z·2, stav] (stav 0 svítí, 1 zhaslý, 2 v průlezu). Snímek i má čas i·dt.
    record() {
      const r = this.rec;
      if (this.time >= r.hnext) { r.hnext += 1; this.recHist(); }
      if (this.time < r.next) return;
      r.fr.push(this.ps.flatMap((p) => [p.level, Math.round(p.x * 2), Math.round(p.z * 2), !p.alive ? 1 : inVent(p) ? 2 : 0]));
      r.next += r.dt;
      if (r.fr.length > REC_FRAMES) { r.fr = r.fr.filter((f, i) => i % 2 === 0); r.dt *= 2; r.next = r.fr.length * r.dt; }
    }
    recHist() {
      this.rec.hist.push([this.time, this.ps.map((p) => this.room(p))]);
      if (this.rec.hist.length > REC_WINDOW + 10) this.rec.hist.shift();
    }
    // Událost [čas kola, druh, ...]: z zhasnutí, m porada, c věta z porady, v výsledek hlasování, s sabotáž, f oprava, l odchod, e konec
    recEvent(kind, ...args) {
      if (this.rec.ev.length < REC_EVENTS || kind === 'e') this.rec.ev.push([Math.round(this.time * 10) / 10, kind, ...args]);
    }
    ix(p) { return this.ps.indexOf(p); }
    // Kde robot doopravdy byl za posledních REC_WINDOW s kola: nejčastější místnost a všechny navštívené
    whereWas(p) {
      const i = this.ix(p), seen = new Map();
      for (const [t, rooms] of this.rec.hist) if (this.time - t <= REC_WINDOW) seen.set(rooms[i], (seen.get(rooms[i]) || 0) + 1);
      let top = '', most = 0;
      for (const [room, n] of seen) if (n > most) { top = room; most = n; }
      return { top, seen };
    }
    // Věta z porady do záznamu. Když v ní robot tvrdí, že byl v místnosti, kde nebyl, dostane značku „Nesedí“
    // (třetí údaj = kde doopravdy byl). truth = kde byl bot ve chvíli útoku, o které mluví (jeho obhajoba).
    // Při pochybnostech se nic neoznačí: člověk musí místnost za posledních REC_WINDOW s vůbec nenavštívit.
    recLine(p, text, truth) {
      const r = this.rec;
      if (r.lines >= REC_LINES || r.said >= REC_ALL_LINES) return;
      r.lines++; r.said++;
      const claim = claimedRoom(text);
      let wrong = '';
      if (claim && typeof truth === 'string') wrong = truth && !text.includes(truth) ? truth : '';
      else if (claim) { const w = this.whereWas(p); if (w.top && w.top !== claim && !w.seen.has(claim)) wrong = w.top; }
      this.recEvent('c', this.ix(p), cfg.cleanText(text, 100), wrong);
    }
    // Celý záznam kola. Jen po konci kola, jinak null (prozradil by role i polohy).
    replay() {
      if (this.state !== 'end') return null;
      const r = this.rec;
      return {
        v: 1, map: d.mapKey, mode: this.mode, len: Math.round(this.time * 10) / 10, dt: r.dt,
        ps: this.ps.map((p) => [p.id, p.look.name, p.look.color, p.role]), fr: r.fr, ev: r.ev,
      };
    }
    checkWin() {
      if (this.state !== 'play') return true;
      if (this.mode === 2) {
        const a = this.alive();
        if (a.length <= 1) this.end('solo', a.length ? a[0].look.name + ' svítí jako poslední robot!' : 'Zhasli všichni.', a.length ? a[0].id : null);
        else if (this.time >= this.cfg.timeLimit) {
          const top = a.slice().sort((x, y) => y.kills - x.kills);
          if (top[0].kills > top[1].kills) this.end('solo', 'Čas vypršel. Nejvíc zhasnutí má ' + top[0].look.name + '.', top[0].id);
          else this.end('draw', 'Čas vypršel a je remíza.');
        }
        return this.state !== 'play';
      }
      const s = this.sabs().length, o = this.others().length;
      if (this.mode === 1) {
        if (!s) this.end('crew', 'Lovec už není ve hře.');
        else if (!o) this.end('sab', 'Lovec zhasl všechny schovávače.');
        else if (this.progress() >= 1) this.end('crew', 'Schovávači opravili celou stanici.');
        else if (this.time >= this.cfg.timeLimit) this.end('crew', 'Schovávači vydrželi do konce času.');
        return this.state !== 'play';
      }
      if (!s) this.end('crew', 'Všichni sabotéři jsou pryč.');
      else if (s >= o) this.end('sab', 'Sabotérů je aspoň tolik jako ostatních.');
      else if (this.progress() >= 1) this.end('crew', 'Stanice je celá opravená.');
      return this.state !== 'play';
    }

    // ---------- požadavky hráčů (nic z nich se nebere jako pravda) ----------
    input(id, m) {
      const p = this.byId.get(id);
      if (!p || p.bot || !m || typeof m !== 'object') return;
      if (this.state === 'meeting') {
        if (m.t === 'vote') this.vote(p, m.id);
        else if (m.t === 'accuse') this.accuse(p, m.id);
        return;
      }
      if (this.state !== 'play') return;
      if (this.mode) {                                       // módy bez porad, sabotáží a průlezů
        if (m.t === 'act' && ['report', 'bell', 'sab', 'hatch', 'vent'].includes(m.a)) return;
        if (m.t === 'pos' && this.time < p.hold) { p.tp++; return; }   // Lovec čeká, než se ostatní schovají
      }
      // V průlezu jde jen přelézt jinam, vylézt nebo spustit sabotáž
      if (inVent(p)) {
        if (m.t !== 'act') return;
        if (m.a === 'vent') this.ventMove(p, m.to);
        else if (m.a === 'hatch') this.ventOut(p);
        else if (m.a === 'sab' && p.alive) this.sabotage(m.type);
        return;
      }
      if (m.t === 'pos') { if (!this.lift || this.lift.id !== id) applyMove(p, m); return; }
      if (m.t === 'work') { this.work(p, m.op, m.id); return; }
      if (m.t !== 'act' || (this.lift && this.lift.id === id)) return;
      switch (m.a) {
        case 'kill': this.kill(p); break;
        case 'report': { const b = this.bodyNear(p); if (b) this.startMeeting(p, b); break; }
        case 'bell': this.bell(p); break;
        case 'hatch': this.hatch(p); break;
        case 'lift': this.callLift(p); break;
        case 'ability': this.ability(p); break;
        case 'sab': if (p.team === 'sab' && p.alive) this.sabotage(m.type); break;
        default:
      }
    }
    bodyNear(p) { return p.alive ? this.bodies.find((b) => near(p, b, 3) && d.sees(p, b, 3)) : null; }

    // Minihry běží u hráče. Hostitel hlídá místo, pořadí a nejkratší možný čas.
    work(p, op, id) {
      const fix = id === 'fix';
      const spot = fix ? this.sab && p.alive && d.FIXES[this.sab.type] : d.STATIONS.find((s) => s.id === id);
      const allowed = spot && near(p, spot, 2.3) && (fix || (p.team === 'crew' && p.tasks.includes(id) && !p.done.includes(id)));
      if (!allowed) { p.work = null; return; }
      if (op === 'start') p.work = { id, at: this.time, type: fix ? this.sab.type : null };
      else if (op === 'done' && p.work && p.work.id === id && this.time - p.work.at >= (fix ? MIN_FIX : MIN_TASK)) {
        const type = p.work.type;
        p.work = null;
        if (fix) this.fixed(type, p); else this.finishTask(p, id);
      }
    }
    finishTask(p, id) {
      if (p.team !== 'crew' || !p.tasks.includes(id) || p.done.includes(id)) return;
      p.done.push(id);
      this.hook('task', { id: p.id, task: id });
      this.checkWin();
    }
    kill(k) {
      if (this.mode === 2) return this.fight(k);
      if (this.state !== 'play' || !k.alive || k.team !== 'sab' || k.killCd > 0 || inVent(k) || this.time < k.hold) return false;
      const v = this.others().filter((o) => near(k, o, this.cfg.killRange) && d.sees(k, o, this.cfg.killRange))
        .sort((a, b) => dist(k, a) - dist(k, b))[0];
      if (!v) return false;
      if (this.protectedBy(v)) {
        k.killCd = 3;
        this.say([k.id], 'Chrání ho světelná bóje!');
        return false;
      }
      k.killCd = this.mode === 1 ? Math.min(this.cfg.killCd, HIDE_KILL_CD) : this.cfg.killCd;
      this.zap(k, v);
      if (this.mode === 0) for (const w of this.others()) if (w.bot && this.visible(w, v, this.sight())) { w.sus[k.id] = 100; w.witness = k.id; }
      this.checkWin();
      return true;
    }
    // Zhasne robota v a nechá po něm tělo. k = kdo ho zhasl (null = mód hráče)
    zap(k, v) {
      v.alive = false;
      v.path = null;
      v.work = null;
      v.weapon = null;
      if (this.lift && this.lift.id === v.id) this.lift = null;
      if (inVent(v)) this.ventOut(v);
      if (k) k.kills++;
      // t = čas zhasnutí a where = kde kdo právě byl, jen pro boty na poradě (fast() z těla posílá jen polohu a oběť)
      const where = Object.fromEntries(this.alive().map((q) => [q.id, this.room(q)]));
      this.bodies.push({ id: 'b' + this.nextId++, victim: v.id, level: v.level, x: v.x, z: v.z, yaw: v.yaw, room: this.room(v), t: this.time, where });
      this.recEvent('z', k ? this.ix(k) : -1, this.ix(v), v.level, Math.round(v.x * 2), Math.round(v.z * 2));
      this.sound('zap', v, 8);
      // Animace zhasnutí u oběti: vzhled toho, kdo ji zhasl (zhaslý to stejně viděl na vlastní oči)
      this.events.push({ to: [v.id], ev: { k: 'zapped', by: k ? k.look : null } });
      this.say([v.id], this.mode === 2 && k ? 'Lucerna ti zhasla. Zhasl tě ' + k.look.name + '.'
        : 'Lucerna ti zhasla. Teď jsi signál, ale úkoly můžeš plnit dál.');
      this.hook('kill', { killer: k ? k.id : null, victim: v.id });
    }
    // ---------- Jiskrová bitva ----------
    itemCap() { return Math.max(3, Math.ceil(this.alive().length * 0.9)); }
    spawnItem() {
      const r = this.rng(), type = r < 0.5 ? 'wand' : r < 0.82 ? 'harpoon' : 'pulse';
      const at = d.randomPoint(this.rng);
      if (this.items.some((i) => near(i, at, 3))) return;
      this.items.push({ id: 'i' + this.nextId++, type, level: at.level, x: at.x, z: at.z });
    }
    // Vezme nástroj, když žádný nemá, když je lepší, nebo když je stejný (doplní použití)
    canTake(p, it) { return !p.weapon || it.type === p.weapon || W()[it.type].tier > W()[p.weapon].tier; }
    stepItems(dt) {
      this.itemT -= dt;
      if (this.itemT <= 0) { this.itemT = ITEM_EVERY; if (this.items.length < this.itemCap()) this.spawnItem(); }
      for (const p of this.alive()) {
        const it = this.items.find((i) => near(p, i, 1.4) && this.canTake(p, i));
        if (!it) continue;
        const w = W()[it.type];
        if (p.weapon === it.type) p.uses = Math.min(w.uses * 2, p.uses + w.uses);
        else { p.weapon = it.type; p.uses = w.uses; }
        this.items = this.items.filter((i) => i !== it);
        p.itemId = null;
        this.events.push({ to: [p.id], ev: { k: 'sound', name: 'good' } });
        this.say([p.id], 'Máš nástroj: ' + w.name + ' (' + p.uses + '×).');
      }
    }
    fight(k) {
      const w = k.weapon && W()[k.weapon];
      if (this.state !== 'play' || !k.alive || !w || k.killCd > 0 || this.time < BATTLE_CALM) return false;
      const hit = this.alive().filter((o) => o !== k && near(k, o, w.range) && d.sees(k, o, w.range)).sort((a, b) => dist(k, a) - dist(k, b));
      if (!hit.length) return false;
      k.killCd = w.cd;
      if (--k.uses <= 0) { k.weapon = null; k.uses = 0; }
      this.sound('ability', k, 12);
      for (const v of w.area ? hit : hit.slice(0, 1)) this.zap(k, v);
      this.checkWin();
      return true;
    }
    bell(p) {
      if (!p.alive || !near(p, d.BELL, 2.2) || p.bells < 1 || this.sab) return false;
      p.bells--;
      this.startMeeting(p, null);
      return true;
    }
    // Průlezy: sabotér vleze dovnitř (ostatní ho nevidí), může přelézt k jinému
    // průlezu ve stejné síti a odtamtud vylézt. Uvnitř je nejvýš VENT_MAX sekund.
    hatch(p) {
      if (inVent(p)) return this.ventOut(p);
      if (!p.alive || p.team !== 'sab' || p.hatchCd > 0 || this.state !== 'play') return false;
      const i = d.HATCHES.findIndex((q) => near(p, q, 1.6));
      if (i < 0) return false;
      if (this.lift && this.lift.id === p.id) return false;
      this.noticeHatch(p, d.HATCHES[i]);
      Object.assign(p, { vent: i, ventT: 0, ventHop: this.time + VENT_HOP, work: null, path: null });
      this.place(p, d.HATCHES[i]);
      return true;
    }
    ventMove(p, to) {
      if (!inVent(p) || !Number.isInteger(to) || !d.HATCHES[to] || to === p.vent || this.time < p.ventHop) return false;
      if (d.HATCHES[to].net !== d.HATCHES[p.vent].net) return false;
      p.vent = to;
      p.ventHop = this.time + VENT_HOP;
      this.place(p, d.HATCHES[to]);
      this.sound('clang', d.HATCHES[to], 4);
      return true;
    }
    ventOut(p) {
      if (!inVent(p)) return false;
      const h = d.HATCHES[p.vent];
      Object.assign(p, { vent: null, ventPlan: null, hatchCd: this.cfg.hatchCd });
      this.place(p, h);
      this.noticeHatch(p, h);
      return true;
    }
    // Bublinky a cinknutí poklopu. Boti, kteří to vidí, začnou podezírat.
    noticeHatch(p, h) {
      this.bubble(h, 4);
      this.sound('clang', h, 11);
      for (const w of this.others()) if (w.bot && this.visible(w, h, this.sight())) w.sus[p.id] = Math.max(w.sus[p.id] || 0, 90);
    }
    // Bot v průlezu: přeleze k náhodnému průlezu ve stejné síti a vyleze
    botVent(p) {
      if (!p.ventPlan) {
        const net = d.HATCHES[p.vent].net;
        const options = d.HATCHES.map((h, i) => i).filter((i) => i !== p.vent && d.HATCHES[i].net === net);
        p.ventPlan = { to: this.pick(options), at: this.time + 0.8 + this.rng() * 1.2 };
      }
      if (this.time < p.ventPlan.at) return;
      if (p.vent !== p.ventPlan.to) { this.ventMove(p, p.ventPlan.to); p.ventPlan.at = this.time + 0.6 + this.rng(); } else this.ventOut(p);
    }
    callLift(p) {
      // Zhaslý výtahem nejezdí: prázdný jedoucí výtah by živým prozradil, že někdo zhasl
      if (!d.LIFT || !p.alive || p.level > 1 || Math.hypot(p.x - d.LIFT.x, p.z - d.LIFT.z) > 1.5) return false;
      if (this.lift) { this.say([p.id], 'Výtah právě jede.'); return false; }
      this.lift = { id: p.id, from: p.level, to: 1 - p.level, t: 0 };
      p.work = null;
      this.sound('clang', p, 8);
      return true;
    }
    sabotage(type) {
      if (this.state !== 'play' || this.sab || this.time < this.sabReady || !Object.hasOwn(SABOTAGE, type)) return false;
      this.sab = { type, left: this.cfg.floodTime, drone: 0, fixers: [] };
      this.recEvent('s', type);
      this.sound('alarm');
      const f = d.FIXES[type], far = (p) => dist(p, f) + (p.level !== f.level ? 25 : 0);
      const delay = type === 'flood' ? 9 : 16;    // ať mají čas i lidé
      this.sab.fixers = this.others().filter((p) => p.bot).sort((a, b) => far(a) - far(b)).slice(0, 2)
        .map((p) => ({ id: p.id, at: this.time + delay }));
      return true;
    }
    // by = kdo ji opravil (nemusí být, třeba příkaz módu)
    fixed(type, by) {
      if (!this.sab || this.sab.type !== type) return;
      if (by) by.fixes++;
      this.sab = null;
      this.recEvent('f', type);
      this.sabReady = this.time + this.cfg.sabCd;
      for (const p of this.ps) p.fixing = false;
      this.sound('good');
      this.say(null, 'Sabotáž je opravená.');
    }
    ability(p) {
      const info = this.roles[p.role];
      if (this.state !== 'play' || !p.alive || p.abCd > 0 || !info.ability) return false;
      const at = { level: p.level, x: p.x, z: p.z };
      if (info.custom) {                                   // schopnost vlastní role řeší kód módu
        p.abCd = info.abilityCd || this.cfg.abilityCd;
        this.sound('ability', p, 10);
        this.hook('ability', { id: p.id });
        return true;
      }
      if (p.role === 'sonar') {
        if (this.sab && this.sab.type === 'noise') { this.say([p.id], 'Signál je rušený.'); return false; }
        p.until = this.time + 8;
      } else if (p.role === 'mech') {
        if (!this.sab || this.sab.drone) { this.say([p.id], 'Teď není co opravovat.'); return false; }
        this.sab.drone = this.time + DRONE_TIME;
        this.sab.pilot = p;
        this.say(null, 'Opravný dron vyrazil!');
      } else if (p.role === 'keeper') {
        this.fx.push({ k: 'buoy', ...at, r: 4.5, until: this.time + 18 });
      } else if (p.role === 'bio') {
        p.until = this.time + 9;
        this.tick.bio = 0;
      } else if (p.role === 'ink') {
        this.fx.push({ k: 'ink', ...at, r: 5, until: this.time + 9 });
      } else if (p.role === 'echo') {
        const look = this.pick(this.alive().filter((o) => o !== p));
        const path = d.findPath(at, this.pick(d.STATIONS.filter((s) => dist(s, p) > 8)));
        this.decoys.push({ id: 'x' + this.nextId++, lookId: look.id, ...at, yaw: p.yaw, path, until: this.time + 14 });
      }
      p.abCd = this.cfg.abilityCd;
      this.sound('ability', p, 10);
      return true;
    }
    // Hráč odešel: robota převezme autopilot, ať kolo může pokračovat.
    takeover(id) {
      const p = this.byId.get(id);
      if (!p || p.bot) return;
      Object.assign(p, { bot: true, work: null, path: null, then: null, wait: 1 });
      if (this.state === 'end') return;
      this.recEvent('l', this.ix(p));
      if (this.lift && this.lift.id === id) { this.place(p, { level: this.lift.from, x: d.LIFT.x, z: d.LIFT.z }); this.lift = null; }
      if (inVent(p)) this.ventOut(p);
      this.say(null, p.look.name + ' odešel ze hry, robota převzal autopilot.');
      if (this.meeting && p.alive && !Object.hasOwn(this.meeting.votes, id)) this.meeting.bots.push({ id, at: this.meeting.t + 2 + this.rng() * 3 });
      this.checkWin();
    }

    // ---------- boti ----------
    go(p, target, then, wait) {
      const path = d.findPath(p, target);
      if (!path) { Object.assign(p, { path: null, wait: 1, then: null }); return false; }
      Object.assign(p, { path, goal: target, then: then || null, arrive: wait || 0.2, wait: 0 });
      return true;
    }
    walk(p, left, dt) {
      while (p.path && p.path.length && left > 0) {
        const q = p.path[0], dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz);
        if (len > 0.01) {
          const k = Math.min(1, left / len);
          p.x += dx * k; p.z += dz * k;
          p.level = d.levelAt(p.level, p.x, p.z);
          this.turn(p, Math.atan2(-dx, -dz), dt);
          left -= len * k;
          if (k < 1) return;
        }
        p.level = q.level;
        p.path.shift();
      }
    }
    turn(p, to, dt) {
      const diff = Math.atan2(Math.sin(to - p.yaw), Math.cos(to - p.yaw));
      p.yaw += diff * Math.min(1, dt * 9);
    }
    chooseGoal(p) {
      const rng = this.rng;
      const job = this.sab && p.team !== 'sab' && this.sab.fixers.find((f) => f.id === p.id && this.time >= f.at);
      if (job) {
        const type = this.sab.type;
        if (p.role === 'mech' && this.ability(p)) { p.wait = 1; return; }
        p.fixing = true;
        this.go(p, d.FIXES[type], () => { p.fixing = false; this.fixed(type, p); }, 3.5);
        return;
      }
      if (p.team === 'solo' && p.pearl) { this.go(p, p.pearl, null, 2 + rng() * 3); return; }
      const todo = p.team === 'crew' ? p.tasks.filter((t) => !p.done.includes(t)) : [];
      const id = todo.length ? todo[0] : this.pick(d.STATIONS).id;
      // Kdo nemá úkoly, u pultu jen předstírá práci
      this.go(p, d.STATIONS.find((s) => s.id === id), todo.length ? () => this.finishTask(p, id) : null,
        todo.length ? 5 + rng() * 5 : 2 + rng() * 5);
    }
    updateBot(p, dt) {
      if (p.path) {
        const flooded = this.sab && this.sab.type === 'flood' && d.areaAt(p.level, p.x, p.z) === d.FLOOD_AREA;
        this.walk(p, BOT_SPEED * this.cfg.speed * this.speedOf(p) * (flooded ? 0.5 : 1) * dt, dt);
        if (p.path && !p.path.length) { p.path = null; p.wait = p.arrive; p.atGoal = p.goal; }
        return;
      }
      if (p.atGoal && p.atGoal.px !== undefined) this.turn(p, Math.atan2(p.x - p.atGoal.px, p.z - p.atGoal.pz), dt);
      p.wait -= dt;
      if (p.wait > 0) return;
      const then = p.then;
      p.then = null; p.atGoal = null;
      if (then) then();
      if (this.state === 'play' && p.alive && !p.path) this.chooseGoal(p);
    }
    think() {
      const range = this.sight();
      for (const p of this.alive()) {
        if (!p.bot || !p.alive) continue;
        for (const o of this.alive()) if (o !== p && !inVent(o) && this.visible(p, o, range)) p.seen[o.id] = { t: this.time, room: this.room(o) };
        for (const o of this.decoys) if (o.lookId !== p.id && this.visible(p, o, range)) p.seen[o.lookId] = { t: this.time, room: this.room(o) };
        if (this.roles[p.role].custom && this.roles[p.role].ability && p.abCd <= 0 && this.rng() < 0.02) this.ability(p);   // boti zkoušejí schopnost vlastní role
        if (this.mode === 1) { if (p.team === 'sab') this.thinkHunter(p); else this.thinkHider(p); if (this.state !== 'play') return; continue; }
        if (this.mode === 2) { this.thinkFighter(p); if (this.state !== 'play') return; continue; }
        if (p.team === 'sab') { this.thinkSab(p); if (this.state !== 'play') return; continue; }
        const body = this.bodies.find((b) => this.visible(p, b, range * 0.7));
        if (body) { this.startMeeting(p, body); return; }
        if (p.role === 'keeper' && p.abCd <= 0 && this.rng() < 0.03 && this.others().some((o) => o !== p && near(p, o, 4))) this.ability(p);
        if (this.sab && !p.fixing && this.sab.fixers.some((f) => f.id === p.id && this.time >= f.at)) { p.then = null; p.wait = 0; this.chooseGoal(p); }
      }
    }
    thinkSab(p) {
      if (!this.sab && this.time > this.sabReady + 6 && this.rng() < 0.03) this.sabotage(this.pick(Object.keys(SABOTAGE)));
      if (p.role === 'echo' && p.abCd <= 0 && this.rng() < 0.02) this.ability(p);
      if (p.killCd > 0) { p.prey = null; return; }
      const all = this.others();
      const alone = (v) => !all.some((o) => o !== v && (this.visible(o, v, 9) || this.visible(o, p, 9)));
      const prey = all.filter((v) => near(p, v, 14) && !this.protectedBy(v) && alone(v)).sort((a, b) => dist(p, a) - dist(p, b))[0];
      if (!prey) { p.prey = null; return; }
      if (near(p, prey, this.cfg.killRange - 0.2) && this.kill(p)) {
        p.prey = null;
        if (this.state !== 'play') return;
        if (p.role === 'ink') this.ability(p);
        const h = d.HATCHES.find((q) => near(p, q, 12));
        if (h && this.rng() < 0.7) this.go(p, h, () => this.hatch(p), 0.3);
        else this.go(p, this.pick(d.STATIONS.filter((s) => s.level !== p.level || dist(s, p) > 18)), null, 3);
        return;
      }
      if (p.prey !== prey || this.time > p.repath) {
        p.prey = prey;
        p.repath = this.time + 0.7;
        this.go(p, { level: prey.level, x: prey.x, z: prey.z }, null, 0.2);
      }
    }
    // Na schovávanou: Lovec honí nejbližšího viditelného schovávače, nikoho nešetří
    thinkHunter(p) {
      if (this.time < p.hold) { p.path = null; p.wait = 0.5; return; }
      const prey = this.others().filter((v) => near(p, v, 16) && this.visible(p, v, this.sight()) && !this.protectedBy(v))
        .sort((a, b) => dist(p, a) - dist(p, b))[0];
      if (!prey) { p.prey = null; return; }
      if (near(p, prey, this.cfg.killRange - 0.2) && this.kill(p)) { p.prey = null; return; }
      if (p.prey !== prey || this.time > p.repath) {
        p.prey = prey;
        p.repath = this.time + 0.7;
        this.go(p, { level: prey.level, x: prey.x, z: prey.z }, null, 0.2);
      }
    }
    // Schovávač plní úkoly, a když uvidí Lovce blízko, uteče od něj
    thinkHider(p) {
      const h = this.sabs().find((o) => near(p, o, 8) && this.visible(p, o, this.sight()));
      if (!h || this.time < p.flee) return;
      p.flee = this.time + 3;
      const away = d.STATIONS.filter((s) => (s.level !== h.level || dist(s, h) > 12) && dist(s, p) < dist(s, h))
        .sort((a, b) => dist(p, a) - dist(p, b))[0] || this.pick(d.STATIONS);
      p.work = null;
      const todo = p.tasks.filter((t) => !p.done.includes(t));
      this.go(p, away, todo.includes(away.id) ? () => this.finishTask(p, away.id) : null, todo.includes(away.id) ? 5 : 1);
    }
    // Jiskrová bitva: bez nástroje jde pro nejbližší, s nástrojem honí soupeře
    thinkFighter(p) {
      if (!p.weapon) {
        const it = this.items.filter((i) => this.canTake(p, i)).sort((a, b) => this.far(p, a) - this.far(p, b))[0];
        if (it && p.itemId !== it.id) { p.itemId = it.id; this.go(p, it, null, 0.2); }
        return;
      }
      const w = W()[p.weapon];
      const foe = this.alive().filter((o) => o !== p && near(p, o, 16) && this.visible(p, o, this.sight()))
        .sort((a, b) => dist(p, a) - dist(p, b))[0];
      if (!foe) { p.prey = null; return; }
      if (near(p, foe, w.range - 0.2) && d.sees(p, foe, w.range) && this.fight(p)) { p.prey = null; return; }
      if (p.prey !== foe || this.time > p.repath) {
        p.prey = foe;
        p.repath = this.time + 0.7;
        this.go(p, { level: foe.level, x: foe.x, z: foe.z }, null, 0.2);
      }
    }
    far(a, b) { return dist(a, b) + (a.level !== b.level ? 25 : 0); }

    // ---------- porada ----------
    startMeeting(by, body) {
      if (this.state !== 'play' || this.mode) return;   // módy Na schovávanou a Jiskrová bitva nemají porady
      this.recHist();                                   // kde kdo stál ve chvíli porady (než se přesunou ke stolu)
      this.rec.lines = 0;
      this.recEvent('m', this.ix(by), body ? this.ix(this.byId.get(body.victim)) : -1);
      this.state = 'meeting';
      const pick = (a) => this.pick(a), said = [];
      const suspect = (id, n, except) => {
        for (const p of this.others()) if (p.bot && p !== except && p.id !== id) p.sus[id] = (p.sus[id] || 0) + n;
      };
      const defended = [];
      const defend = (id, by) => {
        if (defended.includes(id)) return;
        defended.push(id);
        said.push(...this.defend(this.byId.get(id), body, by, suspect));
      };
      for (const p of cfg.shuffle(this.alive().filter((q) => q.bot), this.rng)) {
        const recent = Object.entries(p.seen).filter(([id, s]) => this.time - s.t < 30 && this.byId.get(id).alive);
        const name = (id) => this.byId.get(id).look.name;
        if (p.team === 'sab') {
          const target = pick(this.others());
          if (body && this.rng() < 0.45) {
            said.push([p, 'Podezření: ' + target.look.name + '. Pohyb poblíž: ' + body.room + '.']);
            suspect(target.id, 14, p);
          } else said.push([p, 'Záznam: ' + pick(d.STATIONS.map((s) => d.byId[s.area].name)) + '. Bez závad.']);
        } else if (p.witness && this.byId.get(p.witness).alive) {
          said.push([p, 'POZOR! Záznam útoku. Útočník: ' + name(p.witness) + '!']);
          suspect(p.witness, 50, p);
          defend(p.witness, p);
        } else {
          // Kdo byl v místnosti zhaslého robota právě ve chvíli útoku (body.t)
          const atKill = body && Object.entries(p.seen).filter(([id, s]) => id !== body.victim && this.byId.get(id).alive
            && s.room === body.room && Math.abs(s.t - body.t) < 6).sort((a, b) => Math.abs(a[1].t - body.t) - Math.abs(b[1].t - body.t))[0];
          const close = body && recent.find(([, s]) => s.room === body.room);
          if (atKill) {
            said.push([p, 'Záznam: ' + name(atKill[0]) + ' byl ve chvíli útoku tady: ' + body.room + '.']);
            suspect(atKill[0], 22, null);
            defend(atKill[0], p);
          } else if (close) {
            said.push([p, 'Záznam: ' + name(close[0]) + ', místo: ' + body.room + '.']);
            suspect(close[0], 12, null);
          } else if (recent.length) said.push([p, 'Záznam: ' + this.room(p) + '. Poblíž: ' + name(pick(recent)[0]) + '.']);
          else said.push([p, 'Záznam: ' + this.room(p) + '. Nikdo poblíž.']);
        }
      }
      const humans = this.alive().some((p) => !p.bot);
      const left = humans ? this.cfg.meetTime : Math.min(18, this.cfg.meetTime);
      this.meeting = {
        by: by.id, victim: body ? body.victim : null, room: body ? body.room : '', left, t: 0, votes: {}, log: [], accused: [],
        said, next: 1, done: false, out: null, suspect, body, defended,     // body a další jen pro boty, slow() je neposílá
        claims: [], told: [], guessed: false,
        bots: this.alive().filter((p) => p.bot).map((p) => ({ id: p.id, at: left * (0.3 + this.rng() * 0.4) })),
      };
      this.sab = null; this.lift = null;
      this.bodies = []; this.fx = []; this.decoys = []; this.trail = [];
      this.sabReady = Math.max(this.sabReady, this.time + 20);
      this.ps.forEach((p, i) => {
        Object.assign(p, { vent: null, ventPlan: null });
        this.place(p, d.SPAWNS[i]);
        Object.assign(p, { then: null, atGoal: null, wait: 1 + this.rng() * 3, prey: null, fixing: false, until: 0 });
        p.killCd = Math.max(p.killCd, this.cfg.killCd * 0.6);
      });
      this.sound('bell');
    }
    // truth = kde bot doopravdy byl, když se brání (jen pro záznam kola)
    line(p, text, ghost, truth) {
      const log = this.meeting.log;
      log.push([p.id, p.look.name, text, ghost ? 1 : 0]);
      if (log.length > 24) log.shift();
      if (!ghost) this.recLine(p, text, truth);         // chat zhaslých patří jen jim, do záznamu nejde
    }
    // Text už je vyčištěný v room.js. Zhaslí si píšou jen mezi sebou.
    chat(id, text) {
      const p = this.byId.get(id);
      if (!p || !this.meeting) return;
      this.line(p, text, !p.alive);
      if (p.alive && !this.meeting.done) this.answer(p, text);
    }
    // Boti na poradě poslouchají: „byl jsem v…“ potvrdí nebo vyvrátí svědek, na „kde“ odpoví oslovený bot (jinak dva náhodní)
    // a na „kdo“ řekne svůj tip ten, kdo má největší podezření. Každá odpověď padne za poradu jen jednou, ať chat nezahltí.
    answer(p, text) {
      const m = this.meeting, ws = words(text), claim = claimedRoom(text), out = [];
      if (claim) {
        if (!m.claims.includes(p.id)) { m.claims.push(p.id); out.push(...this.checkClaim(p, claim)); }
      } else if (ws.includes('kde')) {
        const free = this.alive().filter((o) => o.bot && !m.told.includes(o.id)), named = free.filter((o) => saysName(ws, o.look.name));
        for (const o of named.length ? named : this.alive().some((q) => saysName(ws, q.look.name)) ? [] : cfg.shuffle(free, this.rng).slice(0, 2)) {
          m.told.push(o.id);
          out.push(...this.tellWhere(o, p));
        }
      } else if (ws.includes('kdo') && !m.guessed) {
        m.guessed = true;
        const tips = this.others().filter((o) => o.bot).flatMap((o) => Object.entries(o.sus)
          .filter(([id, n]) => n >= 15 && this.byId.get(id).alive).map(([id, n]) => [n, o, id])).sort((a, b) => b[0] - a[0]);
        const any = this.others().filter((o) => o.bot);
        if (tips.length) out.push([tips[0][1], 'Nejvíc podezírám: ' + this.byId.get(tips[0][2]).look.name + '.']);
        else if (any.length) out.push([this.pick(any), 'Nevím. Nic podezřelého jsem neviděl.']);
      }
      if (!out.length) return;
      m.said.unshift(...out);
      m.next = Math.min(m.next, 1.2);
    }
    // Tvrzení hráče o místě proti tomu, co bot viděl v posledních vteřinách. Kdo tam opravdu byl, toho nikdo neobviní.
    checkClaim(p, claim) {
      const w = this.others().filter((o) => o.bot && o !== p && Object.hasOwn(o.seen, p.id) && this.time - o.seen[p.id].t <= REC_WINDOW)
        .sort((a, b) => b.seen[p.id].t - a.seen[p.id].t);
      const yes = w.find((o) => o.seen[p.id].room === claim);
      if (yes) {
        for (const o of this.others()) if (o.bot && o.sus[p.id] && o.witness !== p.id) o.sus[p.id] = Math.max(0, o.sus[p.id] - 12);
        return [[yes, 'Sedí to. ' + p.look.name + ' tam byl, viděl jsem ho.']];
      }
      if (!w.length || this.whereWas(p).seen.has(claim)) return [];
      this.meeting.suspect(p.id, 20, null);
      return [[w[0], 'To nesedí! ' + p.look.name + ' byl tady: ' + w[0].seen[p.id].room + '.']];
    }
    // Bot řekne, kde byl. Vychází z obhajoby, takže sabotér může zalhat a svědek ho opravit.
    tellWhere(o, asker) {
      const m = this.meeting;
      if (m.defended.includes(o.id)) return [[o, 'Už jsem to říkal. Nemám co skrývat.']];
      m.defended.push(o.id);
      const lines = m.body ? this.defend(o, m.body, asker, m.suspect) : [];
      if (!lines.length) { const { top } = this.whereWas(o); return top ? [Object.assign([o, 'Byl jsem tady: ' + top + '.'], { real: top })] : []; }
      lines[0][1] = lines[0][1].replace('Já ne! ', '').replace('Byl jsem tam,', 'Byl jsem tady: ' + m.body.room + ',');
      return lines;
    }
    accuse(p, id) {
      const m = this.meeting, o = this.byId.get(id);
      if (!m || m.done || !p.alive || !o || !o.alive || o === p || m.accused.includes(p.id)) return;
      m.accused.push(p.id);
      this.line(p, 'Podezírám: ' + o.look.name + '!');
      m.suspect(o.id, 24, p);
      // Obviněný bot odpoví hned jako další
      if (o.bot && !m.defended.includes(o.id)) {
        m.defended.push(o.id);
        m.said.unshift(...this.defend(o, m.body, p, m.suspect));
        m.next = Math.min(m.next, 1);
      }
    }
    // Obviněný bot se brání: řekne, kde byl ve chvíli útoku. Posádka mluví pravdu. Sabotér, který byl
    // v místnosti útoku, to napůl přizná a napůl zalže. Kdo ho tam viděl, lež prozradí a ostatní mu uvěří.
    // Věta s místem má navíc .real = kde bot doopravdy byl (jen pro záznam kola, hráči ho na poradě nedostanou).
    defend(o, body, by, suspect) {
      if (!o || !o.bot || !o.alive) return [];
      if (!body) return [[o, 'Já ne! Plnil jsem úkoly.']];
      const real = body.where && Object.hasOwn(body.where, o.id) ? body.where[o.id] : null;
      if (!real) return [];
      if (real !== body.room) return [Object.assign([o, 'Já ne! Byl jsem tady: ' + real + '.'], { real })];
      if (o.team !== 'sab' || this.rng() < 0.5) return [[o, 'Byl jsem tam, ale nic jsem neudělal.']];
      const rooms = [...new Set(d.STATIONS.map((s) => d.byId[s.area].name))].filter((n) => n !== body.room);
      if (!rooms.length) return [[o, 'Byl jsem tam, ale nic jsem neudělal.']];
      const out = [Object.assign([o, 'Já ne! Byl jsem tady: ' + this.pick(rooms) + '.'], { real })];
      const saw = (w) => !!w && w.bot && w.alive && w !== o && w.team !== 'sab' && Object.hasOwn(w.seen, o.id)
        && w.seen[o.id].room === body.room && Math.abs(w.seen[o.id].t - body.t) < 6;
      const w = saw(by) ? by : this.alive().find(saw);
      if (w) {
        out.push([w, 'To nesedí! ' + o.look.name + ' byl ve chvíli útoku tady: ' + body.room + '.']);
        suspect(o.id, 20, null);
      }
      return out;
    }
    // id = koho vyhlasovat, null = pro nikoho
    vote(p, id) {
      const m = this.meeting;
      if (!m || m.done || !p.alive || Object.hasOwn(m.votes, p.id)) return false;
      if (id !== null && !(this.byId.has(id) && this.byId.get(id).alive)) return false;
      m.votes[p.id] = id;
      if (this.alive().every((q) => Object.hasOwn(m.votes, q.id))) m.left = Math.min(m.left, 0.6);
      return true;
    }
    botVote(p) {
      const list = this.alive().filter((o) => o !== p), votes = Object.values(this.meeting.votes);
      if (p.team === 'sab') {
        const top = list.filter((o) => o.team !== 'sab').map((o) => [votes.filter((v) => v === o.id).length, o.id]).sort((a, b) => b[0] - a[0])[0];
        this.vote(p, top && top[0] > 0 ? top[1] : null);
      } else {
        const top = list.map((o) => [(p.sus[o.id] || 0) + this.rng() * 8, o.id]).sort((a, b) => b[0] - a[0])[0];
        this.vote(p, top && top[0] >= 26 ? top[1] : null);
      }
    }
    stepMeeting(dt) {
      const m = this.meeting;
      m.t += dt; m.left -= dt;
      if (m.done) {
        if (m.left > 0) return;
        this.meeting = null;
        this.state = 'play';
        for (const p of this.ps) for (const id in p.sus) p.sus[id] *= 0.6;
        this.checkWin();
        return;
      }
      m.next -= dt;
      if (m.next <= 0 && m.said.length) {
        m.next = 1.5;
        const said = m.said.shift();
        this.line(said[0], said[1], false, said.real);
      }
      for (const b of m.bots) {
        const p = this.byId.get(b.id);
        if (m.t >= b.at && p.alive && !Object.hasOwn(m.votes, b.id)) this.botVote(p);
      }
      if (m.left > 0) return;
      const tally = new Map();
      for (const v of Object.values(m.votes)) tally.set(v, (tally.get(v) || 0) + 1);
      const order = [...tally].sort((a, b) => b[1] - a[1]);
      const tie = order.length > 1 && order[0][1] === order[1][1];
      m.out = order.length && !tie ? order[0][0] : null;
      m.done = true;
      m.left = 5;
      this.recEvent('v', m.out ? this.ix(this.byId.get(m.out)) : tie ? -2 : -1);    // -2 remíza, -1 nikdo
      for (const p of this.ps) if (Object.hasOwn(m.votes, p.id) && m.votes[p.id] && this.byId.get(m.votes[p.id]).team === 'sab' && p.team !== 'sab') p.hits++;
      if (m.out) {
        this.byId.get(m.out).alive = false;
        for (const p of this.ps) { delete p.sus[m.out]; if (p.witness === m.out) p.witness = null; }
      }
    }

    // ---------- krok simulace ----------
    step(dt) {
      if (this.state === 'meeting') { this.stepMeeting(dt); return; }
      if (this.state !== 'play') return;
      this.time += dt;
      this.record();
      const flood = this.sab && this.sab.type === 'flood';
      for (const p of this.ps) {
        p.killCd = Math.max(0, p.killCd - dt);
        p.abCd = Math.max(0, p.abCd - dt);
        p.hatchCd = Math.max(0, p.hatchCd - dt);
        if (inVent(p) && (p.ventT += dt) > VENT_MAX) this.ventOut(p);
        refill(p, dt, this.cfg.speed * this.speedOf(p) * (flood && d.areaAt(p.level, p.x, p.z) === d.FLOOD_AREA ? 0.6 : 1));
      }
      if (this.mod && this.mod.runtime) {
        this.modT -= dt;
        if (this.modT <= 0) { this.modT = 1; this.hook('tick', {}); }
        this.modCommands();
        if (this.state !== 'play') return;
      }
      if (this.lift) {
        const p = this.byId.get(this.lift.id);
        this.lift.t += dt / LIFT_TIME;
        if (this.lift.t >= 1) { const to = this.lift.to; this.lift = null; this.place(p, { level: to, x: d.LIFT.x, z: d.LIFT.z }); }
      }
      for (const p of this.ps) if (p.bot && p.alive && this.state === 'play' && this.time >= p.hold) { if (inVent(p)) this.botVent(p); else this.updateBot(p, dt); }
      if (this.state !== 'play') return;
      this.fx = this.fx.filter((f) => f.until > this.time);
      this.decoys = this.decoys.filter((x) => x.until > this.time);
      for (const x of this.decoys) this.walk(x, BOT_SPEED * this.cfg.speed * dt, dt);
      if (this.mode === 0) this.stepPearls();
      if (this.mode === 2) this.stepItems(dt);
      if (this.mode) this.checkWin();
      if (this.state !== 'play') return;

      this.tick.trail -= dt;
      if (this.tick.trail <= 0) {
        this.tick.trail = 0.5;
        this.trail = this.trail.filter((t) => this.time - t.t < 12);
        for (const p of this.alive()) {
          if (!p.last || dist(p, p.last) > 0.7 || p.last.level !== p.level) {
            if (p.last && dist(p, p.last) < 6) p.walked += dist(p, p.last);     // delší skok = výtah nebo přesun na poradu
            p.last = { level: p.level, x: p.x, z: p.z };
            this.trail.push({ ...p.last, t: this.time, id: p.id });
          }
        }
      }
      this.tick.bio -= dt;
      if (this.tick.bio <= 0) {
        this.tick.bio = 1;
        for (const p of this.ps) if (p.role === 'bio' && !p.bot && p.alive && p.until > this.time) {
          // Stopy mají barvu robota, takže Biolog pozná, kdo kudy šel
          const pts = this.trail.filter((t) => t.id !== p.id && near(t, p, 16)).slice(-90).map((t) => [t.level, r2(t.x), r2(t.z), t.id]);
          this.events.push({ to: [p.id], ev: { k: 'trail', pts } });
        }
      }
      this.tick.think -= dt;
      if (this.tick.think <= 0) { this.tick.think = 0.3; this.think(); }
      if (this.state !== 'play' || !this.sab) return;
      if (this.sab.drone && this.time >= this.sab.drone) { this.fixed(this.sab.type, this.sab.pilot); return; }
      if (this.sab.type === 'flood') {
        this.sab.left -= dt;
        if (this.sab.left <= 0) this.end('sab', 'Voda zaplavila stanici.');
      }
    }
    stepPearls() {
      for (const p of this.ps) {
        if (p.team !== 'solo' || !p.alive) continue;
        if (!p.pearl && this.time >= p.pearlAt) p.pearl = d.randomPoint(this.rng);
        if (p.pearl && near(p, p.pearl, 1.4)) {
          p.pearl = null;
          p.pearlAt = this.time + PEARL_PAUSE;
          p.pearls++;
          this.events.push({ to: [p.id], ev: { k: 'sound', name: 'good' } });
          if (p.pearls >= this.cfg.pearls) { this.end('solo', 'Lovec perel posbíral všechny perly.', p.id); return; }
        }
      }
    }

    // ---------- pohledy: jen to, co smí hráč vědět ----------
    slow(id) {
      const p = this.byId.get(id), m = this.meeting;
      if (!p) return null;
      const out = {
        state: this.state, result: this.result,
        you: {
          role: p.role, alive: p.alive, tasks: p.team === 'crew' ? p.tasks : [], done: p.done, bells: p.bells,
          mates: p.team === 'sab' ? this.ps.filter((o) => o !== p && o.team === 'sab').map((o) => o.id) : [],
          pearls: p.team === 'solo' ? p.pearls : 0,
          pearl: p.alive && p.pearl ? { level: p.pearl.level, x: p.pearl.x, z: p.pearl.z } : null,
          kills: this.mode === 2 ? p.kills : 0,
        },
        mode: this.mode,
        // Na schovávanou: Lovce znají všichni
        hunters: this.mode === 1 ? this.ps.filter((o) => o.team === 'sab').map((o) => o.id) : [],
        meeting: null,
        // Vlastní mód: jméno a popis vlastních rolí (seznam rolí je veřejný, kdo je má, ne)
        mod: this.mod ? this.mod.spec.name : null,
        modRoles: this.mod ? Object.fromEntries(this.mod.spec.roles.map((r) => [r.key, cfg.cleanRoleInfo(r)])) : null,
      };
      if (m) {
        out.meeting = {
          by: m.by, victim: m.victim, room: m.room, done: m.done, out: m.out,
          outTeam: m.done && m.out && this.cfg.reveal ? this.byId.get(m.out).team : null,
          alive: this.alive().map((o) => o.id), voted: Object.keys(m.votes), accused: m.accused.includes(id),
          votes: m.done ? m.votes : null,               // hlasy jsou tajné až do konce
          log: m.log.filter((l) => !l[3] || !p.alive),
        };
      }
      return out;
    }
    fast(id) {
      const p = this.byId.get(id);
      if (!p) return null;
      const pack = (o, eid, lookId, ghost) => [eid, lookId, o.level, r2(o.x), r2(this.heightOf(o, eid)), r2(o.z), r2(o.yaw), ghost ? 1 : 0];
      const ps = [];
      for (const o of this.ps) {
        if (o === p || dist(o, p) > VIEW_RANGE) continue;
        if (o.alive && inVent(o)) continue;                    // v průlezu není vidět
        if (o.alive) ps.push(pack(o, o.id, o.id, false));
        else if (!p.alive && !o.bot) ps.push(pack(o, o.id, o.id, true));
      }
      for (const x of this.decoys) if (dist(x, p) < VIEW_RANGE) ps.push(pack(x, x.id, x.lookId, false));
      return {
        y: [p.tp, p.level, r2(p.x), r2(this.heightOf(p, id)), r2(p.z)],
        cd: [p.killCd, p.abCd, p.hatchCd, this.sab ? 0 : Math.max(0, this.sabReady - this.time), Math.max(0, p.until - this.time)].map((v) => Math.round(v * 10) / 10),
        ps,
        b: this.bodies.filter((b) => dist(b, p) < VIEW_RANGE).map((b) => [b.id, b.victim, b.level, r2(b.x), r2(b.z), r2(b.yaw)]),
        // Jen efekty v dohledu, jinak by upravený klient viděl, kde kdo použil schopnost
        fx: this.fx.filter((f) => dist(f, p) < VIEW_RANGE).map((f) => [f.k, f.level, r2(f.x), r2(f.z), f.r]),
        sb: this.sab ? [this.sab.type, Math.ceil(this.sab.left), this.sab.drone ? 1 : 0] : null,
        lf: this.lift ? [this.lift.from, r2(this.liftY()), this.lift.id === id ? 1 : 0] : null,
        pr: Math.round(this.progress() * 1000) / 1000,
        ml: this.meeting ? Math.max(0, Math.ceil(this.meeting.left)) : 0,
        pg: p.role === 'sonar' && p.alive && p.until > this.time && !(this.sab && this.sab.type === 'noise')
          // Sonar ukáže i barvu robota (přelud se tváří jako ten, koho napodobuje) a zhaslé roboty
          ? [...this.alive().filter((o) => o !== p && !inVent(o)).map((o) => [o.level, Math.round(o.x), Math.round(o.z), o.id]),
            ...this.decoys.map((o) => [o.level, Math.round(o.x), Math.round(o.z), o.lookId]),
            ...this.bodies.map((b) => [b.level, Math.round(b.x), Math.round(b.z), '']) ] : null,
        // Vlastní průlez, ve kterém hráč je (jinak null)
        vn: inVent(p) ? p.vent : null,
        vt: inVent(p) ? Math.max(0, Math.ceil(VENT_MAX - p.ventT)) : 0,
        // Módy: zbývající čas, start Lovce / klid na začátku, vlastní nástroj a nástroje poblíž
        tl: this.mode ? Math.max(0, Math.ceil(this.cfg.timeLimit - this.time)) : 0,
        hd: this.mode ? Math.max(0, Math.ceil((this.mode === 1 ? HIDE_HEAD : BATTLE_CALM) - this.time)) : 0,
        wp: this.mode === 2 && p.weapon ? [p.weapon, p.uses] : null,
        it: this.mode === 2 ? this.items.filter((i) => near(p, i, VIEW_RANGE)).map((i) => [i.id, i.type, i.level, r2(i.x), r2(i.z)]) : null,
        // Pootevřené poklopy jen tam, kam hráč dohlédne
        ha: d.HATCHES.map((h, i) => i).filter((i) => {
          const h = d.HATCHES[i];
          return this.ps.some((o) => o !== p && o.vent === i) && near(p, h, 20) && d.sees(p, h, 20);
        }),
      };
    }
    liftY() {
      const k = this.lift.t * this.lift.t * (3 - 2 * this.lift.t);
      return d.baseY(this.lift.from) + (d.baseY(this.lift.to) - d.baseY(this.lift.from)) * k;
    }
    heightOf(o, eid) { return this.lift && this.lift.id === eid ? this.liftY() : d.heightAt(o.level, o.x, o.z); }
  }

  root.H9 = Object.assign(H9, { Sim, applyMove, refill, SABOTAGE, fixRoom, sabotageText, claimedRoom });
  if (typeof module !== 'undefined' && module.exports) module.exports = { Sim, applyMove, refill, SABOTAGE, sabotageText, claimedRoom };
})(typeof window !== 'undefined' ? window : globalThis);
