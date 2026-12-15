-- HLUBINA 9 - online hra jen pro prihlasene.
--
-- Bez uctu se hraje jen s boty. Kanal mistnosti (spojovani hracu) proto pusti
-- jen prihlaseneho hrace (ucet pres Kamosferu). Neprihlaseny (anon) ani anonymni
-- ucet se do nej nedostane. Hra to hlida i v menu (mayGoOnline v game.js), tohle
-- je zamek, ktery nejde obejit upravenou hrou.
--
-- Nahrazuje pravidla z 007_realtime_mistnosti.sql (stara migrace se nemeni).
-- Zkouska nanecisto: supabase/test-online.sql.

drop policy if exists "mistnost prijem" on realtime.messages;
drop policy if exists "mistnost odesilani" on realtime.messages;

create policy "mistnost prijem" on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) ~ '^room-[A-HJ-NP-Z2-9]{6}$'
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

create policy "mistnost odesilani" on realtime.messages
  for insert to authenticated
  with check (
    extension = 'broadcast'
    and (select realtime.topic()) ~ '^room-[A-HJ-NP-Z2-9]{6}$'
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );
