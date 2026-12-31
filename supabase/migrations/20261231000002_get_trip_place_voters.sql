-- Reveal individual member votes per non-must place only after the trip is past
-- or an itinerary has been generated (`status = 'ready'`).

create or replace function public.get_trip_place_voters(p_trip_id uuid)
returns table (
  place_id text,
  user_id uuid,
  username text,
  full_name text,
  avatar_path text,
  liked boolean
)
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

  -- Strict reveal gate: trip must be past or have a ready itinerary.
  if not exists (
    select 1
    from public.trips t
    where t.id = p_trip_id
      and t.end_date is not null
      and t.end_date < current_date
  ) and not exists (
    select 1
    from public.trip_itineraries ti
    where ti.trip_id = p_trip_id
      and ti.status = 'ready'
  ) then
    return;
  end if;

  return query
  select
    v.place_id,
    v.user_id,
    p.username,
    p.full_name,
    p.avatar_path,
    v.liked
  from public.votes v
  join public.trip_places tp
    on tp.trip_id = v.trip_id
   and tp.place_id = v.place_id
   and tp.is_must = false
  join public.trip_members tm
    on tm.trip_id = v.trip_id
   and tm.user_id = v.user_id
  left join public.profiles p
    on p.id = v.user_id
  where v.trip_id = p_trip_id
  order by
    v.liked desc,
    lower(coalesce(nullif(trim(p.username), ''), p.full_name, '')) asc;
end;
$$;

revoke all on function public.get_trip_place_voters(uuid) from public;
revoke all on function public.get_trip_place_voters(uuid) from anon;
grant execute on function public.get_trip_place_voters(uuid) to authenticated;
