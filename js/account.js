// HLUBINA 9 – účet a domovská stránka: bubliny, skeny, fotky, obchod, sbírka,
// statistiky a žebříček. Hra funguje i bez účtu.
// Texty z databáze se vypisují jen přes textContent. Ceny a odměny jsou v catalog.js,
// o nákupu ale vždy rozhoduje databáze (buy_item).
(function () {
  'use strict';
  const H9 = window.H9, cfg = H9.cfg, cloud = H9.cloud, cat = H9.catalog;
  const $ = (id) => document.getElementById(id);
  const TEAMS = { crew: 'Posádka', sab: 'Sabotéři', solo: 'Lovec perel' };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const count = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
  // 1 bublina, 2 bubliny, 5 bublin
  const plural = (n, one, few, many) => n + ' ' + (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
  const BUB = (n) => plural(n, 'bublina', 'bubliny', 'bublin');
  const SCAN = (n) => plural(n, 'sken', 'skeny', 'skenů');
  const PHOTO = (n) => plural(n, 'fotka', 'fotky', 'fotek');
  const FOR_PHOTOS = (n) => 'za ' + plural(n, 'fotku', 'fotky', 'fotek');
  const flag = {
    get() { try { return localStorage.getItem('hlubina9-account') === '1'; } catch (e) { return false; } },
    set(v) { try { if (v) localStorage.setItem('hlubina9-account', '1'); else localStorage.removeItem('hlubina9-account'); } catch (e) { /* bez ukládání */ } },
  };

  let game = null;            // { getLook, applyLook, setNick } z game.js
  let profile = null, owned = new Set(), working = false, lookTimer = 0, tab = 'shop';
  let kamo = null;            // co hra naposledy přečetla z Kamosféry { nick, points }
  let me = null;              // přihlášený hráč (z cloud.onUser)

  const say = (text) => { $('accmsg').textContent = text || ''; };
  function table(box, head, rows, empty) {
    if (!rows.length) { box.replaceChildren(el('p', '', empty)); return; }
    const t = el('table'), top = el('tr');
    head.forEach((h) => { const th = el('th', '', h); th.scope = 'col'; top.append(th); });
    t.append(top, ...rows.map((r) => {
      const tr = el('tr');
      tr.append(...r.map((c) => el('td', '', String(c))));
      return tr;
    }));
    box.replaceChildren(t);
  }
  // Malý náhled věci z katalogu (barva nebo text)
  function preview(it) {
    const opt = cfg.LOOK[it.key][it.i];
    if (Array.isArray(opt) && typeof opt[1] === 'number') {
      const s = el('span', 'swatch');
      s.style.background = opt[1] < 0 ? 'conic-gradient(#4fe3ff,#ffa23d,#ff86c8,#8dff7a,#4fe3ff)' : '#' + opt[1].toString(16).padStart(6, '0');
      return s;
    }
    const s = el('span', 'chip');
    s.append(H9.icon(it.key === 'mark' ? opt[1] : { hat: 'sparkle', pattern: 'diamond' }[it.key] || 'star'));
    return s;
  }
  const KIND = { color: 'Barva těla', glow: 'Světlo', pattern: 'Vzor', hat: 'Ozdoba', mark: 'Nálepka' };

  // ---------- kreslení ----------
  function paint() {
    const user = me, ready = !!(user && profile);
    $('b-account').replaceChildren(H9.icon(ready ? 'home' : 'user'), document.createTextNode(ready ? 'Moje stanice' : user ? 'Dokončit účet' : 'Účet'));
    $('authform').hidden = !!user;
    $('home').hidden = !user;
    $('hometabs').hidden = !ready;
    $('menuwallet').hidden = !ready;
    if (ready) {
      const w = [BUB(count(profile.bubbles)), SCAN(count(profile.scans)), PHOTO(count(profile.photos))];
      const coins = () => w.map((t, i) => H9.iconText('span', ['bubble', 'scan', 'photo'][i], t, 'coin c' + i));
      $('wallet').replaceChildren(...coins());
      $('menuwallet').replaceChildren(...coins());
      // Body z Kamosféry jen ukazujeme, hra je nemění
      if (kamo) {
        const k = el('span', 'coin kamo');
        const img = el('img');
        img.src = 'kamosfera.webp';
        img.alt = '';
        k.append(img, document.createTextNode(plural(count(kamo.points), 'bod', 'body', 'bodů') + ' v Kamosféře'));
        $('wallet').append(k);
      }
    }
    if (user) {
      $('acc-title').replaceChildren(...(ready ? [H9.icon('home')] : []), document.createTextNode(ready ? profile.nick : 'Můj účet'));
      $('accmail').textContent = kamo ? 'Přihlášen(a) přes Kamosféru jako ' + kamo.nick : user.email || '';
      for (const b of $('hometabs').querySelectorAll('button')) b.setAttribute('aria-selected', b.dataset.tab === tab);
      for (const id of ['shop', 'collection', 'friends', 'accstats', 'profile']) $(id).hidden = ready ? id !== tab : id !== 'profile';
      if (ready && tab === 'shop') drawShop();
      if (ready && tab === 'collection') drawCollection();
      return;
    }
    $('acc-title').textContent = 'Přihlášení';
  }
  function drawShop() {
    const rows = cat.SHOP.map((it) => {
      const row = el('div', 'item'), have = owned.has(it.id);
      const price = [it.bubbles ? BUB(it.bubbles) : '', it.scans ? SCAN(it.scans) : ''].filter(Boolean).join(' + ');
      const info = el('span', 'what', it.name);
      info.append(el('small', '', KIND[it.key] + (have ? '' : ' · ' + price)));
      const b = have ? H9.iconText('button', 'check', 'Máš', 'btn') : H9.iconText('button', 'cart', 'Koupit', 'btn');
      b.type = 'button';
      b.disabled = have || count(profile.bubbles) < it.bubbles || count(profile.scans) < it.scans;
      if (!have && b.disabled) b.title = 'Ještě nemáš dost';
      b.onclick = () => run(async () => {
        const res = await cloud.buy(it.id);
        if (!res || res.error) return { owned: 'Tohle už máš.', poor: 'Na tohle zatím nemáš dost.', photos: 'Tohle je odměna za fotky.' }[res && res.error] || 'Nákup se nepovedl.';
        Object.assign(profile, { bubbles: res.bubbles, scans: res.scans, photos: res.photos });
        owned.add(it.id);
        paint();
        return 'Koupeno: ' + it.name + '. Najdeš to v šatníku.';
      });
      row.append(preview(it), info, b);
      return row;
    });
    $('shop').replaceChildren(el('p', 'hint', 'Bubliny dostaneš za výhry, skeny za zvířata u oken stanice (klávesa P nebo tlačítko Skenovat).'), ...rows);
  }
  function drawCollection() {
    const photos = count(profile.photos);
    const rows = cat.REWARDS.map((it) => {
      const row = el('div', 'item' + (owned.has(it.id) ? '' : ' locked'));
      const info = el('span', 'what', it.name);
      info.append(el('small', '', KIND[it.key] + ' · ' + FOR_PHOTOS(it.photos)));
      row.append(preview(it), info, owned.has(it.id) ? H9.iconText('b', 'check', 'Máš', 'have') : H9.iconText('b', 'photo', Math.min(photos, it.photos) + ' / ' + it.photos));
      return row;
    });
    const rare = cat.CREATURES.filter((c) => c.rare).map((c) => c.name).join(' a ');
    $('collection').replaceChildren(
      el('p', 'hint', 'Fotky se neutrácejí. Za každou metu dostaneš kosmetiku, kterou nejde koupit. ' + rare
        + ' se ukáže jen někdy a musíš ho chvíli držet v hledáčku.'),
      ...rows);
  }
  async function drawStats() {
    if (!profile) return;
    const id = me && me.id;
    try {
      const rows = await cloud.stats();
      if (!me || me.id !== id) return;
      table($('accstats'), ['Tým', 'Hry', 'Výhry'],
        (Array.isArray(rows) ? rows : []).filter((r) => Object.hasOwn(TEAMS, r.team))
          .map((r) => [TEAMS[r.team], count(r.games), count(r.wins)]),
        'Zatím tu nic není. Počítají se online kola aspoň se dvěma lidmi.');
    } catch (err) { $('accstats').replaceChildren(el('p', '', err.message)); }
  }
  // ---------- kamarádi ----------
  const FRIEND_ADD = {
    sent: 'Žádost je odeslaná. Až ji kamarád přijme, uvidíš ho v seznamu.',
    accepted: 'Jste kamarádi!',
    unknown: 'Hráč s touhle přezdívkou neexistuje.',
    self: 'Sám sebe přidat nejde.',
    limit: 'Máš moc nevyřízených žádostí.',
    login: 'Nejdřív se přihlas.',
  };
  const smallBtn = (icon, text, fn, cls) => {
    const b = H9.iconText('button', icon, text, 'btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  async function drawFriends() {
    if (!profile) return;
    const box = $('friendlist'), id = me && me.id;
    if (!box.childElementCount) box.replaceChildren(el('p', '', 'Načítám…'));
    let list;
    try { list = await cloud.friends(); } catch (err) { box.replaceChildren(el('p', '', err.message)); return; }
    if (!me || me.id !== id) return;
    const code = game.roomCode();
    const rows = list.filter((f) => f && typeof f.id === 'string').map((f) => {
      const row = el('div', 'item'), name = cfg.cleanText(f.nick, 12) || '?';
      const info = el('span', 'what', name);
      const look = f.look && typeof f.look === 'object' ? cfg.cleanLook(f.look) : null;
      const dot = el('span', 'swatch');
      dot.style.background = look ? '#' + cfg.LOOK.color[look.color][1].toString(16).padStart(6, '0') : '#3a5a70';
      const acts = el('span', 'acts');
      if (f.state === 'friend') {
        info.append(el('small', '', f.source === 'kamosfera' ? 'Kamarád z Kamosféry' : 'Kamarád'));
        if (code) acts.append(smallBtn('link', 'Pozvat', () => run(async () => (await cloud.invite(f.id, code) ? 'Pozvánka pro ' + name + ' je odeslaná.' : 'Pozvat teď nejde. Zkus to za chvíli.'))));
        // Kamaráda z Kamosféry odebírá Kamosféra (při příštím přihlášení zmizí i tady)
        if (f.source !== 'kamosfera') acts.append(smallBtn('close', 'Odebrat', () => run(async () => { await cloud.removeFriend(f.id); drawFriends(); return name + ' už není v seznamu.'; })));
      } else if (f.state === 'incoming') {
        info.append(el('small', '', 'Chce být tvůj kamarád'));
        acts.append(smallBtn('check', 'Přijmout', () => run(async () => { await cloud.answerFriend(f.id, true); drawFriends(); return 'Ty a ' + name + ' jste kamarádi!'; }), 'primary'));
        acts.append(smallBtn('close', 'Odmítnout', () => run(async () => { await cloud.answerFriend(f.id, false); drawFriends(); return ''; })));
      } else {
        info.append(el('small', '', 'Čeká na přijetí'));
        acts.append(smallBtn('close', 'Zrušit', () => run(async () => { await cloud.removeFriend(f.id); drawFriends(); return ''; })));
      }
      row.append(dot, info, acts);
      return row;
    });
    box.replaceChildren(
      el('p', 'hint', code ? 'Jsi v online místnosti, kamarády do ní můžeš pozvat.'
        : 'Kamaráda přidáš podle přezdívky. Pozvat ho můžeš z přípravny online hry.'),
      ...(rows.length ? rows : [el('p', '', 'Zatím tu nikdo není.')]));
  }
  function addFriend(e) {
    e.preventDefault();
    const nick = cfg.cleanText($('friendnick').value, 12);
    if (Array.from(nick).length < 2) { say('Napiš přezdívku kamaráda.'); return; }
    run(async () => {
      const res = await cloud.addFriend(nick);
      $('friendnick').value = '';
      drawFriends();
      return Object.hasOwn(FRIEND_ADD, res) ? FRIEND_ADD[res] : 'Teď se to nepovedlo.';
    });
  }
  // Pozvánky se v menu ukazují jen přihlášenému hráči mimo hru
  const seenInvites = new Set();
  async function pollInvites() {
    const box = $('invites');
    if (!me || !profile || $('menu').hidden) { box.hidden = true; return; }
    let list;
    try { list = await cloud.invites(); } catch (err) { return; }
    const rows = list.filter((i) => i && /^[A-Z0-9]{6}$/.test(i.code)).slice(0, 3).map((i) => {
      const name = cfg.cleanText(i.nick, 12) || '?';
      const row = el('div', 'invite');
      row.append(H9.icon('friends'), el('span', '', name + ' tě zve do hry'));
      row.append(smallBtn('door', 'Připojit', () => { cloud.dismissInvite(i.id).catch(() => {}); box.hidden = true; game.joinCode(i.code); }, 'primary'));
      const no = smallBtn('close', '', () => { cloud.dismissInvite(i.id).catch(() => {}); row.remove(); box.hidden = !box.childElementCount; });
      no.setAttribute('aria-label', 'Zahodit pozvánku');
      row.append(no);
      if (!seenInvites.has(i.id)) { seenInvites.add(i.id); if (H9.sound && H9.sound.good) H9.sound.good(); }
      return row;
    });
    box.replaceChildren(...rows);
    box.hidden = !rows.length;
  }
  function useProfile(p) {
    profile = p;
    $('nick').value = p.nick;
    $('public').checked = p.is_public === true;
    const saved = p.look && typeof p.look === 'object' && 'color' in p.look ? p.look : game.getLook();
    game.applyLook({ ...saved, name: p.nick });
    game.setNick(p.nick);
  }

  // Přihlášení nebo odhlášení (i z jiné karty)
  async function userChanged(user) {
    me = user;
    profile = null;
    owned = new Set();
    clearTimeout(lookTimer);
    if (!user || user.id !== 'debug') flag.set(!!user);     // falešné přihlášení se neukládá
    game.setNick(null);
    kamo = null;
    $('delbox').hidden = true;
    $('delword').value = '';
    $('accstats').replaceChildren();
    if (user) {
      tab = 'shop';
      $('nick').value = game.getLook().name === 'Robot' ? '' : game.getLook().name;
      $('public').checked = false;
    }
    paint();
    if (!user) return;
    try {
      const [found, items] = await Promise.all([cloud.loadProfile(), cloud.ownedItems()]);
      if (!me || me.id !== user.id) return;     // mezitím se přihlásil někdo jiný
      owned = items;
      if (found) { useProfile(found); say(''); } else { tab = 'profile'; say('Ještě si zvol přezdívku a ulož ji.'); }
    } catch (err) { say(err.message); }
    await loadKamosfera(user);
    drawStats();
    pollInvites();
  }

  // Jedna akce najednou, chyba se ukáže v okně.
  async function run(fn, text) {
    if (working) return;
    working = true;
    const buttons = [...$('account').querySelectorAll('button:not([data-hide]):not([data-tab])')];
    const was = buttons.map((b) => b.disabled);
    buttons.forEach((b) => { b.disabled = true; });
    say(text || 'Chvilku…');
    let msg = '';
    try { msg = await fn(); } catch (err) { msg = err && err.message ? err.message : 'Teď se to nepovedlo.'; }
    buttons.forEach((b, i) => { if (b.isConnected) b.disabled = was[i]; });
    working = false;
    paint();
    say(msg);
  }
  // Po přihlášení přes Kamosféru: přečíst přezdívku, body a kámoše a uložit je do hry.
  // Token Kamosféry je jen hned po návratu z ní. Jindy se ukáže, co hra uložila naposledy.
  async function loadKamosfera(user) {
    if (!cloud.kamoOn || !user || user.id === 'debug') return;
    try {
      const live = cloud.hasKamosfera ? await cloud.syncKamosfera() : null;
      if (!me || me.id !== user.id) return;
      if (live) {
        kamo = { nick: live.nick, points: live.points };
        if (!profile && !$('nick').value) $('nick').value = cleanNick(live.nick);
        const added = count(live.result.added);
        if (added) say(added === 1 ? 'Přibyl ti kamarád z Kamosféry.' : plural(added, 'kamarád', 'kamarádi', 'kamarádů') + ' z Kamosféry přibylo do seznamu.');
      } else {
        const k = await cloud.myKamosfera();
        if (!me || me.id !== user.id) return;
        if (k && typeof k === 'object') kamo = { nick: cfg.cleanText(k.nick, 40), points: count(k.points) };
      }
    } catch (err) { say(err.message); }
    paint();
  }
  // Přezdívka z Kamosféry jako návrh pro hru (2–12 znaků, bez @ < >)
  const cleanNick = (s) => Array.from(cfg.cleanText(s, 40).replace(/[@<>]/g, '')).slice(0, 12).join('').trim();
  function saveProfile(e) {
    e.preventDefault();
    run(async () => {
      const nick = cfg.cleanText($('nick').value, 12);
      if (Array.from(nick).length < 2) return 'Přezdívka musí mít aspoň 2 znaky.';
      const row = { nick, is_public: $('public').checked, look: { ...game.getLook(), name: nick } };
      const p = profile ? await cloud.updateProfile(row) : await cloud.createProfile(row);
      if (!p) return 'Profil nejde uložit. Zkus se znovu přihlásit.';
      const first = !profile;
      useProfile(p);
      if (first) tab = 'shop';
      // Teď už má hráč profil, takže jde spárovat kámoše z Kamosféry (sync smí jednou za 5 s)
      if (first && cloud.hasKamosfera) setTimeout(() => loadKamosfera(me), 5500);
      drawStats();
      return first ? 'Vítej na stanici, ' + nick + '!' : 'Uloženo.';
    });
  }
  async function openBoard() {
    $('board').hidden = false;
    $('boardlist').replaceChildren(el('p', '', 'Načítám…'));
    try {
      const rows = await cloud.board();
      table($('boardlist'), ['#', 'Hráč', 'Výhry', 'Hry'],
        (Array.isArray(rows) ? rows : []).slice(0, 20)
          .map((r, i) => [i + 1, cfg.cleanText(r.nick, 12) || '?', count(r.wins), count(r.games)]),
        'Žebříček je zatím prázdný.');
    } catch (err) { $('boardlist').replaceChildren(el('p', '', err.message)); }
  }

  H9.account = {
    start(hooks) {
      game = hooks;
      if (!cloud.on) return;
      $('cloudbar').hidden = false;
      $('cloudnote').hidden = false;
      cloud.onUser(userChanged);
      $('b-account').onclick = () => {
        $('account').hidden = false;
        if (profile) { paint(); say(''); return; }
        say('Chvilku…');
        cloud.client().then(() => { if (!working) say(cloud.user && !profile ? 'Ještě si zvol přezdívku a ulož ji.' : ''); }, (err) => say(err.message));
        if (!cloud.user) $('kamosfera').focus();
      };
      $('b-board').onclick = openBoard;
      for (const id of ['account', 'board']) {
        $(id).querySelector('[data-hide]').onclick = () => { $(id).hidden = true; };
      }
      for (const b of $('hometabs').querySelectorAll('button')) {
        b.onclick = () => { tab = b.dataset.tab; say(''); paint(); if (tab === 'accstats') drawStats(); if (tab === 'friends') drawFriends(); };
      }
      addEventListener('keydown', (e) => {
        if (e.code === 'Escape') { $('account').hidden = $('board').hidden = true; }
      });
      $('profileform').addEventListener('submit', saveProfile);
      // Jediné přihlášení: přes Kamosféru (odejde na kamosfera.online a vrátí se zpátky)
      $('kamosfera').onclick = () => run(async () => { await cloud.signInKamosfera(); return 'Posílám tě do Kamosféry…'; }, 'Posílám tě do Kamosféry…');
      $('kamosfera').hidden = !cloud.kamoOn;
      $('friendform').addEventListener('submit', addFriend);
      setInterval(pollInvites, 20000);
      $('signout').onclick = () => run(async () => { await cloud.signOut(); return 'Jsi odhlášený.'; });
      $('delopen').onclick = () => { $('delbox').hidden = false; $('delword').focus(); };
      $('delgo').onclick = () => run(async () => {
        if ($('delword').value.trim().toUpperCase() !== 'SMAZAT') return 'Pro potvrzení napiš SMAZAT.';
        await cloud.removeAccount();
        return 'Účet, statistiky, sbírka i místo v žebříčku jsou smazané.';
      });
      paint();
      // Jen pro zkoušení vzhledu: falešné přihlášení bez databáze (#debug v adrese)
      if (/[#&]debug\b/.test(location.hash)) {
        H9.debugAccount = (p, items) => {
          cloud.loadProfile = async () => p;
          cloud.ownedItems = async () => new Set(items || []);
          cloud.stats = async () => [];
          cloud.friends = async () => [{ id: 'f1', nick: 'Kámoš', state: 'friend' }, { id: 'f2', nick: 'Nový', state: 'incoming' }, { id: 'f3', nick: 'Čekám', state: 'outgoing' }];
          cloud.invites = async () => [{ id: 1, nick: 'Kámoš', code: 'ABC234' }];
          return userChanged({ id: 'debug', email: 'zkouska@example.invalid' });
        };
      }
      // Supabase se načte sama, jen když je hráč přihlášený nebo se vrací z e-mailu.
      if (flag.get() || /[?&]code=/.test(location.search)) cloud.client().catch(() => { /* ukáže se po otevření účtu */ });
      // Návrat z Kamosféry s chybou (třeba Zamítnout): otevřít účet a říct proč
      const back = cloud.returnError();
      if (back) { $('account').hidden = false; paint(); say(back); }
    },
    canInvite: () => !!(cloud.on && me && profile),
    // Okno Účet s vysvětlením, proč je potřeba se přihlásit (online hra je jen pro přihlášené)
    openLogin(text) {
      $('account').hidden = false;
      paint();
      say(text);
      if (!cloud.user) $('kamosfera').focus();
    },
    openFriends() {
      if (!profile) return;
      tab = 'friends';
      $('account').hidden = false;
      say('');
      paint();
      drawFriends();
    },
    // Co hráč vlastní (pro šatník). Bez účtu prázdná sada.
    owned: () => owned,
    lookChanged() {
      if (!cloud.on || !cloud.user || !profile) return;
      const id = cloud.user.id;
      clearTimeout(lookTimer);
      lookTimer = setTimeout(() => {
        if (cloud.user && cloud.user.id === id) cloud.updateProfile({ look: { ...game.getLook(), name: profile.nick } }).catch(() => { /* zkusí se při další změně */ });
      }, 1500);
    },
    // Konec kola. r = { role, won, online, scans, photos }. Vrátí text pro závěrečnou obrazovku.
    async finished(r) {
      const caught = r.scans + r.photos;
      if (!cloud.on) return '';
      if (!cloud.user || !profile) return caught ? 'S účtem by se ti skeny a fotky uložily.' : '';
      try {
        const res = await cloud.finishRound(r);
        if (!res || typeof res !== 'object') return 'Tohle kolo se nezapočítalo (moc kol rychle za sebou).';
        Object.assign(profile, { bubbles: res.bubbles, scans: res.scans, photos: res.photos });
        const got = [count(res.got_bubbles) && '+' + BUB(count(res.got_bubbles)), count(res.got_scans) && '+' + SCAN(count(res.got_scans)),
          count(res.got_photos) && '+' + PHOTO(count(res.got_photos))].filter(Boolean);
        const fresh = (Array.isArray(res.unlocked) ? res.unlocked : []).map((id) => cat.ITEMS.find((it) => it.id === id)).filter(Boolean);
        fresh.forEach((it) => owned.add(it.id));
        paint();
        return (got.length ? got.join(' · ') : 'Uloženo do statistik.') + (fresh.length ? ' Odemčeno: ' + fresh.map((it) => it.name).join(', ') + '!' : '');
      } catch (err) { return 'Výsledek se nepodařilo uložit.'; }
    },
  };
})();
