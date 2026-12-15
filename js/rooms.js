// HLUBINA 9 – veřejné hry: okno se seznamem místností a ohlašování veřejné místnosti hostitelem.
// Seznam přichází z databáze (list_rooms), takže je nedůvěryhodný: vše se čistí a vypisuje přes textContent.
// Veřejnou místnost ohlašuje jen hostitel, který je přihlášený (announce_room v 005_verejne_hry.sql).
(function () {
  'use strict';
  const H9 = window.H9, cfg = H9.cfg, cloud = H9.cloud;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
  const HEARTBEAT = 20000;    // jak často hostitel obnoví místnost v seznamu (databáze ji po 75 s bez ozvání skryje)

  let hooks = null, timer = 0, loading = false;

  // ---------- okno se seznamem ----------
  function cleanRow(r) {
    if (!r || typeof r !== 'object') return null;
    const code = H9.net.cleanCode(r.code), max = int(r.max_players, 4, 10), players = int(r.players, 0, 10);
    const mode = int(r.mode, 0, 2), sabs = int(r.saboteurs, 0, 3);
    if (code.length !== 6 || max === null || players === null || mode === null || sabs === null) return null;
    return {
      code, max, players, mode, sabs, playing: r.playing === true,
      host: cfg.cleanText(r.host, 12) || '?', map: cfg.cleanText(r.map, 30) || 'Hlubina 9',
    };
  }
  function sabText(r) {
    if (r.mode === 2) return 'Bitva, každý sám';
    const n = r.sabs;
    if (r.mode === 1) return n + (n === 1 ? ' lovec' : ' lovci');
    return n + (n === 1 ? ' sabotér' : n >= 2 && n <= 4 ? ' sabotéři' : ' sabotérů');
  }
  function part(icon, text, title) {
    const s = el('span', 'rm-part');
    s.append(H9.icon(icon), el('span', '', text));
    if (title) s.title = title;
    return s;
  }
  function draw(rows) {
    const box = $('roomlist');
    if (!rows.length) {
      box.replaceChildren(el('p', 'rm-empty', 'Teď žádná veřejná hra neběží. Založ vlastní: Vytvořit online hru a v nastavení zvol Veřejná.'));
      return;
    }
    box.replaceChildren(...rows.map((r) => {
      const row = el('div', 'rm-row' + (r.playing ? ' busy' : ''));
      const info = el('div', 'rm-info');
      const full = r.players >= r.max;
      info.append(
        part('map', r.map, 'Mapa'),
        part('user', r.host, 'Zakladatel'),
        part('friends', r.players + '/' + r.max, 'Hráčů v místnosti z největšího počtu'),
        part('bolt', sabText(r), cfg.MODES[r.mode].name),
      );
      const btn = el('button', 'btn small', r.playing ? 'Hraje se' : full ? 'Plno' : 'Připojit');
      btn.type = 'button';
      btn.disabled = r.playing || full || !hooks.inMenu();
      btn.addEventListener('click', () => { close(); hooks.join(r.code); });
      row.append(info, btn);
      return row;
    }));
  }
  async function refresh() {
    if (loading || $('rooms').hidden) return;
    loading = true;
    try {
      const rows = (await cloud.rooms()).map(cleanRow).filter(Boolean);
      if (!$('rooms').hidden) { draw(rows); $('roommsg').textContent = ''; }
    } catch (err) {
      $('roomlist').replaceChildren();
      $('roommsg').textContent = err.message;
    }
    loading = false;
  }
  // ---------- upozornění na cizí lidi ----------
  // Ukáže se před prvním otevřením seznamu a před prvním zveřejněním místnosti. Pamatuje si to jen tenhle prohlížeč.
  const KEY = 'hlubina9-verejne';
  let seen = false, next = null;
  const agreed = () => { try { return seen || localStorage.getItem(KEY) === '1'; } catch (e) { return seen; } };
  function consent(then) {
    if (agreed()) { then(); return; }
    next = then;
    $('strangers').hidden = false;
    $('str-code').focus();
  }
  function answer(yes) {
    const then = next;
    next = null;
    $('strangers').hidden = true;
    if (!yes) return;
    seen = true;
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* bez ukládání se příště zeptá znovu */ }
    if (then) then();
  }
  // Seznam je jen pro přihlášené: bez účtu se hraje jen s boty (mayGoOnline v game.js ukáže proč)
  async function open() {
    if (!hooks.inMenu() || !(await hooks.mayGoOnline())) return;
    if (!agreed()) { consent(open); return; }
    $('rooms').hidden = false;
    $('roomlist').replaceChildren(el('p', 'rm-empty', 'Načítám…'));
    $('roommsg').textContent = '';
    refresh();
    clearInterval(timer);
    timer = setInterval(refresh, 5000);
  }
  function close() {
    $('rooms').hidden = true;
    clearInterval(timer);
    timer = 0;
  }

  // ---------- ohlašování vlastní místnosti ----------
  // Volá se z časovače místnosti u hostitele (běží i na kartě v pozadí). room = null: místnost skončila.
  const beat = { on: false, sig: '', at: 0, busy: false, wait: 0, said: '', closing: false };
  function sayOnce(text) {
    if (beat.said === text) return;
    beat.said = text;
    if (hooks) hooks.toast(text);
  }
  function announce(room) {
    const now = performance.now();
    if (!room) {                     // místnost skončila: zrušit ji, i kdyby zrovna běžel jiný dotaz
      beat.said = '';
      if (beat.busy) { beat.closing = true; return; }
    } else if (beat.busy || now < beat.wait) return;
    const info = room ? room.publicInfo() : null;
    const want = !!(info && info.open && cloud.on && cloud.user);
    if (!want) {
      if (beat.on) {
        beat.on = false; beat.sig = ''; beat.busy = true;
        cloud.closeRoom().catch(() => { /* zmizí sama po minutě */ }).finally(done);
      }
      if (info && info.open && !(cloud.on && cloud.user)) sayOnce('Veřejnou hru může založit jen přihlášený hráč. Přihlas se v okně Účet.');
      return;
    }
    const sig = JSON.stringify(info);
    if (sig === beat.sig && now - beat.at < HEARTBEAT) return;
    beat.busy = true;
    beat.sig = sig; beat.at = now;
    cloud.announceRoom(info).then(() => {
      if (!beat.on) sayOnce('Místnost je veřejná. Ostatní ji najdou v seznamu Veřejné hry.');
      beat.on = true;
    }).catch((err) => {
      beat.wait = performance.now() + 30000;   // při chybě to chvíli nezkoušet
      beat.sig = '';
      sayOnce(err.message);
    }).finally(done);
  }
  function done() {
    beat.busy = false;
    if (beat.closing) { beat.closing = false; announce(null); }
  }

  H9.rooms = {
    open, agreed, consent,
    beat: announce,
    // Pro nastavení: proč místnost není veřejná, i když je tak nastavená
    problem: () => (!cloud.on ? 'Online seznam teď není zapnutý.' : !cloud.user ? 'Veřejnou hru může založit jen přihlášený hráč.' : ''),
    start(h) {
      hooks = h;
      $('b-rooms').hidden = !cloud.on;
      $('b-rooms').addEventListener('click', open);
      $('str-code').addEventListener('click', () => answer(false));
      $('str-go').addEventListener('click', () => answer(true));
      $('roomrefresh').addEventListener('click', refresh);
      $('roomclose').addEventListener('click', close);
    },
  };
})();
