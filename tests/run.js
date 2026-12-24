// Testy pravidel bez prohlížeče. Spuštění ve složce hlubina9:  node tests/run.js
'use strict';
const d = require('../js/data.js');
const cfg = require('../js/config.js');
const { Sim, SABOTAGE, sabotageText, claimedRoom } = require('../js/sim.js');
const { Room } = require('../js/room.js');
d.buildNav();

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { failed++; console.log('CHYBA ' + name + '\n      ' + e.message); }
}
const ok = (v, text) => { if (!v) throw new Error(text || 'podmínka neplatí'); };
const eq = (a, b, text) => ok(JSON.stringify(a) === JSON.stringify(b), (text || 'neshoda') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const put = (p, at) => Object.assign(p, { level: at.level, x: at.x, z: at.z, budget: 5 });

// Kolo samých „lidí“ (nehýbou se) s rolemi v daném pořadí
function makeSim(roles, change) {
  const members = roles.map((_, i) => ({ id: 'p' + i, look: cfg.cleanLook({ name: 'R' + i }), bot: false }));
  const s = new Sim(cfg.cleanSettings({ killCd: 20, ...change }), members, { rng: seeded(7) });
  s.ps.forEach((p, i) => {
    Object.assign(p, { role: roles[i], team: cfg.ROLES[roles[i]].team, killCd: 0, abCd: 0 });
    put(p, d.STATIONS[i]);
  });
  return s;
}
const run = (s, t) => { for (let i = 0; i < t / 0.05; i++) s.step(0.05); };

console.log('Mapa');
test('všechna důležitá místa jsou volná a dosažitelná', () => {
  const pts = [...d.STATIONS, ...Object.values(d.FIXES), ...d.HATCHES, ...d.SPAWNS];
  for (const p of pts) ok(!d.blocked(p.level, p.x, p.z, 0.36), 'zablokované místo ' + JSON.stringify(p));
  for (const a of pts) for (const b of pts) {
    if (a === b) continue;
    const path = d.findPath(a, b);
    ok(path, 'není cesta');
    let L = a.level, x = a.x, z = a.z;
    for (const w of path) { ok(d.trace(L, x, z, w.x, w.z, 0.3) === w.level, 'cesta vede zdí'); ({ level: L, x, z } = w); }
  }
});
test('přípravna je průchozí a oddělená od stanice', () => {
  for (const p of [...d.LOBBY_SPAWNS, ...Object.values(d.LOBBY)]) {
    ok(!d.blocked(2, p.x, p.z, 0.36), 'zablokované místo ' + JSON.stringify(p));
    ok(d.findPath(d.LOBBY_SPAWNS[0], p), 'není cesta');
  }
  ok(!d.findPath(d.LOBBY_SPAWNS[0], d.SPAWNS[0]), 'z přípravny vede cesta do stanice');
});

console.log('Role a nastavení');
test('rozdání rolí drží počty a hra nikdy neskončí hned', () => {
  for (let n = 4; n <= 10; n++) for (let k = 0; k < 60; k++) {
    const rng = seeded(n * 100 + k + 1), raw = {};
    for (const s of cfg.SETTINGS) raw[s.key] = s.min + rng() * (s.max - s.min);
    raw.mode = 0;
    const s = cfg.cleanSettings(raw), ids = Array.from({ length: n }, (_, i) => 'p' + i);
    const deal = Object.values(cfg.dealRoles(ids, s, rng)), team = (t) => deal.filter((r) => cfg.ROLES[r].team === t).length;
    ok(deal.length === n && deal.every((r) => cfg.ROLES[r]), 'chybí role');
    eq(team('sab'), Math.min(s.saboteurs, cfg.maxSaboteurs(n)), 'počet sabotérů');
    ok(team('sab') < n - team('sab') && team('crew') >= 2, 'nehratelné složení');
    for (const r in cfg.ROLE_KEYS) ok(deal.filter((x) => x === r).length <= s[cfg.ROLE_KEYS[r]], 'moc rolí ' + r);
  }
});
test('trénink dá každou roli, i když je v nastavení vypnutá', () => {
  for (const role in cfg.ROLES) for (let n = 4; n <= 10; n++) {
    const ids = Array.from({ length: n }, (_, i) => 'p' + i);
    const mode = cfg.roleMode(role);
    const deal = cfg.dealRoles(ids, cfg.cleanSettings({ mode }), seeded(n), { id: 'p1', role });
    eq(deal.p1, role);
    ok(Object.values(deal).every((r) => cfg.roleMode(r) === mode), 'role z jiného módu');
    const sabs = Object.values(deal).filter((r) => cfg.ROLES[r].team === 'sab').length;
    if (mode === 2) eq(sabs, 0); else ok(sabs >= 1 && sabs < n - sabs, 'špatný počet sabotérů');
  }
});
test('nesmyslné nastavení a vzhled se opraví', () => {
  const s = cfg.cleanSettings({ killCd: 1e9, saboteurs: -5, speed: 'rychle', meetTime: NaN, tasks: Infinity, zlo: 1 });
  eq([s.killCd, s.saboteurs, s.speed, s.meetTime, s.tasks, s.zlo], [90, 1, 1, 60, 8, undefined]);
  for (const bad of [null, 5, 'x', [], { color: 99, hat: -1, mark: 1.5, name: {} }]) {
    const l = cfg.cleanLook(bad);
    ok(l.name === 'Robot' && l.color === 0 && l.hat === 0 && l.mark === 0);
  }
  const name = cfg.cleanText('  a' + String.fromCharCode(0, 0x202e, 0x200b) + 'b' + 'x'.repeat(500), 12);
  ok(Array.from(name).length <= 12 && !/\p{C}/u.test(name), 'špatné znaky ve jméně');
});

console.log('Pravidla');
test('zhasnout smí jen sabotér, zblízka a po čekání', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']), [k, v, w] = s.ps;
  put(k, { level: v.level, x: v.x + 1, z: v.z });
  k.killCd = 5; ok(!s.kill(k), 'zabil během čekání');
  k.killCd = 0; ok(!s.kill(w), 'zabila posádka');
  put(k, { level: v.level, x: v.x + 6, z: v.z }); ok(!s.kill(k), 'zabil z dálky');
  put(k, { level: v.level, x: v.x + 1, z: v.z }); s.input('p0', { t: 'act', a: 'kill', id: 'p3' });
  ok(!v.alive && s.ps[3].alive && s.bodies.length === 1 && k.killCd === 20);
  ok(!s.kill(k));
});
test('sabotéři se nezhasínají navzájem a znají se', () => {
  const s = makeSim(['sab', 'ink', 'crew', 'crew', 'crew', 'crew']);
  put(s.ps[0], { level: s.ps[1].level, x: s.ps[1].x + 1, z: s.ps[1].z });
  ok(!s.kill(s.ps[0]) && s.ps[1].alive);
  eq(s.slow('p0').you.mates, ['p1']);
  eq(s.slow('p2').you.mates, []);
});
test('hráč nedostane cizí role, úkoly, hlasy ani zhaslé roboty', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'pearl', 'crew']);
  put(s.ps[0], { level: s.ps[1].level, x: s.ps[1].x + 1, z: s.ps[1].z });
  s.kill(s.ps[0]);
  ok(!JSON.stringify(s.slow('p2')).match(/[:\[,]"(sab|pearl)"(?!:)/), 'prozrazená role');
  s.ps.forEach((p) => put(p, d.SPAWNS[0]));
  ok(!s.fast('p2').ps.some((e) => e[0] === 'p1'), 'prozrazený zhaslý robot');
  ok(!JSON.stringify(s.fast('p2')).match(/role|team/));
  s.startMeeting(s.ps[2], null);
  s.vote(s.ps[2], 'p0');
  eq(s.slow('p3').meeting.votes, null);
});
test('úkol chce správné místo, začátek a čas', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']), p = s.ps[1];
  const st = d.STATIONS.find((q) => p.tasks.includes(q.id));
  put(p, st);
  const send = (op, id = st.id) => s.input('p1', { t: 'work', op, id });
  send('done'); ok(!p.done.length, 'bez začátku');
  send('start'); send('done'); ok(!p.done.length, 'moc rychle');
  send('start'); run(s, 1.5); put(p, d.BELL); send('done'); ok(!p.done.length, 'z dálky');
  put(p, st); send('start'); run(s, 1.5); send('done'); eq(p.done, [st.id]);
  send('start'); run(s, 1.5); send('done'); eq(p.done.length, 1);
  put(s.ps[0], st); s.ps[0].tasks = [st.id];
  s.input('p0', { t: 'work', op: 'start', id: st.id }); run(s, 1.5); s.input('p0', { t: 'work', op: 'done', id: st.id });
  eq(s.ps[0].done, []);
});
test('teleport, běh zdí a nesmyslné souřadnice hostitel odmítne', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew']), p = s.ps[1];
  put(p, d.SPAWNS[0]);
  const x = p.x, z = p.z;
  const move = (nx, nz, tp = p.tp) => s.input('p1', { t: 'pos', tp, x: nx, z: nz, yaw: 0 });
  move(x + 15, z); eq([p.x, p.z, p.tp], [x, z, 2], 'teleport');
  p.budget = 5; move(x, z + 3); eq([p.x, p.z], [x, z], 'skrz zeď');
  for (const bad of [NaN, Infinity, '1', null, undefined]) move(bad, z);
  eq([p.x, p.z], [x, z], 'nesmysl');
  const old = p.tp; p.budget = 5; move(x + 0.3, z, old - 1); eq(p.x, x, 'stará zpráva');
  move(x + 0.3, z); ok(Math.abs(p.x - x - 0.3) < 1e-9, 'poctivý krok');
  for (let i = 0; i < 200; i++) move(p.x + (i % 2 ? 0.3 : -0.3), z);
  ok(p.budget < 0.31, 'rychlost není omezená');
});
test('průlezy: jen sabotér, schová se, přeleze jen ve své síti a vyleze', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew']), h = d.HATCHES[0], k = s.ps[0];
  put(s.ps[1], h); ok(!s.hatch(s.ps[1]), 'posádka vlezla do průlezu');
  put(k, h); s.input('p0', { t: 'act', a: 'hatch' }); eq(k.vent, 0, 'nevlezl');
  put(s.ps[1], { level: h.level, x: h.x + 2, z: h.z });
  ok(!s.fast('p1').ps.some((e) => e[0] === 'p0'), 'sabotér v průlezu je vidět');
  ok(s.fast('p1').ha.includes(0), 'poklop není pootevřený');
  put(s.ps[2], d.STATIONS.find((q) => q.level !== h.level));
  ok(!s.fast('p2').ha.length, 'pootevřený poklop vidí i ten, kdo na něj nedohlédne');
  ok(!JSON.stringify(s.fast('p1')).includes('"vn":0'), 'cizí průlez prozrazen');
  const east = d.HATCHES.findIndex((q) => q.net !== h.net), west = d.HATCHES.findIndex((q, i) => i > 0 && q.net === h.net);
  run(s, 0.6);
  s.input('p0', { t: 'act', a: 'vent', to: east }); eq(k.vent, 0, 'přelezl do jiné sítě');
  for (const bad of [-1, 99, 'x', null, 1.5, '__proto__']) s.input('p0', { t: 'act', a: 'vent', to: bad });
  eq(k.vent, 0, 'nesmysl prošel');
  s.input('p0', { t: 'act', a: 'vent', to: west }); eq([k.vent, k.level], [west, d.HATCHES[west].level]);
  const x = k.x;
  k.budget = 5; s.input('p0', { t: 'pos', tp: k.tp, x: x + 0.3, z: k.z, yaw: 0 }); eq(k.x, x, 'v průlezu jde chodit');
  put(s.ps[3], { level: k.level, x: k.x + 0.8, z: k.z }); k.killCd = 0;
  s.input('p0', { t: 'act', a: 'kill' }); ok(s.ps[3].alive, 'z průlezu jde zhasínat');
  s.input('p0', { t: 'act', a: 'hatch' }); eq(k.vent, null); ok(k.hatchCd > 0 && !s.hatch(k), 'bez čekání');
  k.hatchCd = 0; put(k, d.HATCHES[west]); s.hatch(k); run(s, 26); eq(k.vent, null, 'v průlezu se dá zůstat napořád');
  s.startMeeting(s.ps[1], null); eq(k.vent, null);
});
test('výtah převeze hráče a cestou ho nejde posunout', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew']), p = s.ps[1];
  put(p, { level: 1, x: d.LIFT.x, z: d.LIFT.z });
  s.input('p1', { t: 'act', a: 'lift' });
  run(s, 1);
  s.input('p1', { t: 'pos', tp: p.tp, x: p.x + 0.5, z: p.z, yaw: 0 });
  eq(p.x, d.LIFT.x);
  run(s, 2); eq([p.level, s.lift], [0, null]);
});
test('zatopení hru ukončí, oprava ji zachrání', () => {
  let s = makeSim(['sab', 'crew', 'crew', 'crew'], { floodTime: 30, sabCd: 15 });
  run(s, 10);
  s.input('p1', { t: 'act', a: 'sab', type: 'flood' }); ok(!s.sab, 'sabotáž od posádky');
  s.input('p0', { t: 'act', a: 'sab', type: 'constructor' }); ok(!s.sab, 'neznámá sabotáž');
  s.input('p0', { t: 'act', a: 'sab', type: 'flood' }); ok(s.sab);
  run(s, 31); eq(s.result.winner, 'sab');
  s = makeSim(['sab', 'crew', 'crew', 'crew'], { floodTime: 30, sabCd: 15 });
  run(s, 10); s.sabotage('flood');
  put(s.ps[1], d.FIXES.flood);
  s.input('p1', { t: 'work', op: 'start', id: 'fix' }); run(s, 3); s.input('p1', { t: 'work', op: 'done', id: 'fix' });
  eq([s.sab, s.state], [null, 'play']);
  ok(!s.sabotage('flood'), 'sabotáž hned po opravě');
});
test('hlasování: jeden hlas, remíza, konec hry a tajný tým', () => {
  let s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew'], { reveal: 0 });
  s.startMeeting(s.ps[1], null);
  ok(s.vote(s.ps[1], 'p0') && !s.vote(s.ps[1], 'p2'), 'dvojí hlas');
  ok(!s.vote(s.ps[2], 'constructor') && !s.vote(s.ps[2], 'nikdo') && !s.vote(s.ps[2], undefined), 'neplatný cíl');
  s.vote(s.ps[2], 'p0'); s.vote(s.ps[3], 'p1'); s.vote(s.ps[4], 'p1'); s.vote(s.ps[0], null);
  run(s, 1); eq([s.meeting.done, s.meeting.out], [true, null], 'remíza');
  run(s, 6); eq(s.state, 'play');
  s.startMeeting(s.ps[1], null);
  s.ps.forEach((p) => s.vote(p, 'p0'));
  run(s, 1); eq([s.slow('p1').meeting.out, s.slow('p1').meeting.outTeam], ['p0', null]);
  run(s, 6); eq(s.result.winner, 'crew');
});
test('bot na poradě řekne, kdo byl u útoku, a tělo neprozradí čas zhasnutí', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']), [k, w, v] = s.ps;
  run(s, 2);
  s.zap(k, v);
  const body = s.bodies[0];
  put(s.ps[3], { level: body.level, x: body.x + 1, z: body.z });
  eq(s.fast('p3').b[0].length, 6, 'tělo posílá jen polohu a oběť');
  w.bot = true;
  w.seen = { [k.id]: { t: body.t + 1, room: body.room }, p4: { t: body.t - 20, room: body.room } };
  s.startMeeting(s.ps[3], body);
  const line = s.meeting.said.find(([p]) => p === w);
  ok(line && line[1].includes(k.look.name) && line[1].includes('ve chvíli útoku') && !line[1].includes(s.ps[4].look.name),
    'bot neřekl, kdo byl u útoku: ' + (line && line[1]));
});
test('obviněný bot se brání, lež sabotéra prozradí svědek a nic z toho neodejde hráčům', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']), [k, w, v, x] = s.ps;
  run(s, 2);
  put(x, d.STATIONS.find((st) => d.byId[st.area].name !== s.room(v)));
  put(k, { level: v.level, x: v.x + 0.8, z: v.z });
  s.zap(k, v);
  const body = s.bodies[0];
  k.bot = w.bot = x.bot = true;
  w.seen = { [k.id]: { t: body.t, room: body.room } };
  s.rng = () => 0.9;                                        // sabotér zalže (s pravděpodobností 1/2)
  s.startMeeting(w, body);
  const said = s.meeting.said.map(([p, t]) => p.id + ': ' + t);
  const lie = said.find((t) => t.startsWith(k.id + ': Já ne!'));
  ok(lie && !lie.includes(body.room), 'sabotér nezalhal: ' + said.join(' | '));
  ok(said.some((t) => t.startsWith(w.id + ': To nesedí!') && t.includes(k.look.name)), 'svědek lež neprozradil: ' + said.join(' | '));
  ok(x.sus[k.id] >= 40, 'ostatní botí lháři nevěří');
  // Hráč obviní bota z posádky: ten řekne pravdu hned jako další
  s.accuse(s.ps[4], x.id);
  eq(s.meeting.said[0], [x, 'Já ne! Byl jsem tady: ' + body.where[x.id] + '.']);
  const m = s.slow('p4').meeting;
  ok(!('body' in m) && !('defended' in m) && !JSON.stringify(s.slow('p4')).includes('"where"'), 'porada posílá údaje jen pro boty');
  eq(s.fast('p4').b, [], 'tělo po poradě zmizí');
});
test('zhaslí nehlasují, nezvoní a jejich chat živí nevidí', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']);
  s.ps[1].alive = false;
  put(s.ps[1], d.BELL); ok(!s.bell(s.ps[1]));
  s.startMeeting(s.ps[2], null);
  ok(!s.vote(s.ps[1], 'p0'));
  s.chat('p1', 'Byl to R0');
  eq(s.slow('p2').meeting.log.length, 0);
  eq(s.slow('p1').meeting.log.length, 1);
});
test('zvon má omezený počet a při sabotáži nejde', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew'], { bells: 1, sabCd: 15 }), p = s.ps[1];
  run(s, 10); s.sabotage('lights'); put(p, d.BELL); ok(!s.bell(p));
  s.fixed('lights'); ok(s.bell(p));
  s.state = 'play'; s.meeting = null; put(p, d.BELL); ok(!s.bell(p));
});

console.log('Schopnosti');
test('Světlonoš: bóje chrání a po čase zhasne', () => {
  const s = makeSim(['sab', 'keeper', 'crew', 'crew', 'crew']), [k, p] = s.ps;
  ok(s.ability(p) && !s.ability(p), 'čekání na schopnost');
  put(k, { level: p.level, x: p.x + 1, z: p.z });
  ok(!s.kill(k) && p.alive); run(s, 18.5); k.killCd = 0; ok(s.kill(k));
});
test('Mechanik: dron opraví sabotáž', () => {
  const s = makeSim(['sab', 'mech', 'crew', 'crew'], { sabCd: 15 });
  ok(!s.ability(s.ps[1]), 'dron bez sabotáže'); eq(s.ps[1].abCd, 0);
  run(s, 10); s.sabotage('lights'); ok(s.ability(s.ps[1])); run(s, 7); ok(s.sab); run(s, 1.5); eq(s.sab, null);
});
test('Sonarista: body dostane jen on a jen na chvíli', () => {
  const s = makeSim(['sab', 'sonar', 'crew', 'crew']);
  eq(s.fast('p1').pg, null); s.ability(s.ps[1]);
  eq(s.fast('p1').pg.length, 3); eq(s.fast('p2').pg, null);
  ok(s.fast('p1').pg.every((q) => q.length === 4), 'body mají mít barvu robota');
  run(s, 8.5); eq(s.fast('p1').pg, null);
});
test('Biolog: stopy přijdou jen jemu', () => {
  const s = makeSim(['sab', 'bio', 'crew', 'crew']), [k, b] = s.ps;
  put(k, { level: b.level, x: b.x + 2, z: b.z }); run(s, 0.6); s.ability(b); s.events = []; run(s, 1.2);
  const t = s.events.filter((e) => e.ev.k === 'trail');
  ok(t.length && t.every((e) => e.to.length === 1 && e.to[0] === 'p1') && t[0].ev.pts.length && t[0].ev.pts[0].length === 4);
});
test('Inkoustník: mrak zakryje výhled', () => {
  const s = makeSim(['ink', 'crew', 'crew', 'crew']);
  const a = { level: 1, x: d.wx(11), z: d.wz(18) }, b = { level: 1, x: d.wx(17), z: d.wz(18) };
  ok(s.visible(a, b, 20)); put(s.ps[0], { level: 1, x: d.wx(14), z: d.wz(18) });
  s.ability(s.ps[0]); ok(!s.visible(a, b, 20)); run(s, 9.5); ok(s.visible(a, b, 20));
});
test('Inkoustník: mrak dostanou jen hráči v dohledu', () => {
  const s = makeSim(['ink', 'crew', 'crew', 'crew']), [k, a, b] = s.ps;
  const far = d.STATIONS.slice().sort((x, y) => Math.hypot(y.x - a.x, y.z - a.z) - Math.hypot(x.x - a.x, x.z - a.z))[0];
  ok(Math.hypot(far.x - a.x, far.z - a.z) > 34, 'na mapě není dost vzdálené místo');
  put(k, far); put(b, { level: far.level, x: far.x + 1, z: far.z });
  ok(s.ability(k));
  eq(s.fast('p2').fx.length, 1); eq(s.fast('p1').fx.length, 0);
});
test('zhaslý nejede výtahem a neprozradí se jím', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']), [, g, v] = s.ps;
  g.alive = false;
  put(g, { level: 0, x: d.LIFT.x, z: d.LIFT.z });
  s.input('p1', { t: 'act', a: 'lift' });
  eq(s.lift, null); eq(s.fast('p2').lf, null);
  put(v, { level: 0, x: d.LIFT.x, z: d.LIFT.z }); ok(s.callLift(v), 'živý nemůže jet');
});
test('Ozvěna: přelud vypadá jako jiný robot, chodí a zmizí', () => {
  const s = makeSim(['echo', 'crew', 'crew', 'crew']);
  s.ability(s.ps[0]);
  const x = s.decoys[0], from = [x.x, x.z];
  ok(x.lookId !== 'p0' && s.byId.has(x.lookId));
  run(s, 2); ok(from[0] !== x.x || from[1] !== x.z, 'stojí'); run(s, 13); eq(s.decoys.length, 0);
});
test('Lovec perel: perlu vidí jen on a po poslední vyhraje', () => {
  const s = makeSim(['sab', 'pearl', 'crew', 'crew', 'crew'], { pearls: 3 }), p = s.ps[1];
  for (let i = 0; i < 3; i++) {
    run(s, 19); ok(p.pearl && s.slow('p1').you.pearl && !s.slow('p2').you.pearl);
    put(p, p.pearl); s.step(0.05);
  }
  eq([s.result.winner, s.result.soloId], ['solo', 'p1']);
});

console.log('Módy');
test('Na schovávanou: Lovce znají všichni, nejsou porady a Lovec čeká na start', () => {
  const s = makeSim(['hunter', 'hider', 'hider', 'hider'], { mode: 1, timeLimit: 60 }), [k, v] = s.ps;
  k.hold = 10;
  eq(s.slow('p2').hunters, ['p0']); eq(s.slow('p2').mode, 1);
  put(k, { level: v.level, x: v.x + 1, z: v.z });
  ok(!s.kill(k), 'Lovec zhasíná před startem');
  const x = k.x; k.budget = 5; s.input('p0', { t: 'pos', tp: k.tp, x: x + 0.3, z: k.z, yaw: 0 }); eq(k.x, x, 'Lovec chodí před startem');
  run(s, 10.1); k.killCd = 0;
  ok(s.kill(k) && !v.alive, 'Lovec nezhasl');
  s.input('p2', { t: 'act', a: 'report' }); put(s.ps[2], d.BELL); s.input('p2', { t: 'act', a: 'bell' });
  s.startMeeting(s.ps[2], null); eq(s.state, 'play', 'porada v módu bez porad');
  s.input('p0', { t: 'act', a: 'sab', type: 'flood' }); eq(s.sab, null, 'sabotáž v módu bez sabotáží');
  put(k, d.HATCHES[0]); s.input('p0', { t: 'act', a: 'hatch' }); eq(k.vent, null, 'průlez v módu bez průlezů');
  ok(!JSON.stringify(s.fast('p2')).match(/role|team/));
  run(s, 50); eq(s.result.winner, 'crew', 'schovávači nevyhráli po čase');
});
test('Na schovávanou: Lovec vyhraje, když zhasne všechny', () => {
  const s = makeSim(['hunter', 'hider', 'hider'], { mode: 1 }), [k] = s.ps;
  k.hold = 0;
  for (const v of s.ps.slice(1)) { put(k, { level: v.level, x: v.x + 1, z: v.z }); k.killCd = 0; ok(s.kill(k)); }
  eq(s.result.winner, 'sab');
});
test('Jiskrová bitva: bez nástroje se nezhasíná, sbírá se a má dosah i počet použití', () => {
  const s = makeSim(['fighter', 'fighter', 'fighter', 'fighter'], { mode: 2, timeLimit: 120 }), [a, b, c] = s.ps;
  run(s, 7);
  put(a, { level: b.level, x: b.x + 1, z: b.z }); a.killCd = 0;
  ok(!s.kill(a) && b.alive, 'zhasl bez nástroje');
  s.items = [{ id: 'iX', type: 'wand', level: a.level, x: a.x, z: a.z }];
  run(s, 0.1); eq([a.weapon, a.uses], ['wand', cfg.WEAPONS.wand.uses]); ok(!s.items.some((i) => i.id === 'iX'), 'nástroj zůstal ležet');
  put(a, { level: b.level, x: b.x + cfg.WEAPONS.wand.range + 1.5, z: b.z }); a.killCd = 0;
  ok(!s.fight(a) && b.alive, 'zhasl z dálky');
  put(a, { level: b.level, x: b.x + 1, z: b.z }); a.killCd = 0;
  s.input('p0', { t: 'act', a: 'kill' }); ok(!b.alive && a.kills === 1 && a.uses === cfg.WEAPONS.wand.uses - 1);
  eq(s.fast('p0').wp, ['wand', cfg.WEAPONS.wand.uses - 1]);
  ok(!JSON.stringify(s.fast('p2')).match(/"wp":\[/), 'cizí nástroj prozrazen');
  eq(s.state, 'play'); s.startMeeting(c, null); eq(s.state, 'play', 'porada v bitvě');
  for (const v of s.ps.slice(2)) { put(a, { level: v.level, x: v.x + 1, z: v.z }); a.killCd = 0; a.uses = 3; a.weapon = 'wand'; s.fight(a); }
  eq([s.result.winner, s.result.soloId], ['solo', 'p0']);
});
test('Jiskrová bitva: po čase vyhraje nejvíc zhasnutí, jinak remíza', () => {
  let s = makeSim(['fighter', 'fighter', 'fighter'], { mode: 2, timeLimit: 60 });
  s.ps[1].kills = 2; run(s, 61); eq([s.result.winner, s.result.soloId], ['solo', 'p1']);
  s = makeSim(['fighter', 'fighter', 'fighter'], { mode: 2, timeLimit: 60 });
  run(s, 61); eq(s.result.winner, 'draw');
});
function modeMatch(seed, mode) {
  const rng = seeded(seed), room = new Room(() => {}, { mode, timeLimit: 180 }, rng);
  room.join('me', { name: 'Ty' }, true);
  room.startNow();
  const s = room.sim;
  let n = 0;
  while (s.state !== 'end' && n++ < 60000) room.tick(0.05);
  return s;
}
for (const [mode, name] of [[1, 'Na schovávanou'], [2, 'Jiskrová bitva']]) {
  test('10 zápasů s boty: ' + name, () => {
    const wins = {};
    for (let i = 0; i < 10; i++) {
      const s = modeMatch(i * 17 + 3, mode);
      ok(s.result, 'zápas neskončil');
      ok(s.ps.every((p) => cfg.roleMode(p.role) === mode), 'role z jiného módu');
      wins[s.result.winner] = (wins[s.result.winner] || 0) + 1;
    }
    console.log('      ' + JSON.stringify(wins));
  });
}

console.log('Vlastní módy (+ Kód)');
// Náhrada workeru: zachytí události, příkazy vrací ze seznamu
function fakeRuntime() {
  const rt = { events: [], queue: [], stopped: false };
  rt.emit = (name, data) => rt.events.push([name, data]);
  rt.drain = () => rt.queue.splice(0);
  rt.stop = () => { rt.stopped = true; };
  return rt;
}
test('cleanMod: z popisu módu vezme jen známé věci a všechno omezí', () => {
  const m = cfg.cleanMod({
    name: 'x'.repeat(99), base: 7, settings: { killCd: 5, mode: 2, evil: 1, speed: 'rychle' }, hooks: ['kill', 'hack', 'tick'],
    roles: [{ id: 'Me dik!', name: 'Medik', team: 'pirát', count: 99, color: -5, icon: '<svg>', ability: 'Oživit', abilityCd: 0, speed: 9 },
      { id: 'medik' }, { id: '' }, null, ...Array(9).fill({ id: 'a' })],
  });
  eq(m.name.length, 30); eq(m.base, 0); eq(m.settings, { killCd: 5 }); eq(m.hooks, ['tick', 'kill']);
  eq(m.roles.length, 2, 'duplicitní a prázdné id');
  eq([m.roles[0].key, m.roles[0].team, m.roles[0].count, m.roles[0].color, m.roles[0].icon, m.roles[0].abilityCd, m.roles[0].speed],
    ['m_medik', 'crew', 3, 0xffffff, 'star', 3, 2]);
  eq(cfg.cleanMod('nic'), null);
  eq(cfg.modSettings(cfg.cleanSettings({}), m).killCd, 15, 'nastavení módu se drží v mezích');
});
test('Veřejná hra: jen když ji hostitel zapne, bez jmen hráčů, mód ji nezapne', () => {
  eq(cfg.cleanSettings({}).public, 0, 'výchozí je soukromá');
  eq(cfg.cleanSettings({ public: 5 }).public, 1);
  eq(cfg.cleanMod({ name: 'Zlý', settings: { public: 1 } }).settings, {}, 'mód nesmí místnost zveřejnit');
  const room = new Room(() => {}, { maxPlayers: 6, saboteurs: 3, fillTo: 0 }, seeded(3));
  room.join('host', { name: 'Tajemný' }, true);
  room.join('p2', { name: 'Druhý' });
  eq(room.publicInfo().open, false, 'soukromá');
  room.setSettings({ public: 1 });
  eq(room.publicInfo().open, false, 'sólo hra (bez kódu) se neohlašuje');
  room.code = 'ABCDEF';
  const info = room.publicInfo();
  eq([info.open, info.code, info.players, info.max, info.mode, info.map, info.playing], [true, 'ABCDEF', 2, 6, 0, '', false]);
  ok(info.saboteurs >= 1 && info.saboteurs <= cfg.maxSaboteurs(cfg.MIN_PLAYERS), 'sabotérů víc, než se do hry vejde');
  ok(!/Tajemný|Druhý/.test(JSON.stringify(info)), 'seznam by prozradil jména hráčů');
  room.setMap(d.sampleMap());
  eq(room.publicInfo().map, d.sampleMap().name);
  room.setSettings({ mode: 2 });
  eq(room.publicInfo().saboteurs, 0, 'v bitvě nejsou sabotéři');
});
test('Mód v místnosti: nastavení, vlastní role, události a příkazy', () => {
  const spec = cfg.cleanMod({ name: 'Test', base: 0, settings: { speed: 1.5, tasks: 3 }, hooks: ['start', 'kill', 'ability', 'tick'],
    roles: [{ id: 'medik', name: 'Medik', team: 'crew', count: 2, ability: 'Oživit' }] });
  const rt = fakeRuntime(), sent = {};
  const room = new Room((id, m) => { (sent[id] = sent[id] || []).push(m); }, { fillTo: 6 }, seeded(5));
  room.join('h', { name: 'Hostitel' }, true);
  room.join('g', { name: 'Host' });
  room.message('g', { t: 'ready', on: true });
  room.setMod({ spec, start: () => rt });
  eq(room.slowView('g').mod, 'Test', 'hosté vidí, že se hraje s módem');
  room.startNow();
  const s = room.sim;
  eq([s.cfg.speed, s.cfg.tasks], [1.5, 3]);
  eq(s.ps.filter((p) => p.role === 'm_medik').length, 2);
  ok(s.ps.filter((p) => p.role === 'm_medik').every((p) => p.team === 'crew'));
  eq(rt.events[0][0], 'start');
  ok(rt.events[0][1].players.length === 6 && !('x' in rt.events[0][1].players[0]), 'kód dostane jen přehled hráčů');
  const view = room.slowView('g');
  eq(view.settings.speed, 1.5, 'hráči dostanou nastavení kola');
  eq(view.game.modRoles.m_medik.name, 'Medik');
  // Schopnost vlastní role: jen pošle událost a nastaví čekání
  const med = s.ps.find((p) => p.role === 'm_medik');
  med.abCd = 0;
  ok(s.ability(med) && med.abCd === 20 && rt.events.some(([n, e]) => n === 'ability' && e.id === med.id));
  // Příkazy se ověří
  const v = s.ps.find((p) => p.team === 'crew' && p !== med);
  s.tick.think = 1e9;                     // boti by tělo nahlásili a porada by ho uklidila
  rt.queue.push(['kill', v.id], ['say', null, 'Ahoj'], ['speed', med.id, 99], ['kill', 'nikdo'], ['role', v.id, '__proto__'], 'blbost', ['win', 'pirati']);
  s.step(0.05);
  ok(!v.alive && s.bodies.some((b) => b.victim === v.id), 'kill');
  eq(med.speedMul, 3, 'rychlost se omezí');
  ok(rt.events.some(([n, e]) => n === 'kill' && e.killer === null && e.victim === v.id));
  eq(s.state, 'play');
  rt.queue.push(['revive', v.id]); s.step(0.05);
  ok(v.alive && !s.bodies.some((b) => b.victim === v.id), 'revive');
  rt.queue.push(['role', v.id, 'sab']); s.step(0.05);
  eq(v.team, 'sab');
  rt.queue.push(['win', 'crew', 'Mód rozhodl']); s.step(0.05);
  eq([s.result.winner, s.result.why], ['crew', 'Mód rozhodl']);
  room.toLobby();
  ok(rt.stopped, 'po kole se kód zastaví');
});
test('Mód: zhaslý dostane animaci s vzhledem toho, kdo ho zhasl, ostatní ne', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew']);
  const [a, b] = s.ps;
  put(a, { level: b.level, x: b.x + 1, z: b.z });
  s.input('p0', { t: 'act', a: 'kill' });
  ok(!b.alive);
  const zap = s.events.filter((e) => e.ev.k === 'zapped');
  eq(zap.length, 1); eq(zap[0].to, ['p1']); eq(zap[0].ev.by.name, a.look.name);
});
test('Mód: hra bez kódu ani s rozbitým kódem nespadne', () => {
  const spec = cfg.cleanMod({ name: 'Rozbitý', hooks: ['tick', 'start'] });
  const room = new Room(() => {}, {}, seeded(9));
  room.join('h', { name: 'H' }, true);
  room.setMod({ spec, start: () => ({ emit() { throw new Error('x'); }, drain() { throw new Error('y'); } }) });
  room.startNow();
  for (let i = 0; i < 100; i++) room.tick(0.05);
  ok(room.sim.time > 4);
  room.toLobby(); room.setMod({ spec, start: () => { throw new Error('z'); } });
  ok(room.startNow() && room.sim.mod.runtime === null);
});

console.log('Místnost');
function makeRoom(n, change) {
  const out = {}, room = new Room((id, m) => { (out[id] = out[id] || []).push(m); }, change, seeded(3));
  for (let i = 0; i < n; i++) eq(room.join('p' + i, { name: 'H' + i, color: 0 }, i === 0), null);
  return { room, out };
}
test('barvy jsou různé, kapacita platí a rozehraná hra nepouští nové hráče', () => {
  const { room } = makeRoom(4, { maxPlayers: 4 });
  eq(new Set([...room.members.values()].map((m) => m.look.color)).size, 4);
  eq(room.join('p9', {}), 'Místnost je plná.');
  room.leave('p3');
  for (const id of ['p1', 'p2']) room.message(id, { t: 'ready', on: true });
  ok(room.startNow()); ok(/běží/.test(room.join('p9', {})));
});
test('host nemůže po síti nic, co smí jen hostitel', () => {
  const { room } = makeRoom(2);
  const before = JSON.stringify(room.settings);
  for (const t of ['settings', 'setSettings', 'start', 'launch', 'startNow', 'toLobby', 'kick', '__proto__', 'constructor']) {
    room.message('p1', { t, settings: { saboteurs: 3 }, saboteurs: 3, id: 'p0' });
  }
  ok(JSON.stringify(room.settings) === before && !room.sim && room.count === 0 && room.members.size === 2);
});
test('poškozené zprávy místnost ani kolo neshodí', () => {
  const { room } = makeRoom(2);
  const junk = [null, 1, 'x', [], {}, { t: 5 }, { t: 'look' }, { t: 'look', look: { name: 'x'.repeat(1e5) } }, { t: 'pos' },
    { t: 'chat', text: {} }, { t: 'emote', n: 1e9 }, { t: 'vote', id: {} }, { t: 'accuse', id: [] }, { t: 'work', op: 'done', id: {} },
    { t: 'act', a: 'sab', type: '__proto__' }, { t: 'act' }];
  for (const m of junk) room.message('p1', m);
  room.message('p1', { t: 'ready', on: true });
  ok(room.startNow());
  for (const m of junk) room.message('p1', m);
  room.sim.startMeeting(room.sim.ps[0], null);
  for (const m of junk) room.message('p1', m);
  room.tick(0.3);
});
test('start čeká na připravené, jde zrušit a odpočet hru spustí', () => {
  const { room } = makeRoom(2);
  ok(/H1/.test(room.launch()));
  room.message('p1', { t: 'ready', on: true });
  eq(room.launch(), null); ok(room.count > 0);
  room.launch(); eq(room.count, 0);
  room.launch(); for (let i = 0; i < 60; i++) room.tick(0.1);
  ok(room.sim && room.sim.ps.length === room.settings.fillTo);
});
test('kdo odejde, toho převezme autopilot a návrat do přípravny funguje', () => {
  const { room } = makeRoom(2);
  room.message('p1', { t: 'ready', on: true }); room.startNow();
  const tp = room.sim.byId.get('p0').tp;
  room.leave('p1'); ok(room.sim.byId.get('p1').bot && room.members.size === 1);
  room.toLobby(); ok(!room.sim && room.members.get('p0').level === 2 && room.members.get('p0').tp > tp);
  room.tick(0.3); ok(room.startNow());
});
test('chat se zkrátí a nejde jím zahltit místnost', () => {
  const { room } = makeRoom(1);
  const n = room.log.length;
  for (let i = 0; i < 50; i++) room.message('p0', { t: 'chat', text: 'y'.repeat(5000) });
  eq(room.log.length, n + 1); eq(room.log[n][2].length, 100);
});
test('zprávy se vejdou do 16 kB i v plné místnosti', () => {
  const { room, out } = makeRoom(10);
  for (let i = 1; i < 10; i++) { room.message('p' + i, { t: 'look', look: { name: 'Ž'.repeat(12), color: i } }); room.message('p' + i, { t: 'ready', on: true }); }
  room.startNow(); room.sim.startMeeting(room.sim.ps[0], null);
  for (let i = 0; i < 30; i++) room.sim.chat('p' + (i % 10), 'ž'.repeat(100));
  room.tick(0.5);
  const max = Math.max(...Object.values(out).flat().map((m) => Buffer.byteLength(JSON.stringify(m))));
  ok(max < 16000, 'největší zpráva má ' + max + ' B');
});

console.log('Slušný chat, odpovědi botů, ocenění a denní výzva');
test('chat zakryje sprostá slova, telefon, e-mail a odkaz, běžný text nechá být', () => {
  for (const t of ['kokot', 'KuRvA', 'k0k0t', 'kuuurva', 'k u r v a', 'k.u.r.v.a', 'Zasraný', 'zmrde', 'vyjebat', 'debile', 'fuck', 'zabij se', 'zabi sa'])
    ok(cfg.cleanChat('ty ' + t + ' tam', 100) === 'ty *** tam', t + ' → ' + cfg.cleanChat('ty ' + t + ' tam', 100));
  for (const t of ['777 123 456', '+420777123456', 'jan@example.cz', 'https://zly.example/x', 'www.zly.example']) eq(cfg.cleanChat('viz ' + t, 100), 'viz •••');
  const fine = ['Byl jsem v Dílně, plnil jsem úkol č. 5.', 'Srazil jsem se s Kotvou u průlezu.', 'Podezírám: Šroubek! Určitě.', 'Kurz na sonar', 'piknik v 15:30',
    ...Object.values(cfg.ROLES).flatMap((r) => [r.name, r.desc]), ...cfg.MODES.flatMap((m) => [m.name, m.desc]), ...cfg.BOT_NAMES, ...cfg.SETTINGS.map((q) => q.label),
    ...cfg.DIVES.flatMap((q) => [q[0], q[1]]), ...d.AREAS.map((a) => a.name), ...d.STATIONS.map((q) => q.name)];
  for (const t of fine) eq(cfg.cleanChat(t, 300), t);
  eq(cfg.cleanChat({}, 100), ''); eq(cfg.cleanChat('x'.repeat(500), 100).length, 100);
  eq(cfg.cleanLook({ name: 'Kurvička' }).name, 'Robot'); eq(cfg.cleanLook({ name: 'Jakub' }).name, 'Jakub');
  const t0 = Date.now();
  for (const t of ['a '.repeat(200), '1'.repeat(400), 'a@'.repeat(200), 'k.'.repeat(200)]) for (let i = 0; i < 200; i++) cfg.cleanChat(t, 100);
  ok(Date.now() - t0 < 1500, 'filtr je pomalý');
});
test('místnost zakryje sprosté slovo v chatu přípravny i porady', () => {
  const { room } = makeRoom(2);
  room.tick(1); room.message('p1', { t: 'chat', text: 'ty debile' });
  eq(room.log[room.log.length - 1][2], 'ty ***');
  room.message('p1', { t: 'ready', on: true }); room.startNow(); room.sim.startMeeting(room.sim.ps[0], null);
  room.tick(1); room.message('p1', { t: 'chat', text: 'ty debile' });
  ok(room.sim.meeting.log.some((l) => l[0] === 'p1' && l[2] === 'ty ***'));
});
// Porada: p0 je člověk, ostatní boti. seen = koho a kde bot viděl.
function meetSim(roles, body = true) {
  const s = makeSim(roles);
  s.ps.forEach((p, i) => { p.bot = i > 0; });
  for (let i = 0; i < 8; i++) { s.time += 1; s.recHist(); }
  const v = s.ps[s.ps.length - 1];
  if (body) s.zap(s.ps.find((p) => p.team === 'sab'), v);
  return { s, meet: () => { s.startMeeting(s.ps[0], s.bodies[0] || null); s.meeting.said = []; s.meeting.log = []; s.meeting.defended.length = 0; return s.meeting; } };
}
const talk = (s, t = 8) => { for (let i = 0; i < t / 0.05; i++) s.stepMeeting(0.05); return s.meeting.log.map((l) => l[2]); };
test('na „byl jsem v…“ odpoví svědek: pravdu potvrdí, lež vyvrátí, jen jednou za poradu', () => {
  const roles = ['crew', 'crew', 'crew', 'sab', 'crew', 'crew'];
  let { s, meet } = meetSim(roles);
  const here = s.room(s.ps[0]), other = d.byId[d.STATIONS[5].area].name;
  s.ps[1].seen.p0 = { t: s.time, room: here };
  let m = meet(); s.ps[2].sus.p0 = 30;
  s.chat('p0', 'Byl jsem tady: ' + here + '.');
  ok(talk(s).some((t) => t.startsWith('Sedí to. R0')), 'svědek nepotvrdil');
  eq(s.ps[2].sus.p0, 18);
  ({ s, meet } = meetSim(roles));
  s.ps[1].seen.p0 = { t: s.time, room: here };
  m = meet();
  s.chat('p0', 'Byl jsem tady: ' + other + '.');
  s.chat('p0', 'Byl jsem tady: ' + other + '.');
  const log = talk(s);
  eq(log.filter((t) => t === 'To nesedí! R0 byl tady: ' + here + '.').length, 1);
  ok(s.ps[2].sus.p0 >= 20 && m.claims.length === 1);
  // Nikdo ho neviděl, nebo ho viděl jen sabotér: ticho
  ({ s, meet } = meetSim(roles)); s.ps[3].seen.p0 = { t: s.time, room: here }; meet();
  s.chat('p0', 'Byl jsem tady: ' + other + '.');
  eq(talk(s, 3).length, 1);
  // Kdo v místnosti opravdu chvíli byl, toho nikdo neobviní
  ({ s, meet } = meetSim(roles)); s.rec.hist[3][1][0] = other; s.ps[1].seen.p0 = { t: s.time, room: here }; meet();
  s.chat('p0', 'Byl jsem tady: ' + other + '.');
  eq(talk(s, 3).length, 1);
});
test('na „kde“ odpoví oslovený bot, posádka vždy pravdu, a zhaslí ani opakování nic nespustí', () => {
  for (let i = 0; i < 20; i++) {
    const { s, meet } = meetSim(['crew', 'crew', 'crew', 'sab', 'crew', 'crew'], i % 2 === 0);
    s.rng = seeded(i * 91 + 7);
    const truth = s.room(s.ps[1]), m = meet();
    s.ps[1].look.name = 'Šroubek'; s.ps[2].look.name = 'Kotva';
    s.chat('p0', 'Kde jsi byl, Šroubku?');
    s.chat('p0', 'kde jsi byl sroubek');
    eq(m.told, ['p1']);
    const said = talk(s).slice(2);
    eq(said, ['Byl jsem tady: ' + truth + '.']);
    s.ps[0].alive = false;
    const n = m.said.length; s.chat('p0', 'kde jste byli?');
    eq(m.said.length, n, 'zhaslý mluví s boty');
  }
  const { s, meet } = meetSim(['crew', 'crew', 'crew', 'sab', 'crew', 'crew']); const m = meet();
  for (let i = 0; i < 9; i++) s.chat('p0', 'kde kdo byl?');
  ok(m.told.length <= 4 && m.said.length <= 12, 'boti zahltí chat');
  ok(!/told|claims|guessed|defended/.test(JSON.stringify(s.slow('p0'))), 'pohled prozrazuje pomocná data');
});
test('na „kdo“ řekne bot svůj největší tip, ale neprozradí role', () => {
  const { s, meet } = meetSim(['crew', 'crew', 'crew', 'sab', 'crew', 'crew']); meet();
  for (const p of s.ps) p.sus = {};
  s.ps[1].sus.p2 = 40;
  s.chat('p0', 'Kdo to byl?'); s.chat('p0', 'Kdo to byl?');
  eq(talk(s).filter((t) => t === 'Nejvíc podezírám: R2.').length, 1);
});
test('ocenění: každý nejvýš jedno, až na konci kola a bez neznámých druhů', () => {
  const s = makeSim(['crew', 'mech', 'crew', 'sab', 'crew', 'crew']);
  s.sabReady = 0; s.sabotage('lights'); s.ability(s.ps[1]); s.time += 9; s.step(0.05);
  eq(s.ps[1].fixes, 1, 'dron se počítá Mechanikovi');
  s.finishTask(s.ps[0], s.ps[0].tasks[0]);
  s.startMeeting(s.ps[2], null); s.vote(s.ps[2], 'p3'); s.vote(s.ps[3], 'p2'); s.vote(s.ps[4], 'p0');
  eq(s.slow('p0').result, null);
  s.meeting.left = 0; s.stepMeeting(0.05);
  eq(s.ps.map((p) => p.hits), [0, 0, 1, 0, 0, 0]);
  s.state = 'play'; s.end('crew', 'x');
  const a = s.slow('p0').result.awards;
  ok(a.some((q) => q[0] === 'p2' && q[1] === 'eye') && a.some((q) => q[0] === 'p1' && q[1] === 'fix') && a.some((q) => q[0] === 'p0' && q[1] === 'work'));
  eq(new Set(a.map((q) => q[0])).size, a.length);
  for (const [, kind, n] of a) ok(cfg.awardText(kind, n), 'neznámé ocenění ' + kind);
  for (const bad of [['__proto__', 1], ['work', NaN], ['work', 1e9], [{}, 1], ['work', '5']]) eq(cfg.awardText(...bad), '');
  eq([1, 3, 7].map((n) => cfg.awardText('work', n)), ['Dříč: 1 úkol', 'Dříč: 3 úkoly', 'Dříč: 7 úkolů']);
});
test('denní výzva: platné nastavení, každý den jiná a každá se dá dohrát', () => {
  const names = Array.from({ length: cfg.DIVES.length }, (_, i) => cfg.dailyDive(20000 + i).name);
  eq(new Set(names).size, cfg.DIVES.length);
  for (const [name, , set] of cfg.DIVES) { const c = cfg.cleanSettings(set); for (const k in set) eq(c[k], set[k], name + ' ' + k); }
  for (const bad of [NaN, -3, 'x', undefined, 1e12]) ok(cfg.dailyDive(bad).name);
  for (let i = 0; i < cfg.DIVES.length; i++) {
    const room = new Room(() => {}, cfg.dailyDive(i).settings, seeded(i * 77 + 5));
    room.join('me', { name: 'Ty' }, true);
    ok(room.startNow(), 'nejde spustit ' + cfg.dailyDive(i).name);
    for (let n = 0; room.sim.state !== 'end' && n < 60000; n++) room.tick(0.05);
    ok(room.sim.result, 'nedohrálo se ' + cfg.dailyDive(i).name);
  }
});

console.log('Přehrání kola');
const rpOf = (msgs) => (msgs || []).filter((m) => m.t === 'rp');
// Rozešle všechny části přehrání (jedna za tik)
const flush = (room) => { for (let i = 0; i < 60; i++) room.tick(0.05); };
test('přehrání kola: nic neodejde během kola ani porady a pohledy ho neprozradí', () => {
  const { room, out } = makeRoom(3, { fillTo: 6, killCd: 90 });
  for (const id of ['p1', 'p2']) room.message(id, { t: 'ready', on: true });
  ok(room.startNow());
  const s = room.sim;
  for (let i = 0; i < 240; i++) room.tick(0.05);
  ok(s.state !== 'end', 'kolo skončilo moc brzy');
  if (s.state === 'play') s.startMeeting(s.ps[0], null);
  room.message('p1', { t: 'chat', text: 'Byl jsem v dílně.' });
  for (let i = 0; i < 40; i++) room.tick(0.05);
  eq(s.state, 'meeting');
  ok(s.rec.fr.length >= 10 && s.rec.ev.some((e) => e[1] === 'm'), 'kolo se nenahrává');
  eq(s.replay(), null, 'záznam jde vzít před koncem kola');
  const all = Object.values(out).flat();
  ok(!all.some((m) => m.t === 'rp'), 'přehrání odešlo před koncem kola');
  ok(!/"(fr|hist|rec)"|"said":/.test(JSON.stringify(all)), 'zprávy nesou záznam');
  for (const id of ['p0', 'p1', 'p2']) ok(!/"(fr|hist|rec|dt)"/.test(JSON.stringify([s.slow(id), s.fast(id), room.slowView(id)])), 'pohled nese záznam');
});
test('přehrání kola: po konci ho dostane celé každý člověk z kola, i když někdo odešel', () => {
  const { room, out } = makeRoom(3, { fillTo: 6, killCd: 90 });
  for (const id of ['p1', 'p2']) room.message(id, { t: 'ready', on: true });
  room.startNow();
  const s = room.sim;
  for (let i = 0; i < 400; i++) room.tick(0.05);
  room.leave('p2');                                   // robota převezme autopilot, nahrává se dál
  for (let i = 0; i < 300; i++) room.tick(0.05);
  ok(s.byId.get('p2').bot);
  s.end('crew', 'Konec zkoušky.');
  flush(room);
  for (const id of ['p0', 'p1']) {
    const parts = rpOf(out[id]);
    ok(parts.length >= 1, 'přehrání nepřišlo: ' + id);
    eq(parts.map((p) => p.i), parts.map((_, i) => i), 'pořadí částí');
    ok(parts.every((p) => p.n === parts.length && p.r === room.round), 'počet částí nebo číslo kola');
    const max = Math.max(...parts.map((p) => Buffer.byteLength(JSON.stringify(p))));
    ok(max < 16000, 'část má ' + max + ' B');
    const rp = cfg.cleanReplay(parts);
    ok(rp, 'poctivé přehrání neprošlo kontrolou');
    eq(rp.ps.map((p) => p.id), s.ps.map((p) => p.id));
    ok(rp.fr.length >= 30 && rp.len >= 30, 'chybí snímky');
    ok(rp.ev.some((e) => e[1] === 'l' && rp.ps[e[2]].id === 'p2'), 'chybí odchod hráče');
    ok(rp.ev.some((e) => e[1] === 'e' && e[2] === 'Konec zkoušky.'), 'chybí konec');
  }
  eq(rpOf(out.p2).length, 0, 'přehrání dostal i ten, kdo odešel');
  const before = out.p0.length;
  flush(room);
  eq(rpOf(out.p0.slice(before)).length, 0, 'přehrání se posílá znovu');
  room.toLobby(); room.tick(0.3);
  eq(rpOf(out.p0.slice(before)).length, 0);
});
test('přehrání kola: 10 hráčů a dlouhé kolo s mnoha poradami se vejde do 40 částí', () => {
  const { room, out } = makeRoom(10);
  for (let i = 1; i < 10; i++) { room.message('p' + i, { t: 'look', look: { name: 'Ž'.repeat(12), color: i } }); room.message('p' + i, { t: 'ready', on: true }); }
  room.startNow();
  const s = room.sim, rng = seeded(11), fish = '\u{1F41F}'.repeat(100);
  for (let sec = 0; sec < 1800; sec++) {
    for (const p of s.ps) Object.assign(p, { level: (sec + p.id.length) % 2, x: (rng() - 0.5) * 59, z: (rng() - 0.5) * 37 });
    for (let i = 0; i < 20; i++) s.step(0.05);
    if (sec % 100 === 50) {
      s.startMeeting(s.ps[sec % 10], null);
      for (let i = 0; i < 45; i++) s.chat(s.ps[i % 10].id, fish);
      while (s.state === 'meeting') s.step(0.05);
    }
  }
  s.end('crew', 'Ž'.repeat(200));
  flush(room);
  const parts = rpOf(out.p3);
  ok(parts.length > 1 && parts.length <= 40, 'částí je ' + parts.length);
  const max = Math.max(...parts.map((p) => Buffer.byteLength(JSON.stringify(p))));
  ok(max < 16000, 'část má ' + max + ' B');
  const rp = cfg.cleanReplay(parts);
  ok(rp && rp.fr.length <= 600 && rp.dt === 4, 'snímky se nezředily');
  ok(rp.len >= 1800 && rp.fr.length * rp.dt >= 1790, 'přehrání nepokrývá celé kolo');
  eq(rp.ev.filter((e) => e[1] === 'm').length, 18, 'porady');
  ok(rp.ev.filter((e) => e[1] === 'c').length <= 400, 'moc vět');
});
test('přehrání kola: cleanReplay odmítne nesmysly a texty zkrátí', () => {
  const { room, out } = makeRoom(1, { fillTo: 5, killCd: 90 });
  room.startNow();
  for (let i = 0; i < 400; i++) room.tick(0.05);
  room.sim.end('crew', 'x');
  flush(room);
  const good = rpOf(out.p0), copy = () => JSON.parse(JSON.stringify(good)), last = (c) => c.find((p) => p.fr.length);
  ok(cfg.cleanReplay(good), 'poctivé přehrání neprošlo');
  for (const junk of [null, 'x', 5, {}, [], [null], [{}], Array.from({ length: 41 }, (_, i) => ({ t: 'rp', i, n: 41, ev: [], fr: [] }))]) eq(cfg.cleanReplay(junk), null);
  const bad = {
    'chybí část': (c) => c.forEach((p) => { p.n = c.length + 1; }),
    'díra v částech': (c) => { c[0].i = 1; },
    'NaN v poloze': (c) => { last(c).fr[0][1] = NaN; },
    'Infinity v poloze': (c) => { last(c).fr[0][2] = Infinity; },
    'poloha mimo stanici': (c) => { last(c).fr[0][1] = 5000; },
    'text místo čísla': (c) => { last(c).fr[0][0] = '1'; },
    'krátký snímek': (c) => { last(c).fr[0].pop(); },
    'moc snímků': (c) => { last(c).fr = Array(601).fill(last(c).fr[0]); },
    'délka Infinity': (c) => { c[0].h.len = Infinity; },
    'role __proto__': (c) => { c[0].h.ps[0][3] = '__proto__'; },
    'cizí barva': (c) => { c[0].h.ps[0][2] = 99; },
    'moc hráčů': (c) => { c[0].h.ps = Array(11).fill(c[0].h.ps[0]); },
    'neznámá událost': (c) => { c[0].ev.push([1, '__proto__']); },
    'hráč mimo seznam': (c) => { c[0].ev.push([1, 'z', 0, 99, 1, 0, 0]); },
    'čas mimo kolo': (c) => { c[0].ev.push([1e9, 'f', 'lights']); },
    'neznámá sabotáž': (c) => { c[0].ev.push([1, 's', 'constructor']); },
    'moc událostí': (c) => { c[0].ev = Array(801).fill([1, 'f', 'lights']); },
    'hlavička přes __proto__': (c) => { const h = c[0].h; delete c[0].h; c[0] = JSON.parse(JSON.stringify(c[0]).replace('{', '{"__proto__":' + JSON.stringify({ h }) + ',')); },
  };
  for (const [name, spoil] of Object.entries(bad)) { const c = copy(); spoil(c); eq(cfg.cleanReplay(c), null, name); }
  const c = copy();
  c[0].h.ps[0][1] = 'Ž'.repeat(1000);
  c[0].ev.push([1, 'c', 0, 'x'.repeat(1e5), 'y'.repeat(500)], [2, 'e', { a: 1 }]);
  const rp = cfg.cleanReplay(c);
  ok(rp, 'dlouhé texty se mají zkrátit, ne odmítnout');
  eq(rp.ps[0].name.length, 12);
  const line = rp.ev.find((e) => e[1] === 'c' && e[2] === 0 && e[3].startsWith('x'));
  eq([line[3].length, line[4].length], [100, 30]);
  eq(rp.ev[rp.ev.length - 1], [2, 'e', '']);
});
test('přehrání kola: lživé „byl jsem v…“ dostane značku Nesedí, pravdivé ne', () => {
  const s = makeSim(['sab', 'crew', 'crew', 'crew', 'crew']);
  const rooms = d.STATIONS.filter((st) => d.byId[d.areaAt(st.level, st.x, st.z)].type === 'room');
  const a = rooms[0], b = rooms.find((st) => s.room(st) !== s.room(a));
  const ra = s.room(a), rb = s.room(b);
  put(s.ps[0], a); put(s.ps[1], b); put(s.ps[2], b); put(s.ps[3], a);
  run(s, 25);
  s.startMeeting(s.ps[1], null);
  s.chat('p0', 'Byl jsem tady: ' + rb + '.');                    // lže
  s.chat('p1', 'Já jsem byl tady: ' + rb + ', fakt.');           // pravda
  s.chat('p2', 'Nic jsem neviděl.');                             // žádná místnost
  s.chat('p3', 'Byl jsem tady: ' + ra + ' a pak tady: ' + rb);   // dvě místnosti, nejisté
  s.line(s.ps[4], 'Já ne! Byl jsem tady: ' + rb + '.', false, ra);    // bot se brání lží
  s.line(s.ps[4], 'Já ne! Byl jsem tady: Chodba k dílně.', false, 'Chodba k dílně');   // bot říká pravdu (chodba)
  const lines = s.rec.ev.filter((e) => e[1] === 'c');
  eq(lines.map((e) => e[4]), [ra, '', '', '', ra, '']);
  ok(s.slow('p2').meeting.log.every((l) => l.length === 4), 'kde kdo byl, se dostalo do porady');
  // Kdo v místnosti byl aspoň chvíli, toho to neoznačí
  const t = makeSim(['sab', 'crew', 'crew', 'crew']);
  put(t.ps[0], b); run(t, 3); put(t.ps[0], a); run(t, 15);
  t.startMeeting(t.ps[1], null);
  t.chat('p0', 'Byl jsem tady: ' + rb);
  eq(t.rec.ev.filter((e) => e[1] === 'c').map((e) => e[4]), ['']);
  // Zhaslí si píšou jen mezi sebou: jejich chat do záznamu nejde
  t.ps[2].alive = false; t.chat('p2', 'Já jsem byl tady: ' + ra);
  eq(t.rec.ev.filter((e) => e[1] === 'c').length, 1);
  // Pády a diakritika
  eq(['Byl jsem v dílně', 'jsem byl na mustku', 'byl jsem v kajutách', 'jsem byl v chodbě k sonaru', 'byl v dílně', 'jsem v dílně a v kajutách'].map(claimedRoom),
    ['Dílna', 'Můstek', 'Kajuty', '', '', '']);
});
test('přehrání kola: funguje v módech bez porad a na vlastní mapě', () => {
  for (const mode of [1, 2]) {
    const s = modeMatch(mode * 7 + 1, mode);
    const rp = s.replay();
    ok(rp && rp.mode === mode && rp.fr.length > 5, 'mód ' + mode);
    ok(!rp.ev.some((e) => e[1] === 'm' || e[1] === 'c'), 'porada v módu ' + mode);
    ok(mode !== 2 || rp.ev.some((e) => e[1] === 'z' && e[2] >= 0), 'v bitvě chybí zhasnutí');
  }
  const { room, out } = makeRoom(1, { fillTo: 6 });
  room.setMap(d.sampleMap());
  room.startNow();
  for (let i = 0; i < 600; i++) room.tick(0.05);
  if (room.sim.state !== 'end') room.sim.end('crew', 'x');
  flush(room);
  const rp = cfg.cleanReplay(rpOf(out.p0));
  ok(rp && rp.map === room.mapKey && rp.map !== '', 'přehrání nezná vlastní mapu');
  room.toLobby(); d.load(null);
});

console.log('Vlastní mapy');
// Na vlastní mapu se přepne jen uvnitř, pak se vždy vrátí výchozí stanice
function onMap(def, fn) { try { ok(d.load(def), 'mapa se nenačetla'); fn(); } finally { d.load(null); } }
test('ukázková mapa projde kontrolou a kontrola nezmění načtenou stanici', () => {
  const before = [d.mapKey, d.STATIONS.length, d.edges.length];
  eq(d.checkMap(d.sampleMap()), []);
  eq([d.mapKey, d.STATIONS.length, d.edges.length], before);
  ok(d.findPath(d.SPAWNS[0], d.STATIONS[9]), 'výchozí navigace po kontrole nefunguje');
});
test('text sabotáže jmenuje místnost z právě načtené mapy', () => {
  for (const type of Object.keys(SABOTAGE)) ok(sabotageText(type).endsWith('Oprava: ' + d.byId[d.FIXES[type].area].name), type);
  ok(sabotageText('flood').startsWith('Tunel'));
  const def = d.sampleMap();
  def.rooms.forEach((r, i) => { r.n = 'Místo ' + i; });
  onMap(def, () => {
    for (const type of Object.keys(SABOTAGE)) ok(/Oprava: Místo \d+$/.test(sabotageText(type)), type + ': ' + sabotageText(type));
    ok(sabotageText('flood').startsWith('Voda'), 'vlastní mapa nemusí mít tunel');
  });
  ok(!sabotageText('lights').includes('Místo'), 'po návratu zůstal název z vlastní mapy');
});
test('cleanMap odmítne nesmysly a všechno omezí', () => {
  for (const junk of [null, 1, 'x', [], {}, { v: 2 }, { ...d.sampleMap(), g: ['..', '..'] }, { ...d.sampleMap(), rooms: [] },
    { ...d.sampleMap(), bell: null }, { ...d.sampleMap(), start: { L: 5, x: 0, z: 0 } }, { ...d.sampleMap(), g: 'x' }]) eq(d.cleanMap(junk), null);
  const raw = d.sampleMap();
  raw.name = '<b>' + 'x'.repeat(100);
  raw.rooms = Array.from({ length: 50 }, (_, i) => ({ n: 'Ž'.repeat(40), c: i === 0 ? 99 : 1, t: 'zzz', __proto__: { evil: 1 } }));
  raw.tasks = [...raw.tasks, { id: 'algae', L: 0, x: 1, z: 1, s: 'n' }, { id: '__proto__', L: 0, x: 1, z: 1, s: 'n' }, { id: 'nope', L: 0, x: 1, z: 1, s: 'n' }];
  raw.fixes = { ...raw.fixes, __proto__: { x: 1 }, constructor: { L: 0, x: 1, z: 1, s: 'n' } };
  raw.links = [...Array(300)].map(() => ['m0', 'm1']).concat([['m0', 'm0'], ['m0', 'm99'], ['x', 'y']]);
  raw.hatches = Array(20).fill({ L: 0, x: 2, z: 7, s: 'n', n: 1 });
  raw.ramps = [{ x0: 14, z0: 6, x1: 16, z1: 11, up: 'ss' }, { x0: 5, z0: 5, x1: 5, z1: 9, up: 'n' }];
  const c = d.cleanMap(raw);
  ok(c && c.name.length === 30 && !/[<>]/.test(c.name), 'název');
  ok(c.rooms.length === d.MAX_ROOMS && c.rooms.every((r) => r.n.length === 24 && r.c >= 0 && r.c < d.COLORS.length && r.t === 'r'), 'místnosti');
  eq(c.tasks.map((t) => t.id), d.sampleMap().tasks.map((t) => t.id), 'úkoly bez cizích a dvojích');
  eq(Object.keys(c.fixes).sort(), ['flood', 'lights', 'noise']);
  eq(c.links, [['m0', 'm1']], 'průchody');
  eq(c.hatches, [], 'průlezy jen v západní nebo východní zdi');
  eq(c.ramps, [], 'rampy');
  eq(d.cleanMap(c), c, 'druhý úklid nic nezmění');
});
test('kontrola najde nedostupné místnosti, chybějící opravy a pulty mimo zeď', () => {
  const raw = d.sampleMap();
  raw.links = [['m0', 'm1']];
  delete raw.fixes.noise;
  raw.tasks[0] = { id: 'algae', L: 0, x: 5, z: 4, s: 'n' };       // uprostřed místnosti
  const p = d.checkMap(raw).join(' | ');
  ok(/Sklad/.test(p) && /Laboratoř/.test(p) && /Dílna/.test(p), 'nedostupné místnosti: ' + p);
  ok(/Vyčisti signál/.test(p), 'chybějící oprava: ' + p);
  ok(/u zdi/.test(p), 'pult mimo zeď: ' + p);
  eq(d.mapKey, '');
});
test('na vlastní mapě jsou důležitá místa volná, dosažitelná a rampa vede mezi patry', () => {
  onMap(d.sampleMap(), () => {
    ok(d.mapKey && d.LIFT === null && d.FLOOD_AREA === 'm0', 'stav mapy');
    const pts = [...d.STATIONS, ...Object.values(d.FIXES), ...d.HATCHES, ...d.MODULES, ...d.SPAWNS];
    for (const p of pts) ok(!d.blocked(p.level, p.x, p.z, 0.36), 'zablokované místo ' + JSON.stringify(p));
    for (const b of pts) ok(d.findPath(d.SPAWNS[0], b), 'není cesta k ' + JSON.stringify(b));
    ok(d.findPath(d.SPAWNS[0], { level: d.BELL.level, x: d.BELL.x + 1, z: d.BELL.z }), 'není cesta ke zvonu');
    ok(new Set(pts.map((p) => p.level)).size === 2, 'věci jsou v obou patrech');
    ok(!d.findPath(d.LOBBY_SPAWNS[0], d.SPAWNS[0]), 'z přípravny vede cesta do stanice');
  });
  eq(d.STATIONS.length, 10, 'výchozí stanice se nevrátila');
});
test('místnost pošle mapu každému jednou a host ji po síti změnit nemůže', () => {
  const { room, out } = makeRoom(3);
  ok(room.setMap(d.sampleMap()));
  room.message('p1', { t: 'map', def: null }); room.message('p1', { t: 'setMap', def: null });
  ok(room.map, 'host změnil mapu');
  room.tick(0.3); room.tick(0.3);
  for (const id of ['p0', 'p1', 'p2']) {
    const maps = out[id].filter((m) => m.t === 'map');
    eq(maps.length, 1, 'počet map pro ' + id);
    eq(d.keyOf(d.cleanMap(maps[0].def)), maps[0].key, 'otisk po úklidu');
    ok(Buffer.byteLength(JSON.stringify(maps[0])) < 16000, 'mapa je moc velká');
  }
  ok(out.p1.filter((m) => m.t === 's').pop().map[0] === room.mapKey, 'stav nenese otisk mapy');
  ok(!room.setMap({ v: 1 }) && room.map, 'rozbitá mapa prošla');
  for (const id of ['p1', 'p2']) room.message(id, { t: 'ready', on: true });
  ok(room.startNow() && d.mapKey === room.mapKey, 'kolo nezačalo na mapě hostitele');
  ok(!room.setMap(null), 'mapu jde změnit uprostřed kola');
  room.toLobby(); d.load(null);
});
test('největší možná mapa se vejde do zprávy', () => {
  const raw = d.sampleMap();
  raw.name = 'Ž'.repeat(30);
  raw.rooms = Array.from({ length: d.MAX_ROOMS }, (_, i) => ({ n: 'Ž'.repeat(24), c: i % 12, t: 'r' }));
  raw.g = [0, 1].map(() => Array.from({ length: d.W * d.D }, (_, i) => d.ALPHA[i % d.MAX_ROOMS]).join(''));
  raw.links = [];
  for (let a = 0; a < d.MAX_ROOMS && raw.links.length < 200; a++) for (let b = a + 1; b < d.MAX_ROOMS && raw.links.length < 200; b++) raw.links.push(['m' + a, 'm' + b]);
  const c = d.cleanMap(raw);
  eq(c.links.length, 200);
  const bytes = Buffer.byteLength(JSON.stringify({ t: 'map', key: d.keyOf(c), def: c }));
  ok(bytes < 16000, 'zpráva má ' + bytes + ' B');
  ok(Buffer.byteLength(JSON.stringify(c)) <= 16000, 'databáze by mapu nepřijala');
});
test('10 zápasů s boty na vlastní mapě', () => {
  const wins = { crew: 0, sab: 0, solo: 0 };
  for (let i = 0; i < 10; i++) {
    const room = new Room(() => {}, {}, seeded(i * 17 + 3));
    room.join('me', { name: 'Ty' }, true);
    room.setMap(d.sampleMap());
    room.startNow();
    const s = room.sim;
    let n = 0, walls = 0;
    while (s.state !== 'end' && s.time < 1500 && n++ < 60000) {
      room.tick(0.05);
      if (n % 40 === 0) for (const p of s.ps) if (p.bot && p.alive && d.blocked(p.level, p.x, p.z, 0.2)) walls++;
      if (s.state === 'play' && n % 520 === 0) { const me = s.byId.get('me'), t = me.tasks.find((q) => !me.done.includes(q)); if (t) s.finishTask(me, t); }
    }
    ok(s.result && s.result.winner, 'zápas neskončil');
    eq(walls, 0, 'bot ve zdi');
    ok(s.ps.every((p) => p.tasks.length && p.tasks.every((t) => d.STATIONS.some((q) => q.id === t))), 'úkol mimo mapu');
    wins[s.result.winner]++;
  }
  d.load(null);
  console.log('      posádka ' + wins.crew + ', sabotéři ' + wins.sab + ', Lovec perel ' + wins.solo);
});

console.log('Web a databáze');
const fs = require('fs'), path = require('path');
const file = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
test('v souborech hry není tajný klíč', () => {
  const conf = require('../js/cloud-config.js');
  ok(!conf.url === !conf.key, 'chybí adresa, nebo klíč');
  ok(!conf.url || /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(conf.url), 'divná adresa Supabase');
  ok(!conf.key || /^sb_publishable_[\w-]+$/.test(conf.key), 'do hry patří jen veřejný klíč');
  const files = ['index.html', 'privacy.html', 'style.css', 'vercel.json', ...fs.readdirSync(path.join(__dirname, '../js')).map((f) => 'js/' + f)];
  for (const f of files) ok(!/sb_secret_[\w-]{8}|eyJ[\w-]{10,}\.eyJ|postgres(ql)?:\/\//.test(file(f)), 'možný tajný klíč: ' + f);
});
test('vercel.json odpovídá hře a nepovoluje nebezpečné skripty', () => {
  eq(file('vercel.json'), require('../tools/vercel-config.js').build(), 'spusť node tools/vercel-config.js');
  ok(!/unsafe-inline|unsafe-eval|script-src[^;]*\s(\*|https:)(\s|;)/.test(file('vercel.json')), 'příliš volná pravidla');
});
const migrations = () => fs.readdirSync(path.join(__dirname, '../supabase/migrations')).sort()
  .map((f) => file('supabase/migrations/' + f)).join('\n');
test('databáze zná všechny role a chrání každou tabulku', () => {
  const sql = migrations();
  for (const [name, r] of Object.entries(cfg.ROLES)) {
    const line = sql.split('\n').find((l) => /^\s*when p_role/.test(l) && l.includes("'" + name + "'"));
    ok(line && line.trim().endsWith("then '" + r.team + "'"), 'role ' + name);
  }
  for (const [, t] of sql.matchAll(/create table (public\.\w+)/g)) ok(sql.includes('alter table ' + t + ' enable row level security'), t + ' nemá RLS');
  const fns = [...sql.matchAll(/create (or replace )?function[\s\S]*?as \$\$/g)].map((m) => m[0]);
  ok(fns.length >= 7 && fns.every((f) => f.includes("set search_path = ''")), 'funkce bez pevného search_path');
  // Nepřihlášený smí jen žebříček, číst katalog s pravidly a prohlížet a stahovat mapy
  const allowed = [/grant execute on function public\.leaderboard\(\) to anon, authenticated;/g,
    /grant select on public\.shop_items, public\.game_rules to anon, authenticated;/g,
    /grant execute on function public\.list_maps\(text\), public\.get_map\(bigint\) to anon, authenticated;/g,
    /grant execute on function public\.list_rooms\(\) to anon, authenticated;/g];
  ok(!/grant [^;]*\bto [^;]*anon/.test(allowed.reduce((s, r) => s.replace(r, ''), sql)), 'nepřihlášený smí víc, než má');
  // Peněženku smí měnit jen databáze
  ok(!/grant (insert|update) \([^)]*(bubbles|scans|photos)/.test(sql), 'hráč by si mohl upravit bubliny');
  for (const key of Object.keys(require('../js/catalog.js').RULES)) ok(sql.includes("'" + key + "'"), 'databáze nepoužívá pravidlo ' + key);
});
test('online hra je jen pro přihlášené (menu i databáze)', () => {
  // Platí nejnovější pravidla kanálu místnosti (migrace jdou po pořadí): jen přihlášený, ne anonymní účet
  const sql = migrations();
  for (const name of ['mistnost prijem', 'mistnost odesilani']) {
    const all = [...sql.matchAll(new RegExp('create policy "' + name + '" on realtime\\.messages\\s+for \\w+ to ([^\\n]+)', 'g'))];
    ok(all.length > 0, 'chybí pravidlo ' + name);
    eq(all.length && all[all.length - 1][1].trim(), 'authenticated', name + ' pouští i nepřihlášené');
  }
  ok(sql.slice(sql.lastIndexOf('create policy "mistnost')).includes('is_anonymous'), 'anonymní účet by prošel do kanálu');
  // Menu: vytvořit, připojit se i Veřejné hry nejdřív zkontrolují přihlášení
  const game = file('js/game.js');
  ok(/click\('create', \(\) => online\(/.test(game) && /online\(\(\) => joinGame\(/.test(game), 'online hra bez kontroly přihlášení');
  ok(!/connect\(\(\) => (hostGame\(true\)|joinGame)/.test(game), 'online hra jde spustit obejitím kontroly');
  ok(/hooks\.mayGoOnline\(\)/.test(file('js/rooms.js')), 'Veřejné hry bez kontroly přihlášení');
});
test('katalog sedí se vzhledem robotů a s databází', () => {
  const cat = require('../js/catalog.js');
  const ids = new Set(), slots = new Set();
  for (const it of cat.ITEMS) {
    ok(/^[a-z0-9-]{2,40}$/.test(it.id) && !ids.has(it.id), 'špatné nebo dvojí id ' + it.id);
    ids.add(it.id);
    ok(Object.hasOwn(cfg.LOOK, it.key) && Number.isInteger(it.i) && it.i > 0 && it.i < cfg.LOOK[it.key].length, 'věc mimo vzhled ' + it.id);
    ok(!slots.has(it.key + ':' + it.i), 'dvě věci na jednom místě ' + it.id);
    slots.add(it.key + ':' + it.i);
  }
  ok(cat.SHOP.every((it) => it.bubbles + it.scans > 0) && cat.REWARDS.every((it) => it.photos > 0), 'věc bez ceny');
  eq(file('supabase/catalog.sql'), require('../tools/catalog-sql.js').build(), 'spusť node tools/catalog-sql.js');
  const sea = file('js/sea.js');
  for (const c of cat.CREATURES) ok(new RegExp('\\n\\s+' + c.shape + '\\(g, c\\)').test(sea), 'chybí tvar zvířete ' + c.shape);
  ok(cat.CREATURES.some((c) => c.rare) && cat.CREATURES.some((c) => !c.rare), 'chybí vzácná nebo běžná zvířata');
});
test('zamčenou kosmetiku nejde nosit', () => {
  const cat = require('../js/catalog.js');
  const fancy = { name: 'X', color: 13, glow: 8, trim: 1, pattern: 7, hat: 11, mark: 12 };
  eq(cat.allowedLook(fancy, new Set()), { name: 'X', color: 0, glow: 0, trim: 1, pattern: 0, hat: 0, mark: 0 });
  eq(cat.allowedLook(fancy, new Set(['hat-pearl', 'mark-octo'])).hat, 11);
  eq(cat.allowedLook({ ...fancy, hat: 3 }, null).hat, 3, 'věc zdarma');
});

console.log('Celé zápasy s boty');
function match(seed, change) {
  const rng = seeded(seed), room = new Room(() => {}, change, rng);
  room.join('me', { name: 'Ty' }, true);
  room.startNow();
  const s = room.sim, me = s.byId.get('me');
  let next = 20, walls = 0, n = 0;
  while (s.state !== 'end' && s.time < 1500 && n++ < 60000) {
    room.tick(0.05);
    if (n % 40 === 0) for (const p of s.ps) if (p.bot && p.alive && d.blocked(p.level, p.x, p.z, 0.2)) walls++;
    if (s.state === 'play' && s.time > next) {      // hráč plní úkoly pomalým tempem
      const t = me.tasks.find((q) => !me.done.includes(q));
      if (t) s.finishTask(me, t);
      next += 26;
    }
  }
  return { winner: s.result && s.result.winner, time: s.time, walls };
}
for (const [name, change] of Object.entries(cfg.PRESETS)) {
  test('20 zápasů: ' + name, () => {
    const res = Array.from({ length: 20 }, (_, i) => match(i * 31 + 5, change)), wins = { crew: 0, sab: 0, solo: 0 };
    for (const r of res) { ok(r.winner, 'zápas neskončil'); eq(r.walls, 0, 'bot ve zdi'); wins[r.winner]++; }
    const avg = Math.round(res.reduce((a, r) => a + r.time, 0) / res.length);
    console.log('      posádka ' + wins.crew + ', sabotéři ' + wins.sab + ', Lovec perel ' + wins.solo + ', průměr ' + avg + ' s bez porad');
  });
}

console.log('\nProšlo ' + passed + ', chyb ' + failed);
process.exitCode = failed ? 1 : 0;
