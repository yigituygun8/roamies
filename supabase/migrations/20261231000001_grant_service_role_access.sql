-- Grant least-privilege table access to service_role for the FastAPI backend.
-- Postgres BYPASSRLS skips RLS policies only; it still requires explicit SQL GRANTs.

grant select on public.trips to service_role;
grant select on public.trip_members to service_role;
grant select on public.trip_places to service_role;
grant select on public.votes to service_role;
grant select on public.places to service_role;
grant select on public.profiles to service_role;

grant select, insert, update, delete on public.trip_itineraries to service_role;
