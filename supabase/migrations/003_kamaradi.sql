-- HLUBINA 9 – kamarádi, pozvánky do místnosti a role nových herních módů.
-- Tabulky nejsou přímo čitelné ani zapisovatelné. Všechno jde jen přes funkce níže,
-- které vidí jen přihlášeného hráče a jeho vlastní vztahy.

-- ---------- konec kola: role módů Na schovávanou a Jiskrová bitva ----------
create or replace function public.finish_round(p_match uuid, p_role text, p_won boolean,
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
    when p_role in ('crew', 'sonar', 'mech', 'keeper', 'bio', 'hider') then 'crew'
    when p_role in ('sab', 'ink', 'echo', 'hunter') then 'sab'
    when p_role in ('pearl', 'fighter') then 'solo'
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

-- ---------- kamarádi ----------
-- Jeden řádek na dvojici: kdo žádost poslal (from_id), komu (to_id) a jestli ji přijal.
create table public.friends (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index friends_to on public.friends (to_id);

-- Pozvánka do místnosti: jen mezi kamarády, platí 10 minut
create table public.invites (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{6}$'),
  created_at timestamptz not null default now(),
  unique (from_id, to_id)
);
create index invites_to on public.invites (to_id, created_at desc);

alter table public.friends enable row level security;
alter table public.invites enable row level security;
revoke all on public.friends, public.invites from public, anon, authenticated;
-- Žádná práva ani pravidla: tabulky čtou a mění jen funkce níže.

create function public.is_friend(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.friends f
    where f.accepted and ((f.from_id = a and f.to_id = b) or (f.from_id = b and f.to_id = a)));
$$;

-- Žádost podle přezdívky. Když už druhý poslal žádost nám, rovnou se přijme.
create function public.add_friend(p_nick text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  other uuid;
begin
  if uid is null or p_nick is null or char_length(p_nick) > 12 then
    return 'login';
  end if;
  select id into other from public.profiles where lower(nick) = lower(btrim(p_nick));
  if other is null then
    return 'unknown';
  end if;
  if other = uid then
    return 'self';
  end if;
  if (select count(*) from public.friends where from_id = uid and not accepted) >= 30 then
    return 'limit';
  end if;
  if exists (select 1 from public.friends where from_id = other and to_id = uid) then
    update public.friends set accepted = true where from_id = other and to_id = uid;
    return 'accepted';
  end if;
  insert into public.friends (from_id, to_id) values (uid, other) on conflict do nothing;
  return 'sent';
end;
$$;

-- Přijmout nebo odmítnout žádost od p_id. Odmítnutí žádost smaže.
create function public.answer_friend(p_id uuid, p_accept boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_id is null or p_accept is null then
    return false;
  end if;
  if p_accept then
    update public.friends set accepted = true where from_id = p_id and to_id = uid;
  else
    delete from public.friends where from_id = p_id and to_id = uid and not accepted;
  end if;
  return found;
end;
$$;

-- Zrušit kamarádství nebo vlastní žádost (oběma směry)
create function public.remove_friend(p_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_id is null then
    return false;
  end if;
  delete from public.invites where (from_id = uid and to_id = p_id) or (from_id = p_id and to_id = uid);
  delete from public.friends where (from_id = uid and to_id = p_id) or (from_id = p_id and to_id = uid);
  return found;
end;
$$;

-- Seznam: kamarádi, žádosti mně (incoming) a moje čekající žádosti
create function public.my_friends()
returns table (id uuid, nick text, look jsonb, state text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nick, p.look,
    case when f.accepted then 'friend' when f.to_id = (select auth.uid()) then 'incoming' else 'outgoing' end
  from public.friends f
  join public.profiles p on p.id = case when f.from_id = (select auth.uid()) then f.to_id else f.from_id end
  where (select auth.uid()) in (f.from_id, f.to_id)
  order by 4, p.nick
  limit 200;
$$;

-- Pozvat kamaráda do místnosti. Nová pozvánka nahradí starou od stejného hráče.
create function public.invite_friend(p_id uuid, p_code text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_id is null or p_code is null or p_code !~ '^[A-Z0-9]{6}$' then
    return false;
  end if;
  if not public.is_friend(uid, p_id) then
    return false;
  end if;
  -- nejvýš jedna pozvánka stejnému kamarádovi za 15 s
  if exists (select 1 from public.invites where from_id = uid and to_id = p_id
             and created_at > now() - interval '15 seconds') then
    return false;
  end if;
  insert into public.invites (from_id, to_id, code) values (uid, p_id, p_code)
  on conflict (from_id, to_id) do update set code = excluded.code, created_at = now();
  return true;
end;
$$;

-- Pozvánky pro mě z posledních 10 minut, jen od kamarádů
create function public.my_invites()
returns table (id bigint, nick text, code text, created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return;
  end if;
  delete from public.invites i where i.to_id = uid and i.created_at < now() - interval '10 minutes';
  return query
    select i.id, p.nick, i.code, i.created_at
    from public.invites i join public.profiles p on p.id = i.from_id
    where i.to_id = uid and public.is_friend(uid, i.from_id)
    order by i.created_at desc
    limit 20;
end;
$$;

create function public.dismiss_invite(p_id bigint)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.invites where id = p_id and to_id = auth.uid();
  return found;
end;
$$;

revoke all on function public.is_friend(uuid, uuid), public.add_friend(text), public.answer_friend(uuid, boolean),
  public.remove_friend(uuid), public.my_friends(), public.invite_friend(uuid, text), public.my_invites(),
  public.dismiss_invite(bigint) from public, anon, authenticated;
grant execute on function public.add_friend(text), public.answer_friend(uuid, boolean),
  public.remove_friend(uuid), public.my_friends(), public.invite_friend(uuid, text), public.my_invites(),
  public.dismiss_invite(bigint) to authenticated;
-- finish_round zachová práva i po create or replace, ale pro jistotu znovu:
revoke all on function public.finish_round(uuid, text, boolean, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.finish_round(uuid, text, boolean, boolean, integer, integer) to authenticated;
