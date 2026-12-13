-- HLUBINA 9 – přihlášení přes Kamosféru: kámoši a body z Kamosféry.
--
-- Přihlášení samo zařizuje Supabase (Auth → Providers → custom:kamosfera).
-- Kamosféra je pro hru poskytovatel přihlášení, stejně jako Google. Kdo se
-- přihlásí, má v auth.identities řádek s identifikátorem z Kamosféry. Ten
-- je důvěryhodný (vyplnil ho Supabase, ne hra).
--
-- Po přihlášení si hra přečte z Kamosféry (hra_profil) přezdívku, body a
-- kámoše a pošle je sem přes kamosfera_sync(). Tomu, co klient pošle, server
-- věřit nemusí, proto:
--   * body jsou jen na ukázku (nic se za ně nedá koupit),
--   * kámoš z Kamosféry se stane kamarádem ve hře, jen když se navzájem
--     uvedou OBA hráči. Sám sobě nikdo kamaráda nevnutí.
-- Když se kamarádství v Kamosféře zruší, zmizí i kamarádství z Kamosféry ve hře.
-- Tabulky jsou zavřené, jde se jen přes funkce níže.

create table public.kamosfera_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  kamosfera_id uuid not null unique,
  nick text not null default '' check (char_length(nick) <= 40),
  points integer not null default 0 check (points >= 0),
  friends uuid[] not null default '{}' check (cardinality(friends) <= 500),
  synced_at timestamptz not null default now()
);
create index kamosfera_links_friends on public.kamosfera_links using gin (friends);

alter table public.kamosfera_links enable row level security;
revoke all on public.kamosfera_links from public, anon, authenticated;

-- Odkud kamarádství je: 'game' = přidaný ve hře, 'kamosfera' = z Kamosféry
alter table public.friends add column source text not null default 'game'
  check (source in ('game', 'kamosfera'));

-- Identifikátor z Kamosféry přihlášeného hráče (null = nepřihlásil se přes Kamosféru)
create function public.my_kamosfera_id()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  raw text;
begin
  select i.provider_id into raw from auth.identities i
  where i.user_id = auth.uid() and i.provider = 'custom:kamosfera'
  order by i.created_at limit 1;
  if raw is null or raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return raw::uuid;
end;
$$;

-- Uložit, co hra právě přečetla z Kamosféry, a spárovat kámoše.
create function public.kamosfera_sync(p_nick text, p_points integer, p_friends uuid[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  kid uuid := public.my_kamosfera_id();
  list uuid[];
  added integer := 0;
  removed integer := 0;
  has_profile boolean;
begin
  if uid is null or kid is null then
    raise exception using errcode = 'H9K01', message = 'not kamosfera';
  end if;
  -- nejvýš jednou za 5 s (každé přihlášení a obnovení stačí)
  if exists (select 1 from public.kamosfera_links where user_id = uid and synced_at > now() - interval '5 seconds') then
    return jsonb_build_object('skipped', true);
  end if;
  select coalesce(array_agg(distinct f), '{}') into list
  from unnest(coalesce(p_friends, '{}')) f
  where f is not null and f <> kid;
  if cardinality(list) > 500 then
    list := list[1:500];
  end if;

  insert into public.kamosfera_links (user_id, kamosfera_id, nick, points, friends, synced_at)
  values (uid, kid, left(btrim(regexp_replace(coalesce(p_nick, ''), '[[:cntrl:]<>]', '', 'g')), 40),
          least(greatest(coalesce(p_points, 0), 0), 100000000), list, now())
  on conflict (user_id) do update set kamosfera_id = excluded.kamosfera_id, nick = excluded.nick,
    points = excluded.points, friends = excluded.friends, synced_at = now();

  has_profile := exists (select 1 from public.profiles where id = uid);
  if has_profile then
    -- Kamarádi z Kamosféry: oba se musí uvést navzájem a oba mít profil ve hře.
    with pairs as (
      select l.user_id as other
      from public.kamosfera_links l
      join public.profiles p on p.id = l.user_id
      where l.kamosfera_id = any (list) and kid = any (l.friends) and l.user_id <> uid
    ), ins as (
      insert into public.friends (from_id, to_id, accepted, source)
      select uid, other, true, 'kamosfera' from pairs
      where not exists (select 1 from public.friends f
                        where (f.from_id = uid and f.to_id = pairs.other) or (f.from_id = pairs.other and f.to_id = uid))
      on conflict do nothing
      returning 1
    )
    select count(*) into added from ins;
    -- čekající žádost ve hře mezi kámoši z Kamosféry se rovnou přijme
    update public.friends f set accepted = true, source = 'kamosfera'
    where not f.accepted
      and ((f.from_id = uid and f.to_id in (select l.user_id from public.kamosfera_links l
                                            where l.kamosfera_id = any (list) and kid = any (l.friends)))
        or (f.to_id = uid and f.from_id in (select l.user_id from public.kamosfera_links l
                                            where l.kamosfera_id = any (list) and kid = any (l.friends))));
    -- kamarádství z Kamosféry, které v Kamosféře skončilo, končí i tady
    with gone as (
      delete from public.friends f
      where f.source = 'kamosfera' and uid in (f.from_id, f.to_id)
        and not exists (select 1 from public.kamosfera_links l
                        where l.user_id = case when f.from_id = uid then f.to_id else f.from_id end
                          and l.kamosfera_id = any (list))
      returning 1
    )
    select count(*) into removed from gone;
  end if;

  return jsonb_build_object('added', added, 'removed', removed, 'profile', has_profile);
end;
$$;

-- Co hra naposledy přečetla z Kamosféry (přezdívka a body na ukázku)
create function public.my_kamosfera()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('nick', l.nick, 'points', l.points, 'friends', cardinality(l.friends), 'synced_at', l.synced_at)
  from public.kamosfera_links l where l.user_id = (select auth.uid());
$$;

-- Seznam kamarádů teď říká i odkud kamarád je
drop function public.my_friends();
create function public.my_friends()
returns table (id uuid, nick text, look jsonb, state text, source text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nick, p.look,
    case when f.accepted then 'friend' when f.to_id = (select auth.uid()) then 'incoming' else 'outgoing' end,
    f.source
  from public.friends f
  join public.profiles p on p.id = case when f.from_id = (select auth.uid()) then f.to_id else f.from_id end
  where (select auth.uid()) in (f.from_id, f.to_id)
  order by 4, p.nick
  limit 200;
$$;

revoke all on function public.my_kamosfera_id(), public.kamosfera_sync(text, integer, uuid[]),
  public.my_kamosfera(), public.my_friends() from public, anon, authenticated;
grant execute on function public.kamosfera_sync(text, integer, uuid[]), public.my_kamosfera(),
  public.my_friends() to authenticated;
