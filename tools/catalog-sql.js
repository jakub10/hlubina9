// Vytvoří supabase/catalog.sql z js/catalog.js. Spusť ve složce hlubina9:
//   node tools/catalog-sql.js
// Výsledek jde spustit v Supabase kolikrát chceš (přepíše ceny a pravidla).
// Věc smazaná z katalogu se v databázi nesmaže, aby hráči o nic nepřišli.
'use strict';
const fs = require('fs'), path = require('path');
const cat = require('../js/catalog.js');

function build() {
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const items = [
    ...cat.SHOP.map((it) => [it.id, int(it.bubbles), int(it.scans), 0]),
    ...cat.REWARDS.map((it) => [it.id, 0, 0, int(it.photos)]),
  ];
  const rules = Object.entries(cat.RULES);
  return [
    '-- VYTVOŘENO z js/catalog.js příkazem `node tools/catalog-sql.js`. Ručně neupravuj.',
    'insert into public.shop_items (id, bubbles, scans, photos) values',
    items.map((r) => '  (' + q(r[0]) + ', ' + r.slice(1).join(', ') + ')').join(',\n'),
    'on conflict (id) do update set bubbles = excluded.bubbles, scans = excluded.scans, photos = excluded.photos;',
    '',
    'insert into public.game_rules (key, value) values',
    rules.map(([k, v]) => '  (' + q(k) + ', ' + int(v) + ')').join(',\n'),
    'on conflict (key) do update set value = excluded.value;',
    '',
  ].join('\n');
}

module.exports = { build };
if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, '..', 'supabase', 'catalog.sql'), build());
  console.log('supabase/catalog.sql je hotový');
}
