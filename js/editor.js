// HLUBINA 9 – vlastní mapy: editor, koncepty v prohlížeči a seznam zveřejněných map.
// Jen obrazovky (DOM a plátno). Kontrolu a stavbu mapy dělá data.js (cleanMap, checkMap),
// spojení se serverem cloud.js. Texty od jiných hráčů jdou na stránku jen přes textContent.
(function () {
  'use strict';
  const H9 = window.H9, d = H9.data, cfg = H9.cfg;
  const $ = (id) => document.getElementById(id);
  const W = d.W, D = d.D;
  const KEY_ACTIVE = 'h9-map', KEY_DRAFTS = 'h9-map-drafts', MAX_DRAFTS = 12;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(icon, text, fn, cls) {
    const b = icon ? H9.iconText('button', icon, text, 'btn' + (cls ? ' ' + cls : '')) : el('button', 'btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', () => { b.blur(); fn(b); });
    return b;
  }

  // =================== vybraná mapa ===================
  // Mapa, na které se hraje, když tenhle hráč hostuje (null = výchozí Hlubina 9).
  let active = d.cleanMap(read(KEY_ACTIVE));
  // game.js: jestli se teď smí mapa měnit, co udělat po změně a jak spustit hru s boty
  const hooks = { canChange: () => true, changed() {}, play() {}, inMenu: () => true };
  function setActive(def) {
    const c = def ? d.cleanMap(def) : null;
    if (def && !c) return false;
    if (!hooks.canChange()) return false;
    active = c;
    write(KEY_ACTIVE, c);
    paintState();
    hooks.changed(c);
    return true;
  }
  function paintState() {
    $('mapstate').textContent = active ? '· ' + active.name : '';
  }

  // =================== koncepty (jen v tomto prohlížeči) ===================
  // Koncept smí být nedodělaný (bez zvonu nebo startu), proto vlastní úklid.
  function cleanDraft(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const full = d.cleanMap(raw);
    if (full) return full;
    const fake = { L: 0, x: 0, z: 0 };
    const withBell = d.cleanMap({ ...raw, start: fake }), withStart = d.cleanMap({ ...raw, bell: fake });
    const c = withBell || withStart || d.cleanMap({ ...raw, bell: fake, start: fake });
    if (!c) return null;
    c.bell = withBell ? withBell.bell : null;
    c.start = withStart ? withStart.start : null;
    return c;
  }
  const drafts = () => (Array.isArray(read(KEY_DRAFTS)) ? read(KEY_DRAFTS) : []).slice(0, MAX_DRAFTS).map(cleanDraft).filter(Boolean);
  function saveDraft(def, at) {
    const list = drafts();
    if (at >= 0 && at < list.length) list[at] = def;
    else { if (list.length >= MAX_DRAFTS) return -1; list.unshift(def); at = 0; }
    return write(KEY_DRAFTS, list) ? at : -1;
  }
  function removeDraft(at) {
    const list = drafts();
    list.splice(at, 1);
    write(KEY_DRAFTS, list);
  }

  // =================== editor ===================
  const TOOLS = [
    ['paint', 'plus', 'Malovat', 'Táhni obdélník (nebo klikni na políčko) a vybarvi ho vybranou místností ze seznamu. Jiné tvary složíš z více obdélníků.'],
    ['erase', 'close', 'Gumovat', 'Táhni obdélník (nebo klikni) a smaž políčka i věci na nich.'],
    ['door', 'door', 'Průchod', 'Klikni u hrany mezi dvěma místnostmi. Otevře nebo zavře celou stěnu mezi nimi.'],
    ['ramp', 'triangle', 'Rampa', 'Táhni obdélník (aspoň 4 políčka ve směru stoupání). Dole začíná v dolním patře, nahoře končí v horním. Kliknutím na rampu ji smažeš.'],
    ['lift', 'turn', 'Výtah', 'Klikni na políčko vedle místností v obou patrech. Druhé kliknutí výtah smaže.'],
    ['task', 'wrench', 'Úkol', 'Vyber úkol a klikni u zdi místnosti. Pult se sám otočí ke zdi. Když jsou u políčka dvě zdi, vezme tu, ke které klikneš blíž.'],
    ['fix', 'bolt', 'Oprava', 'Vyber opravu sabotáže a klikni u zdi místnosti.'],
    ['hatch', 'hatch', 'Průlez', 'Klikni u západní nebo východní zdi. Průlezy stejné sítě jsou propojené.'],
    ['mod', 'eye', 'Modul', 'Pozorovací modul: klikni u vnější západní nebo východní zdi (venku 3 políčka vody).'],
    ['bell', 'bell', 'Zvon', 'Klikni, kam dát zvon na poradu.'],
    ['start', 'anchor', 'Start', 'Klikni, kde roboti začínají kolo.'],
  ];
  const UP_NAMES = { n: 'stoupá na sever (nahoru)', s: 'stoupá na jih (dolů)', w: 'stoupá na západ (vlevo)', e: 'stoupá na východ (vpravo)' };
  let ed = null, floor = 1, tool = 'paint', roomSel = 0, draftAt = -1, drag = null, built = false, untouched = '';
  const opt = { task: Object.keys(d.TASKS)[0], fix: Object.keys(d.FIX_NAMES)[0], net: 0, up: 's' };

  function toEdit(def) {
    const c = JSON.parse(JSON.stringify(def));
    c.g = c.g.map((s) => s.split(''));
    return c;
  }
  const toDef = () => ({ ...ed, name: $('me-name').value, g: ed.g.map((a) => a.join('')) });
  const roomAt = (L, x, z) => { const i = d.ALPHA.indexOf(ed.g[L][z * W + x]); return i >= 0 && i < ed.rooms.length ? i : -1; };
  const rampAt = (x, z) => ed.ramps.findIndex((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1);
  const isLift = (x, z) => !!ed.lift && ed.lift[0] === x && ed.lift[1] === z;
  // id oblasti stejně jako v data.js (m0…, p0…, lift)
  function areaId(L, x, z) {
    if (x < 0 || z < 0 || x >= W || z >= D) return null;
    if (isLift(x, z)) return 'lift';
    const r = rampAt(x, z);
    if (r >= 0) return 'p' + r;
    const i = roomAt(L, x, z);
    return i >= 0 ? 'm' + i : null;
  }
  const linked = (a, b) => ed.links.some((l) => (l[0] === a && l[1] === b) || (l[0] === b && l[1] === a));
  const same = (p, L, x, z) => p && p.L === L && p.x === x && p.z === z;
  // Rampa je otevřená jen na koncích: dole do dolního patra, nahoře do horního
  function rampOpen(L, id, x, z, nx, nz) {
    const r = ed.ramps[+id.slice(1)], { up } = r;
    const lowEnd = (up === 's' && nz < r.z0) || (up === 'n' && nz >= r.z1) || (up === 'e' && nx < r.x0) || (up === 'w' && nx >= r.x1);
    const highEnd = (up === 's' && nz >= r.z1) || (up === 'n' && nz < r.z0) || (up === 'e' && nx >= r.x1) || (up === 'w' && nx < r.x0);
    return (lowEnd && L === 0) || (highEnd && L === 1);
  }
  // Je hrana mezi políčky (x, z) a (nx, nz) průchozí?
  function openEdge(L, a, b, x, z, nx, nz) {
    if (!a || !b) return false;
    if (a[0] === 'p' && b[0] === 'p') return false;
    if (a[0] === 'p') return rampOpen(L, a, x, z, nx, nz);
    if (b[0] === 'p') return rampOpen(L, b, nx, nz, x, z);
    if (a === 'lift' || b === 'lift') return true;
    return linked(a, b);
  }
  const SIDE = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  // Strany políčka, kde je zeď (soused je jiná oblast a není tam průchod)
  function wallSides(L, x, z) {
    const a = areaId(L, x, z);
    return Object.keys(SIDE).filter((s) => {
      const nx = x + SIDE[s][0], nz = z + SIDE[s][1], b = areaId(L, nx, nz);
      return a !== b && !openEdge(L, a, b, x, z, nx, nz);
    });
  }
  // Starší koncepty měly stranu podle místa kliknutí: otočí věci ke skutečné zdi, když nějaká je
  function fixSides() {
    const even = { n: 0.5, s: 0.5, w: 0.5, e: 0.5 };
    const turn = (p, allowed) => {
      if (!p || wallSides(p.L, p.x, p.z).includes(p.s)) return;
      const s = pickWall(p.L, { x: p.x, z: p.z, side: p.s, dist: even }, allowed);
      if (s) p.s = s;
    };
    ed.tasks.forEach((t) => turn(t, ['n', 's', 'w', 'e']));
    Object.values(ed.fixes).forEach((f) => turn(f, ['n', 's', 'w', 'e']));
    ed.hatches.forEach((h) => turn(h, ['w', 'e']));
  }
  // Vybere zeď: kliknutou stranu, když je to zeď, jinak tu nejbližší
  function pickWall(L, c, allowed) {
    const walls = wallSides(L, c.x, c.z).filter((s) => allowed.includes(s));
    if (!walls.length) return null;
    return walls.includes(c.side) ? c.side : walls.sort((p, q) => c.dist[p] - c.dist[q])[0];
  }
  // Smaže věci na políčku (úkoly, opravy, průlezy, moduly, zvon, start)
  function clearThings(L, x, z) {
    ed.tasks = ed.tasks.filter((t) => !same(t, L, x, z));
    for (const id of Object.keys(ed.fixes)) if (same(ed.fixes[id], L, x, z)) delete ed.fixes[id];
    ed.hatches = ed.hatches.filter((h) => !same(h, L, x, z));
    ed.mods = ed.mods.filter((m) => !same(m, L, x, z));
    if (same(ed.bell, L, x, z)) ed.bell = null;
    if (same(ed.start, L, x, z)) ed.start = null;
  }
  const hasThing = (L, x, z) => ed.tasks.some((t) => same(t, L, x, z)) || Object.values(ed.fixes).some((f) => same(f, L, x, z))
    || ed.hatches.some((h) => same(h, L, x, z)) || ed.mods.some((m) => same(m, L, x, z)) || same(ed.bell, L, x, z) || same(ed.start, L, x, z);

  function msg(text, kind) {
    const box = $('me-msg');
    box.className = kind || '';
    if (Array.isArray(text)) {
      const ul = el('ul');
      for (const t of text.slice(0, 12)) ul.append(el('li', '', t));
      if (text.length > 12) ul.append(el('li', '', 'a další (' + (text.length - 12) + ')…'));
      box.replaceChildren(ul);
    } else box.textContent = text || '';
  }

  // ---------- kreslení ----------
  let cs = 20;   // velikost políčka v pixelech plátna (CSS)
  function fit() {
    const cv = $('me-canvas'), box = $('me-board');
    const w = box.clientWidth - 4, h = box.clientHeight - 4;
    cs = Math.max(8, Math.floor(Math.min(w / W, h / D)));
    const r = Math.min(devicePixelRatio || 1, 2);
    cv.style.width = cs * W + 'px'; cv.style.height = cs * D + 'px';
    cv.width = Math.round(cs * W * r); cv.height = Math.round(cs * D * r);
    cv.getContext('2d').setTransform(r, 0, 0, r, 0, 0);
    draw();
  }
  function draw() {
    if (!ed) return;
    const g = $('me-canvas').getContext('2d'), L = floor, other = 1 - L;
    g.clearRect(0, 0, cs * W, cs * D);
    g.fillStyle = '#05273a'; g.fillRect(0, 0, cs * W, cs * D);
    g.strokeStyle = 'rgba(126, 220, 255, .08)'; g.lineWidth = 1;
    for (let x = 0; x <= W; x++) { g.beginPath(); g.moveTo(x * cs + 0.5, 0); g.lineTo(x * cs + 0.5, D * cs); g.stroke(); }
    for (let z = 0; z <= D; z++) { g.beginPath(); g.moveTo(0, z * cs + 0.5); g.lineTo(W * cs, z * cs + 0.5); g.stroke(); }
    // druhé patro jen jako stín
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const i = roomAt(other, x, z);
      if (i < 0) continue;
      g.fillStyle = hex(d.COLORS[ed.rooms[i].c]); g.globalAlpha = 0.13;
      g.fillRect(x * cs, z * cs, cs, cs);
    }
    g.globalAlpha = 1;
    // místnosti v tomto patře
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const i = roomAt(L, x, z);
      if (i < 0 || rampAt(x, z) >= 0 || isLift(x, z)) continue;
      const room = ed.rooms[i];
      g.fillStyle = hex(d.COLORS[room.c]); g.globalAlpha = room.t === 'h' ? 0.38 : 0.6;
      g.fillRect(x * cs, z * cs, cs, cs);
      if (i === roomSel && tool === 'paint') { g.globalAlpha = 0.25; g.fillStyle = '#ffffff'; g.fillRect(x * cs + cs * 0.4, z * cs + cs * 0.4, cs * 0.2, cs * 0.2); }
    }
    g.globalAlpha = 1;
    // rampy (v obou patrech) s šipkou do kopce
    ed.ramps.forEach((r) => {
      g.fillStyle = 'rgba(159, 232, 255, .35)';
      g.fillRect(r.x0 * cs, r.z0 * cs, (r.x1 - r.x0) * cs, (r.z1 - r.z0) * cs);
      const cx = (r.x0 + r.x1) / 2 * cs, cz = (r.z0 + r.z1) / 2 * cs, [dx, dz] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[r.up];
      const len = Math.min((r.x1 - r.x0) * Math.abs(dx) + (r.z1 - r.z0) * Math.abs(dz), 6) * cs * 0.35;
      g.strokeStyle = '#e9fbff'; g.lineWidth = Math.max(2, cs * 0.12);
      g.beginPath(); g.moveTo(cx - dx * len, cz - dz * len); g.lineTo(cx + dx * len, cz + dz * len);
      g.lineTo(cx + dx * len - (dx + dz) * cs * 0.4, cz + dz * len - (dz - dx) * cs * 0.4);
      g.moveTo(cx + dx * len, cz + dz * len); g.lineTo(cx + dx * len - (dx - dz) * cs * 0.4, cz + dz * len - (dz + dx) * cs * 0.4);
      g.stroke();
    });
    if (ed.lift) {
      const [lx, lz] = ed.lift;
      g.fillStyle = 'rgba(233, 251, 255, .5)'; g.fillRect(lx * cs, lz * cs, cs, cs);
      H9.drawIcon(g, 'turn', (lx + 0.5) * cs, (lz + 0.5) * cs, cs * 0.75, '#01212f');
    }
    // stěny a průchody mezi různými oblastmi
    const seg = (x0, z0, x1, z1, open) => {
      g.strokeStyle = open ? '#4fe3ff' : '#c7dbe4';
      g.lineWidth = open ? Math.max(2, cs * 0.14) : Math.max(1.5, cs * 0.1);
      g.setLineDash(open ? [cs * 0.25, cs * 0.18] : []);
      g.beginPath(); g.moveTo(x0 * cs, z0 * cs); g.lineTo(x1 * cs, z1 * cs); g.stroke();
    };
    const openBetween = (a, b, x, z, nx, nz) => openEdge(L, a, b, x, z, nx, nz);
    g.lineCap = 'round';
    for (let z = 0; z <= D; z++) for (let x = 0; x <= W; x++) {
      const here = areaId(L, x, z);
      // svislá hrana vlevo od (x, z) a vodorovná nad (x, z)
      if (z < D) {
        const left = areaId(L, x - 1, z);
        if (here !== left) seg(x, z, x, z + 1, openBetween(left, here, x - 1, z, x, z));
      }
      if (x < W) {
        const up = areaId(L, x, z - 1);
        if (here !== up) seg(x, z, x + 1, z, openBetween(up, here, x, z - 1, x, z));
      }
    }
    g.setLineDash([]);
    // názvy místností
    g.font = '600 ' + Math.max(10, Math.round(cs * 0.55)) + 'px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    ed.rooms.forEach((room, i) => {
      let sx = 0, sz = 0, n = 0;
      for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (roomAt(L, x, z) === i && rampAt(x, z) < 0 && !isLift(x, z)) { sx += x; sz += z; n++; }
      if (!n) return;
      const tx = (sx / n + 0.5) * cs, tz = (sz / n + 0.5) * cs;
      g.lineWidth = 3; g.strokeStyle = 'rgba(1, 18, 28, .85)'; g.strokeText(room.n, tx, tz);
      g.fillStyle = '#ffffff'; g.fillText(room.n, tx, tz);
    });
    // věci v místnostech
    const thing = (p, icon, color, label) => {
      if (!p || p.L !== L) return;
      const [dx, dz] = p.s ? { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[p.s] : [0, 0];
      const X = (p.x + 0.5 + dx * 0.18) * cs, Z = (p.z + 0.5 + dz * 0.18) * cs;
      g.fillStyle = 'rgba(1, 18, 28, .85)';
      g.beginPath(); g.arc(X, Z, cs * 0.42, 0, 7); g.fill();
      if (p.s) {                                           // čárka u zdi, ke které věc patří
        g.strokeStyle = color; g.lineWidth = Math.max(2, cs * 0.16);
        g.beginPath();
        g.moveTo((p.x + 0.5 + dx * 0.5 - Math.abs(dz) * 0.35) * cs, (p.z + 0.5 + dz * 0.5 - Math.abs(dx) * 0.35) * cs);
        g.lineTo((p.x + 0.5 + dx * 0.5 + Math.abs(dz) * 0.35) * cs, (p.z + 0.5 + dz * 0.5 + Math.abs(dx) * 0.35) * cs);
        g.stroke();
      }
      H9.drawIcon(g, icon, X, Z, cs * 0.62, color);
      if (label) {
        g.font = '700 ' + Math.max(9, Math.round(cs * 0.4)) + 'px "Segoe UI", system-ui, sans-serif';
        g.fillStyle = color; g.fillText(label, X + cs * 0.38, Z - cs * 0.38);
      }
    };
    ed.tasks.forEach((t) => thing(t, 'wrench', '#ffc94d'));
    Object.values(ed.fixes).forEach((f) => thing(f, 'bolt', '#ff6b5c'));
    ed.hatches.forEach((h) => thing(h, 'hatch', '#ffb45c', h.n ? 'B' : 'A'));
    ed.mods.forEach((m) => thing(m, 'eye', '#7fe8ff'));
    thing(ed.bell, 'bell', '#ffd84d');
    thing(ed.start, 'anchor', '#8dffb0');
    if (drag && drag.rect) {
      const { x0, z0, x1, z1 } = drag.rect;
      g.strokeStyle = '#ffc94d'; g.lineWidth = 2; g.setLineDash([6, 4]);
      g.strokeRect(x0 * cs, z0 * cs, (x1 - x0) * cs, (z1 - z0) * cs);
      g.setLineDash([]);
    }
  }

  // ---------- úpravy myší ----------
  function cellOf(e) {
    const r = $('me-canvas').getBoundingClientRect();
    const fx = (e.clientX - r.left) / cs, fz = (e.clientY - r.top) / cs;
    const x = Math.floor(fx), z = Math.floor(fz);
    if (x < 0 || z < 0 || x >= W || z >= D) return null;
    const u = fx - x, v = fz - z;
    const dist = { n: v, s: 1 - v, w: u, e: 1 - u };
    const near = Object.keys(dist).sort((a, b) => dist[a] - dist[b])[0];
    return { x, z, side: near, dist };
  }
  function paintCell(c, erase) {
    const i = c.z * W + c.x, L = floor;
    if (erase) {
      ed.g[L][i] = '.';
      clearThings(L, c.x, c.z);
      const r = rampAt(c.x, c.z);
      if (r >= 0) removeRamp(r);
      if (isLift(c.x, c.z)) ed.lift = null;
    } else {
      if (rampAt(c.x, c.z) >= 0 || isLift(c.x, c.z)) return;
      const was = roomAt(L, c.x, c.z);
      ed.g[L][i] = d.ALPHA[roomSel];
      if (was !== roomSel) clearThings(L, c.x, c.z);
    }
  }
  // Průchody k rampám se dělají samy (v links nejsou), takže stačí rampu vyndat
  function removeRamp(r) { ed.ramps.splice(r, 1); }
  function place(c) {
    const L = floor, here = roomAt(L, c.x, c.z);
    const inRoom = here >= 0 && rampAt(c.x, c.z) < 0 && !isLift(c.x, c.z);
    if (tool === 'door') {
      const [dx, dz] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[c.side];
      const a = areaId(L, c.x, c.z), b = areaId(L, c.x + dx, c.z + dz);
      if (!a || !b || a === b || a[0] !== 'm' || b[0] !== 'm') { msg('Průchod jde udělat jen mezi dvěma různými místnostmi. Rampy a výtah se připojí samy.', 'bad'); return; }
      if (linked(a, b)) { ed.links = ed.links.filter((l) => !((l[0] === a && l[1] === b) || (l[0] === b && l[1] === a))); msg('Průchod zavřený.'); }
      else if (ed.links.length >= 200) { msg('Průchodů je moc.', 'bad'); return; }
      else { ed.links.push([a, b]); msg('Průchod otevřený: ' + ed.rooms[+a.slice(1)].n + ' ↔ ' + ed.rooms[+b.slice(1)].n + '.'); }
      return;
    }
    if (tool === 'lift') {
      if (isLift(c.x, c.z)) { ed.lift = null; msg('Výtah smazaný.'); return; }
      if (rampAt(c.x, c.z) >= 0) { msg('Výtah nemůže stát na rampě.', 'bad'); return; }
      for (const LL of [0, 1]) { ed.g[LL][c.z * W + c.x] = '.'; clearThings(LL, c.x, c.z); }
      ed.lift = [c.x, c.z];
      msg('Výtah stojí tady. Musí sousedit s místností v dolním i horním patře.');
      return;
    }
    if (!inRoom) { msg('Tohle musí stát uvnitř místnosti v tomhle patře.', 'bad'); return; }
    if (tool === 'bell' || tool === 'start') {
      const was = ed[tool];
      clearThings(L, c.x, c.z);
      ed[tool] = same(was, L, c.x, c.z) ? null : { L, x: c.x, z: c.z };
      return;
    }
    const noWall = 'Tady není zeď. Klikni na políčko u stěny (ne u průchodu nebo konce rampy).';
    if (tool === 'task') {
      const old = ed.tasks.find((t) => t.id === opt.task);
      if (old && same(old, L, c.x, c.z)) { ed.tasks = ed.tasks.filter((t) => t !== old); msg('Úkol smazaný.'); return; }
      const s = pickWall(L, c, ['n', 's', 'w', 'e']);
      if (!s) { msg(noWall, 'bad'); return; }
      if (!old && ed.tasks.length >= 10) { msg('Úkolů může být nejvýš 10.', 'bad'); return; }
      ed.tasks = ed.tasks.filter((t) => t.id !== opt.task);
      clearThings(L, c.x, c.z);
      ed.tasks.push({ id: opt.task, L, x: c.x, z: c.z, s });
      return;
    }
    if (tool === 'fix') {
      const old = ed.fixes[opt.fix];
      if (old && same(old, L, c.x, c.z)) { delete ed.fixes[opt.fix]; msg('Oprava smazaná.'); return; }
      const s = pickWall(L, c, ['n', 's', 'w', 'e']);
      if (!s) { msg(noWall, 'bad'); return; }
      delete ed.fixes[opt.fix];
      clearThings(L, c.x, c.z);
      ed.fixes[opt.fix] = { L, x: c.x, z: c.z, s };
      return;
    }
    if (tool === 'hatch' || tool === 'mod') {
      const list = tool === 'hatch' ? ed.hatches : ed.mods, max = tool === 'hatch' ? d.MAX_HATCHES : d.MAX_MODS;
      const old = list.findIndex((h) => same(h, L, c.x, c.z));
      if (old >= 0) { list.splice(old, 1); return; }
      if (list.length >= max) { msg((tool === 'hatch' ? 'Průlezů' : 'Modulů') + ' může být nejvýš ' + max + '.', 'bad'); return; }
      let sides = ['w', 'e'];
      // modul míří ven do vody: za zdí musí být aspoň 3 prázdná políčka v obou patrech
      if (tool === 'mod') sides = sides.filter((s) => [1, 2, 3].every((k) => {
        const nx = c.x + SIDE[s][0] * k;
        return nx < 0 || nx >= W || (!areaId(0, nx, c.z) && !areaId(1, nx, c.z));
      }));
      const s = pickWall(L, c, sides);
      if (!s) {
        msg(tool === 'hatch' ? 'Průlez musí být u západní nebo východní zdi (vlevo nebo vpravo na mapě).'
          : 'Modul musí být u levé nebo pravé vnější zdi a za ní musí být aspoň 3 políčka vody.', 'bad');
        return;
      }
      clearThings(L, c.x, c.z);
      const p = { L, x: c.x, z: c.z, s };
      if (tool === 'hatch') p.n = opt.net;
      (tool === 'hatch' ? ed.hatches : ed.mods).push(p);
    }
  }
  function finishRamp(rect) {
    const { x0, z0, x1, z1 } = rect;
    const len = opt.up === 'n' || opt.up === 's' ? z1 - z0 : x1 - x0;
    if (len < 4) { msg('Rampa musí být ve směru stoupání dlouhá aspoň 4 políčka. Táhni delší obdélník nebo změň směr.', 'bad'); return; }
    if ((opt.up === 'n' || opt.up === 's' ? x1 - x0 : z1 - z0) > 3) { msg('Rampa smí být široká nejvýš 3 políčka.', 'bad'); return; }
    if (ed.ramps.length >= d.MAX_RAMPS) { msg('Ramp může být nejvýš ' + d.MAX_RAMPS + '.', 'bad'); return; }
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      if (rampAt(x, z) >= 0 || isLift(x, z)) { msg('Rampa se nesmí překrývat s jinou rampou ani výtahem.', 'bad'); return; }
    }
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) for (const L of [0, 1]) { ed.g[L][z * W + x] = '.'; clearThings(L, x, z); }
    ed.ramps.push({ x0, z0, x1, z1, up: opt.up });
    msg('Rampa ' + UP_NAMES[opt.up] + '. Dolní konec musí navazovat na místnost v dolním patře, horní na místnost v horním.');
  }
  function bindCanvas() {
    const cv = $('me-canvas');
    cv.addEventListener('pointerdown', (e) => {
      const c = cellOf(e);
      if (!c || !ed) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nevadí */ }
      if (tool === 'paint' || tool === 'erase') drag = { id: e.pointerId, from: c, rect: { x0: c.x, z0: c.z, x1: c.x + 1, z1: c.z + 1 } };
      else if (tool === 'ramp') {
        const r = rampAt(c.x, c.z);
        if (r >= 0) { removeRamp(r); msg('Rampa smazaná.'); }
        else drag = { id: e.pointerId, from: c, rect: { x0: c.x, z0: c.z, x1: c.x + 1, z1: c.z + 1 } };
      } else place(c);
      draw();
      paintRooms(false);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const c = cellOf(e);
      if (!c) return;
      if (drag.rect) {
        const f = drag.from;
        drag.rect = { x0: Math.min(f.x, c.x), z0: Math.min(f.z, c.z), x1: Math.max(f.x, c.x) + 1, z1: Math.max(f.z, c.z) + 1 };
      }
      draw();
    });
    const end = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (tool === 'ramp') finishRamp(drag.rect);
      else {                                                 // malování a guma: celý obdélník
        const { x0, z0, x1, z1 } = drag.rect;
        for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) paintCell({ x, z }, tool === 'erase');
      }
      drag = null;
      draw();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', () => { drag = null; draw(); });
  }

  // ---------- panely ----------
  function paintTools() {
    const box = $('me-tools');
    box.replaceChildren();
    const grid = el('div', 'me-toolgrid');
    for (const [id, icon, name] of TOOLS) {
      const b = button(icon, name, () => { tool = id; paintTools(); draw(); });
      b.setAttribute('aria-pressed', String(tool === id));
      grid.append(b);
    }
    box.append(grid);
    const t = TOOLS.find((x) => x[0] === tool);
    const sel = (label, values, key) => {
      const f = el('label', 'field'), s = el('select');
      f.append(el('span', '', label), s);
      for (const [v, text] of values) { const o = el('option', '', text); o.value = String(v); s.append(o); }
      s.value = String(opt[key]);
      s.addEventListener('change', () => { opt[key] = key === 'net' ? Number(s.value) : s.value; draw(); });
      box.append(f);
    };
    if (tool === 'task') sel('Úkol', Object.entries(d.TASKS), 'task');
    if (tool === 'fix') sel('Oprava', Object.entries(d.FIX_NAMES), 'fix');
    if (tool === 'hatch') sel('Síť', [[0, 'Síť A'], [1, 'Síť B']], 'net');
    if (tool === 'ramp') sel('Směr', Object.entries(UP_NAMES), 'up');
    $('me-hint').textContent = t ? t[3] : '';
  }
  // Seznam místností: výběr pro malování, název, barva, typ, smazání
  function paintRooms(full = true) {
    const box = $('me-rooms');
    if (!full) {
      // jen přepnout zvýraznění (při malování se seznam nepřestavuje, ať nezmizí kurzor z políčka)
      [...box.children].forEach((row, i) => row.classList.toggle('on', i === roomSel));
      return;
    }
    box.replaceChildren();
    ed.rooms.forEach((room, i) => {
      const row = el('div', 'me-room' + (i === roomSel ? ' on' : ''));
      const pick = el('button', 'me-pick');
      pick.type = 'button';
      pick.style.background = hex(d.COLORS[room.c]);
      pick.title = 'Malovat touto místností';
      pick.setAttribute('aria-label', 'Malovat místností ' + room.n);
      pick.addEventListener('click', () => { roomSel = i; tool = 'paint'; paintTools(); paintRooms(); draw(); });
      const name = el('input');
      name.maxLength = 24; name.value = room.n; name.spellcheck = false; name.autocomplete = 'off';
      name.setAttribute('aria-label', 'Název místnosti');
      name.addEventListener('input', () => { room.n = name.value; draw(); });
      name.addEventListener('focus', () => { roomSel = i; paintRooms(false); });
      const type = el('select');
      for (const [v, text] of [['r', 'Místnost'], ['h', 'Chodba']]) { const o = el('option', '', text); o.value = v; type.append(o); }
      type.value = room.t;
      type.setAttribute('aria-label', 'Druh');
      type.addEventListener('change', () => { room.t = type.value; draw(); });
      const color = el('button', 'btn me-color');
      color.type = 'button'; color.title = 'Změnit barvu'; color.setAttribute('aria-label', 'Změnit barvu');
      color.append(H9.icon('sparkle'));
      color.addEventListener('click', () => { room.c = (room.c + 1) % d.COLORS.length; paintRooms(); draw(); });
      const del = el('button', 'btn me-del');
      del.type = 'button'; del.title = 'Smazat místnost'; del.setAttribute('aria-label', 'Smazat místnost');
      del.append(H9.icon('close'));
      del.disabled = ed.rooms.length <= 1;
      del.addEventListener('click', () => deleteRoom(i));
      row.append(pick, name, type, color, del);
      box.append(row);
    });
    $('me-addroom').disabled = ed.rooms.length >= d.MAX_ROOMS;
  }
  function deleteRoom(i) {
    if (ed.rooms.length <= 1) return;
    const name = ed.rooms[i].n;
    for (const L of [0, 1]) for (let k = 0; k < W * D; k++) {
      const j = d.ALPHA.indexOf(ed.g[L][k]);
      if (j === i) { ed.g[L][k] = '.'; clearThings(L, k % W, Math.floor(k / W)); } else if (j > i) ed.g[L][k] = d.ALPHA[j - 1];
    }
    const re = (id) => (id[0] === 'm' && +id.slice(1) > i ? 'm' + (+id.slice(1) - 1) : id);
    ed.links = ed.links.filter((l) => l[0] !== 'm' + i && l[1] !== 'm' + i).map((l) => [re(l[0]), re(l[1])]);
    ed.rooms.splice(i, 1);
    roomSel = Math.min(roomSel, ed.rooms.length - 1);
    msg('Místnost „' + name + '“ je smazaná.');
    paintRooms(); draw();
  }
  function addRoom() {
    if (ed.rooms.length >= d.MAX_ROOMS) return;
    const used = new Set(ed.rooms.map((r) => r.c));
    const c = d.COLORS.findIndex((_, k) => !used.has(k));
    ed.rooms.push({ n: 'Místnost ' + (ed.rooms.length + 1), c: c >= 0 ? c : ed.rooms.length % d.COLORS.length, t: 'r' });
    roomSel = ed.rooms.length - 1;
    tool = 'paint';
    paintTools(); paintRooms(); draw();
  }
  function setFloor(L) {
    floor = L;
    for (const b of document.querySelectorAll('#mapedit [data-floor]')) b.setAttribute('aria-pressed', String(Number(b.dataset.floor) === L));
    draw();
  }

  // ---------- tlačítka editoru ----------
  function check() {
    const p = d.checkMap(toDef());
    if (p.length) msg(p, 'bad'); else msg('Mapa je v pořádku, dá se hrát.', 'ok');
    return !p.length;
  }
  function save(quiet) {
    const def = cleanDraft(toDef());
    if (!def) { msg('Mapu se nepodařilo uložit.', 'bad'); return false; }
    const at = saveDraft(def, draftAt);
    if (at < 0) { msg('Koncept se nevešel. Smaž nějaký starý v okně Mapy.', 'bad'); return false; }
    draftAt = at;
    if (!quiet) msg('Uloženo jen v tomhle prohlížeči. Ostatním mapu ukážeš tlačítkem Zveřejnit.', 'ok');
    return true;
  }
  function playIt() {
    if (!check()) return;
    save(true);
    if (!setActive(toDef())) { msg('Teď mapu vybrat nejde.', 'bad'); return; }
    closeEditor(true);
    hooks.play();
  }
  let publishing = false;
  async function publish() {
    if (publishing) return;
    if (!H9.cloud.on) { msg('Zveřejňování teď není zapnuté.', 'bad'); return; }
    if (!H9.cloud.user) { msg('Mapy může zveřejnit jen přihlášený hráč. Přihlas se v menu (Účet).', 'bad'); return; }
    if (!check()) return;
    const def = d.cleanMap(toDef());
    publishing = true;
    $('me-publish').disabled = true;
    msg('Zveřejňuji…');
    try {
      await H9.cloud.publishMap(def);
      save(true);
      msg('Mapa „' + def.name + '“ je zveřejněná. Najdeš ji v okně Mapy → Nové.', 'ok');
    } catch (err) { msg(err.message, 'bad'); }
    publishing = false;
    $('me-publish').disabled = false;
  }
  function openEditor(def, at = -1) {
    if (!hooks.inMenu()) return;
    build();
    ed = toEdit(def || d.sampleMap());
    if (!ed.rooms.length) ed.rooms.push({ n: 'Místnost 1', c: 0, t: 'r' });
    draftAt = at;
    roomSel = 0; tool = 'paint';
    $('me-name').value = ed.name;
    untouched = JSON.stringify(toDef());
    fixSides();
    $('maps').hidden = true;
    $('menu').hidden = true;
    $('mapedit').hidden = false;
    msg(def ? '' : 'Tohle je ukázková mapa. Uprav ji, nebo všechno smaž gumou a nakresli vlastní.');
    paintTools(); paintRooms(); setFloor(1);
    requestAnimationFrame(fit);
  }
  function closeEditor(skipSave) {
    if (!ed) return;
    // Nezměněnou novou mapu neukládej, ať se koncepty nehromadí
    if (!skipSave && (draftAt >= 0 || JSON.stringify(toDef()) !== untouched)) save(true);
    ed = null;
    $('mapedit').hidden = true;
    $('menu').hidden = false;
  }

  // =================== okno Mapy ===================
  let tab = 'top', listToken = 0;
  function mapsMsg(text, kind) { $('maps-msg').textContent = text || ''; $('maps-msg').className = kind || ''; }
  function paintNow() {
    const now = $('maps-now');
    now.replaceChildren(el('span', '', 'Hraje se na: '), el('b', '', active ? active.name : 'Hlubina 9 (výchozí stanice)'));
    $('maps-default').disabled = !active;
    $('maps-new').hidden = !hooks.inMenu();
  }
  function choose(def) {
    if (!setActive(def)) { mapsMsg('Mapu teď změnit nejde. Mapu vybírá hostitel v menu nebo v přípravně.', 'bad'); return; }
    mapsMsg(def ? 'Vybraná mapa „' + active.name + '“. Spusť hru s boty nebo vytvoř online hru.' : 'Hraje se zase na výchozí stanici.', 'ok');
    paintNow();
  }
  function stars(avg, votes) {
    const s = el('span', 'stars');
    s.append(H9.icon('star', 'gold'), document.createTextNode(votes ? ' ' + Number(avg).toFixed(1) + ' (' + votes + ')' : ' bez hodnocení'));
    return s;
  }
  function row(title, sub, acts) {
    const r = el('div', 'item');
    const ic = el('span', 'chip');
    ic.append(H9.icon('map'));
    const what = el('div', 'what');
    what.append(el('b', '', title));
    for (const s of sub) what.append(s instanceof Node ? s : el('small', '', s));
    const a = el('div', 'acts');
    a.append(...acts);
    r.append(ic, what, a);
    return r;
  }
  function confirmButton(icon, text, sure, fn) {
    let armed = false;
    return button(icon, text, (b) => {
      if (!armed) { armed = true; b.lastChild.textContent = sure; setTimeout(() => { armed = false; if (b.isConnected) b.lastChild.textContent = text; }, 4000); return; }
      fn();
    }, 'danger');
  }
  async function paintList() {
    const box = $('maps-list'), token = ++listToken;
    for (const b of $('maps-tabs').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    if (tab === 'drafts') {
      const list = drafts();
      box.replaceChildren(...(list.length ? [] : [el('p', 'hint', 'Zatím žádné koncepty. Klikni na Nová mapa.')]));
      list.forEach((def, i) => {
        const problems = def.bell && def.start ? d.checkMap(def) : ['Chybí zvon nebo start.'];
        const acts = [];
        if (hooks.inMenu()) acts.push(button('wrench', 'Upravit', () => openEditor(def, i)));
        if (!problems.length) acts.push(button('check', 'Vybrat', () => choose(def)));
        acts.push(confirmButton('close', 'Smazat', 'Opravdu?', () => { removeDraft(i); paintList(); }));
        box.append(row(def.name, [problems.length ? 'Ještě nejde hrát: ' + problems[0] : 'Dá se hrát'], acts));
      });
      return;
    }
    if (!H9.cloud.on) { box.replaceChildren(el('p', 'hint', 'Zveřejněné mapy teď nejsou zapnuté.')); return; }
    box.replaceChildren(el('p', 'hint', 'Načítám…'));
    let rows;
    try { rows = await H9.cloud.maps(tab); } catch (err) { if (token === listToken) box.replaceChildren(el('p', 'hint', err.message)); return; }
    if (token !== listToken) return;
    box.replaceChildren();
    if (!rows.length) box.append(el('p', 'hint', tab === 'mine' ? 'Zatím jsi nic nezveřejnil/a. Mapu zveřejníš v editoru.' : 'Zatím tu žádné mapy nejsou. Buď první!'));
    const me = H9.cloud.user;
    for (const m of rows.slice(0, 100)) {
      const id = Number(m.id);
      if (!Number.isSafeInteger(id)) continue;
      const name = cfg.cleanText(m.name, 30) || 'Mapa', author = cfg.cleanText(m.author, 12) || '?';
      const votes = Math.max(0, Math.floor(Number(m.votes) || 0)), avg = Math.min(5, Math.max(0, Number(m.stars) || 0));
      const mine = m.mine === true, my = Math.floor(Number(m.my_stars) || 0);
      const acts = [button('check', 'Vybrat', async () => {
        mapsMsg('Stahuji mapu…');
        try {
          const def = d.cleanMap(await H9.cloud.getMap(id));
          if (!def) { mapsMsg('Mapa je poškozená.', 'bad'); return; }
          choose(def);
        } catch (err) { mapsMsg(err.message, 'bad'); }
      })];
      if (mine && hooks.inMenu()) {
        acts.push(button('wrench', 'Upravit kopii', async () => {
          try { const def = d.cleanMap(await H9.cloud.getMap(id)); if (def) openEditor(def); } catch (err) { mapsMsg(err.message, 'bad'); }
        }));
      }
      if (mine) acts.push(confirmButton('close', 'Smazat', 'Opravdu smazat?', async () => {
        try { await H9.cloud.deleteMap(id); mapsMsg('Mapa „' + name + '“ je smazaná.'); paintList(); } catch (err) { mapsMsg(err.message, 'bad'); }
      }));
      const sub = ['od ' + author, stars(avg, votes)];
      if (me && !mine) {
        const rate = el('span', 'rate');
        rate.append(el('small', '', 'Tvoje hodnocení: '));
        for (let s = 1; s <= 5; s++) {
          const b = el('button', 'star' + (s <= my ? ' on' : ''));
          b.type = 'button';
          b.setAttribute('aria-label', s + ' z 5');
          b.append(H9.icon('star'));
          b.addEventListener('click', async () => {
            try { await H9.cloud.rateMap(id, s); mapsMsg('Díky za hodnocení!', 'ok'); paintList(); } catch (err) { mapsMsg(err.message, 'bad'); }
          });
          rate.append(b);
        }
        sub.push(rate);
      }
      box.append(row(name, sub, acts));
    }
  }
  function openMaps() {
    build();
    mapsMsg(!hooks.canChange() ? 'Mapu vybírá hostitel. Tady si je můžeš jen prohlédnout.' : '');
    paintNow();
    if (tab !== 'drafts' && !H9.cloud.on) tab = 'drafts';
    paintList();
    $('maps').hidden = false;
  }

  // Obrazovky se zapojí až při prvním otevření
  function build() {
    if (built) return;
    built = true;
    bindCanvas();
    $('me-name').addEventListener('input', () => { if (ed) ed.name = $('me-name').value; });
    for (const b of document.querySelectorAll('#mapedit [data-floor]')) b.addEventListener('click', () => { b.blur(); setFloor(Number(b.dataset.floor)); });
    const on = (id, fn) => $(id).addEventListener('click', () => { $(id).blur(); fn(); });
    on('me-addroom', addRoom);
    on('me-check', check);
    on('me-save', () => save(false));
    on('me-play', playIt);
    on('me-publish', publish);
    on('me-close', () => closeEditor(false));
    on('me-clear', () => {
      if (!ed) return;
      ed.g = [new Array(W * D).fill('.'), new Array(W * D).fill('.')];
      Object.assign(ed, { ramps: [], lift: null, links: [], tasks: [], fixes: {}, hatches: [], mods: [], bell: null, start: null });
      msg('Mapa je prázdná. Názvy místností zůstaly.');
      draw();
    });
    on('maps-close', () => { $('maps').hidden = true; });
    on('maps-default', () => choose(null));
    on('maps-new', () => openEditor(null));
    for (const b of $('maps-tabs').querySelectorAll('button')) b.addEventListener('click', () => { b.blur(); tab = b.dataset.tab; paintList(); });
    addEventListener('resize', () => { if (ed) fit(); });
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !$('maps').hidden && hooks.inMenu()) { $('maps').hidden = true; return; }
      if (!ed || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return;
      if (e.code === 'Digit1') setFloor(0);
      else if (e.code === 'Digit2') setFloor(1);
    });
  }

  H9.maps = {
    active: () => active,
    setActive,
    open: openMaps,
    edit: (def) => openEditor(def),
    get editing() { return !!ed; },
    start(h) { Object.assign(hooks, h); paintState(); },
  };
})();
