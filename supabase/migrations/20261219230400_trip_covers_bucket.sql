-- Create public bucket for custom trip cover photos.
insert into storage.buckets (id, name, public)
values ('trip-covers', 'trip-covers', true)
on conflict (id) do nothing;

-- Allow authenticated users to read trip cover photos.
drop policy if exists "Authenticated users can read trip covers" on storage.objects;
create policy "Authenticated users can read trip covers"
on storage.objects
for select
to authenticated
using (bucket_id = 'trip-covers');

-- Allow trip admins (or creators) to upload covers under <trip_id>/*.
drop policy if exists "Trip admins can upload trip covers" on storage.objects;
create policy "Trip admins can upload trip covers"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'trip-covers'
  and exists (
    select 1
    from public.trips t
    left join public.trip_members tm
      on tm.trip_id = t.id
     and tm.user_id = auth.uid()
    where t.id::text = (storage.foldername(name))[1]
      and (t.created_by = auth.uid() or tm.role = 'admin')
  )
);

-- Allow trip admins (or creators) to update covers under <trip_id>/*.
drop policy if exists "Trip admins can update trip covers" on storage.objects;
create policy "Trip admins can update trip covers"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'trip-covers'
  and exists (
    select 1
    from public.trips t
    left join public.trip_members tm
      on tm.trip_id = t.id
     and tm.user_id = auth.uid()
    where t.id::text = (storage.foldername(name))[1]
      and (t.created_by = auth.uid() or tm.role = 'admin')
  )
)
with check (
  bucket_id = 'trip-covers'
  and exists (
    select 1
    from public.trips t
    left join public.trip_members tm
      on tm.trip_id = t.id
     and tm.user_id = auth.uid()
    where t.id::text = (storage.foldername(name))[1]
      and (t.created_by = auth.uid() or tm.role = 'admin')
  )
);

-- Allow trip admins (or creators) to delete covers under <trip_id>/*.
drop policy if exists "Trip admins can delete trip covers" on storage.objects;
create policy "Trip admins can delete trip covers"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'trip-covers'
  and exists (
    select 1
    from public.trips t
    left join public.trip_members tm
      on tm.trip_id = t.id
     and tm.user_id = auth.uid()
    where t.id::text = (storage.foldername(name))[1]
      and (t.created_by = auth.uid() or tm.role = 'admin')
  )
);