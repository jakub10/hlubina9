-- HLUBINA 9 – bubliny, skeny, fotky a obchod s kosmetikou.
-- Ceny a pravidla jsou v tabulkách shop_items a game_rules (plní je catalog.sql).
-- Hráč nikdy nepošle, kolik má dostat. Databáze to spočítá a omezí sama.

-- ---------- peněženka v profilu ----------
-- Sloupce může měnit jen databáze: hráč má právo upravit jen nick, look a is_public.
alter table public.profiles
  add column bubbles integer not null default 0 check (bubbles >= 0),
  add column scans integer not null default 0 check (scans >= 0),
  add column photos integer not null default 0 check (photos >= 0);

alter table public.results
  add column online boolean not null default true,
  add column scans smallint not null default 0,
  add column photos smallint not null default 0;

-- ---------- katalog a pravidla (veřejné, mění je jen správce) ----------
create table public.shop_items (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  bubbles integer not null default 0 check (bubbles >= 0),
  scans integer not null default 0 check (scans >= 0),
  photos integer not null default 0 check (photos >= 0)   -- > 0 = odměna za fotky, neprodává se
);
create table public.game_rules (
  key text primary key,
  value integer not null check (value >= 0)
);
create table public.owned (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item text not null references public.shop_items (id) on delete cascade,
  got_at timestamptz not null default now(),
  primary key (user_id, item)
);

alter table public.shop_items enable row level security;
alter table public.game_rules enable row level security;
alter table public.owned enable row level security;
revoke all on public.shop_items, public.game_rules, public.owned from public, anon, authenticated;
grant select on public.shop_items, public.game_rules to anon, authenticated;
grant select on public.owned to authenticated;

create policy "katalog cist" on public.shop_items for select to anon, authenticated using (true);
create policy "pravidla cist" on public.game_rules for select to anon, authenticated using (true);
create policy "vlastni veci cist" on public.owned
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------- konec kola ----------
-- Zapíše výsledek a připíše odměny podle game_rules. Skeny a fotky posílá hra
-- hráče, proto jsou shora omezené a navíc platí limit 1 kolo za 45 s a 100 za den.
create function public.finish_round(p_match uuid, p_role text, p_won boolean,
  p_online boolean, p_scans integer, p_photos integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  my_team text;
  r_scans integer;
  r_photos integer;
  r_bubbles integer;
  wallet record;
  unlocked text[];
begin
  if uid is null or p_match is null or p_won is null or p_online is null then
    return null;
  end if;
  my_team := case
    when p_role in ('crew', 'sonar', 'mech', 'keeper', 'bio') then 'crew'
    when p_role in ('sab', 'ink', 'echo') then 'sab'
    when p_role = 'pearl' then 'solo'
  end;
  if my_team is null then
    return null;
  end if;
  perform 1 from public.profiles where id = uid for update;
  if not found then
    return null;
  end if;
  if exists (select 1 from public.results
             where user_id = uid and played_at > now() - interval '45 seconds')
     or (select count(*) from public.results
         where user_id = uid and played_at > now() - interval '1 day') >= 100 then
    return null;
  end if;

  r_scans := least(greatest(coalesce(p_scans, 0), 0),
    coalesce((select value from public.game_rules where key = 'scans_per_round'), 0));
  r_photos := least(greatest(coalesce(p_photos, 0), 0),
    coalesce((select value from public.game_rules where key = 'photos_per_round'), 0));
  r_bubbles := case when not p_won then 0
    else coalesce((select value from public.game_rules
                   where key = case when p_online then 'win_online' else 'win_solo' end), 0) end;

  insert into public.results (user_id, match_id, role, team, won, online, scans, photos)
  values (uid, p_match, p_role, my_team, p_won, p_online, r_scans, r_photos)
  on conflict (user_id, match_id) do nothing;
  if not found then
    return null;
  end if;

  update public.profiles
  set bubbles = bubbles + r_bubbles, scans = scans + r_scans, photos = photos + r_photos
  where id = uid
  returning bubbles, scans, photos into wallet;

  -- Odměny za fotky se odemknou samy
  with fresh as (
    insert into public.owned (user_id, item)
    select uid, s.id from public.shop_items s
    where s.photos > 0 and s.photos <= wallet.photos
    on conflict do nothing
    returning item
  )
  select coalesce(array_agg(item), '{}') into unlocked from fresh;

  return jsonb_build_object('bubbles', wallet.bubbles, 'scans', wallet.scans, 'photos', wallet.photos,
    'got_bubbles', r_bubbles, 'got_scans', r_scans, 'got_photos', r_photos, 'unlocked', to_jsonb(unlocked));
end;
$$;

-- Starší verze hry volala record_result. Zůstává, ale jen jako online kolo bez skenů.
create or replace function public.record_result(p_match uuid, p_role text, p_won boolean)
returns boolean
language sql security definer set search_path = ''
as $$
  select public.finish_round(p_match, p_role, p_won, true, 0, 0) is not null;
$$;

-- ---------- nákup ----------
create function public.buy_item(p_item text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  it public.shop_items;
  wallet record;
begin
  if uid is null or p_item is null then
    return jsonb_build_object('error', 'login');
  end if;
  select * into it from public.shop_items where id = p_item;
  if not found then
    return jsonb_build_object('error', 'unknown');
  end if;
  select bubbles, scans, photos into wallet from public.profiles where id = uid for update;
  if not found then
    return jsonb_build_object('error', 'profile');
  end if;
  if exists (select 1 from public.owned where user_id = uid and item = p_item) then
    return jsonb_build_object('error', 'owned');
  end if;
  if it.photos > 0 then
    -- Odměna: nekupuje se, jen se vyzvedne, když je fotek dost
    if wallet.photos < it.photos then
      return jsonb_build_object('error', 'photos');
    end if;
  elsif wallet.bubbles < it.bubbles or wallet.scans < it.scans then
    return jsonb_build_object('error', 'poor');
  else
    update public.profiles set bubbles = bubbles - it.bubbles, scans = scans - it.scans
    where id = uid returning bubbles, scans, photos into wallet;
  end if;
  insert into public.owned (user_id, item) values (uid, p_item);
  return jsonb_build_object('bubbles', wallet.bubbles, 'scans', wallet.scans, 'photos', wallet.photos, 'item', p_item);
end;
$$;

-- ---------- statistiky a žebříček jen z online kol ----------
create or replace function public.my_stats()
returns table (team text, games bigint, wins bigint)
language sql stable security invoker set search_path = ''
as $$
  select r.team, count(*), count(*) filter (where r.won)
  from public.results r
  where r.user_id = (select auth.uid()) and r.online
  group by r.team;
$$;

create or replace function public.leaderboard()
returns table (nick text, games bigint, wins bigint)
language sql stable security definer set search_path = ''
as $$
  select p.nick, count(*), count(*) filter (where r.won)
  from public.profiles p
  join public.results r on r.user_id = p.id
  where p.is_public and r.online
  group by p.id, p.nick
  order by 3 desc, 2 asc, p.nick
  limit 20;
$$;

revoke all on function public.finish_round(uuid, text, boolean, boolean, integer, integer),
  public.buy_item(text) from public, anon, authenticated;
grant execute on function public.finish_round(uuid, text, boolean, boolean, integer, integer),
  public.buy_item(text) to authenticated;
-- create or replace zachová práva, ale pro jistotu znovu:
revoke all on function public.record_result(uuid, text, boolean), public.my_stats(), public.leaderboard()
  from public, anon, authenticated;
grant execute on function public.record_result(uuid, text, boolean), public.my_stats() to authenticated;
grant execute on function public.leaderboard() to anon, authenticated;
