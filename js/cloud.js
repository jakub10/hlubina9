// HLUBINA 9 – Supabase: účty, statistiky, žebříček a spojovací kanál místnosti.
// Nic nekreslí. Obrazovky účtu jsou v account.js, spojení hráčů v net.js.
(function () {
  'use strict';
  const H9 = window.H9, { url, key } = H9.cloudConfig;
  const LIB_URL = 'https://unpkg.com/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
  const LIB_SRI = 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV';
  const on = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) && /^sb_publishable_/.test(key);

  const ERRORS = {
    invalid_credentials: 'E-mail nebo heslo nesouhlasí.',
    email_not_confirmed: 'Nejdřív potvrď e-mail odkazem, který ti přišel.',
    email_address_invalid: 'Tenhle e-mail nejde použít.',
    email_address_not_authorized: 'Ověřovací e-maily ještě nejsou nastavené. Řekni to správci hry.',
    over_email_send_rate_limit: 'Teď nejde poslat další e-mail. Zkus to později.',
    over_request_rate_limit: 'Moc pokusů. Chvíli počkej.',
    signup_disabled: 'Registrace je vypnutá.',
    user_already_exists: 'Účet se nepodařilo vytvořit. Zkus se přihlásit.',
    weak_password: 'Heslo je moc slabé. Zvol delší.',
    23505: 'Tahle přezdívka už je obsazená.',
    23514: 'Přezdívka musí mít 2–12 znaků a nesmí obsahovat @, < ani >.',
    PGRST202: 'Tahle část ještě není v databázi zapnutá. Řekni to správci hry.',
    // vlastní chyby funkcí s mapami (supabase/migrations/004_mapy.sql)
    H9M01: 'Nejdřív se přihlas a nastav si přezdívku.',
    H9M02: 'Mapa není v pořádku nebo je moc velká.',
    H9M03: 'Zveřejněných map můžeš mít nejvýš 20. Nějakou starou smaž.',
    H9M04: 'Vlastní mapu hodnotit nejde.',
    H9M05: 'Zveřejňuješ moc rychle. Chvíli počkej.',
    H9M06: 'Tahle mapa už neexistuje.',
    // veřejné hry (supabase/migrations/005_verejne_hry.sql)
    H9R01: 'Místnost se nepodařilo ohlásit.',
    H9R02: 'Tenhle kód místnosti už používá někdo jiný. Založ novou hru.',
    // přihlášení přes Kamosféru (supabase/migrations/006_kamosfera.sql)
    H9K01: 'Tenhle účet není z Kamosféry.',
    provider_disabled: 'Přihlášení přes Kamosféru ještě není zapnuté. Řekni to správci hry.',
    validation_failed: 'Přihlášení přes Kamosféru ještě není zapnuté. Řekni to správci hry.',
  };
  // Návrat z Kamosféry s chybou (třeba hráč klikl Zamítnout): ?error=…
  function returnError() {
    const q = new URLSearchParams(location.search);
    const err = q.get('error') || new URLSearchParams(location.hash.slice(1)).get('error');
    if (!err) return '';
    history.replaceState(null, '', location.pathname);
    return err === 'access_denied' ? 'Přihlášení přes Kamosféru jsi zamítl(a). Nic se nestalo.'
      : 'Přihlášení přes Kamosféru se nepovedlo. Zkus to znovu.';
  }
  function fail(err) {
    const code = err && err.code;
    console.warn('[účet]', code || 'chyba spojení');
    throw new Error(Object.hasOwn(ERRORS, code) ? ERRORS[code] : 'Teď se to nepovedlo. Zkus to za chvíli.');
  }
  // Supabase vrací chybu jako hodnotu, tady se z ní stane výjimka.
  async function need(promise) {
    let res;
    try { res = await promise; } catch (e) { fail(e); }
    if (res.error) fail(res.error);
    return res.data;
  }

  let loading = null, sb = null, user = null;
  const listeners = [];
  function client() {
    if (!on) return Promise.reject(new Error('Účty teď nejsou zapnuté.'));
    loading = loading || new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = LIB_URL;
      s.integrity = LIB_SRI;
      s.crossOrigin = 'anonymous';
      s.onload = res;
      s.onerror = () => { loading = null; s.remove(); rej(new Error('Nepodařilo se načíst online část. Zkontroluj internet.')); };
      document.head.append(s);
    }).then(() => {
      sb = window.supabase.createClient(url, key, { auth: { flowType: 'pkce' }, realtime: { params: { eventsPerSecond: 40 } } });
      sb.auth.onAuthStateChange((event, session) => {
        // Token Kamosféry přijde jen hned po návratu z přihlášení. Uloží se jen do paměti.
        if (session && session.provider_token) kamoToken = session.provider_token;
        if (!session) kamoToken = null;
        const next = session ? session.user : null;
        const same = (next && next.id) === (user && user.id);
        user = next;
        // Uvnitř této funkce se Supabase nesmí volat, proto až po ní.
        if (!same || event === 'INITIAL_SESSION') setTimeout(() => listeners.forEach((fn) => fn(user)), 0);
      });
      return sb;
    });
    return loading;
  }

  // ---------- účet: přihlášení přes Kamosféru ----------
  // Kamosféra je pro Supabase hry poskytovatel přihlášení (custom:kamosfera).
  // Hráč odejde na kamosfera.online, tam povolí, co hra uvidí, a vrátí se s kódem.
  // Výměnu kódu dělá Supabase hry (tajný klíč aplikace je jen tam, ne tady).
  const KAMO = H9.cloudConfig.kamosfera || null;
  const kamoOn = !!(KAMO && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(KAMO.url) && /^sb_publishable_/.test(KAMO.key));
  let kamoToken = null;               // přístup do Kamosféry, jen v paměti a jen do hra_profil
  async function signInKamosfera() {
    if (!kamoOn) throw new Error('Přihlášení přes Kamosféru teď není zapnuté.');
    const c = await client();
    // Scope "openid": hra dostane jen identifikátor, žádný e-mail ani jméno.
    await need(c.auth.signInWithOAuth({ provider: KAMO.provider, options: { redirectTo: location.origin + location.pathname, scopes: 'openid' } }));
  }
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // Přezdívka, body a kámoši z Kamosféry. Data jsou cizí, proto se čistí.
  async function kamosferaProfile() {
    if (!kamoOn || !kamoToken) return null;
    let res;
    try {
      res = await fetch(KAMO.url + '/rest/v1/rpc/hra_profil', {
        method: 'POST',
        headers: { apikey: KAMO.key, Authorization: 'Bearer ' + kamoToken, 'Content-Type': 'application/json' },
        body: '{}',
      });
    } catch (e) { throw new Error('Kamosféra teď neodpovídá. Zkus to za chvíli.'); }
    if (res.status === 401) { kamoToken = null; return null; }
    if (!res.ok) throw new Error('Kamosféra hře nedala údaje. Je tvůj účet v Kamosféře schválený?');
    const d = await res.json().catch(() => null);
    if (!d || typeof d !== 'object') return null;
    const friends = (Array.isArray(d.friends) ? d.friends : []).slice(0, 500)
      .filter((f) => f && typeof f.id === 'string' && UUID.test(f.id))
      .map((f) => ({ id: f.id, nick: H9.cfg.cleanText(f.nick, 40) }));
    const points = Number(d.points);
    return { nick: H9.cfg.cleanText(d.nick, 40), points: Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0, friends };
  }
  // Přečíst Kamosféru a uložit do hry (spáruje kámoše, kteří už hrají).
  async function syncKamosfera() {
    const k = await kamosferaProfile();
    if (!k) return null;
    const res = await need((await client()).rpc('kamosfera_sync', { p_nick: k.nick, p_points: k.points, p_friends: k.friends.map((f) => f.id) }));
    return { ...k, result: res && typeof res === 'object' ? res : {} };
  }
  async function signOut() {
    const c = await client();
    const { error } = await c.auth.signOut({ scope: 'local' });
    if (error) fail(error);
  }
  async function removeAccount() {
    const c = await client();
    await need(c.rpc('delete_account'));
    await c.auth.signOut({ scope: 'local' }).catch(() => { /* účet už neexistuje */ });
  }
  const COLS = 'nick, look, is_public, bubbles, scans, photos';
  async function loadProfile() {
    const c = await client();
    return need(c.from('profiles').select(COLS).maybeSingle());
  }
  // Řádek vybírá podmínka, ale cizí by stejně nepustila pravidla databáze.
  async function updateProfile(change) {
    const c = await client();
    if (!user) throw new Error('Nejdřív se přihlas.');
    return need(c.from('profiles').update(change).eq('id', user.id).select(COLS).maybeSingle());
  }
  async function createProfile(row) {
    const c = await client();
    return need(c.from('profiles').insert(row).select(COLS).single());
  }
  async function ownedItems() {
    const c = await client();
    const rows = await need(c.from('owned').select('item'));
    return new Set((Array.isArray(rows) ? rows : []).map((r) => r.item).filter((id) => typeof id === 'string'));
  }
  const rpc = async (name, args) => need((await client()).rpc(name, args));

  // Je hráč přihlášený? Online hra (kanál místnosti) je jen pro přihlášené, anonymní účet se nepočítá.
  // Ptá se přímo Supabase, protože cloud.user se po načtení stránky doplní až za chvíli.
  async function signedIn() {
    if (!on) return false;
    const c = await client();
    const { data } = await c.auth.getSession();
    const u = data && data.session && data.session.user;
    return !!(u && !u.is_anonymous);
  }

  // ---------- spojovací kanál místnosti ----------
  async function signal(code, onMessage) {
    const c = await client();
    await c.realtime.setAuth();
    const ch = c.channel('room-' + code, { config: { private: true, broadcast: { self: false, ack: true } } });
    ch.on('broadcast', { event: 'sig' }, (m) => onMessage(m.payload));
    try {
      await new Promise((res, rej) => {
        const bad = () => rej(new Error('Server pro spojování hráčů teď neodpovídá. Možná je uspaný.'));
        const timer = setTimeout(bad, 12000);
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') { clearTimeout(timer); res(); }
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timer); bad(); }
        });
      });
    } catch (err) {
      c.removeChannel(ch);
      throw err;
    }
    return {
      send: (payload) => ch.send({ type: 'broadcast', event: 'sig', payload }),
      close: () => { c.removeChannel(ch); },
    };
  }

  H9.cloud = {
    on, client, signal, signedIn, signOut, removeAccount, loadProfile, updateProfile, createProfile,
    kamoOn, kamosferaSite: KAMO && KAMO.site, signInKamosfera, syncKamosfera, returnError,
    get hasKamosfera() { return !!kamoToken; },
    myKamosfera: () => rpc('my_kamosfera'),
    get user() { return user; },
    onUser: (fn) => listeners.push(fn),
    ownedItems,
    finishRound: (r) => rpc('finish_round', {
      p_match: crypto.randomUUID(), p_role: r.role, p_won: r.won, p_online: r.online, p_scans: r.scans, p_photos: r.photos,
    }),
    buy: (item) => rpc('buy_item', { p_item: item }),
    stats: () => rpc('my_stats'),
    board: () => rpc('leaderboard'),
    // Kamarádi a pozvánky: všechno přes funkce databáze, tabulky přímo číst nejde
    friends: async () => { const r = await rpc('my_friends'); return Array.isArray(r) ? r : []; },
    addFriend: (nick) => rpc('add_friend', { p_nick: String(nick || '').trim().slice(0, 12) }),
    answerFriend: (id, accept) => rpc('answer_friend', { p_id: id, p_accept: !!accept }),
    removeFriend: (id) => rpc('remove_friend', { p_id: id }),
    invite: (id, code) => rpc('invite_friend', { p_id: id, p_code: code }),
    invites: async () => { const r = await rpc('my_invites'); return Array.isArray(r) ? r : []; },
    dismissInvite: (id) => rpc('dismiss_invite', { p_id: id }),
    // Vlastní mapy: seznam a stažení jdou i bez přihlášení, zbytek jen přihlášeným
    maps: async (sort) => {
      const r = await rpc('list_maps', { p_sort: ['top', 'new', 'mine'].includes(sort) ? sort : 'top' });
      return Array.isArray(r) ? r : [];
    },
    getMap: (id) => rpc('get_map', { p_id: id }),
    publishMap: (def) => rpc('publish_map', { p_def: def }),
    rateMap: (id, stars) => rpc('rate_map', { p_id: id, p_stars: stars }),
    deleteMap: (id) => rpc('delete_map', { p_id: id }),
    // Veřejné hry: seznam vidí každý, ohlásit místnost smí jen přihlášený hostitel
    rooms: async () => { const r = await rpc('list_rooms'); return Array.isArray(r) ? r : []; },
    announceRoom: (i) => rpc('announce_room', {
      p_code: i.code, p_players: i.players, p_max: i.max, p_saboteurs: i.saboteurs, p_mode: i.mode, p_map: i.map, p_playing: i.playing,
    }),
    closeRoom: () => rpc('close_room'),
  };
})();
