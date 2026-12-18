-- M2: Multi-admin roles on trip_members, hierarchical permissions (Creator > Admin > Member),
-- admin-only QR/username invites, and audited security definer RPCs.

-- 1. Add role column to public.trip_members (no insert/update grant on role for authenticated)
alter table public.trip_members
  add column if not exists role text not null default 'member';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trip_members_role_check'
      and conrelid = 'public.trip_members'::regclass
  ) then
    alter table public.trip_members
      add constraint trip_members_role_check
      check (role in ('admin', 'member'));
  end if;
end $$;

-- Backfill existing trip creators as admins
update public.trip_members tm
set role = 'admin'
from public.trips t
where t.id = tm.trip_id
  and t.created_by = tm.user_id
  and tm.role <> 'admin';

-- Partial index for fast admin membership lookups in RLS and RPCs
create index if not exists idx_trip_members_admin_user_trip
  on public.trip_members (user_id, trip_id)
  where role = 'admin';

-- Ensure new trip creators are automatically inserted with role = 'admin'
create or replace function private.add_trip_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trip_members (trip_id, user_id, role)
  values (new.id, new.created_by, 'admin')
  on conflict (trip_id, user_id) do update
    set role = 'admin';

  return new;
end;
$$;

revoke all on function private.add_trip_creator() from public;

-- 2. Private admin helper functions (not exposed via PostgREST)
create or replace function private.my_admin_trip_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select trip_id
  from public.trip_members
  where user_id = (select auth.uid())
    and role = 'admin';
$$;

revoke all on function private.my_admin_trip_ids() from public;
grant execute on function private.my_admin_trip_ids() to authenticated;

create or replace function private.is_trip_admin(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members
    where trip_id = p_trip_id
      and user_id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function private.is_trip_admin(uuid) from public;
grant execute on function private.is_trip_admin(uuid) to authenticated;

-- 3. Update RLS policies

-- public.trips: any admin can update; only original creator can delete ("Creators delete trips" kept)
drop policy if exists "Creators update trips" on public.trips;
drop policy if exists "Admins update trips" on public.trips;

create policy "Admins update trips"
  on public.trips for update
  to authenticated
  using (id in (select private.my_admin_trip_ids()))
  with check (id in (select private.my_admin_trip_ids()));

-- public.trip_members: only admins can insert (enforces admin-only QR add);
-- explicitly ensure authenticated cannot insert or update role directly.
revoke insert (role), update (role) on public.trip_members from anon, authenticated;

drop policy if exists "Members add members" on public.trip_members;
drop policy if exists "Creators add members" on public.trip_members;
drop policy if exists "Admins add members" on public.trip_members;

create policy "Admins add members"
  on public.trip_members for insert
  to authenticated
  with check (trip_id in (select private.my_admin_trip_ids()));

-- Non-creator members can leave themselves; original creator can remove anyone else;
-- promoted admins can remove regular ('member') members only.
drop policy if exists "Leave trip or remove members" on public.trip_members;
drop policy if exists "Leave trip or admins remove members" on public.trip_members;

create policy "Leave trip or admins remove members"
  on public.trip_members for delete
  to authenticated
  using (
    (
      user_id = (select auth.uid())
      and not exists (
        select 1
        from public.trips t
        where t.id = trip_members.trip_id
          and t.created_by = trip_members.user_id
      )
    )
    or (
      user_id <> (select auth.uid())
      and exists (
        select 1
        from public.trips t
        where t.id = trip_members.trip_id
          and t.created_by = (select auth.uid())
      )
    )
    or (
      role = 'member'
      and user_id <> (select auth.uid())
      and trip_id in (select private.my_admin_trip_ids())
    )
  );

-- public.trip_places: any admin can manage places
drop policy if exists "Creators insert trip places" on public.trip_places;
drop policy if exists "Creators update trip places" on public.trip_places;
drop policy if exists "Creators delete trip places" on public.trip_places;
drop policy if exists "Admins insert trip places" on public.trip_places;
drop policy if exists "Admins update trip places" on public.trip_places;
drop policy if exists "Admins delete trip places" on public.trip_places;

create policy "Admins insert trip places"
  on public.trip_places for insert
  to authenticated
  with check (trip_id in (select private.my_admin_trip_ids()));

create policy "Admins update trip places"
  on public.trip_places for update
  to authenticated
  using (trip_id in (select private.my_admin_trip_ids()))
  with check (trip_id in (select private.my_admin_trip_ids()));

create policy "Admins delete trip places"
  on public.trip_places for delete
  to authenticated
  using (trip_id in (select private.my_admin_trip_ids()));

-- 4. Update existing place RPCs to allow any trip admin (not only created_by)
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

  if not private.is_trip_admin(p_trip_id) then
    raise exception 'only trip admins can add places' using errcode = '42501';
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

  if not private.is_trip_admin(p_trip_id) then
    raise exception 'only trip admins can remove places' using errcode = '42501';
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

-- 5. New audited member-management RPCs

-- Add a user to a trip by username (admin-only)
create or replace function public.add_trip_member_by_username(
  p_trip_id uuid,
  p_username text
)
returns table (
  user_id uuid,
  full_name text,
  username text,
  already_member boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_username text := lower(trim(leading '@' from trim(coalesce(p_username, ''))));
  v_target_id uuid;
  v_full_name text;
  v_found_username text;
begin
  if v_caller_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not private.is_trip_admin(p_trip_id) then
    raise exception 'only trip admins can add members' using errcode = '42501';
  end if;

  if v_username = '' then
    raise exception 'username is required' using errcode = '22023';
  end if;

  select p.id, p.full_name, p.username
    into v_target_id, v_full_name, v_found_username
  from public.profiles p
  where lower(p.username) = v_username
  limit 1;

  if v_target_id is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = v_target_id
  ) then
    return query select v_target_id, v_full_name, v_found_username, true;
    return;
  end if;

  insert into public.trip_members (trip_id, user_id, role)
  values (p_trip_id, v_target_id, 'member');

  return query select v_target_id, v_full_name, v_found_username, false;
end;
$$;

revoke all on function public.add_trip_member_by_username(uuid, text) from public;
grant execute on function public.add_trip_member_by_username(uuid, text) to authenticated;

-- Promote or demote a trip member (Creator > Admin > Member hierarchy)
create or replace function public.set_trip_member_role(
  p_trip_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_created_by uuid;
  v_target_role text;
  v_admin_count bigint;
begin
  if v_caller_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not private.is_trip_admin(p_trip_id) then
    raise exception 'only trip admins can manage roles' using errcode = '42501';
  end if;

  if p_role not in ('admin', 'member') then
    raise exception 'invalid role' using errcode = '22023';
  end if;

  select t.created_by
    into v_created_by
  from public.trips t
  where t.id = p_trip_id;

  if v_created_by is null then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;

  select tm.role
    into v_target_role
  from public.trip_members tm
  where tm.trip_id = p_trip_id
    and tm.user_id = p_user_id;

  if v_target_role is null then
    raise exception 'member not found' using errcode = 'P0002';
  end if;

  if p_user_id = v_created_by and p_role = 'member' then
    raise exception 'The trip creator cannot be demoted' using errcode = '42501';
  end if;

  if p_role = 'member' and v_caller_id <> v_created_by then
    raise exception 'Only the trip creator can remove admin permissions' using errcode = '42501';
  end if;

  if p_role = 'member' and v_target_role = 'admin' then
    select count(*)
      into v_admin_count
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.role = 'admin';

    if v_admin_count <= 1 then
      raise exception 'A trip must have at least one admin' using errcode = '22023';
    end if;
  end if;

  update public.trip_members
  set role = p_role
  where trip_id = p_trip_id
    and user_id = p_user_id;
end;
$$;

revoke all on function public.set_trip_member_role(uuid, uuid, text) from public;
grant execute on function public.set_trip_member_role(uuid, uuid, text) to authenticated;

-- Remove a member from a trip (Creator can remove anyone except self; admins can remove members only)
create or replace function public.remove_trip_member(
  p_trip_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_created_by uuid;
  v_target_role text;
begin
  if v_caller_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not private.is_trip_admin(p_trip_id) then
    raise exception 'only trip admins can remove members' using errcode = '42501';
  end if;

  if p_user_id = v_caller_id then
    raise exception 'Use Leave trip to remove yourself' using errcode = '22023';
  end if;

  select t.created_by
    into v_created_by
  from public.trips t
  where t.id = p_trip_id;

  if v_created_by is null then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;

  select tm.role
    into v_target_role
  from public.trip_members tm
  where tm.trip_id = p_trip_id
    and tm.user_id = p_user_id;

  if v_target_role is null then
    raise exception 'member not found' using errcode = 'P0002';
  end if;

  if p_user_id = v_created_by then
    raise exception 'The trip creator cannot be removed' using errcode = '42501';
  end if;

  if v_target_role = 'admin' and v_caller_id <> v_created_by then
    raise exception 'Only the trip creator can remove another admin' using errcode = '42501';
  end if;

  delete from public.trip_members
  where trip_id = p_trip_id
    and user_id = p_user_id;
end;
$$;

revoke all on function public.remove_trip_member(uuid, uuid) from public;
grant execute on function public.remove_trip_member(uuid, uuid) to authenticated;
