-- VYTVOŘENO z js/catalog.js příkazem `node tools/catalog-sql.js`. Ručně neupravuj.
insert into public.shop_items (id, bubbles, scans, photos) values
  ('mark-fish', 15, 0, 0),
  ('mark-crab', 15, 0, 0),
  ('mark-octo', 15, 0, 0),
  ('glow-teal', 25, 2, 0),
  ('glow-pink', 25, 2, 0),
  ('pattern-scales', 35, 4, 0),
  ('pattern-marble', 35, 4, 0),
  ('color-midnight', 45, 5, 0),
  ('hat-claws', 60, 6, 0),
  ('hat-captain', 80, 8, 0),
  ('hat-tentacles', 100, 10, 0),
  ('hat-lantern', 0, 0, 1),
  ('glow-rainbow', 0, 0, 3),
  ('pattern-stars', 0, 0, 6),
  ('color-gold', 0, 0, 10),
  ('hat-pearl', 0, 0, 15)
on conflict (id) do update set bubbles = excluded.bubbles, scans = excluded.scans, photos = excluded.photos;

insert into public.game_rules (key, value) values
  ('win_online', 10),
  ('win_solo', 5),
  ('scans_per_round', 3),
  ('photos_per_round', 1)
on conflict (key) do update set value = excluded.value;
