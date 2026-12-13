-- Zkouška odměn a obchodu NANEČISTO. Spouští se ZA migracemi a catalog.sql v jednom
-- dotazu. Na konci vždy vyhodí chybu "ZPRÁVA ...", takže Postgres vrátí VŠECHNO zpět
-- (i migrace) a v chybě je vidět výsledek. V databázi tedy nic nezůstane.
do $test$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  r jsonb;
  n integer;
  rep text := '';
begin
  insert into auth.users (id, email, aud, role)
  values (u1, 'h9-test-1@test.invalid', 'authenticated', 'authenticated'),
         (u2, 'h9-test-2@test.invalid', 'authenticated', 'authenticated');
  insert into public.shop_items (id, bubbles, scans) values ('test-cheap', 5, 1);

  -- hráč 1
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.profiles (nick, look) values ('Tester1', '{}');
  r := public.finish_round(gen_random_uuid(), 'sab', true, true, 99, 99);
  rep := rep || ' kolo1=' || coalesce(r::text, 'null');
  r := public.finish_round(gen_random_uuid(), 'crew', true, true, 1, 0);
  rep := rep || ' hned_znovu=' || coalesce(r::text, 'null');
  rep := rep || ' drahe=' || public.buy_item('hat-tentacles')::text;
  rep := rep || ' odmena=' || public.buy_item('hat-lantern')::text;
  rep := rep || ' levne=' || public.buy_item('test-cheap')::text;
  rep := rep || ' podruhe=' || public.buy_item('test-cheap')::text;
  rep := rep || ' nesmysl=' || public.buy_item('cokoliv')::text;
  begin
    update public.profiles set bubbles = 9999;
    rep := rep || ' PREPSANI_BUBLIN_PROSLO!';
  exception when others then rep := rep || ' prepsani_bublin=' || sqlstate;
  end;
  begin
    insert into public.owned (user_id, item) values (u1, 'hat-pearl');
    rep := rep || ' VLOZENI_VECI_PROSLO!';
  exception when others then rep := rep || ' vlozeni_veci=' || sqlstate;
  end;
  select count(*) into n from public.owned;
  rep := rep || ' moje_veci=' || n;

  -- hráč 2 nevidí nic z hráče 1
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles;  rep := rep || ' cizi_profily=' || n;
  select count(*) into n from public.owned;     rep := rep || ' cizi_veci=' || n;
  select count(*) into n from public.results;   rep := rep || ' cizi_vysledky=' || n;
  r := public.finish_round(gen_random_uuid(), 'crew', true, false, 0, 0);
  rep := rep || ' bez_profilu=' || coalesce(r::text, 'null');

  -- nepřihlášený
  execute 'set local role anon';
  select count(*) into n from public.shop_items; rep := rep || ' anon_katalog=' || n;
  begin
    perform public.finish_round(gen_random_uuid(), 'sab', true, true, 3, 1);
    rep := rep || ' ANON_KOLO_PROSLO!';
  exception when others then rep := rep || ' anon_kolo=' || sqlstate;
  end;
  begin
    perform 1 from public.profiles;
    rep := rep || ' ANON_PROFILY_PROSLY!';
  exception when others then rep := rep || ' anon_profily=' || sqlstate;
  end;

  raise exception 'ZPRÁVA%', rep;
end;
$test$;
