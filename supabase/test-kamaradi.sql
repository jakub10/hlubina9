-- Zkouška kamarádů a pozvánek NANEČISTO. Spouští se ZA migrací 003 v jednom dotazu.
-- Na konci vždy vyhodí chybu "ZPRÁVA ...", takže Postgres vrátí VŠECHNO zpět.
do $test$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  u3 uuid := gen_random_uuid();
  n integer;
  rep text := '';
begin
  insert into auth.users (id, email, aud, role)
  values (u1, 'h9-test-1@test.invalid', 'authenticated', 'authenticated'),
         (u2, 'h9-test-2@test.invalid', 'authenticated', 'authenticated'),
         (u3, 'h9-test-3@test.invalid', 'authenticated', 'authenticated');
  insert into public.profiles (id, nick) values (u1, 'Kamos1'), (u2, 'Kamos2'), (u3, 'Kamos3');
  execute 'set local role authenticated';

  -- hráč 1 pošle žádost hráči 2, zkusí sebe a neexistujícího
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  rep := rep || ' zadost=' || public.add_friend('kamos2');
  rep := rep || ' sebe=' || public.add_friend('Kamos1');
  rep := rep || ' nikdo=' || public.add_friend('NeniTu');
  rep := rep || ' pozvat_necizi=' || public.invite_friend(u2, 'ABC123');
  begin
    perform 1 from public.friends;
    rep := rep || ' PRIMY_PRISTUP_PROSEL!';
  exception when others then rep := rep || ' primo=' || sqlstate;
  end;
  select count(*) into n from public.my_friends() where state = 'outgoing'; rep := rep || ' moje_odchozi=' || n;

  -- hráč 3 nesmí přijmout cizí žádost
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true);
  rep := rep || ' cizi_prijeti=' || public.answer_friend(u1, true);
  select count(*) into n from public.my_friends(); rep := rep || ' treti_vidi=' || n;

  -- hráč 2 přijme
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_friends() where state = 'incoming'; rep := rep || ' prichozi=' || n;
  rep := rep || ' prijeti=' || public.answer_friend(u1, true);

  -- hráč 1 pozve hráče 2
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  rep := rep || ' spatny_kod=' || public.invite_friend(u2, 'x<script>');
  rep := rep || ' pozvanka=' || public.invite_friend(u2, 'ABC123');
  rep := rep || ' hned_znovu=' || public.invite_friend(u2, 'ABC123');
  rep := rep || ' pozvat_tretiho=' || public.invite_friend(u3, 'ABC123');

  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_invites(); rep := rep || ' treti_pozvanky=' || n;

  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_invites() where code = 'ABC123'; rep := rep || ' moje_pozvanky=' || n;
  rep := rep || ' zruseni=' || public.remove_friend(u1);
  select count(*) into n from public.my_invites(); rep := rep || ' po_zruseni=' || n;
  rep := rep || ' kolo_lovec=' || coalesce((public.finish_round(gen_random_uuid(), 'hunter', true, true, 0, 0) ->> 'got_bubbles'), 'null');

  execute 'set local role anon';
  begin
    perform public.my_friends();
    rep := rep || ' ANON_PROSEL!';
  exception when others then rep := rep || ' anon=' || sqlstate;
  end;

  raise exception 'ZPRÁVA%', rep;
end;
$test$;
