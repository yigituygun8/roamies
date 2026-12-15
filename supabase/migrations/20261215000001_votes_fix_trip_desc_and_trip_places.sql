-- 1. Fix PostgREST upsert on public.votes (ON CONFLICT DO UPDATE touches conflict columns too)
grant update (trip_id, user_id, place_id, liked)
  on public.votes to authenticated;

-- 2. Add optional trip description column and grants
alter table public.trips
  add column if not exists description text;

grant insert (description) on public.trips to authenticated;
grant update (description) on public.trips to authenticated;

-- 3. Per-trip places table (with is_must flag)
create table if not exists public.trip_places (
  trip_id uuid not null references public.trips(id) on delete cascade,
  place_id text not null references public.places(id) on delete cascade,
  is_must boolean not null default false,
  added_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (trip_id, place_id)
);

alter table public.trip_places enable row level security;

revoke all on public.trip_places from anon, authenticated;
grant select, insert, update, delete on public.trip_places to authenticated;

create policy "Members read trip places"
  on public.trip_places
  for select
  to authenticated
  using (trip_id in (select private.my_trip_ids()));

create policy "Creators insert trip places"
  on public.trip_places
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.trips t
      where t.id = trip_id
        and t.created_by = (select auth.uid())
    )
  );

create policy "Creators update trip places"
  on public.trip_places
  for update
  to authenticated
  using (
    exists (
      select 1 from public.trips t
      where t.id = trip_id
        and t.created_by = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.trips t
      where t.id = trip_id
        and t.created_by = (select auth.uid())
    )
  );

create policy "Creators delete trip places"
  on public.trip_places
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.trips t
      where t.id = trip_id
        and t.created_by = (select auth.uid())
    )
  );

-- 4. RPC: Upsert a place into public.places and attach it to a trip (admin-only)
create or replace function public.add_place_to_trip(
  p_trip_id uuid,
  p_place_id text,
  p_city text,
  p_name text,
  p_category text,
  p_lat double precision,
  p_lng double precision,
  p_is_must boolean default false,
  p_opening_hours text default null,
  p_description text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_place_id text := trim(coalesce(p_place_id, ''));
  v_city text := trim(coalesce(p_city, ''));
  v_name text := trim(coalesce(p_name, ''));
  v_category text := case
    when p_category in ('museum', 'landmark', 'food', 'park', 'viewpoint', 'activity')
      then p_category
    else 'activity'
  end;
begin
  if v_user_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.trips t
    where t.id = p_trip_id
      and t.created_by = v_user_id
  ) then
    raise exception 'only the trip admin can add places' using errcode = '42501';
  end if;

  if v_place_id = '' or v_city = '' or v_name = '' then
    raise exception 'place id, city, and name are required' using errcode = '22023';
  end if;

  insert into public.places (
    id, city, name, category, lat, lng, opening_hours, description, image_credit
  )
  values (
    v_place_id,
    v_city,
    v_name,
    v_category,
    coalesce(p_lat, 0),
    coalesce(p_lng, 0),
    p_opening_hours,
    p_description,
    '© OpenStreetMap contributors'
  )
  on conflict (id) do nothing;

  insert into public.trip_places (trip_id, place_id, is_must, added_by)
  values (p_trip_id, v_place_id, coalesce(p_is_must, false), v_user_id)
  on conflict (trip_id, place_id) do update
    set is_must = excluded.is_must;

  return v_place_id;
end;
$$;

revoke all on function public.add_place_to_trip(uuid, text, text, text, text, double precision, double precision, boolean, text, text) from public;
grant execute on function public.add_place_to_trip(uuid, text, text, text, text, double precision, double precision, boolean, text, text) to authenticated;

-- 5. RPC: Remove a place from a trip and clean up any votes for it (admin-only)
create or replace function public.remove_place_from_trip(
  p_trip_id uuid,
  p_place_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.trips t
    where t.id = p_trip_id
      and t.created_by = v_user_id
  ) then
    raise exception 'only the trip admin can remove places' using errcode = '42501';
  end if;

  delete from public.votes
  where trip_id = p_trip_id
    and place_id = p_place_id;

  delete from public.trip_places
  where trip_id = p_trip_id
    and place_id = p_place_id;
end;
$$;

revoke all on function public.remove_place_from_trip(uuid, text) from public;
grant execute on function public.remove_place_from_trip(uuid, text) to authenticated;
