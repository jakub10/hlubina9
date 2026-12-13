-- HLUBINA 9 – vlastní mapy z editoru: zveřejnění, seznam, stažení, hodnocení a smazání.
-- Tabulky nejsou přímo čitelné ani zapisovatelné. Všechno jde jen přes funkce níže.
-- Seznam a stažení mapy smí i nepřihlášený hráč (anon), ostatní jen přihlášený.
-- Obsah mapy (def) server jen hrubě hlídá (velikost, verze). Pořádnou kontrolu dělá
-- každá hra sama (data.js cleanMap), než mapu použije.

create table public.maps (
  id bigint generated always as identity primary key,
  author uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  def jsonb not null check (jsonb_typeof(def) = 'object' and octet_length(def::text) <= 16000),
  created_at timestamptz not null default now()
);
create index maps_author on public.maps (author, created_at desc);
create index maps_new on public.maps (created_at desc);

-- Jedno hodnocení na hráče a mapu (dá se změnit)
create table public.map_ratings (
  map_id bigint not null references public.maps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  rated_at timestamptz not null default now(),
  primary key (map_id, user_id)
);
create index map_ratings_user on public.map_ratings (user_id);

alter table public.maps enable row level security;
alter table public.map_ratings enable row level security;
revoke all on public.maps, public.map_ratings from public, anon, authenticated;
-- Žádná práva ani pravidla: tabulky čtou a mění jen funkce níže.

-- Zveřejnit mapu. Vrací id nové mapy.
create function public.publish_map(p_def jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  map_name text;
  new_id bigint;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception using errcode = 'H9M01', message = 'login';
  end if;
  if p_def is null or jsonb_typeof(p_def) <> 'object' or octet_length(p_def::text) > 16000
     or p_def -> 'v' is distinct from '1'::jsonb or jsonb_typeof(p_def -> 'g') <> 'array'
     or jsonb_typeof(p_def -> 'rooms') <> 'array' then
    raise exception using errcode = 'H9M02', message = 'bad map';
  end if;
  map_name := btrim(regexp_replace(coalesce(p_def ->> 'name', ''), '[[:cntrl:]<>]', '', 'g'));
  if char_length(map_name) < 1 or char_length(map_name) > 30 then
    raise exception using errcode = 'H9M02', message = 'bad name';
  end if;
  perform 1 from public.profiles where id = uid for update;   -- dvě zveřejnění najednou se nepředběhnou
  if (select count(*) from public.maps where author = uid) >= 20 then
    raise exception using errcode = 'H9M03', message = 'limit';
  end if;
  if exists (select 1 from public.maps where author = uid and created_at > now() - interval '30 seconds') then
    raise exception using errcode = 'H9M05', message = 'slow down';
  end if;
  insert into public.maps (author, name, def) values (uid, map_name, p_def) returning id into new_id;
  return new_id;
end;
$$;

-- Seznam map: 'top' (nejlépe hodnocené), 'new' (nejnovější), 'mine' (moje). Bez obsahu mapy.
-- Hodnocení se počítá s dvěma "trojkami" navíc, aby jedna pětka nepřebila mapu s mnoha hlasy.
create function public.list_maps(p_sort text)
returns table (id bigint, name text, author text, stars numeric, votes integer, mine boolean, my_stars smallint, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with r as (
    select map_id, avg(stars) as avg_stars, count(*)::integer as n, sum(stars) as total
    from public.map_ratings group by map_id
  )
  select m.id, m.name, p.nick, round(coalesce(r.avg_stars, 0), 2), coalesce(r.n, 0),
    m.author = (select auth.uid()),
    (select mr.stars from public.map_ratings mr where mr.map_id = m.id and mr.user_id = (select auth.uid())),
    m.created_at
  from public.maps m
  join public.profiles p on p.id = m.author
  left join r on r.map_id = m.id
  where p_sort is distinct from 'mine' or m.author = (select auth.uid())
  order by
    case when p_sort = 'top' then (coalesce(r.total, 0) + 6)::numeric / (coalesce(r.n, 0) + 2) end desc nulls last,
    m.created_at desc
  limit 100;
$$;

-- Obsah jedné mapy (pro hraní). Neexistující mapa = null.
create function public.get_map(p_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select def from public.maps where id = p_id;
$$;

-- Ohodnotit cizí mapu 1–5 hvězdami (znovu = změnit hodnocení)
create function public.rate_map(p_id bigint, p_stars integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  owner uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception using errcode = 'H9M01', message = 'login';
  end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then
    raise exception using errcode = 'H9M02', message = 'bad stars';
  end if;
  select author into owner from public.maps where id = p_id;
  if owner is null then
    raise exception using errcode = 'H9M06', message = 'no map';
  end if;
  if owner = uid then
    raise exception using errcode = 'H9M04', message = 'own map';
  end if;
  insert into public.map_ratings (map_id, user_id, stars) values (p_id, uid, p_stars)
  on conflict (map_id, user_id) do update set stars = excluded.stars, rated_at = now();
  return true;
end;
$$;

-- Smazat vlastní mapu (i s jejím hodnocením)
create function public.delete_map(p_id bigint)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.maps where id = p_id and author = auth.uid();
  return found;
end;
$$;

revoke all on function public.publish_map(jsonb), public.list_maps(text), public.get_map(bigint),
  public.rate_map(bigint, integer), public.delete_map(bigint) from public, anon, authenticated;
grant execute on function public.list_maps(text), public.get_map(bigint) to anon, authenticated;
grant execute on function public.publish_map(jsonb), public.rate_map(bigint, integer), public.delete_map(bigint) to authenticated;
