-- Zkouska kanalu mistnosti NANECISTO. Spousti se ZA migraci 008 v jednom dotazu.
-- Na konci vzdy vyhodi chybu "NANECISTO ...", takze Postgres vrati VSECHNO zpet.
-- Ocekavany vysledek: anon a anonymni ucet odmitnuti (42501), prihlaseny posle
-- i uvidi zpravu, anon nevidi nic a zadne pravidlo neni pro roli anon.
do $test$
declare
  rep text := '';
  n integer;
begin
  perform set_config('realtime.topic', 'room-ABCDEF', true);

  -- neprihlaseny hrac
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('room-ABCDEF', 'broadcast', 'sig', '{}'::jsonb, true);
    rep := rep || ' ANON_POSLAL!';
  exception when others then rep := rep || ' anon=' || sqlstate;
  end;
  execute 'reset role';

  -- anonymni ucet (Supabase anonymous sign-in)
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'is_anonymous', true)::text, true);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('room-ABCDEF', 'broadcast', 'sig', '{}'::jsonb, true);
    rep := rep || ' ANONYMNI_POSLAL!';
  exception when others then rep := rep || ' anonymni=' || sqlstate;
  end;
  execute 'reset role';

  -- prihlaseny hrac smi poslat i cist, ale jen v kanalu mistnosti
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'is_anonymous', false)::text, true);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('room-ABCDEF', 'broadcast', 'sig', '{}'::jsonb, true);
    rep := rep || ' prihlaseny_poslal';
  exception when others then rep := rep || ' PRIHLASENY_ODMITNUT=' || sqlstate || ' ' || sqlerrm;
  end;
  select count(*) into n from realtime.messages where topic = 'room-ABCDEF';
  rep := rep || ' prihlaseny_vidi=' || n;
  perform set_config('realtime.topic', 'jiny-kanal', true);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('jiny-kanal', 'broadcast', 'sig', '{}'::jsonb, true);
    rep := rep || ' CIZI_KANAL_PROSEL!';
  exception when others then rep := rep || ' cizi_kanal=' || sqlstate;
  end;
  perform set_config('realtime.topic', 'room-ABCDEF', true);
  execute 'reset role';

  -- neprihlaseny nevidi nic
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from realtime.messages where topic = 'room-ABCDEF';
  rep := rep || ' anon_vidi=' || n;
  execute 'reset role';

  select count(*) into n from pg_policies
  where schemaname = 'realtime' and tablename = 'messages' and 'anon' = any(roles);
  rep := rep || ' pravidla_pro_anon=' || n;

  raise exception 'NANECISTO:%', rep;
end
$test$;
