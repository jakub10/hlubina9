// HLUBINA 9 – role, nastavení hry a vzhled robotů + kontrola všech hodnot.
// Bez závislostí, funguje v prohlížeči i v Node.
(function (root) {
  'use strict';

  // team: crew = posádka, sab = sabotéři, solo = hraje sám za sebe. icon = jméno ikony z icons.js
  const ROLES = {
    crew: { name: 'Posádka', team: 'crew', color: 0x4fe3ff, icon: 'wrench', desc: 'Plň úkoly, sleduj ostatní a odhal sabotéry.' },
    sonar: {
      name: 'Sonarista', team: 'crew', color: 0x39d0ff, icon: 'radar', ability: 'Sonar',
      desc: 'Na 8 sekund uvidíš na mapě všechny roboty v jejich barvách i zhaslé roboty. Pozor, přelud Ozvěny vypadá jako skutečný robot.',
    },
    mech: {
      name: 'Mechanik', team: 'crew', color: 0xffb347, icon: 'drone', ability: 'Dron',
      desc: 'Při sabotáži pošleš dron, který ji za 8 sekund opraví.',
    },
    keeper: {
      name: 'Světlonoš', team: 'crew', color: 0xfff06a, icon: 'lighthouse', ability: 'Bóje',
      desc: 'Položíš světelnou bóji. Kdo stojí v jejím kruhu, toho 18 sekund nejde zhasnout.',
    },
    bio: {
      name: 'Biolog', team: 'crew', color: 0x8dffb0, icon: 'microbe', ability: 'Plankton',
      desc: 'Na 9 sekund rozsvítíš barevné stopy. Podle barvy poznáš, který robot tudy nedávno šel.',
    },
    sab: { name: 'Sabotér', team: 'sab', color: 0xff6b5c, icon: 'bolt', desc: 'Zhasínej roboty o samotě, dělej sabotáže a nenech se chytit.' },
    ink: {
      name: 'Inkoustník', team: 'sab', color: 0xb58cff, icon: 'squid', ability: 'Inkoust',
      desc: 'Sabotér, který vypustí tmavý mrak. Přes něj ostatní nevidí.',
    },
    echo: {
      name: 'Ozvěna', team: 'sab', color: 0xff86c8, icon: 'twins', ability: 'Přelud',
      desc: 'Sabotér, který vytvoří chodící přelud jiného robota.',
    },
    pearl: {
      name: 'Lovec perel', team: 'solo', color: 0xf1f5ff, icon: 'shell',
      desc: 'Hraješ sám za sebe. Posbírej všechny perly a vyhraješ. Nenech se zhasnout ani vyhlasovat.',
    },
    // Mód Na schovávanou (mode 1)
    hunter: {
      name: 'Lovec', team: 'sab', color: 0xff4a3d, icon: 'bolt', mode: 1,
      desc: 'Všichni vědí, že jsi Lovec. Zhasni všechny dřív, než vyprší čas nebo než opraví stanici.',
    },
    hider: {
      name: 'Schovávač', team: 'crew', color: 0x8dffb0, icon: 'eye', mode: 1,
      desc: 'Lovce všichni znají. Utíkej, schovávej se a plň úkoly. Vydrž do konce času.',
    },
    // Mód Jiskrová bitva (mode 2)
    fighter: {
      name: 'Bojovník', team: 'solo', color: 0xffc94d, icon: 'sparkle', mode: 2,
      desc: 'Každý sám za sebe. Na začátku nemáš nic, sbírej jiskrové nástroje po stanici a zhasínej ostatní. Vyhraje poslední svítící robot, po vypršení času ten s nejvíc zhasnutími.',
    },
  };
  // Herní módy: 0 = Klasika (sabotéři a porady), 1 = Na schovávanou, 2 = Jiskrová bitva
  const MODES = [
    { name: 'Klasika', desc: 'Sabotéři jsou tajní. Plň úkoly, hlásej zhaslé roboty a hlasujte na poradách.' },
    { name: 'Na schovávanou', desc: 'Všichni vědí, kdo je Lovec. Žádné porady ani hlasování. Vydržte do konce času nebo dodělejte úkoly.' },
    { name: 'Jiskrová bitva', desc: 'Všichni proti všem. Nikdo nemá nástroj, sbírejte je po stanici. Vyhraje poslední svítící robot. Když vyprší čas, vyhraje ten, kdo zhasl nejvíc robotů, a při shodě je remíza.' },
  ];
  // Nástroje v Jiskrové bitvě: dosah (m), čekání (s), počet použití, plošný = zasáhne všechny v dosahu
  const WEAPONS = {
    wand: { name: 'Jiskrová hůlka', tier: 1, range: 2.2, cd: 4, uses: 4, color: 0x7fe8ff, icon: 'bolt' },
    harpoon: { name: 'Světelná harpuna', tier: 2, range: 6, cd: 7, uses: 3, color: 0xffc94d, icon: 'anchor' },
    pulse: { name: 'Sonický pulz', tier: 3, range: 4, cd: 9, uses: 2, area: true, color: 0xff7ad9, icon: 'radar' },
  };
  const roleMode = (r) => (ROLES[r] && ROLES[r].mode) || 0;

  // [klíč, popis, min, max, krok, výchozí, jednotka, skupina]
  const SETTINGS = [
    // 0 = soukromá (jen s kódem), 1 = veřejná (v seznamu Veřejné hry). Jen online, nastavuje hostitel.
    ['public', 'Kdo se může připojit', 0, 1, 1, 0, '', 'Místnost'],
    ['mode', 'Herní mód', 0, 2, 1, 0, '', 'Mód'],
    ['timeLimit', 'Časový limit (schovávaná a bitva)', 60, 600, 30, 180, ' s', 'Mód'],
    ['maxPlayers', 'Nejvíc hráčů', 4, 10, 1, 10, '', 'Hráči'],
    ['fillTo', 'Doplnit boty do počtu', 0, 10, 1, 7, '', 'Hráči'],
    ['saboteurs', 'Sabotéři celkem', 1, 3, 1, 1, '', 'Role'],
    ['nInk', 'Z toho Inkoustník', 0, 3, 1, 0, '', 'Role'],
    ['nEcho', 'Z toho Ozvěna', 0, 3, 1, 0, '', 'Role'],
    ['nSonar', 'Sonarista', 0, 3, 1, 1, '', 'Role'],
    ['nMech', 'Mechanik', 0, 3, 1, 1, '', 'Role'],
    ['nKeeper', 'Světlonoš', 0, 3, 1, 0, '', 'Role'],
    ['nBio', 'Biolog', 0, 3, 1, 0, '', 'Role'],
    ['nPearl', 'Lovec perel', 0, 1, 1, 0, '', 'Role'],
    ['killCd', 'Čekání na zhasnutí', 15, 90, 1, 30, ' s', 'Čekání'],
    ['abilityCd', 'Čekání na schopnost', 10, 90, 5, 30, ' s', 'Čekání'],
    ['sabCd', 'Čekání na sabotáž', 15, 90, 5, 35, ' s', 'Čekání'],
    ['hatchCd', 'Čekání na průlez', 2, 30, 1, 6, ' s', 'Čekání'],
    ['floodTime', 'Čas na odčerpání vody', 30, 120, 5, 55, ' s', 'Čekání'],
    ['tasks', 'Úkolů na robota', 2, 10, 1, 8, '', 'Hra'],
    ['pearls', 'Perel k výhře', 3, 8, 1, 5, '', 'Hra'],
    ['speed', 'Rychlost robotů', 0.75, 1.5, 0.25, 1, '×', 'Hra'],
    ['killRange', 'Dosah zhasnutí', 1.5, 3, 0.5, 2, ' m', 'Hra'],
    ['botSight', 'Jak daleko vidí boti', 6, 16, 1, 10, ' m', 'Hra'],
    ['meetTime', 'Délka porady', 20, 180, 5, 60, ' s', 'Porada'],
    ['bells', 'Zvonění na hráče', 0, 3, 1, 1, '×', 'Porada'],
    ['reveal', 'Po hlasování ukázat tým', 0, 1, 1, 1, '', 'Porada'],
  ].map(([key, label, min, max, step, def, unit, group]) => ({ key, label, min, max, step, def, unit, group }));

  const ROLE_KEYS = { ink: 'nInk', echo: 'nEcho', sonar: 'nSonar', mech: 'nMech', keeper: 'nKeeper', bio: 'nBio', pearl: 'nPearl' };
  const PRESETS = {
    'Klasika': {},
    'Rychlá hra': { tasks: 6, killCd: 18, sabCd: 25, meetTime: 40, speed: 1.25 },
    'Všechny role': { tasks: 6, killCd: 48, fillTo: 10, saboteurs: 2, nInk: 1, nEcho: 1, nSonar: 1, nMech: 1, nKeeper: 1, nBio: 1, nPearl: 1 },
  };

  // Dnešní výzva: každý den jiná hra s boty, pro všechny stejná (podle data). Splní se výhrou.
  const DIVES = [
    ['Bleskový ponor', 'Všichni běhají jako o závod a sabotér dlouho nečeká.', { speed: 1.5, tasks: 6, killCd: 20 }],
    ['Dva stíny', 'V deseti robotech se schovávají dva sabotéři.', { saboteurs: 2, fillTo: 10, tasks: 6, killCd: 40 }],
    ['Kalná voda', 'Boti vidí jen na pár metrů, takže svědků bude málo.', { botSight: 6, tasks: 7, killCd: 35 }],
    ['Velký úklid', 'Stanice je hodně rozbitá: každý má deset úkolů.', { tasks: 10, killCd: 40 }],
    ['Hon v hlubině', 'Na schovávanou: Lovce znáš, ale uteč mu.', { mode: 1, timeLimit: 180, fillTo: 8 }],
    ['Jiskření', 'Jiskrová bitva osmi robotů. Kdo zůstane svítit?', { mode: 2, timeLimit: 180, fillTo: 8 }],
    ['Rychlá slova', 'Porada trvá jen 20 sekund, zato má každý dvě zvonění.', { meetTime: 20, bells: 2, tasks: 7 }],
    ['Mlčenlivá kapsle', 'Po hlasování se nedozvíš, jestli odplul sabotér.', { reveal: 0, tasks: 7 }],
    ['Samí mistři', 'Skoro každý má v posádce nějakou schopnost.', { fillTo: 10, saboteurs: 2, nInk: 1, nEcho: 1, nSonar: 2, nMech: 2, nKeeper: 2, nBio: 1, tasks: 6, killCd: 45 }],
    ['Perlová horečka', 'Lovec perel potřebuje jen čtyři perly. Pospěšte si!', { nPearl: 1, pearls: 4, fillTo: 8, tasks: 6 }],
    ['Zlobivá elektřina', 'Sabotáže chodí jedna za druhou a voda stoupá rychle.', { sabCd: 15, floodTime: 45, nMech: 2, tasks: 7 }],
    ['Bouře jisker', 'Bitva deseti rychlých robotů.', { mode: 2, speed: 1.25, fillTo: 10, timeLimit: 240 }],
  ];
  // day = číslo dne (dny od roku 1970 podle místního času). Po dvanácti dnech se výzvy opakují.
  function dailyDive(day) {
    const [name, desc, settings] = DIVES[(((Math.floor(day) || 0) * 7) % DIVES.length + DIVES.length) % DIVES.length];
    return { name, desc, settings: cleanSettings({ ...settings, public: 0 }) };
  }
  // Ocenění na konci kola: [název, ikona, 1, 2–4, 5 a víc]. Rozdává je hostitel (Sim.awards), každý robot má nejvýš jedno.
  const AWARDS = {
    eye: ['Detektiv', 'eye', 'správný hlas', 'správné hlasy', 'správných hlasů'],
    fix: ['Opravář', 'drone', 'opravená sabotáž', 'opravené sabotáže', 'opravených sabotáží'],
    spark: ['Jiskra', 'bolt', 'zhasnutí', 'zhasnutí', 'zhasnutí'],
    pearl: ['Perlař', 'shell', 'perla', 'perly', 'perel'],
    work: ['Dříč', 'wrench', 'úkol', 'úkoly', 'úkolů'],
    walk: ['Poutník', 'map', 'metr', 'metry', 'metrů'],
  };
  // Text ocenění „Dříč: 5 úkolů“, nebo '' u neznámého druhu či čísla (data jsou ze sítě)
  function awardText(kind, n) {
    if (typeof kind !== 'string' || !Object.hasOwn(AWARDS, kind) || !int(n, 1, 99999)) return '';
    const a = AWARDS[kind];
    return a[0] + ': ' + n + ' ' + a[n === 1 ? 2 : n < 5 ? 3 : 4];
  }

  const COLORS = [
    ['Azurová', 0x4fe3ff], ['Oranžová', 0xffa23d], ['Růžová', 0xff86c8], ['Žlutá', 0xfff06a], ['Perleťová', 0xf1f5ff], ['Modrá', 0x6f86ff],
    ['Limetková', 0x8dff7a], ['Korálová', 0xff6b5c], ['Fialová', 0xa56bff], ['Mořská', 0x1fb5a0], ['Písková', 0xc9a06a], ['Břidlicová', 0x66798c],
    // od 12 dál z obchodu a odměn (catalog.js) – přidávej jen na konec
    ['Půlnoční', 0x23305e], ['Zlatá', 0xffc94d],
  ];
  const GLOWS = [['Podle těla', -1], ['Bílá', 0xffffff], ['Zlatá', 0xffc94d], ['Červená', 0xff5548], ['Zelená', 0x6dff9a], ['Fialová', 0xb07cff],
    ['Tyrkysová', 0x3ff0d0], ['Růžová', 0xff7fd0], ['Duhová', -2]];   // -1 = podle těla, -2 = mění barvu
  const TRIMS = [['Mosaz', 0xd2a860], ['Stříbro', 0xc8d8e0], ['Růžové zlato', 0xe8a08f], ['Tmavý kov', 0x3d4b57]];
  const PATTERNS = ['Bez vzoru', 'Pruhy', 'Tečky', 'Vlnky', 'Půl na půl', 'Šupiny', 'Mramor', 'Hvězdná noc'];
  const HATS = ['Nic', 'Anténa', 'Korál', 'Vrtulka', 'Ploutev', 'Mušlová koruna', 'Bublinky',
    'Krabí klepeta', 'Kapitánská čepice', 'Chapadla', 'Světélko lampovníka', 'Perlová koruna'];
  // Nálepky: [název, ikona z icons.js]. Jako ostatní vzhled jen přidávat na konec.
  const MARKS = [['Hvězda', 'star'], ['Ozubené kolo', 'gear'], ['Tečka', 'dot'], ['Trojúhelník', 'triangle'], ['Kosočtverec', 'diamond'],
    ['Kotva', 'anchor'], ['Blesk', 'bolt'], ['Srdce', 'heart'], ['Nota', 'note'], ['Slunce', 'sun'], ['Rybka', 'fish'], ['Krab', 'crab'], ['Chobotnice', 'octopus']];
  const LOOK = { color: COLORS, glow: GLOWS, trim: TRIMS, pattern: PATTERNS, hat: HATS, mark: MARKS };
  const BOT_NAMES = ['Šroubek', 'Bublina', 'Maják', 'Perla', 'Kotva', 'Jiskra', 'Vrtulka', 'Mušlík', 'Kompas', 'Vlnka'];

  // Text od hráčů: bez řídicích a neviditelných znaků, s pevnou délkou
  function cleanText(t, max) {
    if (typeof t !== 'string') return '';
    const s = t.slice(0, max * 4).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ');
    return Array.from(s.replace(/\s+/g, ' ').trim()).slice(0, max).join('');
  }
  // ---------- slušný chat ----------
  // Hrají děti, často s cizími lidmi: sprostá slova a nadávky se nahradí hvězdičkami, telefon, e-mail a odkaz tečkami.
  // Slova se porovnávají bez diakritiky, bez zdvojených písmen a s číslicemi místo písmen (k0k0t). Není to neprůstřelné,
  // proto jde hráče i ztlumit (game.js). Nové slovo = kousek do RUDE, test hlídá, že nezakryje běžný text hry.
  const RUDE = new RegExp('^(?:' + [
    'kokot', 'kurv', 'pic(?:[aeiou]|us.*|ov.*)$', '(?:vy|za|po|od|do|na|roz|pro|pre|u|o|s|z)?(?:jeb|mrd)', '(?:vy|za|po|na|pro|pre|u)?(?:srat|sral|srac|sran|seru$|sere)',
    'kund[aeouy]$', 'cura[kc]', 'cubk', 'devk[aouy]$', 'buzerant', 'buzn', 'negr', 'nig(?:er|a)', 'fuck', 'shit', 'bitch', 'cunt', 'ashole', 'whore', 'porno?$',
    'debil', 'idiot', 'kreten', 'retard', 'dement[ei]?$', 'hov(?:no|na|en)$', 'chcipni', 'zdochni', 'kys$',
  ].join('|') + ')');
  const SPELL = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
  const rude = (w) => RUDE.test(w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[013457@$]/g, (c) => SPELL[c]).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1'));
  const CONTACT = /(?:https?:\/\/|www\.)\S+|[^\s@]+@[^\s@]+\.[^\s@]+|\+?\d(?:[\s./-]?\d){8,}/giu;
  const HURT = /(?:zab[ií](?:j|jte|te)?|ob[eě]s)\s+s[ae](?![\p{L}])/giu;      // „zab*j se“ není legrace
  const SPACED = /(?<![\p{L}\p{N}])(?:[\p{L}\p{N}@$][^\p{L}\p{N}@$]+){3,}[\p{L}\p{N}@$](?![\p{L}\p{N}])/gu;   // k u r v a
  function cleanChat(t, max) {
    return Array.from(cleanText(t, max).replace(CONTACT, '•••').replace(HURT, '***')
      .replace(SPACED, (s) => (rude(s) ? '***' : s)).replace(/[\p{L}\p{N}@$]+/gu, (w) => (rude(w) ? '***' : w))).slice(0, max).join('');
  }
  // Přezdívka se sprostým slovem se nahradí celá
  function cleanName(t) {
    const s = cleanText(t, 12);
    return s && cleanChat(s, 12) === s ? s : 'Robot';
  }
  function cleanLook(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { name: cleanName(src.name) };
    for (const key in LOOK) {
      const v = src[key];
      out[key] = Number.isInteger(v) && v >= 0 && v < LOOK[key].length ? v : 0;
    }
    return out;
  }
  function cleanSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}, out = {};
    for (const s of SETTINGS) {
      const v = typeof src[s.key] === 'number' && Number.isFinite(src[s.key]) ? src[s.key] : s.def;
      const steps = Math.round((Math.max(s.min, Math.min(s.max, v)) - s.min) / s.step);
      out[s.key] = Math.min(s.max, +(s.min + steps * s.step).toFixed(2));
    }
    return out;
  }

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // Nikdy nerozdá tolik sabotérů, aby hra hned skončila.
  const maxSaboteurs = (n) => Math.max(1, Math.floor((n - 1) / 2));

  // Vrátí { idHráče: role }. forced = { id, role } jen pro trénink s boty.
  function dealRoles(ids, settings, rng, forced) {
    rng = rng || Math.random;
    const n = ids.length, s = settings;
    if (s.mode === 1 || s.mode === 2) {                     // módy bez tajných rolí
      const nHunt = s.mode === 1 ? Math.min(s.saboteurs, maxSaboteurs(n)) : 0;
      const deck = shuffle(ids.map((_, i) => (s.mode === 2 ? 'fighter' : i < nHunt ? 'hunter' : 'hider')), rng), out = {};
      if (forced && roleMode(forced.role) === s.mode && ids.includes(forced.id)) {
        const me = ids.indexOf(forced.id), at = deck.indexOf(forced.role);
        if (at >= 0) [deck[me], deck[at]] = [deck[at], deck[me]];
      }
      ids.forEach((id, i) => { out[id] = deck[i]; });
      return out;
    }
    if (forced && roleMode(forced.role) !== 0) forced = null;
    const cards = (list) => list.flatMap((r) => new Array(s[ROLE_KEYS[r]]).fill(r));
    const nSab = Math.min(s.saboteurs, maxSaboteurs(n));
    const sabs = shuffle(cards(['ink', 'echo']), rng).slice(0, nSab);
    while (sabs.length < nSab) sabs.push('sab');
    const solos = cards(['pearl']).slice(0, Math.max(0, n - nSab - 2));
    const nCrew = n - nSab - solos.length;
    const crew = shuffle(cards(['sonar', 'mech', 'keeper', 'bio']), rng).slice(0, nCrew);
    while (crew.length < nCrew) crew.push('crew');
    const deck = shuffle([...sabs, ...solos, ...crew], rng), out = {};
    if (forced && ROLES[forced.role] && ids.includes(forced.id)) {
      let at = deck.indexOf(forced.role);
      if (at < 0) {
        const team = ROLES[forced.role].team === 'sab' ? 'sab' : 'crew';
        at = deck.findIndex((r) => ROLES[r].team === team);
        deck[at] = forced.role;
      }
      const me = ids.indexOf(forced.id);
      [deck[me], deck[at]] = [deck[at], deck[me]];
    }
    ids.forEach((id, i) => { out[id] = deck[i]; });
    return out;
  }

  // ---------- vlastní módy hráčů (okénko „+ Kód“) ----------
  // Kód běží odděleně (mods.js) a vrátí jen popis módu. Tady se z něj vezme
  // jen to, co hra zná, a všechno se omezí. Vlastní role mají klíč 'm_' + id.
  const MOD_HOOKS = ['start', 'tick', 'kill', 'ability', 'task', 'end'];
  const MOD_TEAMS = ['crew', 'sab', 'solo'];
  const clampNum = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);
  function cleanRoleInfo(src) {
    const r = src && typeof src === 'object' ? src : {};
    return {
      name: cleanText(r.name, 20) || 'Vlastní role',
      desc: cleanText(r.desc, 160),
      team: MOD_TEAMS.includes(r.team) ? r.team : 'crew',
      color: Number.isInteger(r.color) && r.color >= 0 && r.color <= 0xffffff ? r.color : 0xffffff,
      icon: typeof r.icon === 'string' && /^[a-z0-9-]{1,20}$/.test(r.icon) ? r.icon : 'star',
      ability: cleanText(r.ability, 16),
    };
  }
  function cleanMod(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const settings = {};
    const rawSet = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    for (const s of SETTINGS) {
      if (s.key !== 'mode' && s.key !== 'public' && Object.hasOwn(rawSet, s.key) && typeof rawSet[s.key] === 'number' && Number.isFinite(rawSet[s.key])) settings[s.key] = rawSet[s.key];
    }
    const seen = new Set(), roles = [];
    for (const r of Array.isArray(raw.roles) ? raw.roles.slice(0, 6) : []) {
      if (!r || typeof r !== 'object') continue;
      const id = String(r.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const info = cleanRoleInfo(r);
      roles.push({
        key: 'm_' + id, ...info,
        count: Math.round(clampNum(r.count, 0, 3, 1)),
        abilityCd: info.ability ? Math.round(clampNum(r.abilityCd, 3, 120, 20)) : 0,
        speed: clampNum(r.speed, 0.5, 2, 1),
      });
    }
    return {
      name: cleanText(raw.name, 30) || 'Vlastní mód',
      desc: cleanText(raw.desc, 200),
      base: raw.base === 1 || raw.base === 2 ? raw.base : 0,
      settings, roles,
      hooks: MOD_HOOKS.filter((h) => Array.isArray(raw.hooks) && raw.hooks.includes(h)),
    };
  }
  // Nastavení kola s módem: základ z přípravny, přes něj nastavení módu
  const modSettings = (settings, mod) => (mod ? cleanSettings({ ...settings, ...mod.settings, mode: mod.base }) : settings);

  // ---------- přehrání kola (zprávy 'rp' od hostitele, až po konci kola) ----------
  // Části přijdou ze sítě: složí se a zkontroluje se každé číslo i text. Cokoli divného = celé se zahodí.
  const RP = { parts: 40, frames: 600, events: 800, players: 10 };
  const RP_KINDS = ['z', 'm', 'c', 'v', 's', 'f', 'l', 'e'];
  const RP_SABS = ['lights', 'flood', 'noise'];
  const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  // parts = zprávy 'rp' seřazené podle i. Vrátí { map, mode, len, dt, ps: [{ id, name, color, role }], fr, ev }, nebo null.
  function cleanReplay(parts) {
    if (!Array.isArray(parts) || !parts.length || parts.length > RP.parts) return null;
    const n = parts.length, ev = [], fr = [];
    let head = null;
    for (let i = 0; i < n; i++) {
      const p = parts[i];
      if (!p || typeof p !== 'object' || p.i !== i || p.n !== n) return null;
      if (i === 0) head = Object.hasOwn(p, 'h') && p.h && typeof p.h === 'object' ? p.h : null;
      for (const [key, out, max] of [['ev', ev, RP.events], ['fr', fr, RP.frames]]) {
        if (!Object.hasOwn(p, key)) continue;
        if (!Array.isArray(p[key]) || out.length + p[key].length > max) return null;
        out.push(...p[key]);
      }
    }
    if (!head || head.v !== 1 || !Array.isArray(head.ps) || !head.ps.length || head.ps.length > RP.players) return null;
    const len = head.len, np = head.ps.length;
    if (typeof len !== 'number' || !Number.isFinite(len) || len < 0 || len > 36000 || !int(head.dt, 1, 64) || !int(head.mode, 0, 2)
      || typeof head.map !== 'string' || head.map.length > 40) return null;
    const ps = [];
    for (const q of head.ps) {
      if (!Array.isArray(q) || typeof q[0] !== 'string' || !q[0] || q[0].length > 24 || !int(q[2], 0, COLORS.length - 1)
        || typeof q[3] !== 'string' || !/^[a-z][a-z0-9_]{0,23}$/.test(q[3])) return null;
      ps.push({ id: q[0], name: cleanText(q[1], 12) || 'Robot', color: q[2], role: q[3] });
    }
    // Snímek: za každého robota patro, x·2, z·2 (stanice má 60 × 38 m) a stav 0–2
    const frames = [];
    for (const f of fr) {
      if (!Array.isArray(f) || f.length !== np * 4) return null;
      for (let j = 0; j < f.length; j += 4) {
        if (!int(f[j], -1, 2) || !int(f[j + 1], -80, 80) || !int(f[j + 2], -60, 60) || !int(f[j + 3], 0, 2)) return null;
      }
      frames.push(f.slice());
    }
    if (!frames.length) return null;
    const who = (v, min) => int(v, min, np - 1);
    const events = [];
    for (const e of ev) {
      if (!Array.isArray(e) || typeof e[0] !== 'number' || !Number.isFinite(e[0]) || e[0] < 0 || e[0] > len + 1 || !RP_KINDS.includes(e[1])) return null;
      const k = e[1], a = e.slice(2, 7);
      let row = null;
      if (k === 'z' && who(a[0], -1) && who(a[1], 0) && int(a[2], -1, 2) && int(a[3], -80, 80) && int(a[4], -60, 60)) row = a.slice(0, 5);
      else if (k === 'm' && who(a[0], 0) && who(a[1], -1)) row = a.slice(0, 2);
      else if (k === 'c' && who(a[0], 0)) row = [a[0], cleanText(a[1], 100), cleanText(a[2], 30)];
      else if (k === 'v' && who(a[0], -2)) row = [a[0]];
      else if ((k === 's' || k === 'f') && RP_SABS.includes(a[0])) row = [a[0]];
      else if (k === 'l' && who(a[0], 0)) row = [a[0]];
      else if (k === 'e') row = [cleanText(a[0], 120)];
      if (!row) return null;
      events.push([e[0], k, ...row]);
    }
    return { map: head.map, mode: head.mode, len, dt: head.dt, ps, fr: frames, ev: events };
  }

  const api = {
    PROTOCOL: 5, MIN_PLAYERS: 4, ROLES, SETTINGS, ROLE_KEYS, PRESETS, LOOK, BOT_NAMES, MODES, WEAPONS, MOD_HOOKS,
    AWARDS, DIVES, awardText, dailyDive, cleanChat, cleanName,
    cleanText, cleanLook, cleanSettings, dealRoles, shuffle, maxSaboteurs, roleMode, cleanMod, cleanRoleInfo, modSettings, cleanReplay,
  };
  root.H9 = Object.assign(root.H9 || {}, { cfg: api });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
