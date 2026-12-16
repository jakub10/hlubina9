// HLUBINA 9 – plán stanice, kolize a hledání cest. Bez závislosti na Three.js,
// takže se dá testovat i v Node. Jednotky: metry, buňka mřížky = 2 × 2 m.
// Stanice je buď výchozí (Hlubina 9), nebo vlastní mapa z editoru: load(def) ji přestaví na místě,
// takže všichni, kdo čtou H9.data.*, hned vidí novou mapu. Přípravna (úroveň 2) je vždy stejná.
(function (root) {
  'use strict';
  const CELL = 2, W = 30, D = 19, LEVEL_H = 6;
  const wx = (c) => (c - W / 2) * CELL;
  const wz = (c) => (c - D / 2) * CELL;
  const cellX = (x) => Math.floor(x / CELL + W / 2);
  const cellZ = (z) => Math.floor(z / CELL + D / 2);

  // [patro, id, x0, z0, x1, z1, název, barva, typ] – x1/z1 už do oblasti nepatří
  const DEF_AREAS = [
    // horní patro
    [1, 'green', 0, 0, 8, 7, 'Skleník řas', 0x5dffa0, 'room'],
    [1, 'sonar', 11, 0, 19, 6, 'Sonar', 0x39d0ff, 'room'],
    [1, 'dock', 22, 0, 30, 8, 'Dok ponorky', 0xffb45c, 'room'],
    [1, 'cabins', 0, 11, 8, 19, 'Kajuty', 0xff9ecb, 'room'],
    [1, 'bridge', 10, 9, 20, 19, 'Můstek', 0x8ab8ff, 'room'],
    [1, 'workshop', 22, 11, 30, 19, 'Dílna', 0xffd84d, 'room'],
    [1, 'u1', 8, 2, 11, 4, 'Severní chodba', 0x4fa3c7, 'hall'],
    [1, 'u2', 19, 2, 22, 4, 'Severní chodba', 0x4fa3c7, 'hall'],
    [1, 'u3', 3, 7, 5, 11, 'Západní chodba', 0x4fa3c7, 'hall'],
    [1, 'u4', 25, 8, 27, 11, 'Východní chodba', 0x4fa3c7, 'hall'],
    [1, 'u5', 8, 13, 10, 15, 'Chodba ke kajutám', 0x4fa3c7, 'hall'],
    [1, 'u6', 20, 13, 22, 15, 'Chodba k dílně', 0x4fa3c7, 'hall'],
    [1, 'u7', 14, 6, 16, 9, 'Chodba k sonaru', 0x4fa3c7, 'hall'],
    [1, 'lift1', 13, 7, 14, 8, 'Výtah', 0xffffff, 'lift'],
    [1, 'hole', 12, 11, 18, 13, '', 0, 'hole'],
    [1, 'hole', 12, 15, 18, 17, '', 0, 'hole'],
    // dolní patro
    [0, 'aqua', 0, 0, 8, 7, 'Akvárium', 0x2ee6d6, 'room'],
    [0, 'pumps', 11, 0, 19, 6, 'Čerpadla', 0x4f9dff, 'room'],
    [0, 'samples', 22, 0, 30, 8, 'Sklad vzorků', 0xb58cff, 'room'],
    [0, 'airlock', 0, 11, 8, 19, 'Tlaková komora', 0xff7a66, 'room'],
    [0, 'gen', 22, 11, 30, 19, 'Generátor', 0xfff07a, 'room'],
    [0, 'tunnel', 8, 13, 22, 15, 'Skleněný tunel', 0x35e0ff, 'hall'],
    [0, 'l1', 8, 2, 11, 4, 'Spodní chodba', 0x3f88b8, 'hall'],
    [0, 'l2', 19, 2, 22, 4, 'Spodní chodba', 0x3f88b8, 'hall'],
    [0, 'l3', 3, 7, 5, 11, 'Západní chodba', 0x3f88b8, 'hall'],
    [0, 'l4', 25, 8, 27, 11, 'Východní chodba', 0x3f88b8, 'hall'],
    [0, 'l5', 14, 6, 16, 13, 'Chodba k tunelu', 0x35e0ff, 'hall'],
    [0, 'lift0', 13, 7, 14, 8, 'Výtah', 0xffffff, 'lift'],
    // přípravna (lobby) má vlastní úroveň 2
    [2, 'lobby', 10, 5, 20, 14, 'Přípravna', 0x7fe8ff, 'room'],
    // rampy (-1) leží v obou patrech stanice zároveň
    [-1, 'rampW', 8, 4, 10, 13, 'Západní rampa', 0x9fe8ff, 'ramp'],
    [-1, 'rampE', 20, 4, 22, 13, 'Východní rampa', 0x9fe8ff, 'ramp'],
  ].map(([level, id, x0, z0, x1, z1, name, color, type]) => ({ level, id, x0, z0, x1, z1, name, color, type }));
  // Kterým směrem rampa stoupá (n = k menšímu z, s = k většímu z, w/e podobně v ose x)
  const DEF_RAMPS = { rampW: 's', rampE: 'n' };

  // Vyříznuté buňky: místnosti tak nejsou jen obdélníky (zkosené rohy, výklenky, tvar L).
  // [x, z] buňky v mřížce. Nesmí zasáhnout úkol, průlez, modul ani průchod.
  const DEF_CUTS = {
    green: [[0, 0], [1, 0], [0, 1], [7, 6]],
    sonar: [[11, 0], [18, 0], [18, 5]],
    dock: [[22, 0], [29, 0], [22, 7], [29, 7]],
    cabins: [[0, 11], [1, 11], [7, 18], [7, 17]],
    workshop: [[22, 11], [22, 18], [29, 18], [28, 18]],
    aqua: [[0, 0], [7, 0], [7, 6], [0, 6]],
    pumps: [[11, 0], [11, 5]],
    samples: [[29, 0], [29, 7], [22, 7]],
    airlock: [[0, 18], [7, 18], [7, 11]],
    gen: [[22, 11], [22, 18], [29, 18], [23, 18]],
  };
  const DEF_LINKS = ['green-u1 u1-sonar sonar-u2 u2-dock green-u3 u3-cabins dock-u4 u4-workshop cabins-u5 u5-bridge',
    'bridge-u6 u6-workshop sonar-u7 u7-bridge u7-lift1 u5-rampW u2-rampE',
    'aqua-l1 l1-pumps pumps-l2 l2-samples aqua-l3 l3-airlock samples-l4 l4-gen airlock-tunnel',
    'tunnel-gen pumps-l5 l5-tunnel l5-lift0 l1-rampW tunnel-rampE'].join(' ').split(' ').map((s) => s.split('-'));

  // ---------- vlastní mapy: co se dá v editoru použít ----------
  const TASKS = {
    algae: 'Zasaď řasy', sonar: 'Nalaď sonar', bolts: 'Utáhni šrouby', pairs: 'Spáruj nálepky', memory: 'Zopakuj signál',
    feed: 'Nakrm ryby', timing: 'Nastartuj čerpadlo', match: 'Urči vzorek', pressure: 'Vyrovnej tlak', circuit: 'Propoj turbínu',
  };
  const FIX_NAMES = { lights: 'Nahoď proud', flood: 'Odčerpej vodu', noise: 'Vyčisti signál' };
  const COLORS = [0x5dffa0, 0x39d0ff, 0xffb45c, 0xff9ecb, 0x8ab8ff, 0xffd84d, 0x2ee6d6, 0x4f9dff, 0xb58cff, 0xff7a66, 0xfff07a, 0x4fa3c7];
  const ALPHA = 'abcdefghijklmnopqrstuvwxyzABCD';             // znak v mřížce = číslo místnosti
  const MAX_ROOMS = ALPHA.length, MAX_RAMPS = 4, MAX_HATCHES = 8, MAX_MODS = 2;
  const SIDES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };

  // 0 = dolní patro, 1 = horní patro, 2 = přípravna
  const LEVELS = 3, BASE = [0, LEVEL_H, 3];
  const baseY = (L) => BASE[L];

  // ---------- stav aktuální mapy (load() ho přepíše) ----------
  let AREAS, CUTS, RAMPS, open, grid, byId, custom = null, mapKey = '', FLOOD_AREA = 'tunnel', rampEnds = null;
  const isCut = (id, x, z) => !!CUTS[id] && CUTS[id].some(([cx, cz]) => cx === x && cz === z);
  const cell = (L, x, z) => (x < 0 || z < 0 || x >= W || z >= D) ? null : grid[L][z * W + x];
  const areaAt = (L, x, z) => cell(L, cellX(x), cellZ(z));
  const inPool = (x, z) => !custom && x >= 10 && x < 20 && z >= 9 && z < 19;
  const isRamp = (id) => !!id && Object.hasOwn(RAMPS, id);

  function heightAt(L, x, z) {
    const id = areaAt(L, x, z);
    if (!isRamp(id)) return BASE[L];
    const r = RAMPS[id], ns = r.up === 'n' || r.up === 's';
    const a0 = ns ? wz(r.z0) : wx(r.x0), a1 = ns ? wz(r.z1) : wx(r.x1);
    let t = Math.max(0, Math.min(1, ((ns ? z : x) - a0) / (a1 - a0)));
    if (r.up === 'n' || r.up === 'w') t = 1 - t;
    return LEVEL_H * t;
  }
  const levelAt = (L, x, z) => isRamp(areaAt(L, x, z)) ? (heightAt(L, x, z) > LEVEL_H / 2 ? 1 : 0) : L;

  // ---------- hrany (stěny, okna, zábradlí, průchody) ----------
  let edges, near, solidWalls;
  // Hrany u buňky: pole podle patra a buňky (i o jednu za okrajem mapy). Rychlejší než klíč z textu,
  // počítá se to v každém kroku robotů i při stavbě navigace.
  const NW = W + 2, ND = D + 2;
  const nearAt = (L, cx, cz) => (L >= 0 && L < LEVELS && cx >= -1 && cz >= -1 && cx <= W && cz <= D) ? (L * ND + cz + 1) * NW + cx + 1 : -1;
  // U vlastních map je rampa otevřená jen na koncích: dole do dolního patra, nahoře do horního.
  function rampEndOk(L, a, b, x, z, vertical) {
    const id = isRamp(a) ? a : isRamp(b) ? b : null;
    if (!id || !rampEnds) return true;
    const r = RAMPS[id], high = r.up === 's' ? ['z', r.z1] : r.up === 'n' ? ['z', r.z0] : r.up === 'e' ? ['x', r.x1] : ['x', r.x0];
    const low = r.up === 's' ? ['z', r.z0] : r.up === 'n' ? ['z', r.z1] : r.up === 'e' ? ['x', r.x0] : ['x', r.x1];
    const [axis, line] = L === 1 ? high : low;
    return axis === 'z' ? (!vertical && z === line) : (vertical && x === line);
  }
  function addEdge(L, x, z, vertical) {
    const ax = vertical ? x - 1 : x, az = vertical ? z : z - 1;
    const a = cell(L, ax, az), b = cell(L, x, z);
    if (a === b) return;
    let kind = 'wall';
    const outside = (cx, cz) => cx < 0 || cz < 0 || cx >= W || cz >= D;
    const glassy = (id, ox, oz, other) => !custom && (
      (L === 0 && !other && inPool(ox, oz) && (id === 'tunnel' || id === 'l5' || isRamp(id))) ||
      (L === 1 && isRamp(id) && other === 'bridge'));
    if (open.has(a + '|' + b) && rampEndOk(L, a, b, x, z, vertical)) kind = 'open';
    else if (a === 'hole' || b === 'hole') kind = 'rail';
    else if (glassy(a, x, z, b) || glassy(b, ax, az, a)) kind = 'glass';
    else if (L === 2) kind = 'window';
    else if ((!a && (custom || outside(ax, az))) || (!b && (custom || outside(x, z)))) kind = ((vertical ? z : x) % 4 === 0) ? 'wall' : 'window';
    const e = {
      L, kind, vertical, a, b, id: a && a !== 'hole' ? a : b,
      x0: wx(x), z0: wz(z), x1: vertical ? wx(x) : wx(x + 1), z1: vertical ? wz(z + 1) : wz(z),
    };
    edges.push(e);
    if (kind === 'open') return;
    if (kind === 'wall') solidWalls[L].push(e);
    for (const [cx, cz] of [[ax, az], [x, z]]) {
      const k = nearAt(L, cx, cz);
      if (!near[k]) near[k] = [];
      near[k].push(e);
    }
  }

  // ---------- překážky: { L, x, z, r } nebo { L, x, z, hx, hz } ----------
  let props;
  function addProp(p) { props.push(p); }
  function nearestOn(p, x, z) {
    if (p.r !== undefined) return [p.x, p.z, p.r];
    return [Math.max(p.x - p.hx, Math.min(p.x + p.hx, x)), Math.max(p.z - p.hz, Math.min(p.z + p.hz, z)), 0];
  }
  function eachWall(L, x, z, fn) {
    const cx = cellX(x), cz = cellZ(z);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const k = nearAt(L, cx + dx, cz + dz), list = k >= 0 ? near[k] : null;
      if (list) for (const e of list) if (fn(e)) return true;
    }
    return false;
  }
  const onEdge = (e, x, z) => e.vertical
    ? [e.x0, Math.max(e.z0, Math.min(e.z1, z))]
    : [Math.max(e.x0, Math.min(e.x1, x)), e.z0];
  const walkable = (L, x, z) => { const id = areaAt(L, x, z); return !!id && id !== 'hole'; };

  function collide(L, x, z, r) {
    const push = (px, pz, min) => {
      const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
      if (d < min && d > 1e-5) { x = px + dx / d * min; z = pz + dz / d * min; }
    };
    for (let pass = 0; pass < 2; pass++) {
      eachWall(L, x, z, (e) => { const [px, pz] = onEdge(e, x, z); push(px, pz, r + 0.12); return false; });
      for (const p of props) if (p.L === L) { const [px, pz, pr] = nearestOn(p, x, z); push(px, pz, r + pr); }
    }
    return [x, z];
  }
  // Je bod blíž než lim? Stejný výsledek jako Math.hypot(dx, dz) < lim, ale vzdálené věci odmítne
  // levně: hypot nikdy není menší než větší ze dvou rozdílů.
  const closer = (dx, dz, lim) => Math.abs(dx) < lim && Math.abs(dz) < lim && Math.hypot(dx, dz) < lim;
  // Totéž co eachWall + onEdge + nearestOn, jen bez pomocných polí: volá se desetitisíckrát
  // (stavba navigace při načtení, cesty a kroky robotů), na slabém procesoru to bylo znát.
  function blocked(L, x, z, r) {
    if (!walkable(L, x, z)) return true;
    const cx = cellX(x), cz = cellZ(z), rw = r + 0.12;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const k = nearAt(L, cx + dx, cz + dz), list = k >= 0 ? near[k] : null;
      if (list) for (const e of list) {
        const px = e.vertical ? e.x0 : Math.max(e.x0, Math.min(e.x1, x)), pz = e.vertical ? Math.max(e.z0, Math.min(e.z1, z)) : e.z0;
        if (closer(x - px, z - pz, rw)) return true;
      }
    }
    for (const p of props) if (p.L === L) {
      if (p.r !== undefined) { if (closer(x - p.x, z - p.z, r + p.r)) return true; continue; }
      const px = Math.max(p.x - p.hx, Math.min(p.x + p.hx, x)), pz = Math.max(p.z - p.hz, Math.min(p.z + p.hz, z));
      if (closer(x - px, z - pz, r)) return true;
    }
    return false;
  }
  // Projde úsečku; vrací patro na konci, nebo -1 když něco stojí v cestě.
  function trace(L, x0, z0, x1, z1, r) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
      if (blocked(L, x, z, r)) return -1;
      L = levelAt(L, x, z);
    }
    return L;
  }
  // Přímá viditelnost: brání jen plné stěny (sklo a zábradlí ne).
  function sees(a, b, range) {
    if (a.level !== b.level) return false;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d > range) return false;
    for (const e of solidWalls[a.level]) {
      const p0 = e.vertical ? a.x : a.z, p1 = e.vertical ? b.x : b.z, at = e.vertical ? e.x0 : e.z0;
      if ((p0 - at) * (p1 - at) >= 0) continue;
      const k = (at - p0) / (p1 - p0);
      const q = e.vertical ? a.z + (b.z - a.z) * k : a.x + (b.x - a.x) * k;
      if (q > (e.vertical ? e.z0 : e.x0) - 0.1 && q < (e.vertical ? e.z1 : e.x1) + 0.1) return false;
    }
    return true;
  }

  // ---------- navigace ----------
  const N = W * D;
  const idx = (L, x, z) => L * N + z * W + x;
  const center = (i) => ({ level: Math.floor(i / N), x: wx(i % N % W + 0.5), z: wz(Math.floor(i % N / W) + 0.5) });
  let nbs = null;
  function buildNav() {
    nbs = new Array(N * LEVELS).fill(null);
    for (let L = 0; L < LEVELS; L++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const i = idx(L, x, z), c = center(i);
      if (levelAt(L, c.x, c.z) !== L || blocked(L, c.x, c.z, 0.4)) continue;
      nbs[i] = [];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (!cell(L, nx, nz)) continue;
        const end = trace(L, c.x, c.z, wx(nx + 0.5), wz(nz + 0.5), 0.4);
        if (end >= 0) nbs[i].push(idx(end, nx, nz));
      }
    }
  }
  // Náhodné volné místo ve stanici (ne v přípravně)
  function randomPoint(rng) {
    const free = [];
    for (let i = 0; i < N * 2; i++) if (nbs[i] && nbs[i].length) free.push(i);
    return center(free[Math.floor(rng() * free.length)]);
  }
  function nodeFor(p) {
    const cx = cellX(p.x), cz = cellZ(p.z);
    let best = -1, bd = Infinity;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx, z = cz + dz;
      if (x < 0 || z < 0 || x >= W || z >= D) continue;
      const i = idx(p.level, x, z);
      if (!nbs[i]) continue;
      const c = center(i);
      const d = Math.hypot(c.x - p.x, c.z - p.z) + (trace(p.level, p.x, p.z, c.x, c.z, 0.2) < 0 ? 50 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function findPath(from, to) {
    const s = nodeFor(from), g = nodeFor(to);
    if (s < 0 || g < 0) return null;
    const prev = new Int32Array(N * LEVELS).fill(-2);
    const q = [s];
    prev[s] = -1;
    for (let h = 0; h < q.length && prev[g] === -2; h++) {
      for (const n of nbs[q[h]]) if (nbs[n] && prev[n] === -2) { prev[n] = q[h]; q.push(n); }
    }
    if (prev[g] === -2) return null;
    const raw = [];
    for (let i = g; i !== -1; i = prev[i]) raw.push(center(i));
    raw.reverse();
    raw.push({ level: to.level, x: to.x, z: to.z });
    // vyhlazení: přeskoč body, ke kterým vede volná přímka
    const out = [];
    let cur = from, i = 0;
    while (i < raw.length) {
      let j = i;
      for (let k = Math.min(raw.length - 1, i + 8); k > i; k--) {
        if (trace(cur.level, cur.x, cur.z, raw[k].x, raw[k].z, 0.38) === raw[k].level) { j = k; break; }
      }
      out.push(raw[j]);
      cur = raw[j];
      i = j + 1;
    }
    return out;
  }

  // ---------- místa k použití (x/z = kde robot stojí, px/pz = předmět) ----------
  const at = (level, sx, sz, px, pz, rest) =>
    Object.assign({ level, x: wx(sx), z: wz(sz), px: wx(px), pz: wz(pz) }, rest);
  const DEF_STATIONS = () => [
    at(1, 4, 1.8, 4, 0.6, { id: 'algae', area: 'green', name: 'Zasaď řasy' }),
    at(1, 15, 1.8, 15, 0.6, { id: 'sonar', area: 'sonar', name: 'Nalaď sonar' }),
    at(1, 26.5, 5.5, 26.5, 4, { id: 'bolts', area: 'dock', name: 'Utáhni šrouby ponorky' }),
    at(1, 1.8, 15, 0.6, 15, { id: 'pairs', area: 'cabins', name: 'Spáruj nálepky' }),
    at(1, 28.2, 15, 29.4, 15, { id: 'memory', area: 'workshop', name: 'Zopakuj signál' }),
    at(0, 4, 5.4, 4, 3.5, { id: 'feed', area: 'aqua', name: 'Nakrm ryby' }),
    at(0, 15, 1.8, 15, 0.6, { id: 'timing', area: 'pumps', name: 'Nastartuj čerpadlo' }),
    at(0, 26, 1.8, 26, 0.6, { id: 'match', area: 'samples', name: 'Urči vzorek' }),
    at(0, 1.8, 15, 0.6, 15, { id: 'pressure', area: 'airlock', name: 'Vyrovnej tlak' }),
    at(0, 26, 16.8, 26, 15, { id: 'circuit', area: 'gen', name: 'Propoj turbínu' }),
  ];
  const DEF_FIXES = () => ({
    lights: at(0, 28.2, 13.5, 29.4, 13.5, { id: 'lights', area: 'gen', name: 'Nahoď proud' }),
    flood: at(0, 17.2, 4.6, 18.4, 4.6, { id: 'flood', area: 'pumps', name: 'Odčerpej vodu' }),
    noise: at(1, 12.8, 4.6, 11.6, 4.6, { id: 'noise', area: 'sonar', name: 'Vyčisti signál' }),
  });
  // Průlezy ve dvou sítích. Sabotér vleze dovnitř a vybere si, u kterého průlezu ze stejné sítě vyleze.
  const DEF_HATCHES = () => [
    at(1, 0.8, 4.5, 0, 4.5, { net: 'west' }), at(0, 0.8, 4.5, 0, 4.5, { net: 'west' }),
    at(1, 0.8, 17.5, 0, 17.5, { net: 'west' }), at(0, 0.8, 16.5, 0, 16.5, { net: 'west' }),
    at(1, 29.2, 12.5, 30, 12.5, { net: 'east' }), at(0, 29.2, 11.8, 30, 11.8, { net: 'east' }),
    at(1, 18.2, 4.5, 19, 4.5, { net: 'east' }), at(0, 22.8, 5.5, 22, 5.5, { net: 'east' }),
  ];
  // Pozorovací moduly: nastoupí se do nich a dá se plout ven fotit zvířata, než dojde kyslík
  const DEF_MODULES = () => [
    at(1, 29.2, 6.5, 30, 6.5, { id: 'modA', name: 'Pozorovací modul' }),
    at(0, 0.8, 12.5, 0, 12.5, { id: 'modB', name: 'Pozorovací modul' }),
  ];
  const LOBBY = {
    wardrobe: at(2, 11.9, 9.5, 10.7, 9.5, { id: 'wardrobe', name: 'Otevřít šatník' }),
    settings: at(2, 18.1, 9.5, 19.3, 9.5, { id: 'settings', name: 'Nastavení hry' }),
    launch: at(2, 15, 7.7, 15, 6.4, { id: 'launch', name: 'Ponořit se' }),
  };
  const LOBBY_SPAWNS = Array.from({ length: 10 }, (_, i) =>
    ({ level: 2, x: wx(13 + (i % 5)), z: wz(i < 5 ? 11 : 12.2) }));

  // Pult u stěny: buňka (cx, cz) a strana stěny. Předmět stojí 0,6 buňky od stěny, robot o 1,2 dál (v sousední buňce).
  function againstWall(L, cx, cz, side, rest) {
    const [dx, dz] = SIDES[side], mx = cx + 0.5, mz = cz + 0.5;
    return at(L, mx - dx * 1.3, mz - dz * 1.3, mx - dx * 0.1, mz - dz * 0.1, rest);
  }
  // Průlez nebo modul přímo ve stěně (jen západní a východní)
  function inWall(L, cx, cz, side, rest) {
    const dx = SIDES[side][0];
    return at(L, cx + 0.5 - dx * 0.3, cz + 0.5, cx + 0.5 + dx * 0.5, cz + 0.5, rest);
  }

  let STATIONS, FIXES, HATCHES, MODULES, LIFT, BELL, SPAWNS;

  function defaultProps() {
    // Pevné překážky, které odpovídají velkým předmětům ve world.js
    const solid = (L, cx, cz, hx, hz) => addProp({ L, x: wx(cx), z: wz(cz), hx, hz });
    const round = (L, cx, cz, r) => addProp({ L, x: wx(cx), z: wz(cz), r });
    for (const s of STATIONS.concat(Object.values(FIXES))) {
      if (['bolts', 'feed', 'circuit'].includes(s.id)) continue;
      const side = Math.abs(s.px - s.x) > Math.abs(s.pz - s.z);
      addProp({ L: s.level, x: s.px, z: s.pz, hx: side ? 0.6 : 1.3, hz: side ? (s.id in FIXES ? 0.6 : 1.3) : 0.6 });
    }
    solid(1, 26.5, 4, 3.2, 1.3);   // ponorka
    round(0, 4, 3.5, 2.2);         // velké akvárium
    round(0, 26, 15, 2.0);         // turbína
    round(1, 15, 14, 0.45);        // zvon
    solid(1, 2, 5, 1.4, 0.45); solid(1, 6, 5, 1.4, 0.45);       // záhony
    solid(1, 15, 3.4, 1.1, 1.1);                                 // sonarový stůl
    solid(1, 5.9, 18.3, 1.6, 0.6); solid(1, 6.5, 11.7, 1.6, 0.6); // lůžka
    solid(1, 25.5, 15, 1.7, 0.8);                                // pracovní stůl
    round(0, 12.6, 2, 0.9); round(0, 17.6, 1, 0.9);              // čerpadla
    solid(0, 24.3, 5.6, 0.5, 1.8); solid(0, 28.3, 5.6, 0.5, 1.8); // regály
    round(0, 5.6, 17, 1.0);                                      // potápěčský zvon
    // Drobnější vybavení u stěn (doplňky ve world.js)
    solid(1, 6.9, 0.62, 0.75, 0.4);                              // skleník: sudy
    round(1, 13.9, 3.4, 0.3); round(1, 16.1, 3.4, 0.3);          // sonar: stoličky
    solid(1, 28.15, 1.1, 1.5, 0.6); round(1, 23.4, 1.2, 0.5);    // dok: bedny, cívka
    solid(1, 0.2, 12.55, 0.3, 0.75);                             // kajuty: skříňky
    round(1, 6.4, 16.2, 1.0);                                   // kajuty: stolek se stoličkami
    solid(1, 23.5, 17.35, 0.6, 1.4);                             // dílna: bedny
    solid(0, 5.7, 0.35, 0.8, 0.3);                               // akvárium: lavička
    round(0, 1.4, 1.0, 0.45); round(0, 6.6, 5.6, 0.45);          // akvárium: kořenáče
    solid(0, 29.3, 2.9, 0.6, 1.2);                               // sklad: bedny
    solid(0, 3.0, 18.7, 1.8, 0.3);                               // tlaková komora: obleky
    solid(0, 26, 18.7, 3.4, 0.3);                                // generátor: baterie
    round(1, 0.65, 2.7, 0.45);                                   // skleník: trubice s chaluhami
    for (const [L, cx, cz] of [[1, 10.6, 9.6], [1, 19.4, 9.6], [1, 10.55, 18.45], [1, 19.45, 18.45], [1, 11.5, 1.5], [1, 22.55, 6.4], [0, 28.6, 17.5]]) {
      round(L, cx, cz, 0.35);                                    // květináče
    }
  }
  function lobbyProps() {
    const solid = (L, cx, cz, hx, hz) => addProp({ L, x: wx(cx), z: wz(cz), hx, hz });
    const round = (L, cx, cz, r) => addProp({ L, x: wx(cx), z: wz(cz), r });
    solid(2, 10.7, 9.5, 0.6, 1.3); solid(2, 19.3, 9.5, 0.6, 1.3);  // šatník, pult
    round(2, 15, 6.4, 1.5);                                      // ponorný zvon
    round(2, 11.2, 13, 0.7); round(2, 18.8, 13, 0.7);             // květináče
  }
  function customProps() {
    for (const s of STATIONS.concat(Object.values(FIXES))) {
      const side = Math.abs(s.px - s.x) > Math.abs(s.pz - s.z);
      addProp({ L: s.level, x: s.px, z: s.pz, hx: side ? 0.6 : 1.3, hz: side ? (s.id in FIXES ? 0.6 : 1.3) : 0.6 });
    }
    addProp({ L: BELL.level, x: BELL.x, z: BELL.z, r: 0.45 });   // zvon
  }

  // Startovní místa: deset nejbližších buněk stejné místnosti kolem startu
  function spawnsAround(L, sx, sz) {
    const id = cell(L, sx, sz), seen = new Set([sx + ',' + sz]), q = [[sx, sz]], out = [];
    for (let h = 0; h < q.length && out.length < 10; h++) {
      const [x, z] = q[h];
      out.push([x, z]);
      for (const [dx, dz] of Object.values(SIDES)) {
        const nx = x + dx, nz = z + dz, k = nx + ',' + nz;
        if (seen.has(k) || cell(L, nx, nz) !== id) continue;
        seen.add(k); q.push([nx, nz]);
      }
    }
    return Array.from({ length: 10 }, (_, i) => {
      const [x, z] = out[i % out.length], k = Math.floor(i / out.length);
      return { level: L, x: wx(x + 0.5 + (k % 2 ? 0.25 : -0.25) * (k > 0)), z: wz(z + 0.5 + (k > 1 ? 0.25 : 0)) };
    });
  }

  // ---------- sestavení mapy ----------
  function setup(def) {
    custom = def || null;
    AREAS = DEF_AREAS.filter((a) => a.level === 2);
    CUTS = {}; RAMPS = {}; open = new Set(); byId = {}; props = []; rampEnds = null; nbs = null;
    const links = [];
    if (!custom) {
      AREAS = DEF_AREAS.slice();
      CUTS = DEF_CUTS;
      Object.entries(DEF_RAMPS).forEach(([id, up]) => { const a = DEF_AREAS.find((x) => x.id === id); RAMPS[id] = { x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1, up }; });
      links.push(...DEF_LINKS);
      FLOOD_AREA = 'tunnel';
    } else {
      custom.rooms.forEach((r, i) => {
        for (const L of [0, 1]) {
          let x0 = W, z0 = D, x1 = 0, z1 = 0;
          for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (custom.g[L][z * W + x] === ALPHA[i]) {
            x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x + 1); z1 = Math.max(z1, z + 1);
          }
          // Každé patro má vlastní oblast, ale obě patří stejné místnosti (stejné id = stejné jméno a barva)
          if (x1 > x0) AREAS.push({ level: L, id: 'm' + i, x0, z0, x1, z1, name: r.n, color: COLORS[r.c], type: r.t === 'h' ? 'hall' : 'room', cells: true });
        }
      });
      custom.ramps.forEach((r, i) => {
        RAMPS['p' + i] = r;
        AREAS.push({ level: -1, id: 'p' + i, x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, name: 'Rampa', color: 0x9fe8ff, type: 'ramp' });
      });
      if (custom.lift) {
        const [lx, lz] = custom.lift;
        for (const L of [0, 1]) AREAS.push({ level: L, id: 'lift' + L, x0: lx, z0: lz, x1: lx + 1, z1: lz + 1, name: 'Výtah', color: 0xffffff, type: 'lift' });
      }
      links.push(...custom.links);
      rampEnds = true;
    }
    // mřížka
    grid = Array.from({ length: LEVELS }, () => new Array(W * D).fill(null));
    for (const a of AREAS) {
      if (!byId[a.id]) byId[a.id] = a;
      for (let L = 0; L < LEVELS; L++) {
        if (a.level === -1 ? L > 1 : a.level !== L) continue;
        for (let z = a.z0; z < a.z1; z++) for (let x = a.x0; x < a.x1; x++) {
          if (a.cells && custom.g[L][z * W + x] !== ALPHA[+a.id.slice(1)]) continue;
          if (!isCut(a.id, x, z)) grid[L][z * W + x] = a.id;
        }
      }
    }
    if (custom) {
      // Výtah propoj se vším, co s ním sousedí; konec rampy s tím, co je u něj
      if (custom.lift) {
        const [lx, lz] = custom.lift;
        for (const L of [0, 1]) for (const [dx, dz] of Object.values(SIDES)) {
          const o = cell(L, lx + dx, lz + dz);
          if (o && o !== 'lift' + L) links.push(['lift' + L, o]);
        }
      }
      Object.entries(RAMPS).forEach(([id, r]) => {
        for (let z = r.z0 - 1; z <= r.z1; z++) for (let x = r.x0 - 1; x <= r.x1; x++) for (const L of [0, 1]) {
          const o = cell(L, x, z);
          if (o && o !== id && !isRamp(o)) links.push([id, o]);
        }
      });
    }
    links.forEach(([a, b]) => { open.add(a + '|' + b); open.add(b + '|' + a); });

    edges = []; near = new Array(LEVELS * NW * ND).fill(null); solidWalls = Array.from({ length: LEVELS }, () => []);   // plné stěny pro viditelnost
    for (let L = 0; L < LEVELS; L++) {
      for (let z = 0; z <= D; z++) for (let x = 0; x <= W; x++) {
        if (z < D) addEdge(L, x, z, true);
        if (x < W) addEdge(L, x, z, false);
      }
    }

    if (!custom) {
      STATIONS = DEF_STATIONS(); FIXES = DEF_FIXES(); HATCHES = DEF_HATCHES(); MODULES = DEF_MODULES();
      LIFT = { x: wx(13.5), z: wz(7.5) };
      BELL = { level: 1, x: wx(15), z: wz(14) };
      SPAWNS = Array.from({ length: 10 }, (_, i) => ({ level: 1, x: wx(11 + i * 0.88), z: wz(i % 2 ? 17.6 : 18.4) }));
      defaultProps();
    } else {
      const areaOf = (p) => cell(p.L, p.x, p.z);
      STATIONS = custom.tasks.map((t) => againstWall(t.L, t.x, t.z, t.s, { id: t.id, area: areaOf(t), name: TASKS[t.id] }));
      FIXES = {};
      for (const id of Object.keys(FIX_NAMES)) {
        const f = custom.fixes[id];
        if (f) FIXES[id] = againstWall(f.L, f.x, f.z, f.s, { id, area: areaOf(f), name: FIX_NAMES[id] });
      }
      HATCHES = custom.hatches.map((h) => inWall(h.L, h.x, h.z, h.s, { net: h.n ? 'east' : 'west' }));
      MODULES = custom.mods.map((m, i) => inWall(m.L, m.x, m.z, m.s, { id: 'mod' + i, name: 'Pozorovací modul' }));
      LIFT = custom.lift ? { x: wx(custom.lift[0] + 0.5), z: wz(custom.lift[1] + 0.5) } : null;
      BELL = { level: custom.bell.L, x: wx(custom.bell.x + 0.5), z: wz(custom.bell.z + 0.5) };
      SPAWNS = spawnsAround(custom.start.L, custom.start.x, custom.start.z);
      FLOOD_AREA = FIXES.flood ? FIXES.flood.area : null;
      customProps();
    }
    lobbyProps();
    mapKey = custom ? 'c' + hash(JSON.stringify(custom)) : '';
    Object.assign(api, {
      AREAS, CUTS, byId, edges, props, STATIONS, FIXES, HATCHES, MODULES, LIFT, BELL, SPAWNS, FLOOD_AREA, custom, mapKey,
    });
  }

  // Krátký otisk mapy, podle kterého se pozná, že hostitel a host mají stejnou
  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // ---------- kontrola mapy z editoru nebo ze sítě ----------
  // Vrací uklizenou kopii, nebo null. Nic z def se nepoužije bez téhle funkce.
  function cleanMap(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const txt = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) : '';
    const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : null;
    const arr = (a, n) => Array.isArray(a) ? a.slice(0, n) : [];
    const spot = (p, sides) => {
      if (!p || typeof p !== 'object') return null;
      const L = int(p.L, 0, 1), x = int(p.x, 0, W - 1), z = int(p.z, 0, D - 1);
      if (L === null || x === null || z === null) return null;
      if (!sides) return { L, x, z };
      return sides.includes(p.s) ? { L, x, z, s: p.s } : null;
    };
    const rooms = arr(raw.rooms, MAX_ROOMS).map((r) => ({
      n: txt(r && r.n, 24) || 'Místnost', c: int(r && r.c, 0, COLORS.length - 1) ?? 0, t: r && r.t === 'h' ? 'h' : 'r',
    }));
    if (!rooms.length) return null;
    const okChar = new Set(['.', ...ALPHA.slice(0, rooms.length)]);
    if (!Array.isArray(raw.g) || raw.g.length !== 2) return null;
    const g = raw.g.map((s) => typeof s === 'string' && s.length === W * D ? Array.from(s, (c) => okChar.has(c) ? c : '.').join('') : null);
    if (g.includes(null)) return null;
    const ramps = arr(raw.ramps, MAX_RAMPS).map((r) => {
      if (!r) return null;
      const x0 = int(r.x0, 0, W - 1), z0 = int(r.z0, 0, D - 1), x1 = int(r.x1, 1, W), z1 = int(r.z1, 1, D);
      if ([x0, z0, x1, z1].includes(null) || x1 <= x0 || z1 <= z0 || !'nswe'.includes(r.up) || typeof r.up !== 'string' || r.up.length !== 1) return null;
      return { x0, z0, x1, z1, up: r.up };
    }).filter(Boolean);
    // Rampa přebije místnosti pod sebou v obou patrech
    for (const r of ramps) for (const L of [0, 1]) {
      const a = g[L].split('');
      for (let z = r.z0; z < r.z1; z++) for (let x = r.x0; x < r.x1; x++) a[z * W + x] = '.';
      g[L] = a.join('');
    }
    let lift = null;
    if (Array.isArray(raw.lift)) {
      const lx = int(raw.lift[0], 0, W - 1), lz = int(raw.lift[1], 0, D - 1);
      if (lx !== null && lz !== null) {
        lift = [lx, lz];
        for (const L of [0, 1]) g[L] = g[L].slice(0, lz * W + lx) + '.' + g[L].slice(lz * W + lx + 1);
      }
    }
    const ids = new Set([...rooms.map((_, i) => 'm' + i), ...ramps.map((_, i) => 'p' + i)]);
    const linkSet = new Set();
    const links = arr(raw.links, 200).filter((l) => Array.isArray(l) && ids.has(l[0]) && ids.has(l[1]) && l[0] !== l[1])
      .map((l) => [l[0], l[1]].sort()).filter((l) => { const k = l.join('|'); if (linkSet.has(k)) return false; linkSet.add(k); return true; });
    const seenTask = new Set();
    const tasks = arr(raw.tasks, 10).map((t) => {
      const p = spot(t, ['n', 's', 'w', 'e']);
      if (!p || typeof t.id !== 'string' || !Object.hasOwn(TASKS, t.id) || seenTask.has(t.id)) return null;
      seenTask.add(t.id);
      return Object.assign({ id: t.id }, p);
    }).filter(Boolean);
    const fixes = {};
    if (raw.fixes && typeof raw.fixes === 'object') {
      for (const id of Object.keys(FIX_NAMES)) { const p = spot(raw.fixes[id], ['n', 's', 'w', 'e']); if (p) fixes[id] = p; }
    }
    const hatches = arr(raw.hatches, MAX_HATCHES).map((h) => { const p = spot(h, ['w', 'e']); return p && Object.assign(p, { n: h.n === 1 ? 1 : 0 }); }).filter(Boolean);
    const mods = arr(raw.mods, MAX_MODS).map((m) => spot(m, ['w', 'e'])).filter(Boolean);
    const bell = spot(raw.bell), start = spot(raw.start);
    if (!bell || !start) return null;
    return { v: 1, name: txt(raw.name, 30) || 'Moje mapa', rooms, g, ramps, lift, links, tasks, fixes, hatches, mods, bell, start };
  }

  // Najde, co na mapě nejde hrát. Vrací seznam vět (prázdný = mapa je v pořádku).
  // Mapu na chvíli načte, a pak vrátí tu původní.
  function checkMap(raw) {
    const def = cleanMap(raw);
    if (!def) return ['Mapa je poškozená nebo jí chybí zvon či start.'];
    const prev = custom, hadNav = !!nbs, out = [];
    try {
      setup(def); buildNav();
      if (def.tasks.length < 4) out.push('Přidej aspoň 4 úkoly.');
      for (const id of Object.keys(FIX_NAMES)) if (!def.fixes[id]) out.push(`Chybí oprava „${FIX_NAMES[id]}“.`);
      const nets = [0, 1].map((n) => def.hatches.filter((h) => h.n === n).length);
      if (nets.some((c) => c === 1)) out.push('Každá síť průlezů potřebuje aspoň 2 průlezy (nebo žádný).');
      for (const r of def.ramps) {
        const len = r.up === 'n' || r.up === 's' ? r.z1 - r.z0 : r.x1 - r.x0;
        if (len < 4) out.push('Rampa musí být dlouhá aspoň 4 políčka ve směru stoupání.');
      }
      // dosažitelnost ze startu
      const s = nodeFor(SPAWNS[0]);
      const reach = new Set();
      if (s >= 0) {
        const q = [s]; reach.add(s);
        for (let h = 0; h < q.length; h++) for (const n of nbs[q[h]]) if (nbs[n] && !reach.has(n)) { reach.add(n); q.push(n); }
      } else out.push('Start musí být v místnosti, kde se dá stát.');
      const ok = (p) => { const i = nodeFor(p); return i >= 0 && reach.has(i); };
      const name = (p) => `${p.level ? 'horní' : 'dolní'} patro, políčko ${Math.floor((p.x / CELL) + W / 2) + 1}×${Math.floor((p.z / CELL) + D / 2) + 1}`;
      // Pult musí stát u zdi, ne v průchodu nebo uprostřed místnosti
      // Stejně jako addEdge: průchod je jen tam, kde je spojení a u rampy její konec
      const wallBehind = (t) => {
        const [dx, dz] = SIDES[t.s], a = cell(t.L, t.x, t.z), b = cell(t.L, t.x + dx, t.z + dz);
        const vertical = dx !== 0, ex = t.x + Math.max(dx, 0), ez = t.z + Math.max(dz, 0);
        return !!a && a !== b && !(open.has(a + '|' + b) && rampEndOk(t.L, a, b, ex, ez, vertical));
      };
      def.tasks.forEach((t, i) => {
        const p = STATIONS[i];
        if (!cell(t.L, t.x, t.z)) out.push(`Úkol „${TASKS[t.id]}“ musí být v místnosti.`);
        else if (!wallBehind(t)) out.push(`Úkol „${TASKS[t.id]}“ musí stát u zdi.`);
        else if (!ok(p)) out.push(`K úkolu „${TASKS[t.id]}“ (${name(p)}) se nedá dojít.`);
      });
      Object.entries(def.fixes).forEach(([id, f]) => {
        const p = FIXES[id];
        if (!cell(f.L, f.x, f.z)) out.push(`Oprava „${FIX_NAMES[id]}“ musí být v místnosti.`);
        else if (!wallBehind(f)) out.push(`Oprava „${FIX_NAMES[id]}“ musí stát u zdi.`);
        else if (!ok(p)) out.push(`K opravě „${FIX_NAMES[id]}“ se nedá dojít.`);
      });
      def.hatches.forEach((h, i) => {
        if (!cell(h.L, h.x, h.z) || !wallBehind(h)) out.push('Průlez musí být v místnosti u západní nebo východní zdi.');
        else if (!ok(HATCHES[i])) out.push(`K průlezu (${name(HATCHES[i])}) se nedá dojít.`);
      });
      def.mods.forEach((m, i) => {
        const dx = SIDES[m.s][0];
        const outerOk = [1, 2, 3].every((k) => m.x + dx * k < 0 || m.x + dx * k >= W || (!cell(0, m.x + dx * k, m.z) && !cell(1, m.x + dx * k, m.z)));
        if (!cell(m.L, m.x, m.z) || !outerOk) out.push('Pozorovací modul musí být u vnější zdi a za ní musí být aspoň 3 políčka volné vody.');
        else if (!ok(MODULES[i])) out.push('K pozorovacímu modulu se nedá dojít.');
      });
      if (!cell(def.bell.L, def.bell.x, def.bell.z) || !ok(BELL)) out.push('Ke zvonu se nedá dojít.');
      // Všechny místnosti by měly být dosažitelné (jinak se tam dá schovat bez cesty)
      for (const a of AREAS) {
        if (a.level === 2 || a.type === 'lift') continue;
        let any = false;
        for (let L = 0; L < 2 && !any; L++) for (let z = 0; z < D && !any; z++) for (let x = 0; x < W && !any; x++) {
          if (grid[L][z * W + x] === a.id && reach.has(idx(L, x, z))) any = true;
        }
        if (!any) out.push(`Do místnosti „${a.name}“ se nedá dojít. Přidej průchod.`);
      }
    } finally {
      setup(prev);
      if (hadNav) buildNav();
    }
    return [...new Set(out)];
  }

  // Přepne stanici na jinou mapu (null = výchozí Hlubina 9) a postaví navigaci
  function load(def) {
    const clean = def ? cleanMap(def) : null;
    if (def && !clean) return false;
    if (nbs && api.keyOf(clean) === mapKey) return true;     // už je načtená
    setup(clean);
    buildNav();
    return true;
  }

  // Ukázková vlastní mapa: editor z ní začíná, aby šla hned zkusit
  function sampleMap() {
    const g = [new Array(W * D).fill('.'), new Array(W * D).fill('.')];
    const rect = (L, i, x0, z0, x1, z1) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) g[L][z * W + x] = ALPHA[i]; };
    rect(0, 0, 2, 2, 10, 8); rect(0, 1, 10, 4, 20, 6); rect(0, 2, 20, 2, 28, 8);
    rect(1, 3, 10, 11, 20, 17); rect(1, 4, 2, 11, 10, 17); rect(1, 5, 20, 11, 28, 17);
    return {
      v: 1, name: 'Malá stanice',
      rooms: [{ n: 'Strojovna', c: 3, t: 'r' }, { n: 'Spodní chodba', c: 6, t: 'h' }, { n: 'Sklad', c: 7, t: 'r' },
        { n: 'Můstek', c: 0, t: 'r' }, { n: 'Laboratoř', c: 1, t: 'r' }, { n: 'Dílna', c: 4, t: 'r' }],
      g: g.map((a) => a.join('')),
      ramps: [{ x0: 14, z0: 6, x1: 16, z1: 11, up: 's' }], lift: null,
      links: [['m0', 'm1'], ['m1', 'm2'], ['m3', 'm4'], ['m3', 'm5']],
      tasks: [{ id: 'algae', L: 0, x: 4, z: 2, s: 'n' }, { id: 'pressure', L: 0, x: 2, z: 5, s: 'w' }, { id: 'timing', L: 0, x: 24, z: 2, s: 'n' },
        { id: 'match', L: 0, x: 27, z: 5, s: 'e' }, { id: 'sonar', L: 1, x: 17, z: 16, s: 's' }, { id: 'memory', L: 1, x: 27, z: 14, s: 'e' },
        { id: 'pairs', L: 1, x: 2, z: 14, s: 'w' }],
      fixes: { lights: { L: 1, x: 5, z: 16, s: 's' }, flood: { L: 0, x: 6, z: 7, s: 's' }, noise: { L: 1, x: 24, z: 16, s: 's' } },
      hatches: [{ L: 0, x: 2, z: 7, s: 'w', n: 0 }, { L: 0, x: 27, z: 7, s: 'e', n: 0 }, { L: 1, x: 2, z: 12, s: 'w', n: 1 }, { L: 1, x: 27, z: 12, s: 'e', n: 1 }],
      mods: [{ L: 1, x: 2, z: 16, s: 'w' }],
      bell: { L: 1, x: 15, z: 14 }, start: { L: 1, x: 12, z: 13 },
    };
  }

  const api = {
    CELL, W, D, LEVEL_H, LEVELS, baseY, randomPoint, LOBBY, LOBBY_SPAWNS, sampleMap,
    TASKS, FIX_NAMES, COLORS, ALPHA, MAX_ROOMS, MAX_RAMPS, MAX_HATCHES, MAX_MODS,
    wx, wz, cellX, cellZ, cell, areaAt, inPool, isRamp, heightAt, levelAt, walkable,
    addProp, collide, blocked, trace, sees, buildNav, findPath,
    load, cleanMap, checkMap, keyOf: (def) => def ? 'c' + hash(JSON.stringify(def)) : '', ramp: (id) => isRamp(id) ? RAMPS[id] : null,
  };
  setup(null);

  root.H9 = Object.assign(root.H9 || {}, { data: api });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
