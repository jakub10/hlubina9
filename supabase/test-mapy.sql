-- Zkouška vlastních map NANEČISTO. Spouští se ZA migrací 004 v jednom dotazu.
-- Na konci vždy vyhodí chybu "ZPRÁVA ...", takže Postgres vrátí VŠECHNO zpět.
do $test$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  m1 bigint;
  n integer;
  rep text := '';
  good jsonb := '{"v": 1, "name": "Zkušební mapa", "rooms": [{"n": "A", "c": 0, "t": "r"}], "g": ["", ""]}';
begin
  insert into auth.users (id, email, aud, role)
  values (u1, 'h9-map-1@test.invalid', 'authenticated', 'authenticated'),
         (u2, 'h9-map-2@test.invalid', 'authenticated', 'authenticated');
  insert into public.profiles (id, nick) values (u1, 'Mapar1'), (u2, 'Mapar2');
  execute 'set local role authenticated';

  -- hráč 1 zveřejní mapu, hned druhou nesmí, špatnou taky ne
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  m1 := public.publish_map(good);
  rep := rep || ' zverejneno=' || (m1 is not null);
  begin
    perform public.publish_map(good);
    rep := rep || ' HNED_ZNOVU_PROSLO!';
  exception when others then rep := rep || ' hned_znovu=' || sqlstate;
  end;
  begin
    perform public.publish_map('{"v": 2}'::jsonb);
    rep := rep || ' SPATNA_PROSLA!';
  exception when others then rep := rep || ' spatna=' || sqlstate;
  end;
  begin
    perform public.rate_map(m1, 5);
    rep := rep || ' VLASTNI_HODNOCENI_PROSLO!';
  exception when others then rep := rep || ' vlastni=' || sqlstate;
  end;
  begin
    perform 1 from public.maps;
    rep := rep || ' PRIMY_PRISTUP_PROSEL!';
  exception when others then rep := rep || ' primo=' || sqlstate;
  end;

  -- hráč 2 hodnotí, změní hodnocení, nesmí smazat cizí mapu
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  rep := rep || ' hodnoceni=' || public.rate_map(m1, 2);
  rep := rep || ' zmena=' || public.rate_map(m1, 4);
  begin
    perform public.rate_map(m1, 9);
    rep := rep || ' DEVET_PROSLO!';
  exception when others then rep := rep || ' devet=' || sqlstate;
  end;
  select votes into n from public.list_maps('top') where id = m1; rep := rep || ' hlasu=' || n;
  rep := rep || ' moje_hvezdy=' || (select my_stars from public.list_maps('new') where id = m1);
  rep := rep || ' cizi_smazani=' || public.delete_map(m1);
  select count(*) into n from public.list_maps('mine'); rep := rep || ' moje_mapy=' || n;

  -- nepřihlášený smí seznam a stažení, ne zveřejnění
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  select count(*) into n from public.list_maps('new') where id = m1; rep := rep || ' anon_seznam=' || n;
  rep := rep || ' anon_stazeni=' || ((public.get_map(m1) ->> 'name') = 'Zkušební mapa');
  begin
    perform public.publish_map(good);
    rep := rep || ' ANON_ZVEREJNIL!';
  exception when others then rep := rep || ' anon_zverejneni=' || sqlstate;
  end;

  -- autor smaže svou mapu
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  rep := rep || ' smazani=' || public.delete_map(m1);
  rep := rep || ' po_smazani=' || coalesce(public.get_map(m1)::text, 'null');

  raise exception 'ZPRÁVA%', rep;
end;
$test$;
