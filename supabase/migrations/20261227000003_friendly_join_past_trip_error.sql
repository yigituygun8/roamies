-- Give join_trip_by_code a clear user-facing error when a trip has already ended,
-- instead of letting the generic past-trip trigger message bubble up.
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
  v_end_date date;
begin
  if v_user_id is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if v_code = '' then
    raise exception 'invalid code' using errcode = 'P0002';
  end if;

  select t.id, t.end_date
    into v_trip_id, v_end_date
  from public.trips t
  where upper(t.invite_code) = v_code;

  if v_trip_id is null then
    raise exception 'invalid code' using errcode = 'P0002';
  end if;

  if v_end_date is not null and v_end_date < current_date then
    raise exception 'You cannot join a past trip.' using errcode = '22023';
  end if;

  insert into public.trip_members (trip_id, user_id)
  values (v_trip_id, v_user_id)
  on conflict (trip_id, user_id) do nothing;

  return v_trip_id;
end;
$$;

revoke all on function public.join_trip_by_code(text) from public;
grant execute on function public.join_trip_by_code(text) to authenticated;
