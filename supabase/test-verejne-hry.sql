-- Zkouška veřejných her NANEČISTO. Spouští se ZA migrací 005 v jednom dotazu.
-- Na konci vždy vyhodí chybu "ZPRÁVA ...", takže Postgres vrátí VŠECHNO zpět.
do $test$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  n integer;
  rep text := '';
begin
  insert into auth.users (id, email, aud, role)
  values (u1, 'h9-room-1@test.invalid', 'authenticated', 'authenticated'),
         (u2, 'h9-room-2@test.invalid', 'authenticated', 'authenticated');
  insert into public.profiles (id, nick) values (u1, 'Hostitel1'), (u2, 'Hostitel2');
  execute 'set local role authenticated';

  -- hráč 1 ohlásí místnost, hned znovu se jen přeskočí, špatná data neprojdou
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  rep := rep || ' ohlaseno=' || public.announce_room('ABCDEF', 2, 8, 1, 0, 'Malá stanice', false);
  rep := rep || ' hned_znovu=' || public.announce_room('ABCDEF', 3, 8, 1, 0, 'Malá stanice', false);
  begin
    perform public.announce_room('abc', 2, 8, 1, 0, '', false);
    rep := rep || ' SPATNY_KOD_PROSEL!';
  exception when others then rep := rep || ' spatny_kod=' || sqlstate;
  end;
  begin
    perform public.announce_room('ABCDEF', 11, 8, 1, 0, '', false);
    rep := rep || ' MOC_HRACU_PROSLO!';
  exception when others then rep := rep || ' moc_hracu=' || sqlstate;
  end;
  begin
    perform 1 from public.public_rooms;
    rep := rep || ' PRIMY_PRISTUP_PROSEL!';
  exception when others then rep := rep || ' primo=' || sqlstate;
  end;

  -- hráč 2 nesmí převzít cizí kód, svou místnost ohlásit smí
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  begin
    perform public.announce_room('ABCDEF', 1, 8, 1, 0, '', false);
    rep := rep || ' CIZI_KOD_PROSEL!';
  exception when others then rep := rep || ' cizi_kod=' || sqlstate;
  end;
  rep := rep || ' druha=' || public.announce_room('GHJKLM', 1, 6, 2, 1, '', true);
  rep := rep || ' vlastni_zruseni=' || public.close_room();
  rep := rep || ' znovu_zruseni=' || public.close_room();

  -- nepřihlášený vidí seznam, ohlásit nesmí
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  select count(*) into n from public.list_rooms() where code = 'ABCDEF'; rep := rep || ' anon_seznam=' || n;
  rep := rep || ' hostitel=' || (select host from public.list_rooms() where code = 'ABCDEF');
  rep := rep || ' mapa=' || (select map from public.list_rooms() where code = 'ABCDEF');
  begin
    perform public.announce_room('NPQRST', 1, 8, 1, 0, '', false);
    rep := rep || ' ANON_OHLASIL!';
  exception when others then rep := rep || ' anon_ohlaseni=' || sqlstate;
  end;

  -- hostitel 1 zruší svou místnost
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  rep := rep || ' zruseni=' || public.close_room();
  select count(*) into n from public.list_rooms() where code = 'ABCDEF'; rep := rep || ' po_zruseni=' || n;

  raise exception 'ZPRÁVA%', rep;
end;
$test$;
