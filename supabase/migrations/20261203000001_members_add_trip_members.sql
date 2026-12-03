-- Allow any existing trip member (not only the creator) to add new members,
-- supporting in-person QR code invites from any group member.
drop policy if exists "Creators add members" on public.trip_members;

create policy "Members add members"
on public.trip_members for insert to authenticated
with check (
  trip_id in (select private.my_trip_ids())
);
