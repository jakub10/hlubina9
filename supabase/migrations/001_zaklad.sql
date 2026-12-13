-- HLUBINA 9 – databáze pro účty, statistiky, žebříček a spojování hráčů.
-- Klíč ve hře je veřejný. Data proto chrání jen práva a pravidla v tomhle souboru.

-- ---------- profily ----------
create table public.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nick text not null,
  look jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,       -- do žebříčku jen s výslovným souhlasem
  created_at timestamptz not null default now(),
  constraint nick_ok check (
    char_length(nick) between 2 and 12
    and nick = btrim(nick)
    and nick !~ '[[:cntrl:]<>@]'
    and nick !~ '[\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]'
  ),
  constraint look_ok check (jsonb_typeof(look) = 'object' and octet_length(look::text) < 500)
);
create unique index profiles_nick_key on public.profiles (lower(nick));

-- ---------- výsledky ----------
create table public.results (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  match_id uuid not null,
  role text not null,
  team text not null,
  won boolean not null,
  played_at timestamptz not null default now(),
  unique (user_id, match_id)
);
create index results_user_time on public.results (user_id, played_at desc);

alter table public.profiles enable row level security;
alter table public.results enable row level security;

-- Nejdřív všechno zakázat, pak povolit jen to, co hra potřebuje.
revoke all on public.profiles, public.results from public, anon, authenticated;
grant select on public.profiles, public.results to authenticated;
grant insert (nick, look, is_public) on public.profiles to authenticated;
grant update (nick, look, is_public) on public.profiles to authenticated;

create policy "vlastni profil cist" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "vlastni profil zalozit" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "vlastni profil upravit" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "vlastni vysledky cist" on public.results
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------- zápis výsledku ----------
-- Kolo počítá prohlížeč hostitele, takže databáze nepozná, jestli je výhra pravdivá.
-- Zapisuje ale jen přihlášenému hráči, tým určí sama a hlídá počet zápisů.
create function public.record_result(p_match uuid, p_role text, p_won boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  my_team text;
begin
  if uid is null or p_match is null or p_won is null then
    return false;
  end if;
  my_team := case
    when p_role in ('crew', 'sonar', 'mech', 'keeper', 'bio') then 'crew'
    when p_role in ('sab', 'ink', 'echo') then 'sab'
    when p_role = 'pearl' then 'solo'
  end;
  if my_team is null then
    return false;
  end if;
  -- Zámek profilu: souběžné požadavky nesmí obejít limity.
  perform 1 from public.profiles where id = uid for update;
  if not found then
    return false;
  end if;
  if exists (select 1 from public.results
             where user_id = uid and played_at > now() - interval '45 seconds')
     or (select count(*) from public.results
         where user_id = uid and played_at > now() - interval '1 day') >= 100 then
    return false;
  end if;
  insert into public.results (user_id, match_id, role, team, won)
  values (uid, p_match, p_role, my_team, p_won)
  on conflict (user_id, match_id) do nothing;
  return found;
end;
$$;

-- ---------- vlastní statistiky ----------
create function public.my_stats()
returns table (team text, games bigint, wins bigint)
language sql stable security invoker set search_path = ''
as $$
  select r.team, count(*), count(*) filter (where r.won)
  from public.results r
  where r.user_id = (select auth.uid())
  group by r.team;
$$;

-- ---------- žebříček ----------
-- Vrací jen přezdívku a součty hráčů, kteří se zveřejněním souhlasili.
create function public.leaderboard()
returns table (nick text, games bigint, wins bigint)
language sql stable security definer set search_path = ''
as $$
  select p.nick, count(*), count(*) filter (where r.won)
  from public.profiles p
  join public.results r on r.user_id = p.id
  where p.is_public
  group by p.id, p.nick
  order by 3 desc, 2 asc, p.nick
  limit 20;
$$;

-- ---------- smazání účtu ----------
-- Smaže jen přihlášeného hráče. Profil a výsledky zmizí s ním (on delete cascade).
create function public.delete_account()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.record_result(uuid, text, boolean), public.my_stats(),
  public.leaderboard(), public.delete_account() from public, anon, authenticated;
grant execute on function public.record_result(uuid, text, boolean), public.my_stats(),
  public.delete_account() to authenticated;
grant execute on function public.leaderboard() to anon, authenticated;

-- Supabase při zapnutém „Enable RLS automatically“ vytvoří tuhle funkci.
-- Je pro událostní spouštěč, přes API ji nikdo volat nemá.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- ---------- spojování hráčů ----------
-- Jen krátké zprávy v kanálech místností. Do databáze se neukládají a jejich
-- obsah šifruje hra. V nastavení Realtime je potřeba vypnout veřejné kanály.
create policy "mistnost prijem" on realtime.messages
  for select to anon, authenticated
  using (extension = 'broadcast' and (select realtime.topic()) ~ '^room-[A-HJ-NP-Z2-9]{6}$');
create policy "mistnost odesilani" on realtime.messages
  for insert to anon, authenticated
  with check (extension = 'broadcast' and (select realtime.topic()) ~ '^room-[A-HJ-NP-Z2-9]{6}$');
