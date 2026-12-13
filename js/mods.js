// HLUBINA 9 – vlastní módy hráčů (okénko „+ Kód“).
// Kód hráče běží v odděleném Web Workeru: nevidí stránku, účet, úložiště ani síť.
// Do hry pošle jen popis módu a příkazy. Ty hostitel ověří (cfg.cleanMod, Sim.modCommands).
(function () {
  'use strict';
  const H9 = window.H9, cfg = H9.cfg, d = H9.data;
  const MAX_CODE = 20000, START_MS = 1500, STUCK_MS = 3000;

  // Spustí se ve workeru před kódem hráče. Odebere vše, čím by šlo něco poslat ven nebo číst úložiště.
  const PRELUDE = String.raw`'use strict';
const __post = self.postMessage.bind(self);
(() => {
  const ban = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'Worker',
    'SharedWorker', 'BroadcastChannel', 'WebTransport', 'navigator', 'location', 'Request', 'Response', 'cookieStore', 'storage'];
  for (const k of ban) {
    for (let o = self; o; o = Object.getPrototypeOf(o)) {
      try { if (Object.getOwnPropertyDescriptor(o, k)) Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch (e) { try { delete o[k]; } catch (e2) { /* nic */ } }
    }
  }
})();
const __spec = { roles: [], settings: {} }, __on = {}, __cmd = [];
let __snap = { time: 0, players: [] };
const __id = (v) => (v && typeof v === 'object' ? v.id : v);
const __norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
const __role = (r) => (typeof r === 'string' && __spec.roles.some((x) => __norm(x.id) === __norm(r)) ? 'm_' + __norm(r) : r);
const mod = Object.freeze({
  name(t) { __spec.name = String(t); }, desc(t) { __spec.desc = String(t); },
  base(n) { __spec.base = n; }, mode(n) { __spec.base = n; },
  settings(o) { Object.assign(__spec.settings, o); },
  role(r) { __spec.roles.push(r); },
  on(name, fn) { if (typeof fn === 'function') (__on[name] = __on[name] || []).push(fn); },
});
const game = Object.freeze({
  say(text) { __cmd.push(['say', null, String(text)]); },
  tell(p, text) { __cmd.push(['say', __id(p), String(text)]); },
  kill(p) { __cmd.push(['kill', __id(p)]); },
  revive(p) { __cmd.push(['revive', __id(p)]); },
  move(p, station) { __cmd.push(['move', __id(p), station]); },
  speed(p, x) { __cmd.push(['speed', __id(p), +x]); },
  cooldown(p, kind, s) { __cmd.push(['cooldown', __id(p), kind, +s]); },
  setRole(p, r) { __cmd.push(['role', __id(p), __role(r)]); },
  task(p) { __cmd.push(['task', __id(p)]); },
  weapon(p, type) { __cmd.push(['weapon', __id(p), type]); },
  win(who, text) { __cmd.push(['win', __id(who), String(text || '')]); },
  players() { return __snap.players.map((p) => ({ ...p })); },
  alive() { return __snap.players.filter((p) => p.alive).map((p) => ({ ...p })); },
  player(id) { const p = __snap.players.find((q) => q.id === __id(id)); return p ? { ...p } : null; },
  time() { return __snap.time; },
  random() { return Math.random(); },
  pick(list) { return list[Math.floor(Math.random() * list.length)]; },
  stations: Object.freeze(__STATIONS),
});
self.onmessage = (m) => {
  const ev = m.data;
  if (!ev || ev.t !== 'ev') return;
  __snap = ev.data;
  for (const fn of __on[ev.name] || []) {
    try { fn({ ...ev.data, players: game.players() }); } catch (e) { __post({ t: 'log', msg: String(e && e.message || e) }); }
  }
  __post({ t: 'cmd', list: __cmd.splice(0, 200) });
};
`;

  function source(code) {
    const stations = JSON.stringify(d.STATIONS.map((s) => s.id));
    return PRELUDE.replace('__STATIONS', stations) +
      '\ntry {\n(function (mod, game) {\n' + code + '\n})(mod, game);\n' +
      "__post({ t: 'spec', spec: { ...__spec, hooks: Object.keys(__on), roles: __spec.roles.map((r) => ({ ...r, ability: r.ability || '' })) } });\n" +
      "} catch (e) { __post({ t: 'error', msg: String(e && e.message || e) }); }\n";
  }
  function spawn(code) {
    const url = URL.createObjectURL(new Blob([source(code)], { type: 'text/javascript' }));
    try { return new Worker(url); } finally { URL.revokeObjectURL(url); }
  }

  // Spustí kód a vrátí popis módu: { spec } nebo { error }
  function compile(code) {
    return new Promise((resolve) => {
      if (typeof code !== 'string' || !code.trim()) { resolve({ error: 'Okénko je prázdné.' }); return; }
      if (code.length > MAX_CODE) { resolve({ error: 'Kód je moc dlouhý (nejvýš ' + MAX_CODE + ' znaků).' }); return; }
      let w;
      try { w = spawn(code); } catch (e) { resolve({ error: 'Kód se nepodařilo spustit.' }); return; }
      const done = (r) => { clearTimeout(timer); w.terminate(); resolve(r); };
      const timer = setTimeout(() => done({ error: 'Kód běží moc dlouho (nemáš v něm nekonečnou smyčku?).' }), START_MS);
      w.onerror = (e) => { e.preventDefault(); done({ error: 'Chyba v kódu: ' + cfg.cleanText(e.message || 'neznámá', 160) }); };
      w.onmessage = (m) => {
        const msg = m.data || {};
        if (msg.t === 'error') done({ error: 'Chyba v kódu: ' + cfg.cleanText(msg.msg, 160) });
        else if (msg.t === 'spec') {
          const spec = cfg.cleanMod(msg.spec);
          done(spec ? { spec } : { error: 'Kód nepopsal žádný mód.' });
        }
      };
    });
  }

  // Běh módu během jednoho kola u hostitele. onProblem(text) se zavolá, když kód spadne nebo se zasekne.
  const running = new Set();
  function runtime(code, onProblem) {
    let w = null, queue = [], pending = 0, since = 0, dead = false, warned = 0;
    try { w = spawn(code); } catch (e) { return null; }
    const stop = () => { if (!dead) { dead = true; w.terminate(); running.delete(rt); } };
    w.onerror = (e) => { e.preventDefault(); if (Date.now() - warned > 5000) { warned = Date.now(); onProblem('Chyba v kódu módu: ' + cfg.cleanText(e.message || '', 100)); } };
    w.onmessage = (m) => {
      const msg = m.data || {};
      if (msg.t === 'cmd') {
        pending = Math.max(0, pending - 1);
        since = performance.now();
        if (Array.isArray(msg.list)) queue.push(...msg.list.slice(0, 200).filter(Array.isArray));
        if (queue.length > 400) queue = queue.slice(-400);
      } else if (msg.t === 'log' && Date.now() - warned > 5000) {
        warned = Date.now();
        onProblem('Chyba v kódu módu: ' + cfg.cleanText(msg.msg, 100));
      }
    };
    const rt = {
      emit(name, data) {
        if (dead) return;
        if (pending > 0 && performance.now() - since > STUCK_MS) { stop(); onProblem('Kód módu přestal odpovídat, mód se pro toto kolo vypnul.'); return; }
        if (!pending) since = performance.now();
        pending++;
        w.postMessage({ t: 'ev', name, data });
      },
      drain() { const out = queue; queue = []; return out; },
      stop,
    };
    running.add(rt);
    return rt;
  }
  const stopAll = () => { for (const rt of [...running]) rt.stop(); };

  // ---------- uložený mód (jen v tomhle prohlížeči) ----------
  const KEY = 'hlubina9-mod';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* bez ukládání */ } };
  let active = null;      // { code, spec }

  const EXAMPLE = `// Příklad: Nákaza. Kdo je zhasnutý Nakaženým, hned se probudí jako Nakažený.
mod.name('Nákaza');
mod.desc('Nakažení nezhasínají napořád, ale nakazí. Posádka musí dodělat úkoly.');
mod.base(0);                          // 0 Klasika, 1 Na schovávanou, 2 Jiskrová bitva
mod.settings({ killCd: 20, speed: 1.25 });
mod.role({ id: 'medik', name: 'Medik', team: 'crew', count: 1, color: 0x7dffb0, icon: 'heart',
  desc: 'Schopností oživíš náhodného zhaslého robota.', ability: 'Oživit', abilityCd: 40 });

mod.on('start', () => game.say('Pozor, na stanici se šíří nákaza!'));
mod.on('kill', (e) => {
  const killer = game.player(e.killer);
  if (killer && killer.team === 'sab') {
    game.revive(e.victim);
    game.setRole(e.victim, 'sab');
    game.tell(e.victim, 'Byl jsi nakažen! Teď hraješ za sabotéry.');
  }
});
mod.on('ability', (e) => {
  const dead = e.players.filter((p) => !p.alive);
  if (dead.length) { const p = game.pick(dead); game.revive(p.id); game.say(p.name + ' se zase rozsvítil!'); }
  else game.tell(e.id, 'Nikoho není potřeba oživit.');
});`;

  H9.mods = {
    MAX_CODE, EXAMPLE, compile, runtime, stopAll,
    saved: () => (typeof load().code === 'string' ? load().code : ''),
    active: () => active,
    // Zapne mód (po úspěšném compile). on = false ho vypne, kód zůstane uložený.
    setActive(code, spec) { active = spec ? { code, spec } : null; save({ code, on: !!spec }); },
    wasOn: () => !!load().on,
    // Pro místnost: { spec, start() } nebo null
    forRoom(onProblem) {
      if (!active) return null;
      const { code, spec } = active;
      return { spec, start: () => runtime(code, onProblem) };
    },
  };
})();
