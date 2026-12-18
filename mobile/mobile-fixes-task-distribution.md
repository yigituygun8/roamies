# Mobile Team — Fixes & Features Task Distribution

This document distributes the **7 mobile fixes/features** we identified so we can work in parallel with **minimal merge conflicts** alongside the **Trip Generation & Itinerary (`C2`/`C4`)** work.

Conventions (from `docs/PROJECT.md`):
- Branch from `dev` (`fix/...` or `feature/...`), one PR per task into `dev`.
- Never push directly to `dev` or `main`.
- Keep JSON/TypeScript fields `camelCase` and Postgres columns `snake_case`.
- Enable RLS on any new Supabase table or Storage bucket.

---

## Conflict-Avoidance Map

To avoid stepping on each other's files:

- **Your territory (Itinerary + Sync + Multi-Admin):**
  - `mobile/src/app/trips/[id]/index.tsx`, `lobby.tsx`, `swipe.tsx`, `scan.tsx`, `itinerary.tsx` (new)
  - `mobile/src/lib/trips.ts`, `mobile/src/lib/places.ts`, `mobile/src/lib/tripMembers.ts` (new), `mobile/src/lib/itinerary.ts` (new)
  - `mobile/src/components/trips/details/TripStatusCard.tsx`
- **Friend's territory (Profile, Avatars, Photos & Activity Feed):**
  - `mobile/src/app/profile/edit.tsx`, `mobile/src/lib/profile.ts`
  - `mobile/src/components/ui/UserAvatar.tsx` (new), `AvatarStack.tsx`, `HomeHeader.tsx`, `LobbyProgressCard.tsx`
  - `mobile/src/lib/media.ts` (new), `mobile/src/lib/geo.ts`, `EditTripModal.tsx`, `trips/new.tsx`, `SwipeCard.tsx`
  - `mobile/src/app/(tabs)/activity.tsx`, `mobile/src/lib/activity.ts` (new), `mobile/src/components/activity/*` (new)
- **Only 2 tiny coordination points:**
  1. `mobile/src/lib/trips.ts`: Friend's **Task F2 (Profile Pictures)** only needs a 3-line addition to select `avatar_path` from `profiles` and map it with `getAvatarUrl()`. Merge F2 early (or coordinate that 3-line diff) to avoid any conflict.
  2. `mobile/src/components/trips/details/TripMembersCard.tsx`: Friend's **Task F2** only replaces the avatar circle inside each row with `<UserAvatar />`; your **Task M2 (Multi-Admin)** changes the header buttons and member row actions. Merge F2 first so M2 builds cleanly on top.

---

## Julia's Tasks (Zero / Minimal Conflict with Itinerary)

Ordered from quickest win to largest feature:

### F1. Account Details — Show inline error for duplicate username
- **Branch:** `fix/account-username-error`
- **Problem:** When a user tries to save a username that already exists, Supabase rejects it (unique constraint), nothing visually happens near the field, and no inline error appears.
- **Why it happens:** `saveProfile()` in `mobile/src/lib/profile.ts` throws a generic `Error(error.message)`, and `AccountDetailsScreen` (`mobile/src/app/profile/edit.tsx`) catches it into a top-of-scroll banner instead of setting `errors.username`.
- **Files to touch:**
  - `mobile/src/lib/profile.ts`
  - `mobile/src/app/profile/edit.tsx`
- **Implementation notes:**
  - In `saveProfile()`, inspect the Supabase/Postgres error (`error.code === '23505'` or message referencing `profiles_username_key` / `username`) and throw a recognizable error (e.g., `new UsernameTakenError()` or error with `code: 'USERNAME_TAKEN'`).
  - In `handleSave()` in `edit.tsx`, catch that specific error and call `setErrors((prev) => ({ ...prev, username: 'This username is already taken.' }))` so `TextField` renders the inline error right under the Username input.
- **Done when:** Trying to save another user's existing username immediately shows an inline error under the Username field and keeps the user on the screen.

---

### F2. Show profile pictures everywhere (not just Profile page)
- **Branch:** `fix/profile-pictures-everywhere`
- **Problem:** Profile pictures are stored in Supabase Storage (`avatars` bucket), but the app only renders them on the Profile screen — Home header, trip cards, member lists, and lobby still show colored initials.
- **Files to touch:**
  - `mobile/src/types/trip.ts` (add `avatarUrl?: string | null` to `TripMember` and `CurrentUser`)
  - `mobile/src/lib/trips.ts` (select `avatar_path` from `profiles` and resolve via `getAvatarUrl()` from `lib/profile.ts`)
  - `mobile/src/components/ui/UserAvatar.tsx` (**NEW** — reusable circular avatar using `expo-image` when `avatarUrl` exists, falling back to colored initials)
  - `mobile/src/components/ui/AvatarStack.tsx`
  - `mobile/src/components/home/HomeHeader.tsx`
  - `mobile/src/components/trips/details/TripMembersCard.tsx` (swap avatar circle for `<UserAvatar />`)
  - `mobile/src/components/trips/lobby/LobbyProgressCard.tsx` (swap avatar circle for `<UserAvatar />`)
- **Done when:** A user's uploaded profile photo appears in the Home greeting header, trip card avatar stacks, Trip Details member list, and Voting Lobby, and gracefully falls back to initials when no photo is set.

---

### F3. City & activity photos + Custom trip cover photo upload
- **Branch:** `feature/city-place-photos-and-cover`
- **Problem:** Cities and activities need real photos by default, and trip admins should be able to replace a trip's cover photo with their own image.
- **How to find the right photo for a city/activity (metadata strategy):**
  - OpenStreetMap itself doesn't host images, so use **OSM `wikidata` / `wikipedia` tags** (available via Nominatim `extratags=1`) or the **Wikipedia REST Summary API** (`https://en.wikipedia.org/api/rest_v1/page/summary/<encoded_title>`):
    - Free, no API key required, returns `thumbnail.source` / `originalimage.source` from Wikimedia Commons.
    - Store attribution in `places.image_credit` (e.g. `"Wikimedia Commons"`).
    - If a city/place has no Wikipedia/Wikimedia photo, gracefully fall back to the existing `TripCover` gradient / category placeholder.
- **Files to touch:**
  - `supabase/migrations/<timestamp>_trip_covers_bucket.sql` (**NEW** — create public `trip-covers` storage bucket; allow read for authenticated users and upload/update under `{trip_id}/*` for trip admins)
  - `mobile/src/lib/media.ts` (**NEW** — `fetchCityPhoto(city, country?)`, `fetchPlacePhoto(name, city, wikidataId?)`, and `uploadTripCover(tripId, localUri, base64)` following the exact `uploadAvatarImage` pattern in `lib/profile.ts`)
  - `mobile/src/lib/geo.ts` (enrich destination/place suggestions with `imageUrl` / `imageCredit` when available)
  - `mobile/src/app/trips/new.tsx` (auto-populate default fetched cover photo when destination is selected + allow picking custom photo)
  - `mobile/src/components/trips/details/EditTripModal.tsx` (allow changing/removing trip cover photo via `expo-image-picker`, saving URL to `trips.cover_url`)
  - `mobile/src/components/trips/swipe/SwipeCard.tsx` (verify `place.imageUrl` renders cleanly with fallback)
- **Done when:** New trips and searched activities show fetched photos by default, and an admin can replace a trip's cover photo with a custom image from their phone.

---

### F4. Activity page — "Instagram-like" notifications feed
- **Branch:** `feature/activity-notifications-feed`
- **Problem:** `mobile/src/app/(tabs)/activity.tsx` is currently a placeholder. It should show a chronological feed of trip changes (dates set/changed, activities added/removed, member joined, voting finished, itinerary ready).
- **Files to touch:**
  - `supabase/migrations/<timestamp>_create_trip_activities.sql` (**NEW** — `trip_activities` table with columns `id uuid`, `trip_id uuid`, `actor_id uuid`, `event_type text`, `metadata jsonb`, `created_at timestamptz`; RLS allowing trip members to read; Postgres triggers on `trips` (date changes), `trip_places` (insert/delete), `trip_members` (insert), and `votes` / itinerary updates)
  - `mobile/src/types/activity.ts` (**NEW**)
  - `mobile/src/lib/activity.ts` (**NEW** — fetch paginated/recent activity joined with actor profile & trip name, plus pull-to-refresh)
  - `mobile/src/components/activity/*` (**NEW** — notification row with `<UserAvatar />`, bold actor name, action copy, relative time, trip thumbnail)
  - `mobile/src/app/(tabs)/activity.tsx` (replace placeholder with `FlatList` + `RefreshControl` + empty state; tapping a row opens `/trips/[id]`)
- **Done when:** Updating trip dates, adding an activity, joining a trip, or finishing voting generates a notification visible to all members in the Activity tab.

---

## Osman's Tasks (Alongside Trip Generation & Itinerary `C2`/`C4`)

### M1. Home screen sync on return + Pull-to-refresh (Home → Trip Details → Lobby/Swipe)
- **Branch:** `fix/home-sync-and-refresh`
- **Problem:** Returning to Home doesn't refresh updated data, and changes made by another group member (e.g. setting dates) aren't reflected on other phones because there is no pull-to-refresh or focus refetch.
- **Files to touch:**
  - `mobile/src/lib/trips.ts` (add silent `refresh(): Promise<void>` and `refreshing: boolean` to `useTrips()` and `useTrip()` so pull-to-refresh doesn't flash full-screen skeletons)
  - `mobile/src/lib/places.ts` (ensure `useTripPlaces().refresh()` works cleanly for pull/button refresh)
  - `mobile/src/app/(tabs)/home.tsx` (`useFocusEffect` + `RefreshControl` on `ScrollView`)
  - `mobile/src/app/trips/[id]/index.tsx` (`useFocusEffect` + `RefreshControl` on `ScrollView`)
  - `mobile/src/app/trips/[id]/lobby.tsx` (`useFocusEffect` + `RefreshControl`)
  - `mobile/src/app/trips/[id]/swipe.tsx` (focus sync + refresh action)
- **Done when:** Navigating back to Home or pulling to refresh on Home, Trip Details, Lobby, or Swipe immediately pulls fresh Supabase data (including edits made on another device).

---

### M2. Multi-admin permissions & Member management
- **Branch:** `feature/trip-admin-and-members`
- **Problem:** Only admins should be able to add members (by username or QR), remove members, and grant/revoke admin permissions to other members in the group.
- **DB Design (no separate `admins` table needed!):**
  - Add `role text not null default 'member' check (role in ('admin', 'member'))` directly to `trip_members`.
  - Backfill existing rows where `trip_members.user_id = trips.created_by` to `role = 'admin'`, and update the trip-creation trigger/logic so the creator starts as `'admin'`.
  - Add a `security definer` SQL helper `is_trip_admin(p_trip_id uuid)` and update RLS policies on `trips`, `trip_places`, and `trip_members` to use it instead of only `trips.created_by = auth.uid()`.
  - Add admin-only `security definer` RPCs:
    - `add_trip_member_by_username(p_trip_id uuid, p_username text)`
    - `remove_trip_member(p_trip_id uuid, p_user_id uuid)` (guard against removing the last admin)
    - `set_trip_member_role(p_trip_id uuid, p_user_id uuid, p_role text)` (guard against demoting the last admin)
- **Files to touch:**
  - `supabase/migrations/<timestamp>_trip_member_roles_and_admin_rpcs.sql` (**NEW**)
  - `mobile/src/types/trip.ts` (add `role?: 'admin' | 'member'` to `TripMember`)
  - `mobile/src/lib/tripMembers.ts` (**NEW** — wrapper functions for the 3 RPCs)
  - `mobile/src/lib/trips.ts` (read `trip_members.role`, compute `isAdmin` from current user's member role)
  - `mobile/src/components/trips/details/TripMembersCard.tsx` (show `Add via QR` and `Add by username` only to admins; show `Admin` badge for all admins; tap/action menu on member rows for admins to promote/demote or remove)
  - `mobile/src/components/trips/details/AddMemberModal.tsx` (**NEW** — `@username` input + inline error for not found / already in trip)
  - `mobile/src/app/trips/[id]/scan.tsx` (block non-admins with a clear message)
  - `mobile/src/app/trips/[id]/index.tsx` (pass `isAdmin` + refresh callbacks to `TripMembersCard`)
- **Done when:** Admins can add users by `@username` or QR, remove members, and promote/demote other admins; non-admins cannot see or invoke those actions (enforced both in UI and Supabase RLS/RPCs).
