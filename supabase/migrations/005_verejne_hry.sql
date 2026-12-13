-- HLUBINA 9 – seznam veřejných her.
-- Hostitel veřejné místnosti ji tu průběžně ohlašuje (zhruba každých 20 s a při změně).
-- Místnost, která se přes minutu neozvala, ze seznamu zmizí sama.
-- Veřejnou hru smí založit jen přihlášený hráč s přezdívkou (jedna na účet), proto se
-- seznam nedá zaplavit. Prohlížet ho smí každý. Tabulka je zavřená, jde se jen přes funkce.

create table public.public_rooms (
  host uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  players smallint not null check (players between 1 and 10),
  max_players smallint not null check (max_players between 4 and 10),
  saboteurs smallint not null check (saboteurs between 0 and 3),
  mode smallint not null check (mode between 0 and 2),
  map text not null default '' check (char_length(map) <= 30),
  playing boolean not null default false,
  updated_at timestamptz not null default now()
);
create index public_rooms_fresh on public.public_rooms (updated_at desc);

alter table public.public_rooms enable row level security;
revoke all on public.public_rooms from public, anon, authenticated;
-- Žádná práva ani pravidla: tabulku čtou a mění jen funkce níže.

-- Ohlásit nebo obnovit vlastní veřejnou místnost
create function public.announce_room(p_code text, p_players integer, p_max integer, p_saboteurs integer,
  p_mode integer, p_map text, p_playing boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  map_name text := btrim(regexp_replace(coalesce(p_map, ''), '[[:cntrl:]<>]', '', 'g'));
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception using errcode = 'H9M01', message = 'login';
  end if;
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$'
     or p_players is null or p_players not between 1 and 10
     or p_max is null or p_max not between 4 and 10 or p_players > p_max
     or p_saboteurs is null or p_saboteurs not between 0 and 3
     or p_mode is null or p_mode not between 0 and 2
     or char_length(map_name) > 30 then
    raise exception using errcode = 'H9R01', message = 'bad room';
  end if;
  -- staré místnosti pryč (hostitel zavřel kartu nebo spadlo spojení)
  delete from public.public_rooms where updated_at < now() - interval '2 minutes';
  if exists (select 1 from public.public_rooms where code = p_code and host <> uid) then
    raise exception using errcode = 'H9R02', message = 'code taken';
  end if;
  -- moc častá ohlášení se jen přeskočí
  if exists (select 1 from public.public_rooms where host = uid and code = p_code
             and updated_at > now() - interval '2 seconds') then
    return false;
  end if;
  insert into public.public_rooms (host, code, players, max_players, saboteurs, mode, map, playing, updated_at)
  values (uid, p_code, p_players, p_max, p_saboteurs, p_mode, map_name, coalesce(p_playing, false), now())
  on conflict (host) do update set code = excluded.code, players = excluded.players,
    max_players = excluded.max_players, saboteurs = excluded.saboteurs, mode = excluded.mode,
    map = excluded.map, playing = excluded.playing, updated_at = now();
  return true;
end;
$$;

-- Zrušit vlastní veřejnou místnost (hostitel odešel nebo ji přepnul na soukromou)
create function public.close_room()
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.public_rooms where host = auth.uid();
  return found;
end;
$$;

-- Seznam veřejných her: nejdřív ty v přípravně, pak podle počtu hráčů
create function public.list_rooms()
returns table (code text, host text, players smallint, max_players smallint, saboteurs smallint,
  mode smallint, map text, playing boolean)
language sql stable security definer set search_path = ''
as $$
  select r.code, p.nick, r.players, r.max_players, r.saboteurs, r.mode, r.map, r.playing
  from public.public_rooms r
  join public.profiles p on p.id = r.host
  where r.updated_at > now() - interval '75 seconds'
  order by r.playing, r.players desc, r.updated_at desc
  limit 50;
$$;

revoke all on function public.announce_room(text, integer, integer, integer, integer, text, boolean),
  public.close_room(), public.list_rooms() from public, anon, authenticated;
grant execute on function public.list_rooms() to anon, authenticated;
grant execute on function public.announce_room(text, integer, integer, integer, integer, text, boolean),
  public.close_room() to authenticated;
