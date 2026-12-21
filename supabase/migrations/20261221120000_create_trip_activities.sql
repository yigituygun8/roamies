-- F4: Activity notifications feed table, RLS policies, and triggers

create table if not exists public.trip_activities (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (
    event_type = any (
      array[
        'trip_dates_updated'::text,
        'place_added'::text,
        'place_removed'::text,
        'member_joined'::text,
        'voting_finished'::text,
        'itinerary_ready'::text
      ]
    )
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists trip_activities_trip_created_idx
  on public.trip_activities (trip_id, created_at desc);

create index if not exists trip_activities_created_idx
  on public.trip_activities (created_at desc);

alter table public.trip_activities enable row level security;

-- Only trip members (or the trip creator) can read activities for a trip.
drop policy if exists "trip_members_can_read_trip_activities" on public.trip_activities;
create policy "trip_members_can_read_trip_activities"
  on public.trip_activities
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.trip_members tm
      where tm.trip_id = trip_activities.trip_id
        and tm.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.trips t
      where t.id = trip_activities.trip_id
        and t.created_by = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Triggers (SECURITY DEFINER so RLS does not block activity logging)
-- ---------------------------------------------------------------------------

-- 1) Trip dates set or changed
create or replace function public.log_trip_dates_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.start_date is distinct from old.start_date)
     or (new.end_date is distinct from old.end_date) then
    insert into public.trip_activities (trip_id, actor_id, event_type, metadata)
    values (
      new.id,
      coalesce((select auth.uid()), new.created_by),
      'trip_dates_updated',
      jsonb_build_object(
        'start_date', new.start_date,
        'end_date', new.end_date,
        'previous_start_date', old.start_date,
        'previous_end_date', old.end_date
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_log_trip_dates_activity on public.trips;
create trigger trg_log_trip_dates_activity
  after update of start_date, end_date on public.trips
  for each row
  execute function public.log_trip_dates_activity();

-- 2) Place added / removed from trip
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

drop trigger if exists trg_log_trip_places_activity on public.trip_places;
create trigger trg_log_trip_places_activity
  after insert or delete on public.trip_places
  for each row
  execute function public.log_trip_places_activity();

-- 3) Member joined trip
create or replace function public.log_trip_member_joined_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trip_activities (trip_id, actor_id, event_type, metadata)
  values (
    new.trip_id,
    new.user_id,
    'member_joined',
    jsonb_build_object('role', new.role)
  );
  return new;
end;
$$;

drop trigger if exists trg_log_trip_member_joined_activity on public.trip_members;
create trigger trg_log_trip_member_joined_activity
  after insert on public.trip_members
  for each row
  execute function public.log_trip_member_joined_activity();

-- 4) Member finished voting all votable (non-must) places for a trip
create or replace function public.log_voting_finished_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total_votable integer;
  v_user_votes integer;
  v_already_logged boolean;
begin
  select count(*) into v_total_votable
  from public.trip_places tp
  where tp.trip_id = new.trip_id
    and tp.is_must = false;

  if v_total_votable = 0 then
    return new;
  end if;

  select count(*) into v_user_votes
  from public.votes v
  join public.trip_places tp
    on tp.trip_id = v.trip_id
   and tp.place_id = v.place_id
   and tp.is_must = false
  where v.trip_id = new.trip_id
    and v.user_id = new.user_id;

  if v_user_votes >= v_total_votable then
    select exists (
      select 1
      from public.trip_activities ta
      where ta.trip_id = new.trip_id
        and ta.actor_id = new.user_id
        and ta.event_type = 'voting_finished'
        and ta.created_at > now() - interval '1 hour'
    ) into v_already_logged;

    if not v_already_logged then
      insert into public.trip_activities (trip_id, actor_id, event_type, metadata)
      values (
        new.trip_id,
        new.user_id,
        'voting_finished',
        jsonb_build_object('votes_count', v_user_votes)
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_log_voting_finished_activity on public.votes;
create trigger trg_log_voting_finished_activity
  after insert or update on public.votes
  for each row
  execute function public.log_voting_finished_activity();

-- Note: When you add an `itineraries` table later, add an AFTER INSERT trigger
-- that inserts event_type = 'itinerary_ready' into public.trip_activities.