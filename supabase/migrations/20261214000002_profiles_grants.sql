-- Grant table-level privileges on public.profiles so authenticated users can read and update their own profile under RLS.
grant select, insert, update on public.profiles to authenticated;
