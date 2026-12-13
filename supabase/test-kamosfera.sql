-- Zkouška přihlášení přes Kamosféru NANEČISTO. Spouští se ZA migrací 006 v jednom dotazu.
-- Na konci vždy vyhodí chybu "ZPRÁVA ...", takže Postgres vrátí VŠECHNO zpět.
do $test$
declare
  u1 uuid := gen_random_uuid();   -- Ema (Kamosféra)
  u2 uuid := gen_random_uuid();   -- Filip (Kamosféra), Emin kámoš
  u3 uuid := gen_random_uuid();   -- Gábi (Kamosféra), tvrdí, že je Emin kámoš, ale Ema ji neuvádí
  u4 uuid := gen_random_uuid();   -- Hráč s e-mailem, bez Kamosféry
  k1 uuid := gen_random_uuid();
  k2 uuid := gen_random_uuid();
  k3 uuid := gen_random_uuid();
  n integer;
  r jsonb;
  rep text := '';
begin
  insert into auth.users (id, email, aud, role)
  values (u1, null, 'authenticated', 'authenticated'), (u2, null, 'authenticated', 'authenticated'),
         (u3, null, 'authenticated', 'authenticated'), (u4, 'h9-kamo-4@test.invalid', 'authenticated', 'authenticated');
  insert into auth.identities (provider_id, user_id, identity_data, provider)
  values (k1::text, u1, jsonb_build_object('sub', k1), 'custom:kamosfera'),
         (k2::text, u2, jsonb_build_object('sub', k2), 'custom:kamosfera'),
         (k3::text, u3, jsonb_build_object('sub', k3), 'custom:kamosfera');
  insert into public.profiles (id, nick) values (u1, 'Ema'), (u2, 'Filip'), (u3, 'Gabi'), (u4, 'Ctvrty');
  execute 'set local role authenticated';

  -- Ema: kámoši Filip; Filip ještě nehrál
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  r := public.kamosfera_sync('ema', 120, array[k2]);
  rep := rep || ' ema_pridano=' || (r->>'added');
  rep := rep || ' ema_body=' || (public.my_kamosfera()->>'points');
  rep := rep || ' hned_znovu=' || coalesce(public.kamosfera_sync('ema', 999, array[k2])->>'skipped', 'ne');
  begin
    perform 1 from public.kamosfera_links;
    rep := rep || ' PRIMY_PRISTUP_PROSEL!';
  exception when others then rep := rep || ' primo=' || sqlstate;
  end;

  -- Filip: uvede Emu -> jsou kamarádi (oba se uvedli)
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  r := public.kamosfera_sync('filip', 5, array[k1]);
  rep := rep || ' filip_pridano=' || (r->>'added');
  select count(*) into n from public.my_friends() where state = 'friend' and source = 'kamosfera';
  rep := rep || ' filip_kamaradi=' || n;

  -- Gábi tvrdí, že je Emin kámoš. Ema ji neuvádí -> kamarádi NEJSOU.
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true);
  r := public.kamosfera_sync('gabi', 0, array[k1]);
  rep := rep || ' gabi_pridano=' || (r->>'added');

  -- Hráč bez Kamosféry sync nesmí
  perform set_config('request.jwt.claims', json_build_object('sub', u4, 'role', 'authenticated')::text, true);
  begin
    perform public.kamosfera_sync('x', 1, array[k1]);
    rep := rep || ' BEZ_KAMOSFERY_PROSLO!';
  exception when others then rep := rep || ' bez_kamosfery=' || sqlstate;
  end;
  rep := rep || ' bez_kamosfery_info=' || coalesce(public.my_kamosfera()::text, 'null');

  -- Ema v Kamosféře Filipa odebere -> kamarádství z Kamosféry zmizí
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  update public.kamosfera_links set synced_at = now() - interval '1 minute' where user_id = u1;
  r := public.kamosfera_sync('ema', 120, '{}');
  rep := rep || ' ema_odebrano=' || (r->>'removed');
  select count(*) into n from public.my_friends(); rep := rep || ' ema_kamaradi=' || n;

  -- nepřihlášený nesmí nic
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  begin
    perform public.kamosfera_sync('x', 1, '{}');
    rep := rep || ' ANON_PROSEL!';
  exception when others then rep := rep || ' anon=' || sqlstate;
  end;

  raise exception 'ZPRÁVA%', rep;
end;
$test$;
