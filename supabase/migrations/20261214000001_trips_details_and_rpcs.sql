-- A1: Add trip detail columns, invite_code sync, and RPCs for joining by code and vote counts.

alter table public.trips
  add column if not exists country text,
  add column if not exists start_date date,
  add column if not exists end_date date,
  add column if not exists cover_url text,
  add column if not exists invite_code text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trips_dates_valid'
      and conrelid = 'public.trips'::regclass
  ) then
    alter table public.trips
      add constraint trips_dates_valid
      check (start_date is null or end_date is null or end_date >= start_date);
  end if;
end $$;

create unique index if not exists trips_invite_code_key
  on public.trips (invite_code);

-- Column-level write grants (20261118000003_trips_write_access.sql granted only name, city, created_by)
grant insert (country, start_date, end_date, cover_url)
  on public.trips to authenticated;
grant update (country, start_date, end_date, cover_url)
  on public.trips to authenticated;

-- Join a trip using its 6-character invite code (bypasses trips SELECT RLS safely)
create or replace function public.join_trip_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_code text := upper(trim(coalesce(p_code, '')));
  v_trip_id uuid;
begin
  if v_user_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if v_code = '' then
    raise exception 'invalid code' using errcode = 'P0002';
  end if;

  select t.id
    into v_trip_id
  from public.trips t
  where upper(t.invite_code) = v_code;

  if v_trip_id is null then
    raise exception 'invalid code' using errcode = 'P0002';
  end if;

  insert into public.trip_members (trip_id, user_id)
  values (v_trip_id, v_user_id)
  on conflict (trip_id, user_id) do nothing;

  return v_trip_id;
end;
$$;

revoke all on function public.join_trip_by_code(text) from public;
grant execute on function public.join_trip_by_code(text) to authenticated;

-- Return per-member vote counts for a trip without exposing individual yes/no choices
create or replace function public.get_trip_vote_counts(p_trip_id uuid)
returns table (user_id uuid, vote_count bigint)
language plpgsql
stable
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
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = v_user_id
  ) then
    raise exception 'not a trip member' using errcode = '42501';
  end if;

  return query
  select v.user_id, count(*)::bigint as vote_count
  from public.votes v
  where v.trip_id = p_trip_id
  group by v.user_id;
end;
$$;

revoke all on function public.get_trip_vote_counts(uuid) from public;
grant execute on function public.get_trip_vote_counts(uuid) to authenticated;
