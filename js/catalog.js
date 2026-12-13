// HLUBINA 9 – obsah, který se často mění: kosmetika v obchodě, odměny za fotky,
// pravidla odměn a mořská zvířata. Bez závislostí, funguje v prohlížeči i v Node.
//
// Jak přidat novou věc:
//  1. Vzhled přidej NA KONEC seznamu v config.js (LOOK) a nakresli ho v robots.js.
//  2. Sem dej řádek do SHOP (koupí se) nebo REWARDS (dostane se za fotky).
//  3. Spusť `node tools/catalog-sql.js` a výsledný supabase/catalog.sql spusť v Supabase.
//  4. `node tests/run.js` zkontroluje, že všechno sedí.
(function (root) {
  'use strict';

  // Odměny za kolo. Databáze je bere odsud (tabulka game_rules), nikdy od hráče.
  const RULES = {
    win_online: 10,        // bublin za výhru v online hře aspoň se dvěma lidmi
    win_solo: 5,           // bublin za výhru s boty
    scans_per_round: 3,    // nejvíc skenů za kolo
    photos_per_round: 1,   // nejvíc fotek za kolo
  };

  // key = část vzhledu z config.js LOOK, i = pořadí v jejím seznamu.
  // Co tu není, je zdarma pro všechny.
  const SHOP = [
    { id: 'mark-fish', key: 'mark', i: 10, name: 'Nálepka rybka', bubbles: 15, scans: 0 },
    { id: 'mark-crab', key: 'mark', i: 11, name: 'Nálepka krab', bubbles: 15, scans: 0 },
    { id: 'mark-octo', key: 'mark', i: 12, name: 'Nálepka chobotnice', bubbles: 15, scans: 0 },
    { id: 'glow-teal', key: 'glow', i: 6, name: 'Tyrkysové světlo', bubbles: 25, scans: 2 },
    { id: 'glow-pink', key: 'glow', i: 7, name: 'Růžové světlo', bubbles: 25, scans: 2 },
    { id: 'pattern-scales', key: 'pattern', i: 5, name: 'Vzor šupiny', bubbles: 35, scans: 4 },
    { id: 'pattern-marble', key: 'pattern', i: 6, name: 'Vzor mramor', bubbles: 35, scans: 4 },
    { id: 'color-midnight', key: 'color', i: 12, name: 'Půlnoční tělo', bubbles: 45, scans: 5 },
    { id: 'hat-claws', key: 'hat', i: 7, name: 'Krabí klepeta', bubbles: 60, scans: 6 },
    { id: 'hat-captain', key: 'hat', i: 8, name: 'Kapitánská čepice', bubbles: 80, scans: 8 },
    { id: 'hat-tentacles', key: 'hat', i: 9, name: 'Chapadla', bubbles: 100, scans: 10 },
  ];
  // Za fotky vzácných ryb. Fotky se neutrácejí, odměna se odemkne sama.
  const REWARDS = [
    { id: 'hat-lantern', key: 'hat', i: 10, name: 'Světélko lampovníka', photos: 1 },
    { id: 'glow-rainbow', key: 'glow', i: 8, name: 'Duhové světlo', photos: 3 },
    { id: 'pattern-stars', key: 'pattern', i: 7, name: 'Vzor hvězdná noc', photos: 6 },
    { id: 'color-gold', key: 'color', i: 13, name: 'Zlaté tělo', photos: 10 },
    { id: 'hat-pearl', key: 'hat', i: 11, name: 'Perlová koruna', photos: 15 },
  ];

  // Zvířata u oken stanice. shape = funkce v sea.js, rare = jen na fotku.
  // hold = jak dlouho musí být v hledáčku, aim = největší odchylka ve stupních.
  const CREATURES = [
    { id: 'jelly', name: 'Medúza', shape: 'jelly', color: 0xff8fd0, hold: 1.2, aim: 7 },
    { id: 'crab', name: 'Krab hlubinný', shape: 'crab', color: 0xff7a4d, hold: 1.2, aim: 7 },
    { id: 'star', name: 'Hvězdice', shape: 'star', color: 0xffc94d, hold: 1.2, aim: 7 },
    { id: 'octo', name: 'Chobotnice', shape: 'octo', color: 0xb58cff, hold: 1.4, aim: 6 },
    { id: 'urchin', name: 'Ježovka', shape: 'urchin', color: 0x3ff0d0, hold: 1.2, aim: 7 },
    { id: 'horse', name: 'Mořský koník', shape: 'horse', color: 0xffe07a, hold: 1.4, aim: 6 },
    { id: 'lantern', name: 'Lampovník', shape: 'lantern', color: 0x2a3d4f, rare: true, hold: 2, aim: 5 },
    { id: 'ribbon', name: 'Stužková ryba', shape: 'ribbon', color: 0xd8e8ff, rare: true, hold: 2, aim: 5 },
  ];
  // Jak často se ukáže vzácná ryba: šance za kolo, kdy nejdřív a jak dlouho zůstane (s).
  // again = za kolik sekund přijde znovu, když ji nikdo nevyfotil
  const RARE = { chance: 1, after: [30, 100], stay: 40, again: 70 };
  // Pozorovací modul: kyslík (s), doplnění po vystoupení (s), dosah od stanice (m), rychlost (m/s)
  const POD = { oxygen: 25, refill: 30, range: 18, speed: 3.6 };

  const ITEMS = [...SHOP, ...REWARDS];
  const byLook = new Map(ITEMS.map((it) => [it.key + ':' + it.i, it]));
  // Vrátí věc z katalogu pro danou část vzhledu, nebo null (= zdarma)
  const itemFor = (key, i) => byLook.get(key + ':' + i) || null;
  // Vzhled, ve kterém se nahradí věci, které hráč nemá, výchozími.
  function allowedLook(look, owned) {
    const out = { ...look };
    for (const key of ['color', 'glow', 'trim', 'pattern', 'hat', 'mark']) {
      const it = itemFor(key, out[key]);
      if (it && !(owned && owned.has(it.id))) out[key] = 0;
    }
    return out;
  }

  const api = { RULES, SHOP, REWARDS, ITEMS, CREATURES, RARE, POD, itemFor, allowedLook };
  root.H9 = Object.assign(root.H9 || {}, { catalog: api });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
