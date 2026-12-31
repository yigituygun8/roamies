-- C2: Store generated trip itineraries (server-side writes via FastAPI service_role;
-- read-only for trip members) and log `itinerary_ready` into trip_activities.

create table if not exists public.trip_itineraries (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  status text not null default 'idle' check (
    status in ('idle', 'building', 'ready', 'failed')
  ),
  result jsonb,
  error text,
  generated_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.trip_itineraries enable row level security;

revoke all on public.trip_itineraries from anon, authenticated;
grant select on public.trip_itineraries to authenticated;

drop policy if exists "Trip members read trip itineraries" on public.trip_itineraries;
create policy "Trip members read trip itineraries"
  on public.trip_itineraries
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.trip_members tm
      where tm.trip_id = trip_itineraries.trip_id
        and tm.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.trips t
      where t.id = trip_itineraries.trip_id
        and t.created_by = (select auth.uid())
    )
  );

-- Log `itinerary_ready` in public.trip_activities whenever an itinerary transitions to ready.
create or replace function public.log_itinerary_ready_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_creator_id uuid;
begin
  if new.status <> 'ready' then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'ready' and new.generated_at is not distinct from old.generated_at then
    return new;
  end if;

  select t.created_by into v_creator_id
  from public.trips t
  where t.id = new.trip_id;

  -- Parent trip missing (should not happen on INSERT/UPDATE, guard defensively)
  if not found then
    return new;
  end if;

  insert into public.trip_activities (trip_id, actor_id, event_type, metadata)
  values (
    new.trip_id,
    coalesce((select auth.uid()), v_creator_id),
    'itinerary_ready',
    jsonb_build_object('generated_at', new.generated_at)
  );

  return new;
end;
$$;

revoke all on function public.log_itinerary_ready_activity() from public;

drop trigger if exists trg_log_itinerary_ready_activity on public.trip_itineraries;
create trigger trg_log_itinerary_ready_activity
  after insert or update of status, generated_at on public.trip_itineraries
  for each row
  execute function public.log_itinerary_ready_activity();
