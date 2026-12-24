// Zátěžový test: tisíce kol s náhodným nastavením a s „hráči“, kteří chodí, hrají i schválně zlobí.
// Spuštění ve složce hlubina9:  node tests/zatez.js [počet kol] [první číslo kola]
// Každé kolo má číslo (semínko). Když něco najde, stejné kolo zopakuje  node tests/zatez.js 1 ČÍSLO
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

if (isMainThread) {
  const total = Math.max(1, Number(process.argv[2]) || 1000), first = Number(process.argv[3]) || 1;
  const threads = Math.min(total, Math.max(1, Math.min(3, require('os').cpus().length - 1)));
  const sum = { rounds: 0, wins: {}, meetings: 0, kills: 0, messages: 0, maxBytes: 0, seconds: 0, bad: [] }, t0 = Date.now();
  let open = threads;
  for (let i = 0; i < threads; i++) {
    const w = new Worker(__filename, { workerData: { total, first, i, threads } });
    w.on('message', (r) => {
      for (const k of ['rounds', 'meetings', 'kills', 'messages', 'seconds']) sum[k] += r[k];
      for (const k in r.wins) sum.wins[k] = (sum.wins[k] || 0) + r.wins[k];
      sum.maxBytes = Math.max(sum.maxBytes, r.maxBytes);
      sum.bad.push(...r.bad);
    });
    w.on('error', (e) => { sum.bad.push('vlákno spadlo: ' + e.stack); });
    w.on('exit', () => {
      if (--open) return;
      const groups = new Map();
      for (const b of sum.bad) { const key = b.replace(/^kolo \d+: /, '').replace(/[\d.]+/g, '#'); groups.set(key, [...(groups.get(key) || []), b]); }
      for (const list of groups.values()) console.log('CHYBA ' + list.length + '×  ' + list[0]);
      console.log('Kol ' + sum.rounds + ', výhry ' + JSON.stringify(sum.wins) + ', porad ' + sum.meetings + ', zhasnutí ' + sum.kills
        + ', zpráv ' + sum.messages + ', největší ' + sum.maxBytes + ' B, herní čas ' + Math.round(sum.seconds / 3600) + ' h, trvalo '
        + Math.round((Date.now() - t0) / 1000) + ' s');
      console.log(sum.bad.length ? 'NEPROŠLO: ' + sum.bad.length + ' chyb' : 'Prošlo bez chyby');
      process.exitCode = sum.bad.length ? 1 : 0;
    });
  }
} else {
  const d = require('../js/data.js'), cfg = require('../js/config.js');
  require('../js/sim.js');
  const { Room } = require('../js/room.js');
  d.buildNav();
  const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const { total, first, i: me, threads } = workerData;
  const out = { rounds: 0, wins: {}, meetings: 0, kills: 0, messages: 0, maxBytes: 0, seconds: 0, bad: [] };
  const JUNK = [null, 1, 'x', [], {}, { t: 5 }, { t: 'look' }, { t: 'pos' }, { t: 'pos', tp: 1, x: NaN, z: 0, yaw: 0 }, { t: 'pos', tp: 1, x: 1e9, z: -1e9, yaw: Infinity },
    { t: 'chat', text: {} }, { t: 'vote', id: {} }, { t: 'vote', id: '__proto__' }, { t: 'accuse', id: 'constructor' }, { t: 'work', op: 'done', id: '__proto__' },
    { t: 'act', a: 'sab', type: 'constructor' }, { t: 'act', a: 'vent', to: -1 }, { t: 'act', a: 'vent', to: 1e9 }, { t: 'act', a: 'kill' }, { t: 'launch' }, { t: 'settings', saboteurs: 3 }];
  const WORDS = ['ahoj', 'byl jsem v Dílně', 'já jsem byl v Čerpadla', 'kdo to byl?', 'Ž'.repeat(200), '\u202e<b>x</b>', 'jsem jsem jsem', '   ', '😀'.repeat(80)];

  // Klíče, které nesmí prozradit nic navíc (role, záznam, čas zhasnutí)
  const SLOW = new Set(['state', 'result', 'you', 'mode', 'hunters', 'meeting', 'mod', 'modRoles']);
  const FAST = new Set(['t', 'y', 'cd', 'ps', 'b', 'fx', 'sb', 'lf', 'pr', 'ml', 'pg', 'vn', 'vt', 'tl', 'hd', 'wp', 'it', 'ha']);
  const MEET = new Set(['by', 'victim', 'room', 'done', 'out', 'outTeam', 'alive', 'voted', 'accused', 'votes', 'log']);

  function round(seed) {
    const rng = seeded(seed * 7919 + 13), r = (n) => Math.floor(rng() * n), pick = (a) => a[r(a.length)];
    const fail = (text) => { throw new Error(text); };
    const settings = {};
    for (const s of cfg.SETTINGS) if (rng() < 0.6) settings[s.key] = s.min + rng() * (s.max - s.min);
    if (rng() < 0.55) settings.mode = 0;
    let room = null, humans = 1 + r(rng() < 0.5 ? 1 : 10);
    const state = {}, rp = {};
    const send = (id, m) => {
      out.messages++;
      const text = JSON.stringify(m), size = Buffer.byteLength(text), sim = room.sim;
      if (size > out.maxBytes) out.maxBytes = size;
      if (size >= 16000) fail('zpráva ' + m.t + ' má ' + size + ' B');
      if (/NaN|Infinity/.test(text) || (m.t === 'f' && sim && /null/.test(JSON.stringify([m.y, m.ps, m.b, m.cd])))) fail('neplatné číslo ve zprávě ' + m.t);
      if (m.t === 'rp') { if (sim.state !== 'end') fail('přehrání odešlo před koncem'); (rp[id] = rp[id] || []).push(m); return; }
      if (m.t === 'f' && sim) for (const k in m) if (!FAST.has(k)) fail('nečekané pole ve fast: ' + k);
      if (m.t !== 's') return;
      state[id] = m;
      if (!m.game) return;
      const g = m.game, p = sim.byId.get(id);
      for (const k in g) if (!SLOW.has(k)) fail('nečekané pole ve slow: ' + k);
      if (g.meeting) for (const k in g.meeting) if (!MEET.has(k)) fail('nečekané pole v poradě: ' + k);
      if (g.meeting && !g.meeting.done && g.meeting.votes) fail('hlasy prozrazené před koncem');
      if (g.state !== 'end' && g.result) fail('výsledek před koncem');
      if (p.team !== 'sab' && g.you.mates.length) fail('posádka vidí sabotéry');
      if (p.alive && g.meeting && g.meeting.log.some((l) => l[3])) fail('živý vidí chat zhaslých');
    };
    room = new Room(send, settings, rng);
    for (let i = 0; i < humans; i++) if (room.join('h' + i, { name: 'H' + i, color: r(14), hat: r(20) }, i === 0) !== null) break;
    humans = room.members.size;
    for (let i = 1; i < humans; i++) room.message('h' + i, { t: 'ready', on: true });
    const own = rng() < 0.25;
    if (own) room.setMap(d.sampleMap());
    if (!room.startNow()) { if (room.total() >= cfg.MIN_PLAYERS) fail('kolo nezačalo: ' + room.startProblem()); return null; }
    const s = room.sim, brains = {}, rude = rng() < 0.3;
    for (let i = 0; i < humans; i++) brains['h' + i] = { path: null, wait: rng() * 4, job: null };
    let last = s.state, wasAlive = s.alive().length, steps = 0, stuck = 0;

    // Jeden tah „člověka“: chodí po cestě jako opravdový klient, plní úkoly, používá role a občas zlobí
    const play = (id, dt) => {
      const p = s.byId.get(id), b = brains[id];
      if (!room.members.has(id)) return;
      if (rude && rng() < 0.05) room.message(id, pick(JUNK));
      if (s.state === 'meeting') {
        if (rng() < 0.01) room.message(id, { t: 'chat', text: pick(WORDS) });
        if (rng() < 0.01) room.message(id, { t: 'accuse', id: pick(s.ps).id });
        if (rng() < 0.01) room.message(id, { t: 'vote', id: rng() < 0.3 ? null : pick(s.ps).id });
        b.path = null; b.job = null; b.wait = rng() * 2;
        return;
      }
      if (s.state !== 'play') return;
      if (rng() < 0.03) room.message(id, { t: 'act', a: 'kill' });
      if (rng() < 0.01) room.message(id, { t: 'act', a: 'ability' });
      if (rng() < 0.004) room.message(id, { t: 'act', a: pick(['report', 'bell', 'hatch', 'lift']) });
      if (rng() < 0.004) room.message(id, { t: 'act', a: 'sab', type: pick(['lights', 'flood', 'noise']) });
      if (p.vent !== null) { if (rng() < 0.05) room.message(id, rng() < 0.5 ? { t: 'act', a: 'hatch' } : { t: 'act', a: 'vent', to: r(d.HATCHES.length) }); return; }
      if (b.path && b.path.length) {
        const q = b.path[0], dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), step = Math.min(len, 4.1 * s.cfg.speed * dt);
        if (len < 0.05) { b.path.shift(); return; }
        const tp = p.tp, k = step / len;
        room.message(id, { t: 'pos', tp, x: p.x + dx * k, z: p.z + dz * k, yaw: 0 });
        if (p.tp !== tp) b.path = null;
        return;
      }
      if ((b.wait -= dt) > 0) return;
      if (b.job) {
        room.message(id, { t: 'work', op: 'done', id: b.job });
        b.job = null; b.wait = rng() * 2; return;
      }
      const near = d.STATIONS.find((q) => q.level === p.level && Math.hypot(q.x - p.x, q.z - p.z) < 1.5 && p.tasks.includes(q.id) && !p.done.includes(q.id));
      const fix = s.sab && d.FIXES[s.sab.type];
      if (fix && fix.level === p.level && Math.hypot(fix.x - p.x, fix.z - p.z) < 1.5) { room.message(id, { t: 'work', op: 'start', id: 'fix' }); b.job = 'fix'; b.wait = 3 + rng() * 3; return; }
      if (near && p.team === 'crew') { room.message(id, { t: 'work', op: 'start', id: near.id }); b.job = near.id; b.wait = 3 + rng() * 8; return; }
      const body = s.bodies.find((q) => q.level === p.level && Math.hypot(q.x - p.x, q.z - p.z) < 3);
      if (body && rng() < 0.7) room.message(id, { t: 'act', a: 'report' });
      const todo = p.tasks.filter((t) => !p.done.includes(t));
      const to = fix && rng() < 0.5 ? fix : todo.length && p.team === 'crew' ? d.STATIONS.find((q) => q.id === todo[0]) : pick(d.STATIONS.concat(d.HATCHES));
      b.path = d.findPath(p, to);
      if (!b.path) { b.wait = 1; if (++stuck > 200) fail('hráč se nemá jak dostat k ' + (to.id || 'průlezu')); }
    };

    while (s.state !== 'end' && steps++ < 60000) {
      for (let i = 0; i < humans; i++) play('h' + i, 0.05);
      if (humans > 1 && rng() < 0.00015) { const id = 'h' + (1 + r(humans - 1)); room.leave(id); }
      room.tick(0.05);
      if (s.state === 'meeting' && last !== 'meeting') out.meetings++;
      last = s.state;
      const alive = s.alive().length;
      if (alive > wasAlive) fail('zhaslý ožil');
      wasAlive = alive;
      if (steps % 20) continue;
      if (s.time > 3600) fail('kolo trvá přes hodinu');
      for (const p of s.ps) {
        if (![p.x, p.z, p.yaw, p.killCd, p.abCd, p.budget].every(Number.isFinite)) fail('robot má neplatné číslo');
        if (p.alive && !d.walkable(p.level, p.x, p.z)) fail('robot mimo stanici ' + p.level + ' ' + p.x.toFixed(2) + ' ' + p.z.toFixed(2));
        if (p.alive && p.vent === null && !(s.lift && s.lift.id === p.id) && d.blocked(p.level, p.x, p.z, 0.05)) fail((p.bot ? 'bot' : 'hráč') + ' ve zdi ' + p.level + ' ' + p.x.toFixed(2) + ' ' + p.z.toFixed(2));
        if (p.done.length !== new Set(p.done).size || p.done.some((t) => !p.tasks.includes(t))) fail('úkol splněný dvakrát nebo cizí');
        if (p.bells < 0 || p.uses < 0) fail('záporný počet');
      }
      if (s.progress() < 0 || s.progress() > 1) fail('postup mimo 0–1');
    }
    if (s.state !== 'end') fail('kolo neskončilo, mód ' + s.mode + ', čas ' + Math.round(s.time) + ', stav ' + s.state);
    const w = s.result.winner;
    if (!['crew', 'sab', 'solo', 'draw'].includes(w)) fail('divný vítěz ' + w);
    if (w === 'solo' && s.result.soloId && !s.byId.has(s.result.soloId)) fail('vítěz neexistuje');
    for (let i = 0; i < 50; i++) room.tick(0.05);
    for (const id of room.members.keys()) if (!cfg.cleanReplay(rp[id] || [])) fail('přehrání se nedá přečíst');
    out.wins[w] = (out.wins[w] || 0) + 1;
    out.kills += s.ps.reduce((n, p) => n + p.kills, 0);
    out.seconds += s.time;
    room.toLobby();
    if (room.sim || room.roster.length) fail('návrat do přípravny nefunguje');
    room.tick(0.3);
    return w;
  }

  for (let n = me; n < total; n += threads) {
    try { if (round(first + n)) out.rounds++; } catch (e) { out.bad.push('kolo ' + (first + n) + ': ' + e.message + (e instanceof TypeError || e instanceof RangeError ? '\n' + e.stack : '')); }
    d.load(null);
  }
  parentPort.postMessage(out);
}
