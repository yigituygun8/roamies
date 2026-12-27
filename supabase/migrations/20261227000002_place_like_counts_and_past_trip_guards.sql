-- 1. Aggregated per-place like counts for revealed/past trips.
-- Individual votes stay private (votes RLS is unchanged); only counts are exposed,
-- and only once the trip is past or every member finished voting on every place.
create or replace function public.get_trip_place_like_counts(p_trip_id uuid)
returns table (place_id text, like_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_end_date date;
  v_member_count bigint;
  v_votable_place_count bigint;
  v_finished_member_count bigint;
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

  select t.end_date into v_end_date
  from public.trips t
  where t.id = p_trip_id;

  select count(*) into v_member_count
  from public.trip_members tm
  where tm.trip_id = p_trip_id;

  select count(*) into v_votable_place_count
  from public.trip_places tp
  where tp.trip_id = p_trip_id
    and tp.is_must = false;

  select count(*) into v_finished_member_count
  from (
    select v.user_id
    from public.votes v
    join public.trip_places tp
      on tp.trip_id = v.trip_id
     and tp.place_id = v.place_id
     and tp.is_must = false
    where v.trip_id = p_trip_id
    group by v.user_id
    having count(*) >= v_votable_place_count
  ) finished;

  -- Blind-voting gate: not past and somebody is still voting -> reveal nothing.
  if (v_end_date is null or v_end_date >= current_date)
     and (
       v_votable_place_count = 0
       or v_member_count = 0
       or v_finished_member_count < v_member_count
     )
  then
    return;
  end if;

  return query
  select
    tp.place_id,
    count(v.user_id)::bigint as like_count
  from public.trip_places tp
  left join public.votes v
    on v.trip_id = tp.trip_id
   and v.place_id = tp.place_id
   and v.liked = true
  where tp.trip_id = p_trip_id
    and tp.is_must = false
  group by tp.place_id;
end;
$$;

revoke all on function public.get_trip_place_like_counts(uuid) from public;
grant execute on function public.get_trip_place_like_counts(uuid) to authenticated;

-- 2. Past-trip immutability. A trip is past once end_date < current_date.
-- Allowed on past trips: creator deleting the trip (cascades see no parent row),
-- and a member leaving (their own trip_members row + cascading votes).
create or replace function private.prevent_past_trip_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_end_date date;
begin
  if tg_table_name = 'trips' then
    if old.end_date is not null and old.end_date < current_date then
      raise exception 'Past trips cannot be edited' using errcode = '22023';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    v_trip_id := old.trip_id;
  else
    v_trip_id := new.trip_id;
  end if;

  select t.end_date into v_end_date
  from public.trips t
  where t.id = v_trip_id;

  -- Parent trip already gone (ON DELETE CASCADE) -> v_end_date is null -> allow.
  if v_end_date is not null and v_end_date < current_date then
    -- Member leaving the trip on their own.
    if tg_table_name = 'trip_members' and tg_op = 'DELETE'
       and old.user_id = (select auth.uid()) then
      return old;
    end if;
    -- Votes cascading from a trip_members row that was just removed.
    if tg_table_name = 'votes' and tg_op = 'DELETE'
       and not exists (
         select 1 from public.trip_members tm
         where tm.trip_id = old.trip_id and tm.user_id = old.user_id
       ) then
      return old;
    end if;
    -- Creator row inserted by the add_trip_creator trigger while creating a trip.
    if tg_table_name = 'trip_members' and tg_op = 'INSERT' and pg_trigger_depth() > 1 then
      return new;
    end if;
    raise exception 'Past trips cannot be modified' using errcode = '22023';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_past_trip_mutation() from public;

drop trigger if exists trg_prevent_past_trip_update on public.trips;
create trigger trg_prevent_past_trip_update
  before update on public.trips
  for each row
  execute function private.prevent_past_trip_mutation();

drop trigger if exists trg_prevent_past_trip_places_write on public.trip_places;
create trigger trg_prevent_past_trip_places_write
  before insert or update or delete on public.trip_places
  for each row
  execute function private.prevent_past_trip_mutation();

drop trigger if exists trg_prevent_past_trip_votes_write on public.votes;
create trigger trg_prevent_past_trip_votes_write
  before insert or update or delete on public.votes
  for each row
  execute function private.prevent_past_trip_mutation();

drop trigger if exists trg_prevent_past_trip_members_write on public.trip_members;
create trigger trg_prevent_past_trip_members_write
  before insert or update or delete on public.trip_members
  for each row
  execute function private.prevent_past_trip_mutation();
