-- HLUBINA 9 - pravidla pro spojovani hracu (Realtime).
--
-- Pri stehovani databaze do noveho projektu (prosinec 2026) se ztratila
-- pravidla z migrace 001_zaklad.sql pro realtime.messages. Ochrana (RLS) tam
-- zustala zapnuta, ale pravidel bylo nula, takze kanal mistnosti nikoho
-- nepustil. Hra po 12 sekundach ceka marne a ohlasi
-- "Server pro spojovani hracu ted neodpovida. Mozna je uspany.",
-- i kdyz databaze normalne bezi. Online hra tim padem nejde zalozit.
--
-- Zneni je stejne jako v 001_zaklad.sql, jen s drop policy if exists navrch,
-- aby slo migraci spustit znovu bez chyby.
--
-- Jen kratke zpravy v kanalech mistnosti. Do databaze se neukladaji a jejich
-- obsah sifruje hra. V nastaveni Realtime musi zustat vypnute verejne kanaly.

drop policy if exists "mistnost prijem" on realtime.messages;
drop policy if exists "mistnost odesilani" on realtime.messages;

create policy "mistnost prijem" on realtime.messages
  for select to anon, authenticated
  using (extension = 'broadcast' and (select realtime.topic()) ~ '^room-[A-HJ-NP-Z2-9]{6}$');

create policy "mistnost odesilani" on realtime.messages
  for insert to anon, authenticated
  with check (extension = 'broadcast' and (select realtime.topic()) ~ '^room-[A-HJ-NP-Z2-9]{6}$');
