-- F4 follow-up: Fix trip-deletion FK crash in log_trip_places_activity, add per-user
-- trip_activity_dismissals table with RLS, and tighten grants/execute permissions.

-- 1. Explicit table grants for public.trip_activities (read-only for members; writes via triggers)
revoke all on public.trip_activities from anon, authenticated;
grant select on public.trip_activities to authenticated;

-- 2. Per-user dismissal table so swiping an activity only hides it for that user
create table if not exists public.trip_activity_dismissals (
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_id uuid not null references public.trip_activities(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, activity_id)
);

create index if not exists trip_activity_dismissals_activity_idx
  on public.trip_activity_dismissals (activity_id);

alter table public.trip_activity_dismissals enable row level security;

revoke all on public.trip_activity_dismissals from anon, authenticated;
grant select, insert, delete on public.trip_activity_dismissals to authenticated;

drop policy if exists "Users read their own activity dismissals" on public.trip_activity_dismissals;
create policy "Users read their own activity dismissals"
  on public.trip_activity_dismissals
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users insert their own activity dismissals" on public.trip_activity_dismissals;
create policy "Users insert their own activity dismissals"
  on public.trip_activity_dismissals
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.trip_activities ta
      where ta.id = activity_id
        and (
          exists (
            select 1
            from public.trip_members tm
            where tm.trip_id = ta.trip_id
              and tm.user_id = (select auth.uid())
          )
          or exists (
            select 1
            from public.trips t
            where t.id = ta.trip_id
              and t.created_by = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "Users delete their own activity dismissals" on public.trip_activity_dismissals;
create policy "Users delete their own activity dismissals"
  on public.trip_activity_dismissals
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- 3. Guard AFTER DELETE trigger on trip_places so deleting a trip cascades cleanly
create or replace function public.log_trip_places_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_place_name text;
begin
  if tg_op = 'INSERT' then
    select p.name into v_place_name
    from public.places p
    where p.id = new.place_id;

    insert into public.trip_activities (trip_id, actor_id, event_type, metadata)
    values (
      new.trip_id,
      coalesce((select auth.uid()), new.added_by),
      'place_added',
      jsonb_build_object(
        'place_id', new.place_id,
        'place_name', coalesce(v_place_name, 'a place'),
        'is_must', new.is_must
      )
    );
    return new;
  elsif tg_op = 'DELETE' then
    -- Skip logging when the parent trip row is already gone (ON DELETE CASCADE from trips)
    if not exists (
      select 1
      from public.trips t
      where t.id = old.trip_id
    ) then
      return old;
    end if;

    select p.name into v_place_name
    from public.places p
    where p.id = old.place_id;

    insert into public.trip_activities (trip_id, actor_id, event_type, metadata)
    values (
      old.trip_id,
      coalesce((select auth.uid()), old.added_by),
      'place_removed',
      jsonb_build_object(
        'place_id', old.place_id,
        'place_name', coalesce(v_place_name, 'a place')
      )
    );
    return old;
  end if;
  return null;
end;
$$;

-- 4. Revoke public EXECUTE on SECURITY DEFINER trigger functions
revoke all on function public.log_trip_dates_activity() from public;
revoke all on function public.log_trip_places_activity() from public;
revoke all on function public.log_trip_member_joined_activity() from public;
revoke all on function public.log_voting_finished_activity() from public;
