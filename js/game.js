// HLUBINA 9 – klient: ovládání, obrazovky a vykreslování.
// O pravidlech nerozhoduje. Posílá požadavky přes session.send() a kreslí to,
// co přijde od místnosti (zprávy 's' = stav, 'f' = pohyb, 'e' = událost).
(function () {
  'use strict';
  const H9 = window.H9, d = H9.data, cfg = H9.cfg, snd = H9.sound, mg = H9.minigame;
  const $ = (id) => document.getElementById(id);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const near = (a, b, r) => a.level === b.level && dist(a, b) < r;
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const dark = (c) => 0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255) < 100;
  const textHex = H9.textHex;   // čitelná barva jména, viz robots.js
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  // Na dotykové obrazovce se neukazují klávesy
  const touch = () => window.matchMedia('(pointer: coarse)').matches;
  const R = 0.34, WALK = 4.1, RUN = 6, SEND_MS = 70;

  let T, scene, camera, renderer, composer, bloom, smooth, warm, world, cut, torch, marker, pearl, trail;
  const itemMesh = {};        // Jiskrová bitva: nástroje na zemi, jeden InstancedMesh na druh
  // Stupně kvality: [rozlišení, záře]. Hra sama sestoupí, když nestíhá.
  const QUALITY = [[1.25, true], [1, true], [0.85, true], [0.85, false], [0.65, false], [0.5, false]];
  let qLevel = 1, qTime = 0, qFrames = 0, qGood = 0, qBad = 0, qWait = 5, qLock = false, fancy = true;

  let session = null;            // { room (jen hostitel), online, send, kick, close }
  let special = null;            // zvláštní kolo s boty: { kind: 'guide' | 'daily', name, settings }
  const muted = new Set();       // ztlumení hráči: jejich chat se tu neukáže (jen v tomhle prohlížeči, do odchodu z místnosti)
  let places = [];               // místnosti, kudy jsem teď prošel (nabídka rychlých vět na poradě)
  let connecting = false;
  let people = 1;                // kolik lidí bylo v přípravně před kolem
  let sea = null, haul = { scans: 0, photos: 0 }, roundT = 0, scan = null, aimed = null, nick = null, rareSeen = null;
  let pod = null, podReady = 0, ventSig = '', lastVent = null;        // modul a průlez
  const POD = H9.catalog.POD;
  const inVentNow = () => !!(F && Number.isInteger(F.vn) && d.HATCHES[F.vn]);
  const ventOptions = () => (inVentNow() ? d.HATCHES.map((h, i) => i).filter((i) => i !== F.vn && d.HATCHES[i].net === d.HATCHES[F.vn].net) : []);
  const placeName = (h) => ((d.byId[d.areaAt(h.level, h.x, h.z)] || { name: '?' }).name) + (h.level ? ' · nahoře' : ' · dole');
  let S = null, F = null;        // poslední stav a poslední rychlý pohled
  const me = { level: 1, x: 0, z: 0, y: 6, tp: -1 };
  const ents = new Map(), bodies = new Map(), fxMeshes = new Map();
  let own = null, ownKey = '';   // model vlastního robota
  let yaw = 0, pitch = 0, thirdPerson = false, torchOn = true, energy = 1, tired = false;
  let stepT = 0, hudT = 0, sendT = 0, lastSent = '', alarmT = 0, trailUntil = 0, openFix = null, myEmote = 0, myEmoteT = 0;
  const keys = {}, stick = { x: 0, y: 0 };

  // ---------- uložené věci (jen v tomhle prohlížeči) ----------
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem('hlubina9-' + key)); } catch (e) { return null; } },
    set(key, v) { try { localStorage.setItem('hlubina9-' + key, JSON.stringify(v)); } catch (e) { /* bez ukládání */ } },
  };
  let look = cfg.cleanLook(store.get('look'));
  // Do místnosti jde jen vzhled, který hráč vlastní (bez účtu jen věci zdarma)
  const wearable = (l) => H9.catalog.allowedLook(l, H9.account.owned());

  // Oznámení: karta s ikonou. kind: '' (informace), 'good', 'bad', 'gold'
  function toast(text, icon = 'info', kind = '') {
    const box = $('toasts'), last = box.lastElementChild;
    if (last && last.dataset.text === text) return;          // stejné hned znovu neukazovat
    const n = el('div', 'note ' + kind), badge = el('span', 'badge');
    n.dataset.text = text;
    n.setAttribute('role', 'status');
    badge.append(H9.icon(icon));
    n.append(badge, el('span', 'txt', text), el('i', 'life'));
    box.append(n);
    while (box.children.length > 3) box.firstElementChild.remove();
    requestAnimationFrame(() => n.classList.add('on'));
    setTimeout(() => { n.classList.remove('on'); setTimeout(() => n.remove(), 400); }, 3600);
  }
  const clearToasts = () => $('toasts').replaceChildren();
  // Zprávy od místnosti jsou jen text, ikonu a barvu vybere hra podle obsahu
  const SAYS = [[/bóje/, 'lighthouse', 'bad'], [/zhasla/, 'bolt', 'bad'], [/opravená/, 'check', 'good'], [/dron/i, 'drone', 'good'],
    [/rušený/, 'noise', 'bad'], [/autopilot/, 'user', ''], [/Výtah/, 'info', '']];
  function sayToast(text) {
    const hit = SAYS.find(([re]) => re.test(text));
    toast(text, hit ? hit[1] : 'info', hit ? hit[2] : '');
  }
  const inGame = () => !!S && S.phase === 'game';
  const inLobby = () => !!S && S.phase === 'lobby';
  const you = () => S.game.you;
  // Role může být i z vlastního módu hostitele: její popis přijde ve stavu (modRoles) a znovu se vyčistí
  const modRole = (key, g = S && S.game) => (typeof key === 'string' && key.startsWith('m_') && g && g.modRoles && typeof g.modRoles === 'object'
    && Object.hasOwn(g.modRoles, key) ? cfg.cleanRoleInfo(g.modRoles[key]) : null);
  const roleInfo = (key, g) => (Object.hasOwn(cfg.ROLES, key) ? cfg.ROLES[key] : modRole(key, g));
  const role = () => roleInfo(you().role) || cfg.ROLES.crew;
  const modName = () => (S && typeof S.mod === 'string' ? cfg.cleanText(S.mod, 30) : '');
  // Vlastní mapa hostitele: [otisk, název], nebo null = výchozí stanice
  const mapName = () => (S && Array.isArray(S.map) ? cfg.cleanText(S.map[1], 30) || 'Vlastní mapa' : '');
  const isSab = () => role().team === 'sab';
  // Herní mód kola: 0 Klasika, 1 Na schovávanou, 2 Jiskrová bitva
  const gmode = () => (S && S.game && (S.game.mode === 1 || S.game.mode === 2) ? S.game.mode : 0);
  const weapon = () => (F && Array.isArray(F.wp) && Object.hasOwn(cfg.WEAPONS, F.wp[0]) ? cfg.WEAPONS[F.wp[0]] : null);
  const playing = () => inGame() && S.game.state === 'play';
  const riding = () => !!(F && F.lf && F.lf[2]);
  const nameOf = (id) => { const p = S.roster.find((q) => q.id === id); return p ? p.look.name : '?'; };
  const jammed = () => !!(F && F.sb && F.sb[0] === 'noise');
  const DIALOGS = ['settings', 'wardrobe', 'sabmenu', 'map', 'maps', 'pause', 'replay'];
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
  const busy = () => !(playing() || inLobby()) || cut.on || mg.isOpen || DIALOGS.some((id) => !$(id).hidden);
  function closeDialogs() {
    closeReplay();
    mg.close();
    openFix = null;
    for (const id of DIALOGS) $(id).hidden = true;
  }

  // =================== spojení s místností ===================
  // Časovač ve workeru běží, i když je karta hostitele na pozadí. Když ale kreslení zabere celý počítač,
  // prohlížeč jeho zprávy klidně sekundy nedoručí. Proto čas posouvá i frame() (session.beat).
  function startTicker(fn) {
    let worker = null, timer = 0, last = performance.now();
    const beat = () => { const now = performance.now(), dt = (now - last) / 1000; if (dt < 0.025) return; last = now; fn(dt); };
    try {
      const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = beat;
      worker.onerror = () => { worker.terminate(); worker = null; timer = setInterval(beat, 33); };
    } catch (e) { timer = setInterval(beat, 33); }
    return { beat, stop() { if (worker) worker.terminate(); clearInterval(timer); } };
  }
  // Uložené „Veřejná“ platí, až když hráč viděl upozornění na cizí lidi (rooms.js)
  function roomSettings() {
    const saved = store.get('settings');
    return saved && typeof saved === 'object' && !H9.rooms.agreed() ? { ...saved, public: 0 } : saved;
  }
  async function hostGame(online, dive = null) {
    let link = null;
    const room = new H9.Room((id, m) => {
      if (id === 'host') receive(m.t === 's' ? JSON.parse(JSON.stringify(m)) : m);
      else if (link) link.send(id, m);
    }, dive ? dive.settings : roomSettings());
    special = dive;
    room.join('host', wearable(look), true);
    // Zvláštní kolo se hraje na výchozí stanici a bez módu
    if (!dive) { room.setMod(modForRoom()); room.setMap(H9.maps.active()); }
    if (online) {
      link = await H9.net.host(room, (t) => toast(t, 'link'));
      room.code = link.code;
    }
    // Sólo hra se na skryté kartě pozastaví, online běží dál.
    // Veřejnou místnost časovač zároveň ohlašuje v seznamu Veřejné hry (rooms.js)
    const ticker = startTicker((dt) => { if (online || !document.hidden) room.tick(dt); if (online) H9.rooms.beat(room); });
    session = {
      room, online, beat: ticker.beat,
      send: (m) => room.message('host', m),
      kick: (id) => link && link.kick(id),
      close() { ticker.stop(); if (online) H9.rooms.beat(null); if (link) link.close(); H9.mods.stopAll(); },
    };
    if (dive) startDive();
    room.tick(0.3);
  }
  // ---------- první ponor (guide.js) a dnešní výzva ----------
  const today = () => { const t = new Date(); return Math.floor((t.getTime() - t.getTimezoneOffset() * 60000) / 864e5); };
  const dailyState = () => { const s = store.get('daily'); return { day: s && num(s.day) ? s.day : 0, total: s && num(s.total) ? Math.max(0, Math.floor(s.total)) : 0 }; };
  function paintDives() {
    const s = dailyState(), won = s.day === today();
    $('dailyname').replaceChildren(...(won ? [H9.icon('check')] : []), document.createTextNode(cfg.dailyDive(today()).name));
    $('b-daily').title = cfg.dailyDive(today()).desc + (won ? ' Dnes máš splněno.' : '') + (s.total ? ' Splněno výzev: ' + s.total + '.' : '');
    $('b-guide').classList.toggle('hot', !store.get('guided'));
  }
  const startGuide = () => connect(() => hostGame(false, { kind: 'guide', name: 'První ponor', settings: H9.guide.SETTINGS }), '');
  const startDaily = () => connect(() => hostGame(false, { kind: 'daily', day: today(), ...cfg.dailyDive(today()) }), '');
  // Zvláštní kolo přeskočí přípravnu. Ve výuce je hráč vždy v posádce a sabotér čeká, až ho trenér pustí.
  function startDive() {
    const room = session.room, guide = special.kind === 'guide';
    people = 1;
    room.forcedRole = guide ? 'crew' : null;
    room.startNow();
    room.forcedRole = null;
    if (guide) { room.sim.sabReady = 1e9; for (const p of room.sim.sabs()) p.killCd = H9.guide.HOLD; }
  }
  // Trenér mluví s kolem přímo, protože výuka běží vždy jen u hostitele a bez dalších lidí
  function startCoach() {
    const sim = session.room.sim;
    H9.guide.start({
      goTask() { goalSeen = []; nextGoal(); },
      goBell() { setGoal('bell'); },
      sabotage() { sim.sabReady = 0; if (sim.sabotage('noise')) sim.sab.fixers = []; sim.sabReady = 1e9; },
      release() {
        if (goal === 'bell') setGoal(null);
        sim.sabReady = sim.time + 25;
        for (const p of sim.sabs()) if (p.killCd > 30) p.killCd = 12;
        if (sim.sab && !sim.sab.fixers.length) sim.sab.fixers = sim.others().filter((p) => p.bot).slice(0, 2).map((p) => ({ id: p.id, at: sim.time }));
      },
    }, performance.now() / 1000, touch());
  }
  let walked = 0, sawMap = false;
  function stepCoach() {
    if (!H9.guide.on) return;
    const tasks = myTasks();
    if (!$('map').hidden) sawMap = true;
    H9.guide.step({
      walked, map: sawMap && $('map').hidden, done: list(you().done, 10).length, alive: you().alive,
      atTask: tasks.some((s) => near(me, s, 1.7) && !you().done.includes(s.id)),
      sab: !!(F && F.sb), meeting: S.game.state === 'meeting',
    }, performance.now() / 1000, touch());
    if (H9.guide.learned) store.set('guided', true);
    $('meet-tip').hidden = !H9.guide.on;
  }
  // Text na konci zvláštního kola
  function endDive(won) {
    const box = $('end-dive');
    box.hidden = !special;
    if (!special) return;
    if (special.kind === 'guide') {
      store.set('guided', true);
      box.textContent = 'První ponor máš za sebou! Teď zkus hru s boty nebo Dnešní výzvu.';
    } else {
      const s = dailyState(), first = won && s.day !== special.day;
      if (first) store.set('daily', { day: special.day, total: s.total + 1 });
      const total = dailyState().total;
      box.textContent = won ? 'Dnešní výzva „' + special.name + '“ splněna! Celkem ' + total + '. Zítra bude nová.' : 'Výzva „' + special.name + '“ zatím odolala. Zkus ji ještě jednou!';
    }
  }
  // Tlačítko na konci: prohranou výzvu hned zopakuje, jinak vrátí do přípravny s vlastním nastavením hráče
  function playAgain() {
    if (!amHost()) return;
    const room = session.room, again = special && $('again').dataset.again;
    room.toLobby();
    if (!again && special) {
      special = null;
      room.setSettings({ ...cfg.cleanSettings({}), ...roomSettings() });
      room.setMod(modForRoom());
      room.setMap(H9.maps.active());
    }
    room.tick(0.3);
    if (again) { startDive(); room.tick(0.3); }
  }
  const modForRoom = () => H9.mods.forRoom((text) => toast(text, 'warn', 'bad'));

  // =================== okénko „+ Kód“ (vlastní mód) ===================
  function paintModState() {
    const a = H9.mods.active();
    $('modstate').textContent = a ? '· zapnutý mód „' + a.spec.name + '“' : '';
    $('modoff').disabled = !a;
  }
  function modMsg(text, kind) { $('modmsg').textContent = text; $('modmsg').className = kind || ''; }
  // Mód jde měnit jen v menu nebo v přípravně, kterou hostuješ
  const modEditable = () => !S || (inLobby() && amHost());
  function openModBox() {
    if (!$('modcode').value) $('modcode').value = H9.mods.saved();
    modMsg(modEditable() ? '' : 'Mód můžeš změnit v menu nebo v přípravně, kterou hostuješ.', modEditable() ? '' : 'bad');
    paintModState();
    $('modbox').hidden = false;
  }
  async function applyMod() {
    if (!modEditable()) return;
    const code = $('modcode').value;
    modMsg('Zkouším kód…');
    $('modapply').disabled = true;
    const res = await H9.mods.compile(code);
    $('modapply').disabled = false;
    if (res.error) { modMsg(res.error, 'bad'); return; }
    if (!modEditable()) { modMsg('Mezitím začalo kolo, zkus to v přípravně.', 'bad'); return; }
    H9.mods.setActive(code, res.spec);
    if (session && session.room) session.room.setMod(modForRoom());
    const r = res.spec.roles.length;
    modMsg('Mód „' + res.spec.name + '“ je zapnutý. ' + cfg.MODES[res.spec.base].name + (r ? ', vlastních rolí: ' + r : '') + '.', 'ok');
    paintModState();
    snd.good();
  }
  function modOff() {
    if (!modEditable()) return;
    H9.mods.setActive($('modcode').value, null);
    if (session && session.room) session.room.setMod(null);
    modMsg('Mód je vypnutý, hraje se normálně.');
    paintModState();
  }
  // Po načtení stránky zapne naposledy použitý mód (kód se znovu vyzkouší)
  async function restoreMod() {
    if (!H9.mods.wasOn()) { paintModState(); return; }
    const code = H9.mods.saved(), res = await H9.mods.compile(code);
    if (res.spec) H9.mods.setActive(code, res.spec);
    paintModState();
  }
  async function joinGame(code) {
    let link = null, over = false;
    link = await H9.net.join(code, wearable(look), (m) => { if (!over) receive(m); }, (why) => { if (!over && session) leave(why); });
    session = { room: null, online: true, send: (m) => link.send(m), close() { over = true; link.close(); } };
  }
  // Online hra je jen pro přihlášené přes Kamosféru, bez účtu se hraje jen s boty. Hlídá to i databáze (migrace 008).
  // Když účty nejsou zapnuté (prázdný cloud-config.js), spojuje PeerJS a přihlásit se není kde.
  const LOGIN = 'Online hra je jen pro přihlášené. Přihlas se v Účtu přes Kamosféru.';
  async function mayGoOnline() {
    if (!H9.cloud.on) return true;
    $('menumsg').textContent = 'Kontroluji přihlášení…';
    try {
      if (await H9.cloud.signedIn()) { $('menumsg').textContent = ''; return true; }
      $('menumsg').textContent = LOGIN;
      H9.account.openLogin('Online hra je jen pro přihlášené. Přihlas se přes Kamosféru.');
    } catch (err) { $('menumsg').textContent = err && err.message ? err.message : 'Spojení se nepovedlo.'; }
    return false;
  }
  async function online(fn, text) {
    if (connecting || session) return;
    if (await mayGoOnline()) connect(fn, text);
  }
  const MENU_PLAY = ['solo', 'create', 'join', 'b-guide', 'b-daily'];      // zapnou se, až je hra načtená
  async function connect(fn, text) {
    if (connecting || session) return;
    connecting = true;
    snd.unlock();
    saveName($('name').value);
    $('menumsg').textContent = text;
    MENU_PLAY.forEach((id) => { $(id).disabled = true; });
    try {
      await fn();
      $('menumsg').textContent = '';
    } catch (err) {
      leave(err && err.message ? err.message : 'Spojení se nepovedlo.');
    }
    connecting = false;
    MENU_PLAY.forEach((id) => { $(id).disabled = false; });
  }
  function leave(message) {
    if (session) session.close();
    session = null;
    H9.guide.stop();
    special = null;
    muted.clear();
    paintDives();
    S = F = null;
    closeDialogs();
    hideZapped();
    clearEnts();
    releaseMouse();
    sea.clear();
    scan = null;
    pod = null;
    world.setZone('station');
    d.load(null);
    world.loadMap();
    sea.loadMap();
    resetLift();
    for (const id of ['lobby', 'hud', 'play', 'meeting', 'end', 'reveal']) $(id).hidden = true;
    $('vignette').className = '';
    $('menu').hidden = false;
    $('menumsg').textContent = message || '';
    H9.music.set('menu');
  }

  // Zprávy mohou přijít ze sítě, takže se před použitím zkontrolují.
  function receive(m) {
    try {
      if (m.t === 's') onState(m);
      else if (m.t === 'f') onFast(m);
      else if (m.t === 'e') onEvent(m.ev);
      else if (m.t === 'map') onMap(m);
      else if (m.t === 'rp') onReplay(m);
    } catch (err) { console.warn('[hra] chybná zpráva', err); }
  }
  // Mapy od hostitele (posílá je jen jednou, v přípravně). Platí jen ta, jejíž otisk sedí.
  const mapCache = new Map();
  function onMap(m) {
    if (typeof m.key !== 'string' || m.key.length > 40) return;
    const def = d.cleanMap(m.def);
    if (!def || d.keyOf(def) !== m.key) return;
    mapCache.set(m.key, def);
    while (mapCache.size > 4) mapCache.delete(mapCache.keys().next().value);
  }
  // Postaví stanici podle mapy z otisku ('' = výchozí). false = tuhle mapu nemáme.
  function useMap(key) {
    if (key !== d.mapKey) {
      if (key && !mapCache.has(key)) return false;
      d.load(key ? mapCache.get(key) : null);
      if (d.mapKey !== key) return false;
    }
    world.loadMap();
    sea.loadMap();
    return true;
  }
  function onState(m) {
    if (m.phase !== 'game' && m.phase !== 'lobby') return;
    if (m.phase === 'game' && !(m.game && m.game.you && roleInfo(m.game.you.role, m.game))) return;
    if (m.phase === 'game' && !useMap(Array.isArray(m.map) && typeof m.map[0] === 'string' ? m.map[0] : '')) {
      if (!S || S.phase !== 'game') leave('Nepodařilo se načíst mapu hostitele. Zkus se připojit znovu.');
      return;
    }
    m.settings = cfg.cleanSettings(m.settings);
    m.roster = list(m.roster, 10).filter((p) => p && typeof p.id === 'string')
      .map((p) => ({ id: p.id, look: cfg.cleanLook(p.look), ready: !!p.ready }));
    const prev = S;
    S = m;
    if (!prev || prev.phase !== m.phase) enterPhase();
    updateOwn();
    if (inLobby()) { people = S.roster.length; drawLobby(); return; }
    const was = prev && prev.phase === 'game' ? prev.game : null, st = m.game.state;
    if (!rp.open) H9.music.set(st === 'meeting' ? 'meeting' : st === 'end' ? 'lobby' : 'game');   // při přehrání kola hudba mlčí
    if (was && was.you.alive && !you().alive) { closeDialogs(); buildActions(); }
    if (st === 'meeting') {
      if (!was || was.state !== 'meeting') {
        closeDialogs();
        cut.hurry();
        releaseMouse();
        clearToasts();
        $('reveal').hidden = true;
        $('meeting').hidden = false;
        $('meetchat').querySelector('input').value = '';
        drawPhrases('');
      }
      drawMeeting();
    } else $('meeting').hidden = true;
    if (st === 'end' && $('end').hidden) { cut.hurry(); showEnd(); }
    drawTasks();
  }
  function onFast(m) {
    const y = list(m.y, 5);
    if (!S || y.length < 5 || !y.every(num) || !(y[1] >= 0 && y[1] < d.LEVELS)) return;
    F = m;
    F.cd = [0, 1, 2, 3, 4].map((i) => (num((m.cd || [])[i]) ? m.cd[i] : 0));
    if (me.tp !== y[0]) {
      Object.assign(me, { tp: y[0], level: y[1], x: y[2], y: y[3], z: y[4] });
      lastSent = '';
    }
    const seen = new Set();
    for (const e of list(m.ps, 24)) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e.slice(2, 7).every(num)) continue;
      const who = S.roster.find((p) => p.id === e[1]);
      if (!who) continue;
      seen.add(e[0]);
      const key = JSON.stringify(who.look);
      let q = ents.get(e[0]);
      if (q && q.key !== key) { q.model.dispose(); ents.delete(e[0]); q = null; }
      if (!q) {
        q = { key, model: H9.makeRobot(T, who.look), x: e[3], y: e[4], z: e[5], yaw: e[6], speed: 0 };
        scene.add(q.model.group);
        ents.set(e[0], q);
      }
      Object.assign(q, { lookId: e[1], level: e[2], tx: e[3], ty: e[4], tz: e[5], tyaw: e[6], emote: e[8] || 0 });
      if (q.ghost !== !!e[7]) { q.ghost = !!e[7]; q.model.setGhost(q.ghost); }
    }
    for (const [id, q] of ents) if (!seen.has(id)) { q.model.dispose(); ents.delete(id); }
    syncBodies(list(m.b, 12));
    syncFx(list(m.fx, 12));
    world.setVents(new Set(list(m.ha, 8).filter((i) => Number.isInteger(i) && d.HATCHES[i])));
    if (!inVentNow()) F.vn = null;
    if (F.vn !== lastVent) ventChanged();
    if (m.lf && num(m.lf[1])) {
      const up = m.lf[0] === 0;
      world.liftPads[up ? 1 : 0].visible = false;
      world.liftPads[up ? 0 : 1].position.y = m.lf[1] - 0.06;
    } else resetLift();
    if (openFix && (!m.sb || m.sb[0] !== openFix)) { openFix = null; mg.close(); }
  }
  function onEvent(ev) {
    if (!ev || !S) return;
    if (ev.k === 'toast') sayToast(cfg.cleanText(ev.text, 120));
    else if (ev.k === 'sound' && ev.name === 'zap') setTimeout(() => { if (!cut.on) snd.zap(); }, 60);      // kdo zhasl, uslyší jiskru až ve scéně
    else if (ev.k === 'sound') { if ([ 'clang', 'alarm', 'good', 'bell', 'ability'].includes(ev.name)) snd[ev.name](); }
    else if (ev.k === 'bubble') { if ([ev.x, ev.y, ev.z, ev.s].every(num)) world.bubble(ev.x, ev.y, ev.z, Math.min(ev.s, 8)); }
    else if (ev.k === 'trail') showTrail(list(ev.pts, 90));
    else if (ev.k === 'zapped') showZapped(ev.by ? cfg.cleanLook(ev.by) : null);
  }

  // =================== scéna po zhasnutí ===================
  // 3D scénu hraje cutscene.js, tady se jen zapíná, kreslí místo hry (frame) a píše se nápis.
  let zapEnd = 0, zapT = 0;
  function showZapped(by) {
    const box = $('zapped'), mine = (S.roster.find((p) => p.id === S.you) || {}).look || look;     // v kole může mít jinou barvu než v šatníku
    box.querySelector('p').textContent = by ? 'Zhasl tě ' + by.name + '.' : 'Přeskočila do ní jiskra z lampy.';
    closeDialogs();
    releaseMouse();
    $('reveal').hidden = true;
    clearTimeout(zapT);
    box.className = '';
    box.hidden = false;
    document.body.classList.add('cut');                     // schová HUD i okno porady
    cut.start(by, mine, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    zapEnd = performance.now() + 12000;                     // pojistka pro hodně pomalý počítač
    if (S.game && S.game.state !== 'play') cut.hurry();
  }
  function stepZapped(dt) {
    const box = $('zapped');
    if (!cut.update(dt, camera.aspect) || performance.now() > zapEnd) { hideZapped(); return; }
    const f = cut.flash;
    box.style.background = f > 0 ? 'rgba(225, 246, 255, ' + f.toFixed(2) + ')' : 'rgba(0, 6, 12, ' + cut.black.toFixed(2) + ')';
    box.classList.toggle('told', cut.told);
  }
  function hideZapped() {
    if (!cut.on) return;
    cut.stop();
    const box = $('zapped');
    document.body.classList.remove('cut');
    box.style.background = 'rgb(0, 6, 12)';                 // ze tmy zpátky do hry
    box.classList.add('out');
    clearTimeout(zapT);
    zapT = setTimeout(() => { box.hidden = true; box.className = ''; }, 350);
  }
  function resetLift() { world.liftPads.forEach((p, i) => { p.visible = true; p.position.y = i * 6 - 0.06; }); }

  function clearEnts() {
    for (const q of ents.values()) q.model.dispose();
    for (const b of bodies.values()) b.dispose();
    for (const f of fxMeshes.values()) dropFx(f);
    ents.clear(); bodies.clear(); fxMeshes.clear();
    if (own) own.dispose();
    own = null; ownKey = '';
    trail.count = 0;
  }
  function updateOwn() {
    const mine = S.roster.find((p) => p.id === S.you), key = mine ? JSON.stringify(mine.look) : '';
    if (!mine || key === ownKey) return;
    if (own) own.dispose();
    own = H9.makeRobot(T, mine.look);
    ownKey = key;
    scene.add(own.group);
  }
  function syncBodies(rows) {
    const seen = new Set();
    for (const b of rows) {
      if (!Array.isArray(b) || !b.slice(2, 6).every(num)) continue;
      seen.add(b[0]);
      const who = S.roster.find((p) => p.id === b[1]);
      if (bodies.has(b[0]) || !who) continue;
      const model = H9.makeRobot(T, who.look);
      model.group.position.set(b[3], d.heightAt(b[2], b[3], b[4]), b[4]);
      model.group.rotation.y = b[5];
      model.shutDown();
      model.at = { level: b[2], x: b[3], z: b[4] };
      scene.add(model.group);
      bodies.set(b[0], model);
    }
    for (const [id, model] of bodies) if (!seen.has(id)) { model.dispose(); bodies.delete(id); }
  }
  function dropFx(m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
  function syncFx(rows) {
    const seen = new Set();
    for (const f of rows) {
      if (!Array.isArray(f) || !f.slice(1, 5).every(num)) continue;
      const key = f.join();
      seen.add(key);
      if (fxMeshes.has(key)) continue;
      const [kind, level, x, z, r] = f, ink = kind === 'ink', y = d.heightAt(level, x, z);
      const m = ink
        ? new T.Mesh(new T.SphereGeometry(r, 24, 14), new T.MeshBasicMaterial({ color: 0x0a0718, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }))
        : new T.Mesh(new T.CylinderGeometry(r, r, 2.6, 32, 1, true), new T.MeshBasicMaterial({ color: 0xfff06a, transparent: true, opacity: 0.1, side: T.DoubleSide, depthWrite: false }));
      m.position.set(x, y + (ink ? 1.2 : 1.3), z);
      if (ink) m.scale.y = 0.5;
      m.renderOrder = 6;
      m.userData = { ink, level, x, z, r };
      scene.add(m);
      fxMeshes.set(key, m);
    }
    for (const [key, m] of fxMeshes) if (!seen.has(key)) { dropFx(m); fxMeshes.delete(key); }
  }
  // Nástroje na zemi se točí a pohupují, ať jsou vidět zdálky
  const itemDummy = { o: null };
  function drawItems(rows, now) {
    const o = itemDummy.o || (itemDummy.o = new T.Object3D()), n = {};
    for (const k in itemMesh) n[k] = 0;
    for (const it of rows) {
      if (!Array.isArray(it) || !Object.hasOwn(itemMesh, it[1]) || !it.slice(2, 5).every(num) || n[it[1]] >= 12) continue;
      o.position.set(it[3], d.heightAt(it[2], it[3], it[4]) + 0.75 + Math.sin(now * 0.003 + it[3]) * 0.12, it[4]);
      o.rotation.set(0, now * 0.002, 0);
      o.updateMatrix();
      itemMesh[it[1]].setMatrixAt(n[it[1]]++, o.matrix);
    }
    // Prázdný InstancedMesh se schová: i bez kusů by three.js každý snímek nastavoval jeho program
    for (const k in itemMesh) { const m = itemMesh[k]; m.count = n[k]; m.visible = n[k] > 0; if (n[k]) m.instanceMatrix.needsUpdate = true; }
  }
  function showTrail(pts) {
    const o = new T.Object3D();
    let n = 0;
    const c = new T.Color();
    for (const p of pts) {
      if (!Array.isArray(p) || !p.slice(0, 3).every(num)) continue;
      o.position.set(p[1], d.heightAt(p[0], p[1], p[2]) + 0.05, p[2]);
      o.updateMatrix();
      const who = typeof p[3] === 'string' && S.roster.find((q) => q.id === p[3]);
      c.setHex(who ? cfg.LOOK.color[who.look.color][1] : 0x6dffb0).multiplyScalar(1.6);   // barva stopy = barva robota
      trail.setColorAt(n, c);
      trail.setMatrixAt(n++, o.matrix);
    }
    trail.count = n;
    trail.instanceMatrix.needsUpdate = true;
    if (trail.instanceColor) trail.instanceColor.needsUpdate = true;
    trailUntil = performance.now() + 1600;
  }

  // =================== přechody mezi obrazovkami ===================
  function enterPhase() {
    closeDialogs();
    hideZapped();
    clearEnts();
    releaseMouse();
    F = null;
    me.tp = -1;
    yaw = 0; pitch = 0; energy = 1; tired = false;
    clearToasts();
    $('menu').hidden = true;
    $('play').hidden = false;
    $('end').hidden = $('meeting').hidden = $('reveal').hidden = true;
    $('lobby').hidden = !inLobby();
    $('hud').hidden = !inGame();
    $('vignette').className = '';
    resetLift();
    world.setZone(inLobby() ? 'lobby' : 'station');
    H9.music.set(inLobby() ? 'lobby' : 'game');
    scan = null;
    pod = null;
    podReady = 0;
    lastVent = null;
    world.setVents(new Set());
    $('scanbar').toggleAttribute('hidden', true);
    rpParts = rpData = null;                     // přehrání patří jen ke kolu, které právě skončilo
    $('rp-open').hidden = true;
    if (!inGame()) { sea.clear(); return; }
    haul = { scans: 0, photos: 0 };
    roundT = 0;
    rareSeen = null;
    sea.reset();
    if (document.activeElement) document.activeElement.blur();
    $('role').replaceChildren(H9.icon(role().icon), document.createTextNode(role().name));
    $('role').style.color = hex(role().color);
    buildActions();
    taskSig = '';
    goal = null; goalSeen = [];
    places = []; walked = 0; sawMap = false;
    $('meet-tip').hidden = true;
    if (special && special.kind === 'guide') startCoach(); else showRole();
    if (special && special.kind === 'daily') toast(special.name + ': ' + special.desc, 'star', 'gold');
  }
  // Velká karta s rolí: na začátku kola a znovu po klepnutí na roli. Jen text, v kole nic nemění.
  let roleT = 0;
  function showRole() {
    const box = $('reveal');
    box.querySelector('span').replaceChildren(H9.icon(role().icon));
    box.querySelector('span').style.color = hex(role().color);
    box.querySelector('h2').textContent = role().name;
    box.querySelector('h2').style.color = hex(role().color);
    box.querySelector('p').textContent = role().desc;
    const hunters = list(S.game.hunters, 4).filter((id) => typeof id === 'string' && id !== S.you);
    box.querySelector('small').textContent = list(you().mates, 3).length ? 'S tebou: ' + you().mates.map(nameOf).join(', ')
      : hunters.length && !isSab() ? 'Lovec: ' + hunters.map(nameOf).join(', ') : gmode() === 2 ? (touch() ? 'Zhasínáš tlačítkem s nástrojem, až nějaký najdeš' : 'Zhasínáš klávesou F, až budeš mít nástroj')
        : role().ability ? (touch() ? 'Schopnost použiješ tlačítkem ' + role().ability : 'Schopnost použiješ klávesou G') : '';
    if (modName()) box.querySelector('small').textContent += (box.querySelector('small').textContent ? ' · ' : '') + 'Vlastní mód: ' + modName();
    if (mapName()) box.querySelector('small').textContent += (box.querySelector('small').textContent ? ' · ' : '') + 'Mapa: ' + mapName();
    box.hidden = false;
    clearTimeout(roleT);
    roleT = setTimeout(() => { box.hidden = true; }, 5000);
  }
  // Menu v kole: hra běží dál, proto se v něm nic nezastavuje
  function openPause() {
    if (!inGame() || S.game.state === 'end' || !$('pause').hidden) return;
    closeDialogs();
    releaseMouse();
    $('reveal').hidden = true;
    askLeave(false);
    paintSound();
    paintMutes();
    $('pause').hidden = false;
    $('p-back').focus();
  }
  function paintSound() { $('p-sound').replaceChildren(H9.icon(snd.muted ? 'mute' : 'sound'), document.createTextNode(snd.muted ? 'Zapnout zvuk' : 'Vypnout zvuk')); }
  // Ztlumení chatu: jen skuteční hráči (boti mají id bot0…), ne já
  const otherPeople = () => S.roster.filter((p) => p.id !== S.you && !/^bot\d+$/.test(p.id));
  function muteButton(p) {
    const off = muted.has(p.id), b = H9.iconText('button', off ? 'mute' : 'sound', p.look.name, 'btn mute' + (off ? ' off' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', off);
    b.setAttribute('aria-label', (off ? 'Zapnout chat hráče ' : 'Ztlumit chat hráče ') + p.look.name);
    b.onclick = () => {
      if (off) muted.delete(p.id); else muted.add(p.id);
      snd.click();
      if (inLobby()) drawLobby(); else { paintMutes(); if (S.game.state === 'meeting') drawMeeting(); }
    };
    return b;
  }
  function paintMutes() {
    const others = otherPeople();
    $('p-mute').hidden = !others.length;
    $('p-mute').lastElementChild.replaceChildren(...others.map(muteButton));
  }
  function askLeave(ask) {
    $('p-main').hidden = ask;
    if (ask) $('p-mute').hidden = true;
    $('p-sure').hidden = !ask;
    const others = !!(session && session.room && session.room.members.size > 1);
    $('p-text').textContent = !ask ? 'Hra mezitím běží dál.'
      : others ? 'Jsi hostitel. Když odejdeš, hra skončí všem hráčům.'
        : session && session.online && !session.room ? 'Tvého robota převezme autopilot a do tohohle kola se už nevrátíš.' : 'Kolo skončí a výsledek se neuloží.';
    if (ask) $('p-stay').focus();
  }
  function showEnd() {
    const r = S.game.result || {}, mine = role().team;
    closeDialogs();
    releaseMouse();
    const won = r.winner === 'solo' ? r.soloId === S.you : r.winner === mine;
    H9.guide.stop();
    endDive(won);
    const awards = new Map(list(r.awards, 10).filter(Array.isArray).map((a) => [a[0], a]));
    $('end-title').replaceChildren(H9.icon(won ? 'trophy' : r.winner === 'draw' ? 'hand' : 'water', won ? 'big gold' : 'big'),
      document.createTextNode(won ? 'Vyhráváš!' : r.winner === 'draw' ? 'Remíza' : 'Tentokrát to nevyšlo'));
    $('end-text').textContent = cfg.cleanText(r.why, 120);
    $('end-roles').replaceChildren(...S.roster.map((p) => {
      const key = (r.roles || {})[p.id], info = roleInfo(key) || cfg.ROLES.crew;
      // Vítězové mají pohár a zlatý proužek, ať je hned vidět, kdo vyhrál
      const winner = r.winner === 'solo' ? p.id === r.soloId : !!r.winner && info.team === r.winner;
      const li = el('li', winner ? 'won' : ''), name = el('span', '', p.look.name + (p.id === S.you ? ' (ty)' : '')), b = H9.iconText('b', info.icon, info.name);
      if (winner) name.prepend(H9.icon('trophy', 'gold'));
      b.style.color = hex(info.color);
      li.append(name, b);
      const a = awards.get(p.id), text = a ? cfg.awardText(a[1], a[2]) : '';
      if (text) li.append(H9.iconText('small', cfg.AWARDS[a[1]][1], text, 'award'));
      return li;
    }));
    const retry = !!special && special.kind === 'daily' && !won;
    $('again').dataset.again = retry ? '1' : '';
    $('again').disabled = !session || !session.room;
    $('again').textContent = retry ? 'Zkusit výzvu znovu' : session && session.room ? 'Zpět do přípravny' : 'Čeká se na hostitele…';
    $('rp-open').hidden = !rpData;
    $('end-saved').textContent = '';
    const shown = session, round = { role: you().role, won, online: !!(session && session.online && people >= 2), ...haul };
    // Upravená hra (mód z „+ Kód“) se do statistik ani odměn nepočítá
    if (modName()) $('end-saved').textContent = 'Hrálo se s vlastním módem „' + modName() + '“, výsledek se neukládá.';
    else if (mapName()) $('end-saved').textContent = 'Hrálo se na vlastní mapě „' + mapName() + '“, výsledek se neukládá.';
    else if (special && special.kind === 'guide') $('end-saved').textContent = 'Výukové kolo se do statistik nepočítá.';
    else H9.account.finished(round).then((text) => { if (session === shown && !$('end').hidden) $('end-saved').textContent = text; });
    $('end').hidden = false;
    if (won) snd.win(); else if (r.winner === 'draw') snd.draw(); else snd.lose();
  }

  // =================== přehrání kola ===================
  // Záznam pošle hostitel až po konci kola (zprávy 'rp', room.js), kontroluje ho cfg.cleanReplay.
  // Okno ukáže mapu stanice jako v kole, roboty jako tečky se jmény, posuvník času a události.
  // Hraje 4× rychleji, u porady se na chvíli zastaví a ukáže, co kdo řekl. Za sledování nejsou odměny.
  const RP_SPEED = 4, RP_HOLD = 3, RP_MEET = 6;           // rychlost, zastavení u porady (s), jak dlouho je porada vidět (s kola)
  const RP_K = 19, RP_FW = d.W * RP_K, RP_FH = d.D * RP_K;  // velikost patra na plátně (stejná jako mapa v kole)
  let rpParts = null, rpData = null;                     // přicházející části a hotový záznam
  const rp = { open: false, t: 0, playing: false, hold: 0, mood: 'lobby', base: null, tall: null, at: null, meets: [], rows: [], meet: -2, now: -2, text: '', painted: -1 };
  function onReplay(m) {
    if (!inGame() || ![m.r, m.i, m.n].every(Number.isInteger) || m.n < 1 || m.n > 40 || m.i < 0 || m.i >= m.n) return;
    if (!rpParts || rpParts.r !== m.r || rpParts.list.length !== m.n) rpParts = { r: m.r, list: new Array(m.n).fill(null), got: 0 };
    if (rpParts.list[m.i]) return;
    rpParts.list[m.i] = m;
    if (++rpParts.got < m.n) return;
    const data = cfg.cleanReplay(rpParts.list);
    rpParts = null;
    if (!data || data.map !== d.mapKey) return;          // jinou mapu by nešlo nakreslit
    rpData = data;
    $('rp-open').hidden = false;
  }
  const rpName = (i) => (rpData.ps[i] ? rpData.ps[i].name : '?');
  const rpRole = (i) => (rpData.ps[i] && roleInfo(rpData.ps[i].role)) || cfg.ROLES.crew;
  const rpColor = (i) => cfg.LOOK.color[rpData.ps[i].color][1];
  const rpRoom = (L, x2, z2) => { const a = d.byId[d.areaAt(L, x2 / 2, z2 / 2)]; return a && a.name ? a.name : 'chodba'; };
  const rpClock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const rpVote = (out) => (out >= 0 ? 'Vyhlasován: ' + rpName(out) + ' (' + rpRole(out).name + ')' : out === -2 ? 'Hlasování: remíza, nikdo neodchází' : 'Hlasování: nikdo nebyl vyhlasován');
  // Ikona, barva a text události do seznamu (věty z porad do seznamu nepatří)
  function rpText(e) {
    const [, k, a, b] = e;
    if (k === 'z') return ['bolt', '#ff5a4a', (a >= 0 ? rpName(a) + ' zhasl robota ' + rpName(b) : rpName(b) + ' zhasl') + ' · ' + rpRoom(e[4], e[5], e[6])];
    if (k === 'm') return [b >= 0 ? 'megaphone' : 'bell', '#ffc94d', 'Porada: ' + rpName(a) + (b >= 0 ? ' našel zhaslého robota ' + rpName(b) : ' zazvonil na zvon')];
    if (k === 'v') return ['hand', '#ffc94d', rpVote(a)];
    if (k === 's') return ['warn', '#ff9e5c', 'Sabotáž: ' + { lights: 'výpadek proudu', flood: d.mapKey ? 'voda stoupá' : 'zaplavení tunelu', noise: 'rušení signálu' }[a]];
    if (k === 'f') return ['check', '#8dffb0', 'Sabotáž je opravená'];
    if (k === 'l') return ['door', '#9cc3d1', rpName(a) + ' odešel, robota převzal autopilot'];
    if (k === 'e') return ['trophy', '#e9fbff', 'Konec kola' + (a ? ': ' + a : '')];
    return null;
  }
  // Porady: kdo svolal, co kdo řekl a jak hlasování dopadlo (věty a výsledek mají stejný čas jako porada)
  function rpMeetings() {
    const out = [];
    for (const e of rpData.ev) {
      const m = out[out.length - 1];
      if (e[1] === 'm') out.push({ t: e[0], by: e[2], victim: e[3], lines: [], out: null });
      else if (m && e[0] === m.t && e[1] === 'c') m.lines.push(e);
      else if (m && e[0] === m.t && e[1] === 'v') m.out = e[2];
    }
    return out;
  }
  function openReplay() {
    if (!rpData || rp.open || !inGame()) return;
    rp.open = true;
    rp.mood = H9.music.mood;
    H9.music.set('off');                                 // ozývají se jen události z přehrání
    rp.meets = rpMeetings();
    Object.assign(rp, { t: 0, hold: 0, playing: true, meet: -2, now: -2, text: '' });
    rp.rows = [];
    const len = Math.max(rpData.len, 0.1);
    $('rp-list').replaceChildren(...rpData.ev.map((e) => {
      const info = rpText(e);
      if (!info) return null;
      const li = el('li'), b = el('button'), mark = el('i');
      b.type = 'button';
      b.append(el('time', '', rpClock(e[0])), H9.icon(info[0]), el('span', '', info[2]));
      b.style.setProperty('--c', info[1]);
      // Porada: zastaví na ní a ukáže věty. Jinak skočí kousek před událost a hraje.
      b.addEventListener('click', () => { if (e[1] === 'm') rpSeek(e[0], false); else rpSeek(e[0] - 1.5, true); b.blur(); });
      li.append(b);
      mark.style.left = (100 * e[0] / len) + '%';
      mark.style.background = info[1];
      rp.rows.push({ e, li, mark });
      return li;
    }).filter(Boolean));
    $('rp-marks').replaceChildren(...rp.rows.map((r) => r.mark));
    $('rp-time').max = String(len);
    $('rp-time').value = '0';
    $('rp-meet').hidden = true;
    $('replay').hidden = false;                          // nejdřív okno ukázat: písmo mapy se řídí její skutečnou velikostí
    rpLayout();
    rpPlayButton();
    rpPaint();
    $('rp-play').focus();
  }
  function closeReplay() {
    if (!rp.open) return;
    rp.open = false;
    rp.playing = false;
    $('replay').hidden = true;
    H9.music.set(rp.mood);
  }
  // Plátno podle obrazovky: na šířku patra vedle sebe (jako mapa v kole), na výšku pod sebou.
  // Podklad stanice se nakreslí jednou, každý snímek se jen překreslí roboti.
  function rpLayout() {
    rp.tall = innerHeight > innerWidth;
    const c = $('rpcanvas'), w = rp.tall ? RP_FW + 50 : 1240, h = rp.tall ? 56 + RP_FH * 2 + 74 : 56 + RP_FH + 14;
    rp.at = rp.tall ? (L) => [25, L === 1 ? 56 : 116 + RP_FH] : (L) => [L === 1 ? 25 : 645, 56];
    c.width = w; c.height = h;
    rp.base = document.createElement('canvas');
    rp.base.width = w; rp.base.height = h;
    paintStation(rp.base.getContext('2d'), w, h, 0, rp.at, mapText(c, w));
    rp.painted = -1;
  }
  function rpPlayButton() {
    const b = $('rp-play');
    b.replaceChildren(H9.icon(rp.playing ? 'pause' : 'play'), el('span', '', rp.playing ? 'Pauza' : 'Přehrát'));
    b.setAttribute('aria-label', rp.playing ? 'Pauza' : 'Přehrát');
  }
  function rpToggle() {
    if (!rp.open) return;
    if (!rp.playing && rp.t >= rpData.len - 0.05) rp.t = 0;   // na konci začne znovu
    rp.playing = !rp.playing;
    rpPlayButton();
  }
  function rpSeek(t, play) {
    rp.t = Math.max(0, Math.min(rpData.len, t));
    rp.hold = 0;
    if (play !== undefined && play !== rp.playing) { rp.playing = play; rpPlayButton(); }
  }
  // Poloha robota j v čase t: mezi snímky plynule, ale přes poradu, průlez nebo jiné patro skokem
  function rpPos(j, t) {
    const fr = rpData.fr, f = Math.max(0, Math.min(fr.length - 1, t / rpData.dt)), i0 = Math.floor(f), i1 = Math.min(fr.length - 1, i0 + 1);
    const A = fr[i0], B = fr[i1], o = j * 4, a = f - i0, t0 = i0 * rpData.dt, t1 = i1 * rpData.dt;
    const meet = rp.meets.find((m) => m.t > t0 && m.t <= t1);
    if (meet || A[o] !== B[o] || A[o + 3] === 2 || B[o + 3] === 2) {
      const S2 = (meet ? t >= meet.t : a >= 0.5) ? B : A;
      return { L: S2[o], x: S2[o + 1] / 2, z: S2[o + 2] / 2, s: S2[o + 3] };
    }
    return { L: A[o], x: (A[o + 1] + (B[o + 1] - A[o + 1]) * a) / 2, z: (A[o + 2] + (B[o + 2] - A[o + 2]) * a) / 2, s: a < 0.5 ? A[o + 3] : B[o + 3] };
  }
  function stepReplay(dt) {
    if (!rp.open) return;
    if (rp.tall !== innerHeight > innerWidth) rpLayout();
    if (rp.playing) {
      if (rp.hold > 0) rp.hold -= dt;
      else {
        let to = Math.min(rpData.len, rp.t + dt * RP_SPEED);
        for (const e of rpData.ev) {
          if (e[0] <= rp.t || e[0] > to) continue;
          // Zvuky jen z přehrání: zhasnutí, sabotáž, oprava, odchod, porada (u ní se přehrávání zastaví)
          if (e[1] === 'z') snd.zap(); else if (e[1] === 's') snd.alarm(); else if (e[1] === 'f') snd.good(); else if (e[1] === 'l') snd.clang(0.5);
          if (e[1] === 'm') { snd.bell(); to = e[0]; rp.hold = RP_HOLD; break; }
        }
        rp.t = to;
        if (rp.t >= rpData.len) { rp.playing = false; rpPlayButton(); }
      }
    }
    if (rp.t !== rp.painted || rp.hold > 0) rpPaint();          // v pauze se nepřekresluje
  }
  // Okénko porady nad mapou: kdo ji svolal, věty (lež dostane červené „Nesedí“) a výsledek hlasování
  function rpMeetBox(i) {
    if (i === rp.meet) return;
    rp.meet = i;
    const box = $('rp-meet');
    box.hidden = i < 0;
    if (i < 0) return;
    const m = rp.meets[i], rows = [el('h3', '', 'Porada · ' + rpName(m.by) + (m.victim >= 0 ? ' našel zhaslého robota ' + rpName(m.victim) : ' zazvonil na zvon'))];
    for (const [, , who, text, wrong] of m.lines) {
      const p = el('p'), b = el('b', '', rpName(who) + ': ');
      b.style.color = textHex(rpColor(who));
      p.append(b, document.createTextNode(text));
      if (wrong) p.append(el('span', 'rp-bad', 'Nesedí: byl v ' + wrong));
      rows.push(p);
    }
    if (!m.lines.length) rows.push(el('p', 'rp-dim', 'Nikdo nic neřekl.'));
    rows.push(el('p', 'rp-out', m.out === null ? 'Porada skončila koncem kola.' : rpVote(m.out)));
    box.replaceChildren(...rows);
    box.scrollTop = 0;
  }
  function rpPaint() {
    const t = rp.t, c = $('rpcanvas'), g = c.getContext('2d');
    rp.painted = t;
    g.drawImage(rp.base, 0, 0);
    const P = (L, x, z) => { const [ox, oy] = rp.at(L); return [ox + (x / 2 + d.W / 2) * RP_K, oy + (z / 2 + d.D / 2) * RP_K]; };
    // Roboti: zhaslí a v průlezu průhlední, sabotéři s červeným kroužkem, jméno nad tečkou
    const size = rp.tall ? 22 : 14, dot = rp.tall ? 9 : 7;   // na výšku se plátno víc zmenšuje
    g.font = '700 ' + size + 'px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const bots = rpData.ps.map((p, j) => [j, rpPos(j, t)]).filter(([, q]) => q.L === 0 || q.L === 1).sort((a, b) => (b[1].s === 1) - (a[1].s === 1));
    // Jména se nesmí překrývat: když nad tečkou není místo, zkusí se pod ní, jinak se jméno vynechá (živí mají přednost)
    const taken = [], free = (x, y, w) => !taken.some((r) => Math.abs(r[0] - x) < (r[2] + w) / 2 + 2 && Math.abs(r[1] - y) < size);
    const spot = new Map();
    for (const [j, q] of [...bots].reverse()) {
      const [x, y] = P(q.L, q.x, q.z), w = g.measureText(rpName(j)).width;
      const ly = [y - size - 2, y + size + 2].find((v) => free(x, v, w));
      if (ly !== undefined) { taken.push([x, ly, w]); spot.set(j, ly); }
    }
    for (const [j, q] of bots) {
      const [x, y] = P(q.L, q.x, q.z), col = rpColor(j);
      g.save();
      g.globalAlpha = q.s === 1 ? 0.38 : q.s === 2 ? 0.6 : 1;
      if (rpRole(j).team === 'sab') { g.strokeStyle = '#ff5a4a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, dot + 4, 0, 7); g.stroke(); }
      if (q.s === 2) g.setLineDash([3, 3]);
      g.fillStyle = hex(col); g.strokeStyle = q.s === 2 ? '#e9fbff' : '#03202f'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, dot, 0, 7); g.fill(); g.stroke();
      g.setLineDash([]);
      if (q.s === 1) { g.strokeStyle = '#03202f'; g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4); g.stroke(); }
      if (spot.has(j)) {
        g.lineWidth = 3.5; g.strokeStyle = 'rgba(2,22,34,.9)'; g.strokeText(rpName(j), x, spot.get(j));
        g.fillStyle = textHex(col); g.fillText(rpName(j), x, spot.get(j));
      }
      g.restore();
    }
    // Místa zhasnutí (červený křížek nad roboty): do další porady, v módech bez porad 30 s; čerstvé zhasnutí ještě zablikne
    let since = 0;
    for (const m of rp.meets) if (m.t <= t) since = m.t;
    for (const e of rpData.ev) {
      if (e[1] !== 'z' || e[0] > t || e[0] < since || (e[0] === since && since > 0) || (e[4] !== 0 && e[4] !== 1)) continue;
      if (rpData.mode !== 0 && t - e[0] > 30) continue;
      const [x, y] = P(e[4], e[5] / 2, e[6] / 2), age = t - e[0], r = dot + 1;
      if (age < 2) { g.strokeStyle = 'rgba(255,90,74,' + (1 - age / 2) + ')'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 10 + age * 14, 0, 7); g.stroke(); }
      g.lineWidth = 7; g.strokeStyle = 'rgba(2,22,34,.85)';
      g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke();
      g.lineWidth = 4; g.strokeStyle = '#ff5a4a'; g.stroke();
    }
    // Posuvník, čas, porada, popisek a zvýrazněná událost
    if (document.activeElement !== $('rp-time')) $('rp-time').value = String(t);
    const clock = rpClock(t) + ' / ' + rpClock(rpData.len);
    if ($('rp-clock').textContent !== clock) $('rp-clock').textContent = clock;
    let meet = -1;
    rp.meets.forEach((m, i) => { if (t >= m.t && (t - m.t < RP_MEET || (i === rp.meet && rp.hold > 0))) meet = i; });
    rpMeetBox(meet);
    let now = -1;
    rp.rows.forEach((r, i) => { if (r.e[0] <= t) now = i; });
    if (now !== rp.now) {
      if (rp.rows[rp.now]) rp.rows[rp.now].li.classList.remove('now');
      if (rp.rows[now]) rp.rows[now].li.classList.add('now');
      rp.now = now;
    }
    // Popisek: běžící sabotáž a poslední událost (pár sekund kola)
    let sab = '';
    for (const e of rpData.ev) {
      if (e[0] > t) break;
      if (e[1] === 's') sab = rpText(e)[2]; else if (e[1] === 'f' || e[1] === 'm' || e[1] === 'e') sab = '';
    }
    const last = rp.rows[now] && t - rp.rows[now].e[0] < 8 ? rpText(rp.rows[now].e)[2] : '';
    const text = [sab, last !== sab ? last : ''].filter(Boolean).join(' · ');
    if (text !== rp.text) { rp.text = text; $('rp-now').textContent = text; $('rp-now').classList.toggle('bad', !!sab); }
  }

  // =================== přípravna ===================
  const amHost = () => !!(session && session.room);
  function drawLog(box, rows) {
    const stay = box.scrollHeight - box.scrollTop - box.clientHeight > 60;
    box.replaceChildren(...list(rows, 24).filter((l) => Array.isArray(l) && !muted.has(l[0])).map((l) => {
      const p = el('p', l[3] ? 'ghost' : l[0] ? '' : 'sys');
      if (l[0]) {
        const who = S.roster.find((q) => q.id === l[0]), b = el('b', '', cfg.cleanText(l[1], 12) + (l[3] ? ' (signál)' : ''));
        if (who) b.style.color = textHex(cfg.LOOK.color[who.look.color][1]);
        p.append(b);
      }
      p.append(cfg.cleanChat(l[2], 120));                    // hostitel mohl filtr vypnout, proto i tady
      return p;
    }));
    if (!stay) box.scrollTop = box.scrollHeight;
  }
  function drawLobby() {
    const code = H9.net.cleanCode(S.code);
    $('roomcode').hidden = !code;
    $('b-invite').hidden = !code || !H9.account.canInvite();
    $('roomcode').querySelector('b').textContent = code;
    $('players').replaceChildren(...S.roster.map((p) => {
      const li = el('li'), dot = el('i');
      dot.style.background = hex(cfg.LOOK.color[p.look.color][1]);
      const label = p.id === S.host ? H9.iconText('small', 'home', 'hostitel') : p.ready ? H9.iconText('small', 'check', 'připravený', 'ok') : el('small', '', 'chystá se');
      li.append(dot, el('span', '', p.look.name + (p.id === S.you ? ' (ty)' : '')), label);
      if (p.id !== S.you) {
        const b = muteButton(p);
        b.classList.replace('btn', 'x');
        b.replaceChildren(b.firstChild);
        li.append(b);
      }
      if (amHost() && p.id !== S.you) {
        const b = el('button', 'x');
        b.append(H9.icon('close'));
        b.type = 'button';
        b.setAttribute('aria-label', 'Odebrat hráče ' + p.look.name);
        b.onclick = () => session.kick(p.id);
        li.append(b);
      }
      return li;
    }));
    const total = num(S.total) ? S.total : S.roster.length;
    $('lobbyinfo').textContent = 'Lidé ' + S.roster.length + ' z ' + S.settings.maxPlayers + ' · s boty celkem ' + total;
    const extra = [modName() && 'vlastní mód „' + modName() + '“', mapName() && 'mapa „' + mapName() + '“'].filter(Boolean);
    $('lobbymod').hidden = !extra.length;
    $('lobbymod').textContent = extra.length ? 'Hraje se ' + extra.join(' a ') + ' od hostitele. Výsledky se neukládají.' : '';
    $('b-lobbymap').hidden = !amHost();
    const mine = S.roster.find((p) => p.id === S.you);
    $('b-go').textContent = amHost() ? (F && F.count ? 'Zrušit ponor' : 'Ponořit se!') : mine && mine.ready ? 'Ještě nejsem připravený' : 'Jsem připravený';
    drawLog($('lobbychat').querySelector('.log'), S.log);
    if (!$('wardrobe').hidden) paintWardrobe();
    if (!$('settings').hidden) paintSettings();
  }
  function go() {
    if (!inLobby()) return;
    snd.click();
    if (amHost()) {
      const problem = session.room.launch();
      if (problem) toast(problem, 'warn', 'bad');
    } else {
      const mine = S.roster.find((p) => p.id === S.you);
      session.send({ t: 'ready', on: !(mine && mine.ready) });
    }
  }
  function emote(n) {
    if (!inLobby() || !session) return;
    myEmote = n; myEmoteT = 2;
    session.send({ t: 'emote', n });
  }
  async function copyInvite() {
    const code = H9.net.cleanCode(S && S.code);
    const text = location.protocol === 'file:' ? code : location.origin + location.pathname + '#room=' + code;
    try {
      await navigator.clipboard.writeText(text);
      toast(location.protocol === 'file:' ? 'Kód je zkopírovaný.' : 'Odkaz na místnost je zkopírovaný.', 'link', 'good');
    } catch (e) { toast('Kopírování nejde, opiš kód: ' + code, 'warn', 'bad'); }
  }

  // ---------- šatník ----------
  const LOOK_NAMES = { color: 'Barva těla', glow: 'Světlo lucerny', trim: 'Kov', pattern: 'Vzor', hat: 'Ozdoba', mark: 'Nálepka' };
  let lookTimer = 0;
  function saveLook(change) {
    look = cfg.cleanLook({ ...look, ...change });
    store.set('look', look);
    H9.account.lookChanged();
    clearTimeout(lookTimer);
    lookTimer = setTimeout(() => { if (session && inLobby()) session.send({ t: 'look', look: wearable(look) }); }, 150);
  }
  function saveName(text) {
    const name = cfg.cleanText(text, 12);
    if (name) saveLook({ name });
  }
  function buildWardrobe() {
    for (const [key, label] of Object.entries(LOOK_NAMES)) {
      const box = el('div', 'looks');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', label);
      cfg.LOOK[key].forEach((opt, i) => {
        const isColor = Array.isArray(opt) && typeof opt[1] === 'number', isMark = Array.isArray(opt) && !isColor;
        const b = el('button', isColor ? 'swatch' : isMark ? 'chip mark' : 'chip', isColor || isMark ? '' : opt);
        if (isMark) { b.append(H9.icon(opt[1])); b.title = opt[0]; b.setAttribute('aria-label', opt[0]); }
        b.type = 'button';
        b.dataset.key = key;
        b.dataset.i = i;
        if (isColor) {
          b.style.background = opt[1] < 0 ? 'conic-gradient(#4fe3ff,#ffa23d,#ff86c8,#8dff7a,#4fe3ff)' : hex(opt[1]);
          b.title = opt[0];
          b.setAttribute('aria-label', opt[0]);
        }
        b.onclick = () => { snd.click(); saveLook({ [key]: i }); paintWardrobe(); };
        box.append(b);
      });
      $('looks').append(el('h3', '', label), box);
    }
  }
  function paintWardrobe() {
    if (!S) return;
    const taken = new Set(S.roster.filter((p) => p.id !== S.you).map((p) => p.look.color));
    for (const b of $('looks').querySelectorAll('button')) {
      const i = Number(b.dataset.i), on = look[b.dataset.key] === i;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
      const it = H9.catalog.itemFor(b.dataset.key, i), locked = !!it && !H9.account.owned().has(it.id);
      b.classList.toggle('locked', locked);
      b.title = locked ? (it.photos ? 'Zamčeno: Odměna za ' + it.photos + (it.photos === 1 ? ' fotku' : it.photos < 5 ? ' fotky' : ' fotek') : 'Zamčeno: Koupíš v Moje stanice → Obchod') : Array.isArray(cfg.LOOK[b.dataset.key][i]) ? cfg.LOOK[b.dataset.key][i][0] : '';
      b.disabled = locked || (b.dataset.key === 'color' && taken.has(i));
    }
  }
  function openWardrobe() {
    if (!inLobby()) return;
    closeDialogs();
    releaseMouse();
    // Když je barva obsazená, místnost dala jinou. Šatník ukáže tu skutečnou.
    const mine = S.roster.find((p) => p.id === S.you);
    if (mine) look = { ...look, color: mine.look.color };
    $('wname').value = look.name;
    $('wardrobe').hidden = false;
    paintWardrobe();
  }

  // ---------- nastavení ----------
  function changeSettings(change) {
    if (!amHost() || !inLobby()) return;
    session.room.setSettings(change);
    store.set('settings', session.room.settings);
    session.room.sendSlow();
  }
  function buildSettings() {
    const groups = {};
    for (const s of cfg.SETTINGS) {
      if (!groups[s.group]) {
        groups[s.group] = el('section');
        groups[s.group].append(el('h3', '', s.group));
        $('setlist').append(groups[s.group]);
      }
      const row = el('div', 'set'), text = el('span', '', s.label), val = el('output');
      const roleKey = Object.keys(cfg.ROLE_KEYS).find((k) => cfg.ROLE_KEYS[k] === s.key);
      if (roleKey) {
        text.replaceChildren(H9.icon(cfg.ROLES[roleKey].icon), document.createTextNode(s.label));
        text.append(el('small', '', cfg.ROLES[roleKey].desc));
      }
      val.dataset.key = s.key;
      const btn = (sign, label) => {
        const b = el('button', '', sign > 0 ? '+' : '−');
        b.type = 'button';
        b.setAttribute('aria-label', label + ': ' + s.label);
        b.onclick = () => {
          snd.click();
          const set = () => S && changeSettings({ [s.key]: S.settings[s.key] + sign * s.step });
          if (s.key === 'public' && sign > 0) H9.rooms.consent(set); else set();
        };
        return b;
      };
      row.append(text, btn(-1, 'Méně'), val, btn(1, 'Více'));
      groups[s.group].append(row);
    }
    for (const [name, change] of Object.entries(cfg.PRESETS)) {
      const b = el('button', 'btn', name);
      b.type = 'button';
      // Předvolba mění pravidla, ne to, jestli je místnost veřejná
      b.onclick = () => { snd.click(); changeSettings({ ...cfg.cleanSettings({}), public: S.settings.public, ...change }); };
      $('presets').append(b);
    }
    $('forced').onchange = () => { if (amHost()) session.room.forcedRole = $('forced').value || null; };
  }
  function paintSettings() {
    const host = amHost(), total = num(S.total) ? S.total : S.roster.length;
    for (const o of $('setlist').querySelectorAll('output')) {
      const s = cfg.SETTINGS.find((q) => q.key === o.dataset.key), v = S.settings[s.key];
      o.textContent = s.key === 'reveal' ? (v ? 'Ano' : 'Ne') : s.key === 'public' ? (v ? 'Veřejná' : 'Soukromá')
        : s.key === 'mode' ? cfg.MODES[v].name : String(v).replace('.', ',') + s.unit;
      if (s.key === 'public') {
        // Veřejná nebo soukromá má smysl jen u online hry
        o.closest('section').hidden = !session || !session.online;
        const t = o.parentNode.firstChild, why = v && amHost() ? H9.rooms.problem() : '';
        (t.querySelector('small') || t.appendChild(el('small'))).textContent = !v ? 'Připojit se dá jen s kódem místnosti.'
          : why ? why + ' Zatím se připojí jen ten, kdo zná kód.' : 'Hra je v seznamu Veřejné hry, připojit se může kdokoli.';
      }
      if (s.key === 'mode') {
        const t = o.parentNode.firstChild;
        (t.querySelector('small') || t.appendChild(el('small'))).textContent = cfg.MODES[v].desc;
      }
      o.previousSibling.disabled = !host || v <= s.min;
      o.nextSibling.disabled = !host || v >= s.max;
    }
    $('presets').hidden = !host;
    $('training').hidden = !host || S.roster.length > 1;
    // Trénink nabízí jen role zvoleného módu
    const mode = S.settings.mode || 0, sig = 'm' + mode;
    if ($('forced').dataset.mode !== sig) {
      $('forced').dataset.mode = sig;
      $('forced').replaceChildren(new Option('Náhodná', ''), ...Object.entries(cfg.ROLES).filter(([k]) => cfg.roleMode(k) === mode).map(([k, r]) => new Option(r.name, k)));
      if (host && session.room.forcedRole && cfg.roleMode(session.room.forcedRole) !== mode) session.room.forcedRole = null;
      if (host) $('forced').value = session.room.forcedRole || '';
    }
    const limit = cfg.maxSaboteurs(Math.max(total, cfg.MIN_PLAYERS));
    $('setinfo').textContent = (host ? '' : 'Nastavení mění hostitel. ') + 'Robotů ve hře: ' + total + '. ' + (mode === 2 ? 'Každý hraje sám za sebe.'
      : (mode === 1 ? 'Lovců: ' : 'Sabotérů: ') + Math.min(S.settings.saboteurs, limit) + (S.settings.saboteurs > limit ? ' (víc jich v tomhle počtu hrát nemůže)' : '') + '.');
  }
  function openSettings() {
    if (!inLobby()) return;
    closeDialogs();
    releaseMouse();
    $('settings').hidden = false;
    if (amHost()) $('forced').value = session.room.forcedRole || '';
    paintSettings();
  }

  // =================== porada ===================
  function drawMeeting() {
    const m = S.game.meeting;
    if (!m) return;
    const alive = list(m.alive, 10), voted = list(m.voted, 10), mates = list(you().mates, 3);
    const canVote = you().alive && !voted.includes(S.you) && !m.done;
    if (m.done) {
      $('meet-title').textContent = m.out ? nameOf(m.out) + ' odplouvá v záchranné kapsli' : 'Nikdo neodplouvá';
      const text = { sab: 'Patřil k sabotérům!', crew: 'Patřil k posádce…', solo: 'Hrál sám za sebe.' };
      $('meet-sub').textContent = !m.out ? 'Hlasy se neshodly na jednom robotovi.' : Object.hasOwn(text, m.outTeam) ? text[m.outTeam] : 'Jeho tým zůstává tajný.';
    } else {
      $('meet-title').textContent = m.victim ? 'Nalezena zhaslá lucerna' : 'Porada na Můstku';
      $('meet-sub').textContent = m.victim
        ? 'Ohlásil: ' + nameOf(m.by) + '. Zhasl: ' + nameOf(m.victim) + ' · ' + cfg.cleanText(m.room, 40)
        : 'Na zvon zazvonil: ' + nameOf(m.by);
    }
    const lights = (id) => {
      const got = el('span', 'got');
      for (const [voter, target] of Object.entries(m.votes || {})) if (target === id) {
        const who = S.roster.find((p) => p.id === voter), i = el('i');
        if (!who) continue;
        i.style.color = hex(cfg.LOOK.color[who.look.color][1]);
        i.title = who.look.name;
        got.append(i);
      }
      return got;
    };
    const rows = S.roster.map((p) => {
      const on = alive.includes(p.id), row = el('div', 'vote' + (on ? '' : ' off')), col = cfg.LOOK.color[p.look.color][1];
      const lamp = el('span', 'lamp' + (on && dark(col) ? ' dark' : ''));     // na tmavé lampě je značka světlá
      lamp.style.background = lamp.style.color = on ? hex(col) : '#41525e';
      lamp.append(H9.icon(cfg.LOOK.mark[p.look.mark][1]));
      const who = el('span', mates.includes(p.id) ? 'mate' : '', p.look.name + (p.id === S.you ? ' (ty)' : '') + (!on ? ' · mimo hru' : ''));
      if (on && voted.includes(p.id)) who.append(H9.icon('check', 'voted'));
      row.append(lamp, who);
      if (canVote && on && p.id !== S.you) {
        const a = el('button', 'btn', 'Podezírám'), v = el('button', 'btn', 'Hlas');
        a.type = v.type = 'button';
        a.disabled = !!m.accused;
        a.onclick = () => { snd.click(); session.send({ t: 'accuse', id: p.id }); };
        v.onclick = () => { snd.click(); session.send({ t: 'vote', id: p.id }); };
        row.append(a, v);
      }
      if (m.done) row.append(lights(p.id));
      return row;
    });
    if (m.done) {
      const row = el('div', 'vote'), t = el('span', '', 'Pro nikoho');
      t.style.gridColumn = '1 / -1';
      row.append(t, lights(null));
      rows.push(row);
    }
    $('meet-list').replaceChildren(...rows);
    $('skip').hidden = !canVote;
    drawLog($('meetchat').querySelector('.log'), m.log);
  }

  // Rychlé věty na poradě: na mobilu se špatně píše a boti na ně umí odpovědět (Sim.answer).
  // menu: '' = věty, 'room' = kde jsem byl, 'who' = koho se ptám
  let phraseT = 0;
  function drawPhrases(menu) {
    const chip = (text, fn, cls) => {
      const b = el('button', 'chip' + (cls ? ' ' + cls : ''), text);
      b.type = 'button';
      b.onclick = () => { snd.click(); fn(); };
      return b;
    };
    const say = (text) => () => {
      const now = performance.now();
      if (now < phraseT || !session) return;                 // hostitel bere nejvýš jednu zprávu za 0,8 s
      phraseT = now + 900;
      session.send({ t: 'chat', text });
      drawPhrases('');
    };
    const back = chip('Zpět', () => drawPhrases(''), 'back');
    let chips;
    if (menu === 'room') {
      const rooms = [...new Set(d.AREAS.filter((a) => (a.level === 0 || a.level === 1) && (a.type === 'room' || a.id === 'tunnel')).map((a) => a.name))];
      const last = places.filter((n) => rooms.includes(n)).reverse();       // kde jsem opravdu byl, je první a zlaté
      chips = [back, ...last.map((n) => chip(n, say('Byl jsem tady: ' + n + '.'), 'gold')), ...rooms.filter((n) => !last.includes(n)).map((n) => chip(n, say('Byl jsem tady: ' + n + '.')))];
    } else if (menu === 'who') {
      const alive = list((S.game.meeting || {}).alive, 10);
      chips = [back, ...S.roster.filter((p) => p.id !== S.you && alive.includes(p.id)).map((p) => chip(p.look.name, say('Kde jsi byl, ' + p.look.name + '?')))];
    } else {
      chips = [chip('Byl jsem tady…', () => drawPhrases('room')), chip('Kde jsi byl…', () => drawPhrases('who')),
        ...['Kdo to byl?', 'Nic jsem neviděl.', 'Věřte mi!', 'Souhlasím.', 'Raději nehlasujme.'].map((t) => chip(t, say(t)))];
    }
    $('phrases').replaceChildren(...chips);
    $('phrases').scrollLeft = $('phrases').scrollTop = 0;
  }

  // =================== co jde zrovna udělat ===================
  function useTarget() {
    if (inLobby()) {
      const s = Object.values(d.LOBBY).find((q) => near(me, q, 1.8));
      if (!s) return null;
      return {
        text: s.id === 'launch' && !amHost() ? 'Přepnout připravenost' : s.name,
        run: { wardrobe: openWardrobe, settings: openSettings, launch: go }[s.id],
      };
    }
    if (!F) return null;
    const work = (id, op) => session && session.send({ t: 'work', op, id });
    const sab = F.sb && Object.hasOwn(d.FIXES, F.sb[0]) ? F.sb[0] : null;
    if (sab && you().alive && near(me, d.FIXES[sab], 1.8)) return {
      text: d.FIXES[sab].name,
      run: () => { openFix = sab; work('fix', 'start'); mg.open('fix', d.FIXES[sab].name, () => { openFix = null; work('fix', 'done'); }); },
    };
    const fake = role().team !== 'crew';
    const s = d.STATIONS.find((q) => near(me, q, 1.7) && (fake ? you().alive : you().tasks.includes(q.id) && !you().done.includes(q.id)));
    if (s) return {
      text: s.name + (fake ? ' (jen předstíráš)' : ''),
      run: () => {
        if (!fake) work(s.id, 'start');
        mg.open(s.id, s.name, () => { if (!fake) work(s.id, 'done'); });
      },
    };
    if (pod) return { text: 'Vystoupit z modulu', run: exitPod };
    const mod = d.MODULES.find((q) => near(me, q, 1.8));
    if (mod && !riding()) {
      const wait = Math.ceil((podReady - performance.now()) / 1000);
      return wait > 0 ? { text: 'Modul doplňuje kyslík: ' + wait + ' s', off: true } : { text: 'Nastoupit do pozorovacího modulu', run: () => enterPod(mod) };
    }
    if (you().alive && d.LIFT && me.level < 2 && Math.hypot(me.x - d.LIFT.x, me.z - d.LIFT.z) < 1.3) return { text: me.level ? 'Výtahem dolů' : 'Výtahem nahoru', run: () => act1('lift') };
    if (you().alive && !gmode() && near(me, d.BELL, 1.9)) {
      const off = !!F.sb || you().bells < 1;
      return { text: F.sb ? 'Při sabotáži zvonit nejde' : off ? 'Zvonění už nemáš' : 'Zazvonit na poradu', off, run: () => act1('bell') };
    }
    return null;
  }
  const act1 = (a, extra) => session && session.send({ t: 'act', a, ...extra });
  const bodyNear = () => you().alive && [...bodies.values()].some((b) => near(me, b.at, 3) && d.sees(me, b.at, 3));
  const preyNear = (r = S.settings.killRange) => [...ents.values()].some((q) => !q.ghost && !list(you().mates, 3).includes(q.lookId)
    && q.level === me.level && Math.hypot(q.x - me.x, q.z - me.z) < r);

  // [ikona, název, klávesa, kdo to má, kdy to jde, co to udělá, které čekání z F.cd]
  const ACTIONS = {
    use: ['hand', 'Použít', 'E', () => true, () => { const u = useTarget(); return u && !u.off; }, () => { useTarget().run(); if (mg.isOpen) releaseMouse(); }],
    report: ['megaphone', 'Nahlásit', 'R', () => you().alive && !gmode(), () => bodyNear(), () => act1('report')],
    kill: ['bolt', 'Zhasnout', 'F', () => (isSab() || gmode() === 2) && you().alive,
      () => F.cd[0] <= 0 && !(F.hd > 0) && (gmode() === 2 ? !!weapon() && preyNear(weapon().range) : preyNear()), () => act1('kill'), 0],
    ability: ['sparkle', 'Schopnost', 'G', () => !!role().ability && you().alive, () => F.cd[1] <= 0, () => { act1('ability'); if (you().role === 'sonar' && !jammed()) openMap(); }, 1],
    hatch: ['hatch', 'Průlez', 'C', () => isSab() && !gmode() && you().alive, () => !pod && (inVentNow() || (F.cd[2] <= 0 && d.HATCHES.some((h) => near(me, h, 1.5)))), () => act1('hatch'), 2],
    sabotage: ['water', 'Sabotáž', 'Q', () => isSab() && !gmode() && you().alive, () => !F.sb && F.cd[3] <= 0, openSabMenu, 3],
    map: ['map', 'Mapa', 'M', () => true, () => !jammed(), openMap],
    torch: ['torch', 'Baterka', 'L', () => true, () => true, () => { torchOn = !torchOn; snd.click(); }],
    scan: ['camera', 'Skenovat', 'P', () => true, () => !scan && !!(aimed || scanTarget()), startScan],
  };
  // ---------- skenování zvířat u oken ----------
  const RULES = H9.catalog.RULES;
  function scanTarget() {
    if (!inGame() || !playing() || busy() || riding()) return null;
    const v = sea.target(camera, me, !!pod);
    if (!v) return null;
    return (v.def.rare ? haul.photos >= RULES.photos_per_round : haul.scans >= RULES.scans_per_round) ? null : v;
  }
  function startScan() {
    const v = scanTarget();
    if (!v) return;
    scan = { v, t: 0, lost: 0 };
    snd.click();
  }
  function stepScan(dt) {
    if (!scan) return;
    const now = scanTarget();
    if (now === scan.v) { scan.t += dt; scan.lost = 0; } else if ((scan.lost += dt) > 0.35) {
      scan = null; $('scanbar').toggleAttribute('hidden', true); toast('Zvíře ti uteklo z hledáčku.', 'scan', 'bad'); snd.bad(); return;
    }
    const def = scan.v.def;
    $('scanbar').toggleAttribute('hidden', false);
    $('scanbar').classList.toggle('rare', !!def.rare);
    $('scanbar').querySelector('.fg').style.strokeDashoffset = String(107 * (1 - Math.min(1, scan.t / def.hold)));
    if (scan.t < def.hold) return;
    if (def.rare) haul.photos++; else haul.scans++;
    sea.done(scan.v);
    scan = null;
    $('scanbar').toggleAttribute('hidden', true);
    snd.good();
    if (def.rare) toast('Vzácná fotka: ' + def.name + '!', 'photo', 'gold');
    else toast('Naskenováno: ' + def.name + ' (' + haul.scans + ' z ' + RULES.scans_per_round + ')', 'scan', 'good');
  }
  function act(name) {
    const a = ACTIONS[name];
    if (busy() || riding() || !F) return;
    if (inLobby()) { if (name === 'use' && a[4]()) a[5](); return; }
    // V průlezu a v modulu jde jen pár věcí
    if (inVentNow() && !['hatch', 'map', 'torch', 'sabotage'].includes(name)) return;
    if (pod && !['use', 'scan', 'map', 'torch'].includes(name)) return;
    if (a[3]() && a[4]()) a[5]();
  }
  function buildActions() {
    $('actions').replaceChildren();
    for (const [name, a] of Object.entries(ACTIONS)) {
      if (!a[3]()) continue;
      const b = el('button');
      b.type = 'button';
      b.dataset.act = name;
      b.append(H9.icon(name === 'ability' ? role().icon : a[0]), el('span'));
      b.addEventListener('click', () => { act(name); b.blur(); });
      $('actions').append(b);
    }
  }
  function openSabMenu() {
    releaseMouse();
    $('sablist').replaceChildren(...[['lights', 'Vypnout světla'], ['flood', d.mapKey ? 'Pustit vodu' : 'Zaplavit tunel'], ['noise', 'Rušit signál']].map(([type, label]) => {
      const b = el('button', 'btn big', label);
      b.type = 'button';
      b.onclick = () => { $('sabmenu').hidden = true; act1('sab', { type }); };
      return b;
    }));
    $('sabmenu').hidden = false;
    $('sablist').firstChild.focus();
  }
  function openMap() {
    releaseMouse();
    $('map').hidden = false;
    drawMap();
  }
  // Společný podklad mapy stanice (mapa v kole i přehrání kola): pozadí, patra, podlahy, stěny, výtah a názvy místností.
  // at(L) = levý horní roh patra L na plátně (nadpis patra je 30 px nad ním), P(bod) = kde je bod stanice na plátně.
  // under(L, P) kreslí značky pod názvy místností, over(L, P) nad ně. size = písmo názvů na plátně (viz mapText).
  function paintStation(g, w, h, t, at, size, under, over) {
    const k = 19;
    // Pozadí: hlubina s jemnou tečkovanou mřížkou
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#06304a'); bg.addColorStop(1, '#021622');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(127,232,255,.08)';
    for (let y = 10; y < h; y += 18) for (let x = 10; x < w; x += 18) g.fillRect(x, y, 1.6, 1.6);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round';
    const pill = (text, x, y, color) => {
      g.font = '700 ' + size + 'px "Segoe UI", sans-serif';
      const w = g.measureText(text).width + 16, h = size + 9;
      g.fillStyle = 'rgba(2,22,34,.82)'; g.strokeStyle = color; g.lineWidth = 1.5;
      g.beginPath();
      if (g.roundRect) g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); else g.rect(x - w / 2, y - h / 2, w, h);
      g.fill(); g.stroke();
      g.fillStyle = '#f2fdff'; g.fillText(text, x, y + 0.5);
    };
    for (let L = 1; L >= 0; L--) {
      const [ox, oy] = at(L), mid = ox + (d.W * k) / 2, top = oy - 30;
      const P = (p) => [ox + (p.x / 2 + d.W / 2) * k, oy + (p.z / 2 + d.D / 2) * k];
      // Nadpis patra s linkami po stranách
      g.font = '800 18px "Segoe UI", sans-serif'; g.fillStyle = '#e9fbff';
      const title = L ? 'HORNÍ PATRO' : 'DOLNÍ PATRO', tw = g.measureText(title).width / 2 + 14;
      g.fillText(title, mid, top);
      g.strokeStyle = 'rgba(127,232,255,.35)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(ox + 10, top); g.lineTo(mid - tw, top); g.moveTo(mid + tw, top); g.lineTo(ox + d.W * k - 10, top); g.stroke();
      // Podlaha po buňkách: místnosti v barvě, chodby tmavší, šachta jako voda
      for (let z = 0; z < d.D; z++) for (let x = 0; x < d.W; x++) {
        const id = d.cell(L, x, z);
        if (!id) continue;
        const a = d.byId[id], X = ox + x * k, Y = oy + z * k;
        if (id === 'hole') {
          g.fillStyle = '#0a4f6d'; g.fillRect(X, Y, k, k);
          g.strokeStyle = 'rgba(150,235,255,.25)'; g.lineWidth = 1.2;
          g.beginPath();
          for (let i = 0; i <= k; i += 2) g.lineTo(X + i, Y + k / 2 + Math.sin(i * 0.5 + t * 2 + x) * 2);
          g.stroke();
          continue;
        }
        g.fillStyle = a.type === 'room' ? hex(a.color) + ((x + z) % 2 ? '40' : '4c') : a.type === 'ramp' ? '#1e5269' : a.type === 'lift' ? '#2d6680' : '#184459';
        g.fillRect(X, Y, k, k);
        if (a.type === 'ramp') {                               // šipky stoupání
          g.strokeStyle = 'rgba(159,232,255,.35)'; g.lineWidth = 1.5;
          const up = d.ramp(id).up, dx = up === 'e' ? 1 : up === 'w' ? -1 : 0, dz = up === 's' ? 1 : up === 'n' ? -1 : 0;   // směr stoupání
          const cx = X + k / 2, cy = Y + k / 2, w = k / 2 - 5;
          g.beginPath(); g.moveTo(cx - dx * 3 - dz * w, cy - dz * 3 - dx * w); g.lineTo(cx + dx * 3, cy + dz * 3); g.lineTo(cx - dx * 3 + dz * w, cy - dz * 3 + dx * w); g.stroke();
        }
      }
      // Jemná záře uprostřed každé místnosti
      for (const a of d.AREAS) if (a.level === L && a.type === 'room') {
        const cx = ox + ((a.x0 + a.x1) / 2) * k, cy = oy + ((a.z0 + a.z1) / 2) * k, r = Math.max(a.x1 - a.x0, a.z1 - a.z0) * k * 0.6;
        const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        rg.addColorStop(0, hex(a.color) + '30'); rg.addColorStop(1, hex(a.color) + '00');
        g.fillStyle = rg;
        for (let z = a.z0; z < a.z1; z++) for (let x = a.x0; x < a.x1; x++) if (d.cell(L, x, z) === a.id) g.fillRect(ox + x * k, oy + z * k, k, k);
      }
      // Stěny podle skutečných hran: plná stěna, okno, sklo, zábradlí, dveře
      const lines = new Map();
      const seg = (style, e) => { if (!lines.has(style)) lines.set(style, []); lines.get(style).push(e); };
      for (const e of d.edges) {
        if (e.L !== L) continue;
        const info = d.byId[e.id] || {}, col = info.type === 'room' ? hex(info.color) : '#6cc3e0';
        if (e.kind === 'open') { if (info.type === 'room' || (d.byId[e.a === e.id ? e.b : e.a] || {}).type === 'room') seg('door|' + col, e); continue; }
        seg(e.kind + '|' + (e.kind === 'wall' || e.kind === 'window' ? col : ''), e);
      }
      for (const [style, list2] of lines) {
        const [kind, col] = style.split('|');
        g.save();
        g.strokeStyle = kind === 'window' ? '#bff4ff' : kind === 'glass' ? '#5fe6ff' : kind === 'rail' ? 'rgba(220,245,255,.7)' : col;
        g.lineWidth = kind === 'wall' ? 3.2 : kind === 'door' ? 5 : 2.2;
        if (kind === 'window') g.setLineDash([5, 4]);
        if (kind === 'rail') g.setLineDash([1.5, 4]);
        if (kind === 'wall' || kind === 'glass') { g.shadowColor = kind === 'glass' ? '#5fe6ff' : col; g.shadowBlur = 7; }
        if (kind === 'door') g.globalAlpha = 0.35;
        g.beginPath();
        for (const e of list2) {
          let [x0, z0] = P({ x: e.x0, z: e.z0 }), [x1, z1] = P({ x: e.x1, z: e.z1 });
          if (kind === 'door') { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; x0 = mx + (x0 - mx) * 0.55; x1 = mx + (x1 - mx) * 0.55; z0 = mz + (z0 - mz) * 0.55; z1 = mz + (z1 - mz) * 0.55; }
          g.moveTo(x0, z0); g.lineTo(x1, z1);
        }
        g.stroke();
        g.restore();
      }
      // Výtah: kroužek se šipkami
      if (d.LIFT) {
        const [x, y] = P({ x: d.LIFT.x, z: d.LIFT.z });
        g.strokeStyle = '#e9fbff'; g.lineWidth = 1.6;
        g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(x - 3, y - 1); g.lineTo(x, y - 4); g.lineTo(x + 3, y - 1); g.moveTo(x - 3, y + 1); g.lineTo(x, y + 4); g.lineTo(x + 3, y + 1); g.stroke();
      }
      if (under) under(L, P);
      // Názvy místností ve štítcích
      for (const a of d.AREAS) if (a.level === L && (a.type === 'room' || a.id === 'tunnel')) {
        if (d.custom) {                                      // vlastní mapa: štítek doprostřed buněk místnosti
          let sx = 0, sz = 0, n = 0;
          for (let z = a.z0; z < a.z1; z++) for (let x = a.x0; x < a.x1; x++) if (d.cell(L, x, z) === a.id) { sx += x + 0.5; sz += z + 0.5; n++; }
          if (n) pill(a.name, ox + (sx / n) * k, oy + (sz / n) * k, hex(a.color));
          continue;
        }
        const tx = ox + ((a.x0 + a.x1) / 2) * k, ty = oy + (a.id === 'tunnel' ? a.z1 + 1.1 : a.id === 'bridge' ? a.z0 + 1.1 : a.z1 - 0.9) * k;
        pill(a.name, tx, ty, hex(a.color));
      }
      if (over) over(L, P);
    }
  }
  // Písmo mapy na plátně tak velké, aby na obrazovce mělo asi 11 px (plátno se zmenšuje podle okna)
  const mapText = (c, w) => Math.min(24, Math.max(13, Math.round(11 * w / (c.clientWidth || w))));
  function drawMap() {
    if (!inGame() || !F) return;
    const c = $('mapcanvas'), g = c.getContext('2d'), t = performance.now() / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    // Na šířku jsou patra vedle sebe, na výšku pod sebou (jako v přehrání kola). Vysvětlivky se zalomí do řádků.
    const tall = innerHeight > innerWidth, cw = tall ? RP_FW + 50 : 1240, size = mapText(c, cw);
    const legend = [['me', 'Ty'], ['task', 'Tvůj úkol'], ['mod', 'Pozorovací modul'], ['lift', 'Výtah'], ['door', 'Průchod'], ['win', 'Okno']];
    if (isSab()) legend.splice(3, 0, ['hatch', 'Průlez']);
    const legendFont = '600 ' + size + 'px "Segoe UI", sans-serif', rows = [[]];
    g.font = legendFont;
    let used = 0;
    for (const [kind, label] of legend) {
      const width = g.measureText(label).width + 40;
      if (used + width > cw - 20) { rows.push([]); used = 0; }
      rows[rows.length - 1].push([kind, label, width]);
      used += width;
    }
    const legendTop = tall ? 116 + RP_FH * 2 + 34 : 56 + RP_FH + 33, ch = legendTop + (rows.length - 1) * (size + 12) + 20;
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    paintStation(g, cw, ch, t, tall ? (L) => [25, L === 1 ? 56 : 116 + RP_FH] : (L) => [L === 1 ? 25 : 645, 56], size, (L, P) => {
      // Značky
      if (isSab()) for (const h of d.HATCHES) if (h.level === L) {
        const [x, y] = P(h), col = h.net === 'west' ? '#ff6b5c' : '#ff9e5c';
        g.fillStyle = 'rgba(2,22,34,.9)'; g.strokeStyle = col; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(x - 3.5, y); g.lineTo(x + 3.5, y); g.moveTo(x, y - 3.5); g.lineTo(x, y + 3.5); g.stroke();
      }
      for (const m of d.MODULES) if (m.level === L) {
        const [x, y] = P(m);
        g.fillStyle = 'rgba(127,232,255,.18)'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
        g.strokeStyle = '#7fe8ff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke();
        g.fillStyle = '#7fe8ff'; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill();
      }
      const fixAt = F.sb && d.FIXES[F.sb[0]];
      if (fixAt && fixAt.level === L) {                      // místo opravy sabotáže
        const [x, y] = P(fixAt), r = 8 + pulse * 6;
        g.strokeStyle = 'rgba(255,90,74,' + (1 - pulse * 0.6) + ')'; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
        g.fillStyle = '#ff5a4a'; g.beginPath(); g.moveTo(x, y + 2); g.lineTo(x - 7, y - 10); g.lineTo(x + 7, y - 10); g.closePath(); g.fill();
      }
      for (const s of d.STATIONS) if (s.level === L && you().tasks.includes(s.id) && !you().done.includes(s.id)) {
        const [x, y] = P(s), r = 6 + pulse * 1.5;
        g.save(); g.shadowColor = '#ffc94d'; g.shadowBlur = 10;
        g.fillStyle = '#ffc94d'; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill();
        g.restore();
        g.fillStyle = '#3a2a00'; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill();
      }
      if (you().pearl && you().pearl.level === L) {
        const [x, y] = P(you().pearl);
        g.save(); g.shadowColor = '#fff'; g.shadowBlur = 14; g.fillStyle = '#f1f5ff';
        g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.restore();
      }
      for (const it of list(F.it, 30)) if (Array.isArray(it) && Object.hasOwn(cfg.WEAPONS, it[1]) && it.slice(2, 5).every(num) && it[2] === L) {
        const [x, y] = P({ x: it[3], z: it[4] }), w = cfg.WEAPONS[it[1]];   // jiskrový nástroj
        g.save(); g.shadowColor = hex(w.color); g.shadowBlur = 10; g.fillStyle = hex(w.color);
        g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.restore();
        H9.drawIcon(g, w.icon, x, y, 13, '#03202f');
      }
      const rare = sea && haul.photos < RULES.photos_per_round ? sea.rare() : null;
      if (rare && rare.L === L) {                            // vzácná ryba za oknem: zlatý foťák
        const [x, y] = P({ x: rare.x, z: rare.z });
        g.save(); g.shadowColor = '#ffc94d'; g.shadowBlur = 12; g.fillStyle = 'rgba(255,201,77,' + (0.35 + pulse * 0.4) + ')';
        g.beginPath(); g.arc(x, y, 11 + pulse * 3, 0, 7); g.fill(); g.restore();
        H9.drawIcon(g, 'photo', x, y, 16, '#3a2a00');
      }
      for (const p of list(F.pg, 30)) if (Array.isArray(p) && p.slice(0, 3).every(num) && typeof p[3] === 'string' && p[0] === L) {
        const [x, y] = P({ x: p[1], z: p[2] }), r = 6 + ((t * 1.4) % 1) * 10;
        if (!p[3]) {                                          // zhaslý robot: červený křížek
          g.strokeStyle = '#ff5a4a'; g.lineWidth = 3;
          g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke();
          continue;
        }
        const who = S.roster.find((q) => q.id === p[3]), col = who ? hex(cfg.LOOK.color[who.look.color][1]) : '#39d0ff';
        g.strokeStyle = 'rgba(57,208,255,' + (1 - ((t * 1.4) % 1)) + ')'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
        g.fillStyle = col; g.strokeStyle = '#03202f'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill(); g.stroke();
      }
    }, (L, P) => {
      // Ty: šipka ve směru pohledu
      if (me.level === L) {
        const [x, y] = P(me), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        g.save();
        g.fillStyle = 'rgba(141,255,176,' + (0.15 + pulse * 0.15) + ')';
        g.beginPath(); g.arc(x, y, 13 + pulse * 3, 0, 7); g.fill();
        g.shadowColor = '#8dffb0'; g.shadowBlur = 10;
        g.fillStyle = '#8dffb0'; g.strokeStyle = '#03202f'; g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x + fx * 11, y + fz * 11);
        g.lineTo(x - fx * 6 + fz * 7, y - fz * 6 - fx * 7);
        g.lineTo(x - fx * 2, y - fz * 2);
        g.lineTo(x - fx * 6 - fz * 7, y - fz * 6 + fx * 7);
        g.closePath(); g.fill(); g.stroke();
        g.restore();
      }
    });
    // Vysvětlivky dole
    g.font = legendFont; g.textAlign = 'left';
    for (const [n, row] of rows.entries()) {
     let lx = cw / 2 - row.reduce((sum, r) => sum + r[2], 0) / 2;
     const ly = legendTop + n * (size + 12);
     for (const [kind, label, width] of row) {
      const x = lx + 9;
      g.save();
      if (kind === 'me') { g.fillStyle = '#8dffb0'; g.beginPath(); g.moveTo(x, ly - 7); g.lineTo(x + 6, ly + 6); g.lineTo(x, ly + 2); g.lineTo(x - 6, ly + 6); g.closePath(); g.fill(); }
      if (kind === 'task') { g.fillStyle = '#ffc94d'; g.beginPath(); g.moveTo(x, ly - 6); g.lineTo(x + 6, ly); g.lineTo(x, ly + 6); g.lineTo(x - 6, ly); g.fill(); }
      if (kind === 'mod') { g.strokeStyle = '#7fe8ff'; g.lineWidth = 2; g.beginPath(); g.arc(x, ly, 5.5, 0, 7); g.stroke(); }
      if (kind === 'hatch') { g.strokeStyle = '#ff6b5c'; g.lineWidth = 2; g.beginPath(); g.arc(x, ly, 5.5, 0, 7); g.moveTo(x - 3, ly); g.lineTo(x + 3, ly); g.stroke(); }
      if (kind === 'lift') { g.strokeStyle = '#e9fbff'; g.lineWidth = 1.6; g.beginPath(); g.arc(x, ly, 6, 0, 7); g.stroke(); }
      if (kind === 'door') { g.strokeStyle = 'rgba(127,232,255,.5)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 6, ly); g.lineTo(x + 6, ly); g.stroke(); }
      if (kind === 'win') { g.strokeStyle = '#bff4ff'; g.lineWidth = 2.2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x - 8, ly); g.lineTo(x + 8, ly); g.stroke(); }
      g.restore();
      g.fillStyle = '#cfe9f2'; g.fillText(label, lx + 22, ly + 1);
      lx += width;
     }
    }
  }

  // Úkoly, které má hráč právě v seznamu (při rušení signálu žádné)
  function myTasks() {
    const mode = gmode(), team = role().team;
    if (!inGame() || jammed() || mode === 2 || (mode === 1 ? team === 'sab' : team !== 'crew')) return [];
    return list(you().tasks, 10).map((id) => d.STATIONS.find((s) => s.id === id)).filter(Boolean);
  }
  // Cesta k úkolu: hráč na něj klepne v seznamu, nebo mačká T (nejbližší, další, … a nakonec vypnout)
  let goal = null, goalSeen = [];
  const bellSpot = () => ({ ...d.BELL, px: d.BELL.x, pz: d.BELL.z, area: d.areaAt(d.BELL.level, d.BELL.x, d.BELL.z), name: 'Zvon' });
  const goalStation = () => goal === 'bell' ? bellSpot() : myTasks().find((s) => s.id === goal && !you().done.includes(s.id)) || null;
  function setGoal(id) {
    goal = id;
    if (!id) goalSeen = [];
    guideT = 0;                                              // šipka se přepočítá hned
    drawTasks();
  }
  function nextGoal() {
    const far = (s) => Math.hypot(s.x - me.x, s.z - me.z) + (s.level === me.level ? 0 : 20);
    const rest = myTasks().filter((s) => !you().done.includes(s.id) && !goalSeen.includes(s.id)).sort((a, b) => far(a) - far(b));
    if (rest.length) { goalSeen.push(rest[0].id); setGoal(rest[0].id); } else setGoal(null);
  }

  // Šipka k místu opravy při sabotáži, jinak k úkolu, který si hráč vybral. Vede po cestě (rampy, výtah), ne skrz zdi.
  let guideT = 0, guideAim = null;
  function drawGuide(sab) {
    const g = $('fixguide'), fix = sab && inGame() ? d.FIXES[sab] : goalStation();
    if (goal && !sab && !fix && inGame() && you().done.includes(goal)) setGoal(null);   // hotovo
    world.setBeacon(sab ? fix : null);
    if (g.classList.contains('task') === !!sab) { g.classList.toggle('task', !sab); guideT = 0; }
    const show = !!fix && !inVentNow() && !pod;
    g.hidden = !show;
    if (!show) { if (guideAim) { world.setTrail([]); guideAim = null; } return; }
    const now = performance.now();
    if (now > guideT || !guideAim) {
      guideT = now + 400;
      guideAim = null;
      const path = d.findPath(me, fix);
      if (path) for (const q of path) if (q.level !== me.level || Math.hypot(q.x - me.x, q.z - me.z) > 2.5) { guideAim = q; break; }
      if (!guideAim) guideAim = { level: fix.level, x: fix.px, z: fix.pz };
      // Šipky na podlaze po celé cestě, každé 1,6 m
      const pts = [], pts0 = [{ level: me.level, x: me.x, z: me.z }, ...(path || [])];
      let walked = 0, next = 1.2;                             // vzdálenost podél cesty
      for (let i = 1; i < pts0.length && pts.length < 60; i++) {
        const a = pts0[i - 1], b = pts0[i], len = Math.hypot(b.x - a.x, b.z - a.z);
        const yaw2 = Math.atan2(-(b.x - a.x), -(b.z - a.z));
        for (; next < walked + len && pts.length < 60; next += 1.6) {
          const k = (next - walked) / len, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
          if (b.level === fix.level && Math.hypot(x - fix.x, z - fix.z) < 0.8) break;
          pts.push({ x, z, y: d.heightAt(a.level, x, z) + 0.05, yaw: yaw2 });
        }
        walked += len;
      }
      world.setTrail(pts, sab ? 0xff5a4a : 0xffc94d);
    }
    const rel = Math.atan2(-(guideAim.x - me.x), -(guideAim.z - me.z)) - yaw;
    g.firstElementChild.style.transform = 'rotate(' + (-rel).toFixed(3) + 'rad)';
    const dist = Math.round(Math.hypot(fix.px - me.x, fix.pz - me.z));
    const text = fix.level === me.level && dist <= 3 ? (sab ? 'Tady to oprav' : 'Tady: ' + fix.name) :
      d.byId[fix.area].name + ' · ' + dist + ' m' + (fix.level === me.level ? '' : fix.level > me.level ? ' · nahoru' : ' · dolů');
    const span = g.lastElementChild;
    if (span.textContent !== text) span.textContent = text;
    g.classList.toggle('here', dist <= 3 && fix.level === me.level);
  }

  // =================== HUD ===================
  let taskSig = '';
  // Horní řádek v módech: odpočet startu a zbývající čas
  function modeLine() {
    const mode = gmode();
    if (!mode || !F || S.game.state !== 'play') return '';
    const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    const left = num(F.tl) ? clock(Math.max(0, Math.round(F.tl))) : '';
    if (num(F.hd) && F.hd > 0) return mode === 1 ? (isSab() ? 'Vyrazíš za ' : 'Lovec vyrazí za ') + F.hd + ' s. Schovej se!' : 'Bitva začne za ' + F.hd + ' s. Běž pro nástroj!';
    const w = mode === 2 && weapon();
    return 'Zbývá ' + left + (mode === 2 ? ' · ' + (w ? w.name + ' (' + F.wp[1] + '×)' : 'bez nástroje') : '');
  }
  function drawTasks() {
    if (!inGame()) return;
    const y = you(), jam = jammed(), team = role().team, mode = gmode(), sig = JSON.stringify([jam, y, team, mode, goal]);
    if (sig === taskSig) return;
    taskSig = sig;
    const hunters = list(S.game.hunters, 4).filter((id) => typeof id === 'string').map(nameOf).join(', ');
    const key = touch() ? '' : ' (M)';
    const tasks = () => myTasks().map((s) => [s.name, d.byId[s.area].name + (s.level ? ' · nahoře' : ' · dole'), y.done.includes(s.id), s.id]);
    const rows = mode === 2 ? [['Seber jiskrový nástroj', 'Leží po stanici, ukazuje je mapa' + key], ['Zhasnutí: ' + (num(y.kills) ? y.kills : 0), 'Vyhraje poslední svítící, po čase nejvíc zhasnutí']]
      : mode === 1 && team === 'sab' ? [['Zhasni všechny schovávače', 'Než vyprší čas nebo opraví stanici'], ...list(y.mates, 3).map((id) => ['Parťák: ' + nameOf(id), ''])]
      : mode === 1 ? [['Lovec: ' + hunters, 'Utíkej a plň úkoly'], ...(jam ? [] : tasks())]
      : team === 'sab' ? [['Zůstaň nenápadný', 'U pultů předstírej práci'], ...list(y.mates, 3).map((id) => ['Parťák: ' + nameOf(id), ''])]
      : team === 'solo' ? [['Perly: ' + y.pearls + ' z ' + S.settings.pearls, y.pearl ? 'Další najdeš na mapě' : 'Další se brzy objeví']]
        : jam ? [['▒▒▒▒ rušeno ▒▒▒▒', 'Oprav signál v místnosti ' + H9.fixRoom('noise')]]
          : tasks();
    $('tasks').classList.toggle('lead', myTasks().some((s) => !y.done.includes(s.id)));   // nápověda u nadpisu
    $('tasks').querySelector('ul').replaceChildren(...rows.map(([text, sub, done, id]) => {
      const li = el('li', done ? 'done' : id && id === goal ? 'goal' : '', text);
      li.append(el('small', '', sub));
      if (id && !done) {                                     // klepnutím se zapne a vypne cesta k úkolu
        li.dataset.task = id;
        li.tabIndex = 0;
        li.setAttribute('role', 'button');
        li.setAttribute('aria-pressed', id === goal);
        li.title = id === goal ? 'Vypnout cestu' : 'Ukázat cestu';
      }
      return li;
    }));
  }
  // Nápověda dole uprostřed: klávesa, ikona a text. Přestaví se jen při změně.
  function setPrompt(key, icon, text, kind) {
    if (touch()) key = '';
    const p = $('prompt'), sig = [key, icon, text, kind].join('|');
    if (p.dataset.sig === sig) return;
    p.dataset.sig = sig;
    p.className = kind || '';
    if (!text) { p.replaceChildren(); return; }
    p.replaceChildren(...(key ? [el('kbd', '', key)] : []), H9.icon(icon), el('span', '', text));
  }
  function updateHud() {
    if (!S || !F) return;
    const open = !busy() && !riding(), u = open ? useTarget() : null;
    aimed = inGame() ? scanTarget() : null;
    if (inVentNow()) setPrompt('C', 'hatch', touch() ? 'Jsi v průlezu: vyber cíl, nebo vylez' : 'Jsi v průlezu: vyber cíl klávesou 1–' + ventOptions().length + ', nebo vylez');
    else if (pod && !scan && !aimed) setPrompt('E', 'bubble', 'Plav ke zvířatům a fot je. ' + (touch() ? 'Vystoupíš tlačítkem Použít' : 'Vystoupit'));
    else if (u && !pod) setPrompt(u.off ? '' : 'E', u.off ? 'lock' : 'hand', u.text, u.off ? 'off' : '');
    else if (open && inGame() && !gmode() && bodyNear()) setPrompt('R', 'megaphone', 'Nahlásit zhaslého robota', 'bad');
    else if (scan) setPrompt('', scan.v.def.rare ? 'photo' : 'scan', (scan.v.def.rare ? 'Fotím: ' : 'Skenuji: ') + scan.v.def.name + ' – drž ho v hledáčku', scan.v.def.rare ? 'gold' : '');
    else if (aimed) setPrompt('P', aimed.def.rare ? 'photo' : 'scan', (aimed.def.rare ? 'Vyfotit vzácnou rybu: ' : 'Skenovat: ') + aimed.def.name, aimed.def.rare ? 'gold' : '');
    else setPrompt();
    $('energy').firstElementChild.style.width = energy * 100 + '%';
    $('energy').classList.toggle('full', energy >= 1);
    if (inLobby()) {
      $('count').textContent = F.count ? 'Ponor za ' + F.count : '';
      if (amHost()) $('b-go').textContent = F.count ? 'Zrušit ponor' : 'Ponořit se!';
      return;
    }
    drawTasks();
    stepCoach();
    $('progress').firstElementChild.style.width = (num(F.pr) ? F.pr : 0) * 100 + '%';
    const roomName = (d.byId[d.areaAt(me.level, me.x, me.z)] || { name: '' }).name, roomSig = roomName + haul.scans + haul.photos;
    if (roomName && S.game.state === 'play' && places[places.length - 1] !== roomName) places = [...places.filter((n) => n !== roomName), roomName].slice(-3);
    if ($('room').dataset.sig !== roomSig) {
      $('room').dataset.sig = roomSig;
      $('room').replaceChildren(el('span', '', roomName), H9.iconText('span', 'scan', haul.scans + '/' + RULES.scans_per_round, 'count'),
        ...(haul.photos ? [H9.iconText('span', 'photo', String(haul.photos), 'count gold')] : []));
    }
    $('meet-time').textContent = S.game.state === 'meeting' && S.game.meeting && !S.game.meeting.done && num(F.ml) ? F.ml : '';
    const sab = F.sb && Object.hasOwn(H9.SABOTAGE, F.sb[0]) ? F.sb[0] : null;
    drawGuide(sab);
    const timer = modeLine();
    $('alert').hidden = !sab && !timer;
    $('alert').classList.toggle('calm', !sab && !!timer);
    if (!sab && timer) {
      if ($('alert').dataset.text !== timer) {
        $('alert').dataset.text = timer;
        $('alert').replaceChildren(H9.icon(gmode() === 2 ? 'bolt' : 'clock'), el('span', '', timer));
      }
    } else if (sab) {
      const text = H9.sabotageText(sab) + (sab === 'flood' ? ' · ' + Number(F.sb[1]) + ' s' : '') + (F.sb[2] ? ' · dron letí' : '');
      if ($('alert').dataset.text !== text) {
        $('alert').dataset.text = text;
        $('alert').replaceChildren(H9.icon({ lights: 'bulb', flood: 'water', noise: 'noise' }[sab] || 'warn'), el('span', '', text));
      }
    }
    for (const b of $('actions').children) {
      const a = ACTIONS[b.dataset.act], on = !!a[4](), wait = a[6] === undefined ? 0 : F.cd[a[6]];
      b.disabled = !on;
      b.classList.toggle('hot', on && ['use', 'report', 'kill', 'hatch', 'ability', 'scan'].includes(b.dataset.act));
      const label = b.dataset.act === 'hatch' && inVentNow() ? 'Vylézt' : b.dataset.act === 'ability' ? role().ability
        : b.dataset.act === 'kill' && gmode() === 2 ? (weapon() ? weapon().name + ' ' + F.wp[1] + '×' : 'Bez nástroje') : a[1];
      const waits = wait > 0 && !inVentNow(), text = label + (waits ? ' · ' + Math.ceil(wait) + '\u00a0s' : touch() ? '' : ' [' + a[2] + ']');
      b.classList.toggle('wait', waits);
      if (b.lastChild.textContent !== text) b.lastChild.textContent = text;
    }
    drawVent();
    drawPod();
    const ink = !isSab() && you().alive && [...fxMeshes.values()].some((m) => m.userData.ink && near(me, m.userData, m.userData.r));
    const v = $('vignette').classList;
    v.toggle('danger', sab === 'flood');
    v.toggle('dark', ink || (sab === 'lights' && !isSab() && you().alive));
    v.toggle('vent', inVentNow());
    v.toggle('pod', !!pod);
  }
  // ---------- průlez: kam dál ----------
  function ventChanged() {
    lastVent = F.vn;
    if (!inVentNow()) { $('ventui').hidden = true; ventSig = ''; return; }
    const h = d.HATCHES[F.vn], s = h.px < h.x ? 1 : -1;
    yaw = s > 0 ? -Math.PI / 2 : Math.PI / 2;               // pohled z průlezu do místnosti
    pitch = 0.05;
    closeDialogs();
    snd.clang(0.5);
  }
  function chooseVent(n) {
    const to = ventOptions()[n - 1];
    if (to !== undefined) { snd.click(); act1('vent', { to }); }
  }
  function drawVent() {
    if (!inVentNow()) { $('ventui').hidden = true; return; }
    const sig = F.vn + '|' + F.vt;
    if (sig === ventSig) return;
    ventSig = sig;
    const h = d.HATCHES[F.vn];
    $('ventui').hidden = false;
    $('venthere').replaceChildren(H9.icon('hatch'), el('b', '', placeName(h)), el('small', '', 'Vzduch: ' + (num(F.vt) ? F.vt : 0) + ' s'));
    $('ventlist').replaceChildren(...ventOptions().map((i, n) => {
      const b = el('button', 'btn');
      b.type = 'button';
      b.append(el('kbd', '', String(n + 1)), el('span', '', placeName(d.HATCHES[i])));
      b.onclick = () => { chooseVent(n + 1); b.blur(); };
      return b;
    }));
  }
  // ---------- pozorovací modul (jen u hráče, robot zůstává stát u dveří) ----------
  function enterPod(m) {
    const s = m.px < m.x ? 1 : -1;
    pod = { m, x: m.px - s * 3.2, y: d.baseY(m.level) + 1.5, z: m.pz, o2: POD.oxygen };
    yaw = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    pitch = 0;
    snd.clang(0.6);
    toast('Kyslík vydrží ' + POD.oxygen + ' s. Plav ke zvířatům a fot.', 'bubble');
  }
  function exitPod(why) {
    if (!pod) return;
    pod = null;
    podReady = performance.now() + POD.refill * 1000;
    $('podui').hidden = true;
    snd.clang(0.6);
    if (why) toast(why, 'bubble', 'bad');
  }
  function movePod(dt, f, s) {
    pod.o2 -= dt;
    if (pod.o2 <= 0) { exitPod('Došel kyslík, modul se vrátil.'); return; }
    if (!playing() || !you().alive) { exitPod(); return; }
    const cp = Math.cos(pitch), v = POD.speed * dt;
    pod.x += (-Math.sin(yaw) * cp * f + Math.cos(yaw) * s) * v;
    pod.z += (-Math.cos(yaw) * cp * f - Math.sin(yaw) * s) * v;
    pod.y += Math.sin(pitch) * f * v;
    // Venku: ne do stanice, ne daleko od doku, ne do dna
    const X = d.W, Z = d.D, m = 1.4;
    if (Math.abs(pod.x) < X + m && Math.abs(pod.z) < Z + m && pod.y < 11.5) {
      const ox = X + m - Math.abs(pod.x), oz = Z + m - Math.abs(pod.z), oy = 11.5 - pod.y;
      if (ox <= oz && ox <= oy) pod.x = Math.sign(pod.x || 1) * (X + m); else if (oz <= oy) pod.z = Math.sign(pod.z || 1) * (Z + m); else pod.y = 11.5;
    }
    pod.y = Math.max(-0.4, Math.min(16, pod.y));
    const s0 = pod.m.px < pod.m.x ? 1 : -1, hx = pod.m.px - s0 * 3.2, hz = pod.m.pz, far = Math.hypot(pod.x - hx, pod.z - hz);
    if (far > POD.range) { pod.x = hx + (pod.x - hx) * POD.range / far; pod.z = hz + (pod.z - hz) * POD.range / far; }
  }
  function drawPod() {
    if (!pod) { $('podui').hidden = true; return; }
    $('podui').hidden = false;
    const k = Math.max(0, pod.o2 / POD.oxygen);
    $('podui').querySelector('i').style.width = k * 100 + '%';
    $('podui').classList.toggle('low', k < 0.3);
    $('podui').querySelector('b').textContent = Math.ceil(Math.max(0, pod.o2)) + ' s';
  }

  // =================== pohyb, kamera, smyčka ===================
  function movePlayer(dt) {
    if (inVentNow()) return 0;                                 // v průlezu se nechodí
    if (pod) {
      const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y;
      const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
      if (!busy()) movePod(dt, Math.max(-1, Math.min(1, f)), Math.max(-1, Math.min(1, s)));
      return 0;
    }
    if (riding() && d.LIFT) {
      const k = Math.min(1, dt * 8);
      me.x += (d.LIFT.x - me.x) * k;
      me.z += (d.LIFT.z - me.z) * k;
      if (num(F.lf[1])) me.y += (F.lf[1] - me.y) * Math.min(1, dt * 14);
      return 0;
    }
    let speed = 0;
    if (!busy() && !typing() && F) {
      let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y;
      let s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
      const len = Math.hypot(f, s);
      if (len > 0.08) {
        if (len > 1) { f /= len; s /= len; }
        const run = (keys.ShiftLeft || keys.ShiftRight) && !tired;
        let v = (run ? RUN : WALK) * (inGame() ? S.settings.speed : 1);
        if (F.sb && F.sb[0] === 'flood' && d.areaAt(me.level, me.x, me.z) === d.FLOOD_AREA) v *= 0.5;
        // Po malých krocích, aby se při nízkém FPS neprošlo rohem
        const n = Math.ceil((v * dt) / 0.2);
        for (let i = 0; i < n; i++) {
          const q = (v * dt) / n;
          const [x, z] = d.collide(me.level, me.x + (-Math.sin(yaw) * f + Math.cos(yaw) * s) * q, me.z + (-Math.cos(yaw) * f - Math.sin(yaw) * s) * q, R);
          if (!d.walkable(me.level, x, z) || d.trace(me.level, me.x, me.z, x, z, 0.15) < 0) break;
          speed += Math.hypot(x - me.x, z - me.z) / dt;
          me.x = x; me.z = z;
          me.level = d.levelAt(me.level, x, z);
        }
        if (run && speed > 1) energy = Math.max(0, energy - dt / 4);
        stepT -= dt * speed;
        if (stepT <= 0) { stepT = 1.5; if (inLobby() || you().alive) snd.step(); }
      }
    }
    walked += speed * dt;
    if (energy <= 0) tired = true;
    if (!(keys.ShiftLeft || keys.ShiftRight) || tired || !speed) energy = Math.min(1, energy + dt / 6);
    if (energy > 0.35) tired = false;
    me.y = d.heightAt(me.level, me.x, me.z);
    return speed;
  }
  function sendPosition(now) {
    if (!session || me.tp < 0 || riding() || !(playing() || inLobby()) || now - sendT < SEND_MS) return;
    const m = { t: 'pos', tp: me.tp, x: +me.x.toFixed(3), z: +me.z.toFixed(3), yaw: +yaw.toFixed(2) };
    const key = JSON.stringify(m);
    if (key === lastSent) return;
    lastSent = key;
    sendT = now;
    session.send(m);
  }
  function placeCamera() {
    if (!$('wardrobe').hidden && own) {
      // Šatník: kamera se dívá na vlastního robota zepředu. Na šířku stojí uprostřed místa, které zbylo vedle karty
      const wide = innerWidth > innerHeight, r = wide ? 3.4 : 5.2;
      const card = wide ? $('wardrobe').firstElementChild.getBoundingClientRect().left / innerWidth : 1;
      const side = wide ? r * (1 - card) * Math.tan(camera.fov * Math.PI / 360) * camera.aspect : 0;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      camera.position.set(me.x + fx * r, me.y + 1.6, me.z + fz * r);
      camera.lookAt(me.x + fz * side, me.y + (wide ? 1.15 : 0.2), me.z - fx * side);
      return;
    }
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (pod) { camera.position.set(pod.x, pod.y + Math.sin(performance.now() * 0.0012) * 0.06, pod.z); return; }
    if (inVentNow()) {                                      // škvírou pootevřeného poklopu
      const h = d.HATCHES[F.vn], s = h.px < h.x ? 1 : -1;
      camera.position.set(h.px + s * 0.4, d.baseY(h.level) + 0.85, h.pz);
      return;
    }
    camera.position.set(me.x, me.y + 1.55, me.z);
    if (thirdPerson || inLobby()) {
      let k = 0;                       // kamera couvá, dokud nenarazí na stěnu
      const bx = Math.sin(yaw), bz = Math.cos(yaw);
      while (k < 3 && !d.blocked(me.level, me.x + bx * (k + 0.2), me.z + bz * (k + 0.2), 0.12)) k += 0.2;
      camera.position.x += bx * k;
      camera.position.z += bz * k;
      camera.position.y += 0.15 + k * 0.22;
    }
  }
  function updateScene(dt, now) {
    const speed = movePlayer(dt);
    if (inGame()) {
      if (playing()) roundT += dt;
      sea.update(dt, roundT);
      const rare = sea.rare();
      if (rare && rare.v !== rareSeen && haul.photos < RULES.photos_per_round) {   // ohlásit vzácnou rybu
        rareSeen = rare.v;
        const room = (d.byId[rare.area] || { name: 'Stanice' }).name;
        toast('U okna se objevila vzácná ryba ' + rare.def.name + '! Běž do místnosti ' + room + ', zamiř na ni a podrž P (Skenovat).', 'photo', 'gold');
      }
      stepScan(dt);
    }
    sendPosition(now);
    myEmoteT -= dt;
    if (own) {
      own.group.visible = inLobby() || (thirdPerson && you().alive && !inVentNow() && !pod);
      own.tag.visible = false;
      own.group.position.set(me.x, me.y, me.z);
      own.group.rotation.y = yaw;
      own.animate(dt, speed, myEmoteT > 0 ? myEmote : 0);
    }
    const k = 1 - Math.exp(-dt * 12);
    for (const q of ents.values()) {
      const ox = q.x, oz = q.z;
      if (Math.hypot(q.tx - q.x, q.ty - q.y, q.tz - q.z) > 4) { q.x = q.tx; q.y = q.ty; q.z = q.tz; } else {
        q.x += (q.tx - q.x) * k; q.y += (q.ty - q.y) * k; q.z += (q.tz - q.z) * k;
      }
      q.yaw += Math.atan2(Math.sin(q.tyaw - q.yaw), Math.cos(q.tyaw - q.yaw)) * k;
      q.speed += (Math.min(7, Math.hypot(q.x - ox, q.z - oz) / Math.max(dt, 0.001)) - q.speed) * Math.min(1, dt * 8);
      q.model.group.position.set(q.x, q.y, q.z);
      q.model.group.rotation.y = q.yaw;
      q.model.animate(dt, q.speed < 0.15 ? 0 : q.speed, q.emote);
    }
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.12;
      for (const q of ents.values()) q.model.tag.visible = inLobby() || d.sees(me, q, 9);
      updateHud();
      if (!$('map').hidden) drawMap();
    }
    if (F && F.sb && F.sb[0] === 'flood') { alarmT -= dt; if (alarmT <= 0) { alarmT = 4; snd.alarm(); } }
    for (const m of fxMeshes.values()) m.rotation.y += dt * 0.5;
  }
  // Dostane se prohlížeč i k něčemu jinému než ke kreslení (síť, kliknutí, časovače)?
  // Když ne, jeden obrázek se vynechá. Jinak by zprávy ostatních hráčů čekaly i několik sekund.
  let pingAt = 0;
  function starving() {
    const now = performance.now();
    if (!pingAt) { pingAt = now; setTimeout(() => { pingAt = 0; }, 0); return false; }
    if (now - pingAt < 150) return false;
    pingAt = now;                       // vynechá se vždy jen jeden obrázek
    return true;
  }
  function frame(now, force) {
    if (session && session.beat) session.beat();
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
    // Porada, konec kola a přehrání zakrývají skoro celou obrazovku: stanice za nimi se kreslí jen každý třetí snímek
    const covered = !cut.on && force !== true && ['meeting', 'end', 'replay'].some((id) => !$(id).hidden);
    if (covered) qTime = qFrames = 0; else adaptQuality(now - last);
    last = now;
    if (!innerWidth || !innerHeight) return;
    if (S) { updateScene(dt, now); placeCamera(); } else {
      const a = now * 0.00005 + 0.7;
      camera.position.set(Math.cos(a) * 46, 15, Math.sin(a) * 40);
      camera.lookAt(0, 4, 0);
    }
    mg.update(dt);
    stepReplay(dt);
    const game = inGame() && F, sab = game && F.sb ? F.sb[0] : null;
    world.blackout = sab === 'lights';
    const rise = sab === 'flood' && num(F.sb[1]) ? 0.25 + Math.max(0, 1 - F.sb[1] / S.settings.floodTime) * 1.1 : 0;
    world.flood.visible = rise > 0;
    if (rise) { world.flood.scale.y = rise; world.flood.position.y = world.floodBase + rise / 2 + 0.02; }
    const spot = game && playing() && !jammed() && role().team === 'crew'
      && d.STATIONS.find((q) => near(me, q, 5) && you().tasks.includes(q.id) && !you().done.includes(q.id));
    marker.visible = !!spot;
    if (spot) {
      marker.position.set(spot.x, d.baseY(spot.level) + 0.06, spot.z);
      marker.scale.setScalar(1 + Math.sin(now * 0.005) * 0.08);
    }
    const pr = game && you().pearl;
    pearl.visible = !!pr && num(pr.x) && num(pr.z) && (pr.level === 0 || pr.level === 1);
    if (pearl.visible) pearl.position.set(pr.x, d.heightAt(pr.level, pr.x, pr.z) + 0.7 + Math.sin(now * 0.003) * 0.12, pr.z);
    trail.visible = now < trailUntil;
    drawItems(game ? list(F.it, 30) : [], now);
    torch.intensity = game && torchOn ? (sab === 'lights' ? 60 : 12) : 0;
    if (cut.on) stepZapped(dt); else world.update(dt, camera.position);
    if (covered && ++coveredN % 3) return;
    if (S && force !== true && starving()) return;   // force: měření kreslí bez přestávky
    const show = cut.on ? cut : stage;
    composer.passes[0].scene = show.scene; composer.passes[0].camera = show.camera;
    bloom.enabled = QUALITY[qLevel][1];
    composer.render();                                       // i bez záře: hrany vyhladí poslední průchod (viz antialias)
  }
  let last = 0, coveredN = 0, stage = null;     // stage = co se kreslí běžně (scéna hry a její kamera)

  // =================== ovládání ===================
  function releaseMouse() {
    for (const k in keys) keys[k] = false;
    stick.x = stick.y = 0;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function lockMouse() {
    if (!window.matchMedia('(pointer: fine)').matches || !$('view').requestPointerLock) return;
    try {
      const p = $('view').requestPointerLock();
      if (p && p.catch) p.catch(() => { /* bez zámku jde rozhlížet tažením */ });
    } catch (e) { /* totéž */ }
  }
  function turnCamera(dx, dy, k) {
    yaw -= dx * k;
    pitch = Math.max(-1.35, Math.min(1.35, pitch - dy * k));
  }
  function bindControls() {
    const codes = { KeyE: 'use', KeyR: 'report', KeyF: 'kill', KeyG: 'ability', KeyC: 'hatch', KeyQ: 'sabotage', KeyM: 'map', KeyL: 'torch', KeyP: 'scan' };
    addEventListener('keydown', (e) => {
      if (!S) return;
      if (e.code === 'Escape') {
        // Nejdřív se zavře to, co je navrchu. Menu kola se otevře, až když nic otevřené není.
        const wasTyping = typing(), open = mg.isOpen || DIALOGS.some((id) => !$(id).hidden);
        if (wasTyping) document.activeElement.blur();
        if (cut.on) { hideZapped(); return; }
        closeDialogs();
        if (!open && !wasTyping) openPause();
        return;
      }
      if (rp.open && e.code === 'Space' && !/^(BUTTON|INPUT)$/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); rpToggle(); return; }
      if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM' && !$('map').hidden) { $('map').hidden = true; return; }
      if (busy()) return;
      if (/^Arrow/.test(e.code)) e.preventDefault();
      keys[e.code] = true;
      if (e.repeat) return;
      if (codes[e.code]) act(codes[e.code]);
      else if (e.code === 'KeyT' && inGame()) nextGoal();
      else if (e.code === 'KeyV' && inGame()) thirdPerson = !thirdPerson;
      else if (e.code === 'KeyN') { const off = snd.toggle(); toast(off ? 'Zvuk vypnutý' : 'Zvuk zapnutý', off ? 'mute' : 'sound'); }
      else if (/^Digit[1-4]$/.test(e.code)) { if (inVentNow()) chooseVent(Number(e.code[5])); else if (e.code !== 'Digit4') emote(Number(e.code[5])); }
      else if (e.code === 'Enter' && inLobby() && document.activeElement === document.body) {
        e.preventDefault();
        $('lobbychat').querySelector('input').focus();
      }
    });
    addEventListener('keyup', (e) => { keys[e.code] = false; });
    addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
    addEventListener('focusin', () => { if (typing()) for (const k in keys) keys[k] = false; });
    addEventListener('beforeunload', (e) => { if (session && session.room && session.room.members.size > 1) e.preventDefault(); });

    const pickTask = (e) => {
      const li = e.target.closest('li[data-task]');
      if (!li || (e.type === 'keydown' && e.code !== 'Enter' && e.code !== 'Space')) return;
      e.preventDefault();
      snd.click();
      goalSeen = [];
      setGoal(li.dataset.task === goal ? null : li.dataset.task);
      if (goal && touch()) $('tasks').open = false;          // na mobilu seznam zakrývá výhled
    };
    $('tasks').addEventListener('click', pickTask);
    $('tasks').addEventListener('keydown', pickTask);

    const view = $('view');
    let drag = null;
    view.addEventListener('pointerdown', (e) => {
      if (!S) return;
      snd.unlock();
      if (typing()) document.activeElement.blur();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { view.setPointerCapture(e.pointerId); } catch (err) { /* nevadí */ }
    });
    // V přípravně se myš nezamyká, aby šlo klikat na panely.
    view.addEventListener('click', () => { if (playing() && !busy()) lockMouse(); });
    view.addEventListener('pointermove', (e) => {
      const dressing = !$('wardrobe').hidden;
      if ((busy() && !dressing) || document.pointerLockElement || !drag || drag.id !== e.pointerId) return;
      turnCamera(e.clientX - drag.x, dressing ? 0 : e.clientY - drag.y, 0.005);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    ['pointerup', 'pointercancel'].forEach((n) => view.addEventListener(n, () => { drag = null; }));
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === view && !busy()) turnCamera(e.movementX, e.movementY, 0.0022);
    });

    // k = velikost joysticku proti běžným 130 px (na nízké obrazovce je menší, viz konec style.css)
    const pad = $('stick'), knob = pad.firstElementChild;
    const setStick = (x, y, k = 1) => {
      const len = Math.max(1, Math.hypot(x, y));
      stick.x = x / len; stick.y = y / len;
      knob.style.transform = `translate(${stick.x * 38 * k}px, ${stick.y * 38 * k}px)`;
    };
    const padMove = (e) => {
      const r = pad.getBoundingClientRect(), k = r.width / 130 || 1;
      setStick((e.clientX - r.left - r.width / 2) / (50 * k), (e.clientY - r.top - r.height / 2) / (50 * k), k);
    };
    // Plocha dole vpravo: tažením se otáčí pohled (tam, kde dřív byla tlačítka)
    const lp = $('lookpad');
    let lookDrag = null;
    lp.addEventListener('pointerdown', (e) => { lookDrag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { lp.setPointerCapture(e.pointerId); } catch (err) { /* nevadí */ } });
    lp.addEventListener('pointermove', (e) => {
      if (!lookDrag || lookDrag.id !== e.pointerId || busy()) return;
      turnCamera(e.clientX - lookDrag.x, e.clientY - lookDrag.y, 0.007);
      lookDrag.x = e.clientX; lookDrag.y = e.clientY;
    });
    ['pointerup', 'pointercancel'].forEach((n) => lp.addEventListener(n, () => { lookDrag = null; }));
    let padId = null;
    pad.addEventListener('pointerdown', (e) => { padId = e.pointerId; try { pad.setPointerCapture(padId); } catch (err) { /* nevadí */ } padMove(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === padId) padMove(e); });
    ['pointerup', 'pointercancel'].forEach((n) => pad.addEventListener(n, () => { padId = null; setStick(0, 0); }));

    document.querySelectorAll('[data-close]').forEach((b) => {
      b.addEventListener('click', () => { if (b.dataset.close === 'task') { openFix = null; mg.close(); } else $(b.dataset.close).hidden = true; b.blur(); });
    });
    document.querySelectorAll('form.chat').forEach((f) => {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const i = f.querySelector('input'), text = cfg.cleanText(i.value, 100);
        if (text && session) session.send({ t: 'chat', text });
        i.value = '';
        if (inLobby()) i.blur();
      });
    });
    document.querySelectorAll('[data-emote]').forEach((b) => b.addEventListener('click', () => { emote(Number(b.dataset.emote)); b.blur(); }));
    const click = (id, fn) => $(id).addEventListener('click', () => { $(id).blur(); fn(); });
    click('solo', () => connect(() => hostGame(false), ''));
    click('create', () => online(() => hostGame(true), 'Vytvářím místnost…'));
    $('joinform').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = H9.net.cleanCode($('code').value);
      if (code.length !== 6) { $('menumsg').textContent = 'Kód má 6 znaků.'; return; }
      online(() => joinGame(code), 'Připojuji se…');
    });
    click('b-wardrobe', openWardrobe);
    click('b-settings', openSettings);
    click('b-go', go);
    click('b-menu', openPause);
    click('meet-menu', openPause);      // porada zakrývá tlačítko menu a na mobilu není Esc
    click('role', () => { if (inGame() && !busy()) showRole(); });
    click('p-back', closeDialogs);
    click('p-role', () => { closeDialogs(); showRole(); });
    $('p-sound').addEventListener('click', () => { snd.toggle(); paintSound(); });
    click('p-leave', () => askLeave(true));
    click('p-stay', () => { askLeave(false); $('p-back').focus(); });
    click('p-go', () => leave());
    click('b-leave', () => leave());
    click('quit', () => leave());
    click('copy', copyInvite);
    click('b-invite', () => H9.account.openFriends());
    click('again', playAgain);
    click('b-guide', startGuide);
    click('b-daily', startDaily);
    click('coach-skip', () => { store.set('guided', true); H9.guide.stop(); });
    paintDives();
    click('rp-open', openReplay);
    click('rp-play', rpToggle);
    click('rp-close', closeReplay);
    // Posuvník: tažením se přehrání zastaví a skočí na zvolený čas
    $('rp-time').addEventListener('input', () => { if (rp.open) rpSeek(Number($('rp-time').value) || 0, false); });
    click('skip', () => session && session.send({ t: 'vote', id: null }));
    click('randomlook', () => {
      const change = {};
      for (const key in cfg.LOOK) change[key] = Math.floor(Math.random() * cfg.LOOK[key].length);
      saveLook(change);
      look = wearable(look);
      paintWardrobe();
    });
    $('wname').addEventListener('input', () => { saveName($('wname').value); $('name').value = look.name; });
    // Hudba: zvuk smí začít až po první akci hráče (pravidlo prohlížečů)
    for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => snd.unlock(), true);
    $('music').checked = store.get('music') !== false;
    H9.music.enabled($('music').checked);
    $('music').addEventListener('change', (e) => { store.set('music', e.target.checked); H9.music.enabled(e.target.checked); });
    H9.music.set('menu');
    H9.music.start();
    click('b-mod', openModBox);
    click('b-maps', H9.maps.open);
    click('b-lobbymap', H9.maps.open);
    click('modclose', () => { $('modbox').hidden = true; });
    click('modapply', applyMod);
    click('modoff', modOff);
    click('modexample', () => { $('modcode').value = H9.mods.EXAMPLE; modMsg('Příklad je vložený. Klikni na Aplikovat.'); });
    $('zapped').addEventListener('click', hideZapped);
    restoreMod();
    // Pěkná grafika = začíná se září a zjednoduší se, jen když by se hra opravdu sekala.
    // Vypnutá = začíná bez záře a kvalita se přizpůsobuje výkonu.
    // Naposledy zvládnutý stupeň si hra pamatuje a začne o jeden lépe: slabý notebook se na začátku neseká
    // a zhoršení kvůli jinému programu se časem samo opraví. Ruční přepnutí začíná od začátku.
    const setFancy = (on, known = 0) => { fancy = on; qLevel = Math.max(on ? 1 : 3, Math.min(QUALITY.length - 1, known) - 1); qTime = qFrames = qGood = qBad = 0; qWait = 5; resize(); };
    $('quality').checked = store.get('quality') !== false;
    const known = store.get('stupen');
    setFancy($('quality').checked, Number.isInteger(known) ? known : 0);
    $('quality').addEventListener('change', (e) => { store.set('quality', e.target.checked); store.set('stupen', 0); setFancy(e.target.checked); });
    // Na malé nebo dotykové obrazovce by seznam úkolů zakryl joystick
    if (window.matchMedia('(max-width: 700px), (pointer: coarse)').matches) $('tasks').open = false;
  }

  // =================== kvalita a start ===================
  function resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, QUALITY[qLevel][0]);
    camera.aspect = w / h;
    camera.fov = w < h ? 82 : 70;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    bloom.setSize(w * ratio / 2, h * ratio / 2);   // záře stačí v polovičním rozlišení
    smooth.uniforms.resolution.value.set(1 / (w * ratio), 1 / (h * ratio));
  }
  // Každé 2 s změří plynulost a upraví kvalitu. Jedno zaškobrtnutí nic nemění, sníží se až
  // po dvou špatných měřeních za sebou. Když je pak hra plynulá, kvalita se zkusí vrátit.
  // Po každém dalším snížení se na to čeká dvakrát déle, aby obraz nepřeskakoval tam a zpátky.
  function adaptQuality(ms) {
    if (qLock || document.hidden || ms > 1000) { qTime = qFrames = 0; return; }
    qTime += ms; qFrames++;
    if (qTime < 2000) return;
    const fps = qFrames * 1000 / qTime, best = fancy ? 1 : 3;
    qTime = qFrames = 0;
    qBad = fps < (fancy ? 33 : 36) ? qBad + 1 : 0;
    qGood = fps > 54 ? qGood + 1 : 0;
    if (qBad >= 2 && qLevel < QUALITY.length - 1) {
      qLevel++; qBad = qGood = 0;
      store.set('stupen', qLevel);
      qWait = Math.min(60, qWait * 2);
      resize();
    } else if (qGood >= qWait && qLevel > best) {
      qLevel--; qBad = qGood = 0;
      store.set('stupen', qLevel);
      resize();
    }
  }
  // Připraví programy pro grafiku už při načítání. Jinak se skládají až ve chvíli, kdy se věc poprvé
  // objeví, a přípravna i začátek kola se zaseknou. Vzoroví roboti zůstanou v paměti, aby se
  // programy nezahodily. compileAsync nechá prohlížeč skládat programy na pozadí (i víc najednou),
  // takže stránka mezitím nestojí a dokončí se zbytek načítání. ready = hotovo, nejpozději po 20 s.
  function warmUp() {
    const samples = [[0, 0], [1, 2], [2, 8], [0, 10], [0, 5], [0, 3]].map(([pattern, hat]) => H9.makeRobot(T, { ...look, pattern, hat }));
    const group = new T.Group();
    samples.forEach((r) => group.add(r.group));
    group.add(sea.sample());
    // Dávky: díly scény (bez světel, ta se berou ze scény), vzoroví roboti a scéna po zhasnutí
    const parts = [...scene.children.filter((o) => !o.isLight && !o.isCamera).map((o) => [o, scene]), [group, scene], [cut.scene, null]];
    const build = (target, list) => {
      renderer.setRenderTarget(target);                      // se září a bez ní jsou programy jiné
      const done = Promise.all(list.map(([o, lights]) => renderer.compileAsync(o, lights === null ? cut.camera : camera, lights)));
      renderer.setRenderTarget(null);
      return done;
    };
    // Obraz jde vždycky přes composer (se září i bez ní), takže programy stačí jedny
    const jobs = [build(composer.renderTarget1, parts)];
    // Průchody záře a vyhlazení nejsou ve scéně: připraví se na pomocných scénách se stejnými materiály.
    // OutputPass si nastavení doplní až při prvním kreslení, proto se nastaví stejně jako v něm.
    const quad = new T.PlaneGeometry(2, 2);
    const holder = (mats) => { const h = new T.Scene(); mats.forEach((m) => h.add(new T.Mesh(quad, m))); return h; };
    const out = composer.passes.find((p) => p.material && p.material.name === 'OutputShader');
    out.material.defines = {};
    if (T.ColorManagement.getTransfer(renderer.outputColorSpace) === T.SRGBTransfer) out.material.defines.SRGB_TRANSFER = '';
    if (renderer.toneMapping === T.ACESFilmicToneMapping) out.material.defines.ACES_FILMIC_TONE_MAPPING = '';
    out.material.needsUpdate = true;
    jobs.push(build(composer.renderTarget1, [[holder([bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial, out.material]), undefined]]));
    jobs.push(build(null, [[holder([smooth.material]), undefined]]));   // vyhlazení kreslí rovnou na obrazovku
    const first = Promise.all(jobs);
    const ready = Promise.race([first, new Promise((ok) => setTimeout(ok, 20000))]);
    return { samples, ready };
  }

  // Co se odráží v kovu a skle: tmavá místnost, teplé lampy na stropě a modré okno do moře.
  // (Bílé fotostudio, které se k tomu obvykle používá, dělalo z kovu plast.)
  function reflections() {
    const room = new T.Scene();
    const put = (x, y, z, w, h, l, color, k) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, l), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z);
      room.add(m);
    };
    put(0, 0, 0, 20, 10, 20, 0x2a4a58, 1);                 // stěny
    put(0, -4.9, 0, 20, 0.1, 20, 0x14242c, 1);             // podlaha
    for (const x of [-5, 5]) for (const z of [-5, 5]) put(x, 4.8, z, 3, 0.1, 3, 0xffd2a0, 14);
    put(0, 1, -9.8, 12, 3, 0.1, 0x6fd8f0, 3.5);
    put(9.8, 1, 0, 0.1, 3, 8, 0x6fd8f0, 2.5);
    return room;
  }

  H9.start = function (THREE, X) {
    T = THREE;
    H9.merge = X.mergeGeometries;
    // antialias: false = hrany nevyhlazuje grafická karta, ale až poslední průchod (FXAA). Na Intel HD je snímek bez záře
    // skoro o čtvrtinu rychlejší a se září taky ušetří, protože se vyhlazovalo zbytečně dvakrát.
    renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
    // Kontrola programů grafiky brzdí načítání, hodí se jen při ladění
    renderer.debug.checkShaderErrors = /[#&]shadery\b/.test(location.hash);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    scene = new T.Scene();
    scene.background = new T.Color(0x04293f);
    scene.fog = new T.FogExp2(0x04293f, 0.0165);
    camera = new T.PerspectiveCamera(70, 1, 0.08, 190);
    scene.add(camera);
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(reflections(), 0.04).texture;
    pm.dispose();
    world = H9.buildWorld(T, scene);
    sea = H9.buildSea(T, scene);
    stage = { scene, camera };
    cut = H9.buildCutscene(T, world, snd);
    cut.scene.environment = scene.environment;

    torch = new T.SpotLight(0xd8f7ff, 0, 24, 0.5, 0.65, 1.4);
    torch.position.set(0.2, -0.15, 0);
    torch.target.position.set(0, -0.1, -5);
    camera.add(torch, torch.target);
    const glow = (c) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.8) });
    marker = new T.Mesh(new T.TorusGeometry(0.62, 0.035, 8, 40), glow(0xffc94d));
    marker.rotation.x = Math.PI / 2;
    pearl = new T.Mesh(new T.SphereGeometry(0.24, 18, 14), glow(0xe8f4ff));
    trail = new T.InstancedMesh(new T.CircleGeometry(0.17, 10).rotateX(-Math.PI / 2), new T.MeshBasicMaterial(), 90);   // barvu má každá stopa svou
    trail.frustumCulled = false;
    trail.count = 0;
    scene.add(marker, pearl, trail);
    const gem = new T.OctahedronGeometry(0.28, 0);
    for (const [k, w] of Object.entries(cfg.WEAPONS)) {
      const m = new T.InstancedMesh(gem, glow(w.color), 12);
      m.frustumCulled = false;
      m.count = 0;
      itemMesh[k] = m;
      scene.add(m);
    }

    // Hrany vyhlazuje až poslední průchod (FXAA). Vyhlazování uvnitř záře (samples) stálo
    // na Intel HD třetinu celého snímku.
    const target = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType });
    composer = new X.EffectComposer(renderer, target);
    composer.addPass(new X.RenderPass(scene, camera));
    bloom = new X.UnrealBloomPass(new T.Vector2(256, 256), 0.26, 0.5, 0.95);
    composer.addPass(bloom);
    composer.addPass(new X.OutputPass());
    smooth = new X.ShaderPass(X.FXAAShader);
    composer.addPass(smooth);
    // Scéna i světla jsou hotové: programy grafiky se začnou skládat na pozadí, než doběhne zbytek
    warm = warmUp();
    d.buildNav();
    buildWardrobe();
    buildSettings();
    bindControls();
    $('name').value = look.name === 'Robot' ? '' : look.name;
    // Pozvánka: kód je za #, takže se neposílá na server
    const invite = /[#&]room=([A-Za-z0-9]{6})/.exec(location.hash);
    if (invite) $('code').value = invite[1].toUpperCase();
    H9.account.start({
      getLook: () => ({ ...look }),
      // Vzhled z účtu se použije jen v menu, ne uprostřed hry.
      applyLook(saved) {
        if (session || connecting) return;
        look = cfg.cleanLook(saved);
        store.set('look', look);
        $('name').value = look.name === 'Robot' ? '' : look.name;
      },
      // Přihlášený hráč s přezdívkou ji nemusí psát
      setNick(n) {
        nick = n || null;
        $('namefield').hidden = !!nick;
        $('playas').hidden = !nick;
        $('playas').textContent = nick ? 'Hraješ jako ' + nick : '';
        if (nick) $('name').value = nick;
        $('wname').disabled = !!nick;
        $('wname').title = nick ? 'Přezdívku změníš v Moje stanice → Účet' : '';
      },
      // Kód online místnosti, do které jde zvát (jen v přípravně online hry)
      roomCode: () => (inLobby() && session && session.online ? H9.net.cleanCode(S.code) : ''),
      // Pozvánka od kamaráda: připojit se, jen když hráč zrovna nehraje
      joinCode(code) {
        if (session || connecting) { toast('Nejdřív odejdi z místnosti, ve které jsi.', 'warn', 'bad'); return; }
        $('code').value = H9.net.cleanCode(code);
        $('joinform').requestSubmit();
      },
    });
    addEventListener('resize', resize);
    resize();
    // Vlastní mapy: měnit je smí jen hráč v menu nebo hostitel v přípravně
    H9.maps.start({
      canChange: () => !connecting && (!session || (inLobby() && amHost())),
      inMenu: () => !session && !connecting,
      changed(def) { if (session && session.room) session.room.setMap(def); },
      play: () => connect(() => hostGame(false), ''),
    });
    // Veřejné hry: seznam místností a připojení kliknutím
    H9.rooms.start({
      inMenu: () => !session && !connecting,
      mayGoOnline,
      join(code) {
        if (session || connecting) return;
        $('code').value = H9.net.cleanCode(code);
        $('joinform').requestSubmit();
      },
      toast: (text) => toast(text, 'friends', ''),
    });
    warm.ready.then(ready);
  };
  // Programy grafiky jsou připravené: kreslení a tlačítka hry se zapnou až teď
  function ready() {
    renderer.setAnimationLoop(frame);
    $('solo').textContent = 'Hrát s boty';
    MENU_PLAY.forEach((id) => { $(id).disabled = false; });

    // Ladění a testy: jen s #debug v adrese
    if (/[#&]debug\b/.test(location.hash)) {
      H9.debug = {
        me, ents, bodies, act, leave, scene, camera, renderer, world, cut, composer, bloom, get quality() { return qLevel; }, get sea() { return sea; }, get haul() { return haul; },
        get S() { return S; }, get F() { return F; }, get room() { return session && session.room; }, get session() { return session; }, get replay() { return rpData && { data: rpData, view: rp }; },
        frame: (ms = 33) => frame(last + ms, true),
        look(y, p) { yaw = y; pitch = p; },
        third(v) { thirdPerson = v; },
        lockQuality(level) { qLock = true; qLevel = level; resize(); },
      };
    }
  }
})();
