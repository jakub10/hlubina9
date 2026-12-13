-- Jednorázově: připojit STARÝ účet ve hře (z doby přihlášení e-mailem) k účtu v Kamosféře.
-- Pak se hráč přihlásí přes Kamosféru rovnou do starého účtu a nic neztratí
-- (přezdívka, bubliny, sbírka, kamarádi, výsledky).
--
-- Spouští se AŽ PO migraci 006 a po přidání poskytovatele custom:kamosfera.
--
-- 1) V Supabase KAMOSFÉRY (SQL editor) zjistit identifikátor účtu:
--      select id from auth.users where email = '<e-mail v Kamosféře>';
-- 2) V Supabase HRY zjistit starý účet:
--      select u.id, p.nick from auth.users u join public.profiles p on p.id = u.id;
-- 3) Doplnit oba identifikátory níž a spustit v Supabase HRY.
--    Když už se hráč přes Kamosféru jednou přihlásil a vznikl mu nový prázdný
--    účet, funkce skončí chybou. Ten nový účet je potřeba nejdřív smazat.

do $presun$
declare
  stary uuid := '00000000-0000-0000-0000-000000000000';   -- účet ve hře (auth.users.id)
  kamo  uuid := '00000000-0000-0000-0000-000000000000';   -- účet v Kamosféře (auth.users.id tam)
begin
  if not exists (select 1 from auth.users where id = stary) then
    raise exception 'Starý účet ve hře neexistuje.';
  end if;
  if exists (select 1 from auth.identities where provider = 'custom:kamosfera' and provider_id = kamo::text) then
    raise exception 'Tenhle účet z Kamosféry už je připojený k jinému účtu ve hře.';
  end if;
  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
  values (kamo::text, stary, jsonb_build_object('sub', kamo::text), 'custom:kamosfera', now(), now());
end;
$presun$;
