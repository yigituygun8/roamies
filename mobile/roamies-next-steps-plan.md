# Roamies: remaining steps before user testing

Audience: the whole team and our coding agents.
Snapshot: updated after completing real Supabase trips, invites, voting persistence, admin editing/deletion, `trip_places`, email auth, and merging the backend fairness + routing algorithms (`C1`) into `dev`.

Conventions (from `docs/PROJECT.md` and `AGENTS.md`): one issue, one branch, one pull request into `dev`, conventional commits (`feat(trips): ...`), no direct pushes to `main`. Branches start from `dev`.

---

## 1. Where we are

Working today:
- Email/password + Google sign-in, session persistence, profile editing + avatar upload (`public.profiles` + `avatars`).
- Real Supabase trips (`useTrips`, `useTrip`, `createTrip`, `updateTripDetails`, `deleteTrip`), 6-char invite codes (`join_trip_by_code` RPC), Trip QR + Share Link + Clipboard copy (`TripInviteCard`), and `/trips/join` (code + Trip QR scanner).
- Per-trip places (`public.trip_places`, `add_place_to_trip`, `remove_place_from_trip`), city-biased Photon place autocomplete in trip creation & editing, and persistent voting (`public.votes` + `get_trip_vote_counts`).
- Admin-only trip editing/deletion (`created_by`) and `no-dates` voting guard.
- **C1 (done):** Backend fairness aggregation (`backend/app/services/fairness.py`) and route ordering (`backend/app/services/routing.py`) are merged into `dev`.

Remaining:
- **A4:** Verify two-device profile QR scanning (`Add via QR`) end-to-end (and restrict to admins under `E4`).
- **B2 / B4 (optional for production):** Move Photon/Nominatim geo search behind a rate-limited FastAPI `/geo/*` proxy.
- **C2–C4 (top priority):** Implement `POST/GET /trips/{id}/itinerary` using the merged fairness/routing services, host FastAPI over HTTPS, and build the mobile trip generation & itinerary screen.
- **E1–E6 (mobile UX, media, permissions & notifications):**
  - **E1:** Home screen synchronization on focus + pull-to-refresh across Home → Trip Details → Lobby/Swipe.
  - **E2:** Inline error when saving an already-taken username in Account Details.
  - **E3:** Display Supabase profile pictures everywhere (not just the Profile tab).
  - **E4:** Multi-admin permissions & member management (`trip_members.role`, add by username, admin-only QR, remove member, promote/demote admin).
  - **E5:** City & activity photos (fetched via OSM/Wikimedia metadata) + custom trip cover photo upload.
  - **E6:** Activity tab ("Instagram-like" notifications feed for trip changes).
- **D1–D2:** Full RLS audit with two accounts and user-testing prep.

> For a conflict-minimized split of **E1–E6** between the mobile team members, see [`mobile/mobile-fixes-task-distribution.md`](./mobile-fixes-task-distribution.md).

## 2. Architecture decision (team must confirm)

**Proposal (option A):** the app talks to Supabase directly for auth, trips, membership, votes, activity feed, and profiles, protected by RLS. FastAPI is used only for things that need secrets or heavy logic: itinerary generation and the OpenStreetMap search proxy.

Why: it is how votes and profiles already work, `PROJECT.md` describes FastAPI as "algorithm and LLM calls", and it avoids maintaining the same rules twice (RLS and a REST layer).

Option B (everything through FastAPI) is possible, but then FastAPI must verify the user's JWT on every route and use the service key to write, so authorization rules move from RLS into Python. If the team prefers B, tasks A1 to A5 change, the rest stays.

### Which feature needs a backend endpoint?

| Feature | Where it lives | FastAPI endpoint needed? |
|---|---|---|
| Sign up, sign in, sign out, Google | Supabase Auth | No |
| Create, list, read, update, delete trip | Supabase tables + RLS | No |
| Invite code, join by code or link or trip QR | Postgres function (RPC) | No |
| Member management (add by username/QR, remove, admin roles) | Supabase `trip_members.role` + admin RPCs | No |
| Vote, vote progress | Supabase tables (progress can be a view or computed on the client) | No |
| Trip cover upload & avatars | Supabase Storage (`avatars`, `trip-covers`) + RLS | No |
| Activity feed ("Instagram-like" notifications) | Supabase `trip_activities` table + DB triggers + RLS | No |
| City and place search (OpenStreetMap) | FastAPI proxy | **Yes** |
| Itinerary generation (fairness + routing + LLM text) | FastAPI | **Yes** |
| Read itinerary | FastAPI (or store result in a Supabase table and read it directly) | Yes, or No if stored |

Final backend endpoint list:
- `GET /health` (exists)
- `GET /geo/cities?q=` and `GET /geo/places?q=&city=` (new)
- `POST /trips/{id}/itinerary` returns 202 and starts generation (wire to Supabase + `fairness.py` + `routing.py` + `llm.py`)
- `GET /trips/{id}/itinerary` returns status and result (wire to Supabase)

The existing `groups/*`, `trips` CRUD, `votes/*` and `users/*` routers on `feature/crud` are not used by the app under option A. Do not merge them as the app-facing API. Reuse their DTOs and services where they help the itinerary endpoint. Also align the name: `PROJECT.md` says `/plan`, code says `/itinerary`. Use `/itinerary` and update the doc.

## 3. Security model: is calling Supabase from the client safe?

Yes, this is the intended model, but only because of RLS.

- The anon key is public by design (it is bundled into the app, anyone can extract it). All security comes from RLS policies plus the user's JWT (`auth.uid()`).
- `EXPO_PUBLIC_*` variables are shipped inside the app. Never put the `service_role` key, LLM keys or the openrouteservice key there. Those live only in backend env vars.
- Every table needs RLS enabled — including any new tables (`trip_activities`, `itineraries` if stored in Supabase). Insert and update policies need `with check` clauses that bind rows to `auth.uid()` (for example a vote's `user_id` must equal `auth.uid()`).
- Postgres functions with `security definer` run with elevated rights: set `search_path`, take `auth.uid()` from the session (never a user id argument), validate input, avoid dynamic SQL.
- Storage buckets need their own policies (`avatars` already has them; `trip-covers` must restrict writes to trip admins).
- Multi-admin checks (`E4`): use a `role` column on `trip_members` (`'admin' | 'member'`) and a `is_trip_admin(p_trip_id uuid)` helper so RLS, RPCs, and FastAPI `POST /trips/{id}/itinerary` all enforce the same admin rule.
- A 6-digit invite code has only 1,000,000 values. Add attempt limiting or expiry before public use, or use a longer alphanumeric code.
- FastAPI endpoints must verify the Supabase JWT and check trip membership (or admin role) before returning anything.
- Test it: with two accounts, try to read another user's trip, vote as someone else, edit a trip or manage members as a non-admin. Also check the Supabase dashboard's security advisor for tables without RLS.

### Who checks what

When the app calls Supabase directly, Supabase verifies the token and RLS policies decide what the user may do. When the app calls FastAPI, FastAPI is a separate server: it must verify the token itself and run the permission checks itself. FastAPI normally talks to Supabase with the `service_role` key, which **bypasses RLS**, so the database will not check anything for it.

| Endpoint | Option A (proposed) | Option B (everything through FastAPI) |
|---|---|---|
| `GET /geo/cities`, `GET /geo/places` | valid token | valid token |
| `POST /trips/{id}/itinerary` | valid token + caller is a trip admin (`trip_members.role = 'admin'`) | same |
| `GET /trips/{id}/itinerary` | valid token + caller is a trip member | same |
| Create trip | no endpoint, RLS | valid token, `created_by` = token user |
| List and read trips | no endpoint, RLS | valid token + member check |
| Edit and delete trip | no endpoint, RLS | valid token + admin check |
| Join by code | no endpoint, RPC | valid token, look up code, add token user |
| Vote | no endpoint, RLS | valid token + member check |
| Add/remove member, QR add, promote admin | no endpoint, admin-only RLS/RPC (`E4`) | valid token + admin check |

Rules for every FastAPI endpoint:
- Take the user id from the verified token, never from the request body or query string.
- Keep the `service_role` key in backend env vars only.
- Write tests for 401 (no or invalid token), 403 (valid token, not allowed) and 404.

```python
def current_user(authorization: str = Header(...)):
    token = authorization.removeprefix("Bearer ")
    try:
        return admin_db.auth.get_user(token).user   # token is real and not expired
    except Exception:
        raise HTTPException(status_code=401, detail="invalid token")

@router.post("/trips/{trip_id}/itinerary", status_code=202)
def generate(trip_id: str, user=Depends(current_user)):
    member = (
        admin_db.table("trip_members")
        .select("role")
        .eq("trip_id", trip_id)
        .eq("user_id", user.id)
        .maybe_single()
        .execute()
        .data
    )
    if not member or member["role"] != "admin":      # permission check is ours, not the database's
        raise HTTPException(status_code=403, detail="only an admin can generate")
    ...
```

The snippet is a sketch, check the exact `supabase-py` calls for the installed version.

## 4. Remaining Dependency Map

```
A4 profile-qr-add-member (verify on two devices; admin-only enforced in E4)

B2 geo-proxy (backend) --> B4 osm-search-mobile (optional: replace direct Photon calls)

[DONE] C1 backend-merge-algorithms --> C2 backend-itinerary-endpoint --> C4 itinerary-screen
C3 backend-hosting (needed by B2, C2 and for user tests)

E1 sync-and-refresh (independent, pairs cleanly with C4)
E2 username-inline-error (independent)
E3 profile-pictures-everywhere (independent)
E4 multi-admin-and-members (independent; updates admin check used by A4 & C2)
E5 city-activity-photos-and-cover (independent; pairs nicely with B2/B4 if proxied later)
E6 activity-notifications-feed (independent)

D1 rls-audit, D2 user-testing-prep (after C and E4/E6 migrations are done)
```

Independent branches that can start today: **C2, C3, C4 (against contract fixture), E1, E2, E3, E4, E5, E6, B2, A4**.

## 5. Remaining Tasks

Each task: branch, owner area, dependencies, a short issue text you can paste, and what "done" means.

### A4. Mobile: verify adding a member by scanning their profile QR
- Branch: `feature/profile-qr-add-member`. Area: mobile.
- Issue: Verify "Add via QR" in trip details (`roamies://user/<profile-uuid>`) end-to-end on two devices: validate payload, handle repeated scans, denied camera permission, confirm non-admins cannot use it (with `E4`), and confirm the added member appears on both phones.
- Done when: scanning a profile QR as an admin makes that user appear in the member list on both phones.

### B2. Backend: OpenStreetMap search proxy (production compliance)
- Branch: `feature/backend-geo-proxy`. Area: backend. Depends on: nothing (needs C3 for phones).
- Issue: Add `GET /geo/cities?q=` and `GET /geo/places?q=&city=` that query OpenStreetMap data and return a normalized list.
- Rules from the public Nominatim usage policy: at most **1 request per second for the whole application**, custom `User-Agent` identifying Roamies, cache results, show OSM attribution, and require a valid Supabase JWT.
- Done when: endpoints return results for "Vienna" and "Stephansdom", repeated queries hit cache, bursts do not exceed 1 request/s upstream.

### B4. Mobile: switch city/place search to backend geo proxy
- Branch: `feature/osm-search-mobile`. Area: mobile. Depends on: B2.
- Issue: Point `mobile/src/lib/geo.ts` (`searchDestinations` / `searchCityPlaces`) to the FastAPI `/geo/*` proxy and add "© OpenStreetMap contributors" to the credits screen and `assets/images/CREDITS.md`.
- Done when: trip creation and edit search go through FastAPI instead of calling Photon/Nominatim directly from the client.

### C2. Backend: itinerary endpoints
- Branch: `feature/backend-itinerary-endpoint`. Area: backend. Depends on: C1 (done).
- Issue: Implement `POST /trips/{id}/itinerary` (returns 202, starts generation) and `GET /trips/{id}/itinerary` (status and result). Verify the Supabase JWT, check the caller is a trip admin (POST) or a member (GET), read votes and `trip_places`, run `fairness.py` and `routing.py`, add the LLM explanation (`llm.py`), and store the result.
- Contract: keep the shape in `PROJECT.md` (`stops` with `placeId`, `order`, `reason`, plus `explanation`, day grouping & walking legs from `routing.py`) and add `status`. Errors: 401, 403, 404, 409 when there are not enough votes.
- Done when: a trip with votes returns a day-by-day ordered itinerary; errors behave as listed; tests cover each error.

### C3. Backend hosting
- Branch: `chore/backend-hosting`. Area: backend. Depends on: nothing.
- Issue: Run FastAPI somewhere phones can reach over HTTPS and set `EXPO_PUBLIC_API_URL`. Document env vars (Supabase URL and keys, LLM key, openrouteservice key, user agent).
- Options: a free-tier host (for example Render, Railway or Fly.io, check current limits) or, for moderated tests only, a laptop with a tunnel (ngrok or Cloudflare Tunnel).
- Done when: a phone on mobile data can call `GET /health`.

### C4. Mobile: trip generation & itinerary screen
- Branch: `feature/itinerary-screen`. Area: mobile. Depends on: C2 (can start earlier against a fixture that follows the contract).
- Issue: After voting, any trip admin can trigger plan generation (`POST /trips/{id}/itinerary`) from Trip Details / Lobby. Poll or refresh `GET /trips/{id}/itinerary` and display ordered stops grouped by day with the fairness reason for each stop, walking legs, and the LLM explanation text. Handle pending/building, failed, and "not enough votes" (409) states.
- Done when: all members see the same generated itinerary and an admin can regenerate it.

### E1. Mobile: Home screen sync & pull-to-refresh across voting flow
- Branch: `fix/home-sync-and-refresh`. Area: mobile. Depends on: nothing.
- Issue: Fix stale data when returning to Home after trip changes, and add pull-to-refresh + focus re-sync across the full flow: Home (`(tabs)/home.tsx`) → Trip Details (`trips/[id]/index.tsx`) → Lobby (`trips/[id]/lobby.tsx`) & Swiping (`trips/[id]/swipe.tsx`). For example, when an admin sets dates on one device, another member pulling to refresh or returning to Home sees updated dates immediately instead of "dates to be decided".
- Implementation: add a silent `refresh()` + `refreshing` state to `useTrips()` and `useTrip()` in `mobile/src/lib/trips.ts` (without flashing full-screen skeletons), wire `useFocusEffect` + `RefreshControl`, and wire refresh/focus reload for `useTripPlaces` in lobby/swipe.
- Done when: navigating back to Home or pulling to refresh on Home, Trip Details, Lobby, or Swipe always reflects the latest Supabase state across two devices.

### E2. Mobile: inline error for duplicate username in Account Details
- Branch: `fix/account-username-error`. Area: mobile. Depends on: nothing.
- Issue: In `mobile/src/app/profile/edit.tsx`, attempting to save an already-taken username fails in Supabase (`23505` unique violation) without showing an inline error under the Username field. Detect the unique constraint error in `saveProfile()` (`mobile/src/lib/profile.ts`) and set `errors.username` (e.g. `"That username is already taken."`) so it renders inline inside `TextField`.
- Done when: entering another user's username and tapping Save shows an inline error directly beneath the Username field.

### E3. Mobile: display profile pictures everywhere
- Branch: `fix/profile-pictures-everywhere`. Area: mobile. Depends on: nothing.
- Issue: Profile pictures are uploaded to Supabase Storage (`avatars`) and shown on the Profile tab, but other screens still render colored initials only. Add `avatarUrl?: string | null` to `TripMember` and `CurrentUser` (`types/trip.ts`), select `avatar_path` and resolve via `getAvatarUrl()` in `lib/trips.ts`, create a reusable `UserAvatar` component (`expo-image` with initials fallback), and use it in `HomeHeader`, `AvatarStack`, `TripMembersCard`, and `LobbyProgressCard`.
- Done when: uploaded profile photos render in Home header, trip cards, trip details member list, and voting lobby, falling back cleanly to initials when null.

### E4. Mobile & DB: multi-admin permissions & member management
- Branch: `feature/trip-admin-and-members`. Area: mobile + Supabase migration. Depends on: nothing.
- Issue:
  1. Add `role text not null default 'member' check (role in ('admin', 'member'))` to `trip_members` (no separate `admins` table needed), backfill existing `trips.created_by` rows to `'admin'`, and add an `is_trip_admin(p_trip_id uuid)` helper for RLS + RPCs.
  2. Restrict `Add via QR` (`scan.tsx` & `TripMembersCard`) to admins only.
  3. Add **Add member by username** (admin-only, via `add_trip_member_by_username` RPC).
  4. Add **Remove member from trip** (admin-only, via `remove_trip_member` RPC, preventing removal of the last admin).
  5. Allow an admin to **grant/revoke admin role** on any member from the members list (`set_trip_member_role` RPC).
- Done when: only admins can add (by username or QR), remove, or promote/demote members; promoted admins gain edit/delete/manage/generate permissions; RLS enforces all rules server-side.

### E5. Mobile & DB: city & activity photos + custom trip cover upload
- Branch: `feature/city-place-photos-and-cover`. Area: mobile + Supabase storage migration. Depends on: nothing.
- Issue:
  1. Auto-fetch default photos for cities and activities using OSM `wikidata`/`wikipedia` tags (via Nominatim `extratags=1` + Wikipedia REST summary / Wikimedia Commons `P18` thumbnail, free with clear attribution stored in `image_credit`), falling back to the existing gradient/placeholder when unavailable.
  2. Create a public `trip-covers` Supabase Storage bucket (admin-only write under `{trip_id}/*`) and allow trip admins to upload/replace the trip cover photo in `EditTripModal` (and `trips/new.tsx`), storing the URL in `trips.cover_url`.
- Done when: newly created trips and searched activities display fetched photos by default, and admins can override a trip's cover photo with a photo from their device.

### E6. Mobile & DB: Activity tab ("Instagram-like" notifications feed)
- Branch: `feature/activity-notifications-feed`. Area: mobile + Supabase migration. Depends on: nothing.
- Issue: Replace the placeholder in `mobile/src/app/(tabs)/activity.tsx` with a chronological notifications feed showing group trip events (e.g. trip dates set/changed, activities added/removed, member joined, member finished voting, itinerary ready). Add a `trip_activities` table with RLS (trip members can read) populated automatically via Postgres triggers on `trips`, `trip_places`, `trip_members`, and `votes`.
- Done when: changes made in a trip appear in all members' Activity tab with actor avatar/name, event summary, relative timestamp, and tap-to-open trip navigation.

### D1. RLS audit
- Branch: `chore/rls-audit`. Depends on: A4, E4, E5, E6.
- Issue: Review every table, RPC, and storage bucket against section 3 (including `trip_members.role`, `trip-covers`, `trip_activities`), test with two accounts, fix gaps, add a short note to `PROJECT.md`.

### D2. User testing prep
- Branch: `docs/user-testing`. Depends on: C4 and core E fixes.
- Issue: Write `docs/user-testing.md`: moderated sessions on team phones (about 15 minutes each, five or more peers), a task script (register, create a trip, invite a friend by QR and by code, vote, view the plan), notes template, and a 10-question SUS (System Usability Scale) questionnaire. iOS distribution needs a paid Apple developer account, so moderated tests on our own devices avoid that. An Android build through EAS internal distribution is optional.

## 6. QR types

| QR | Payload | Shown where | Scanned where | Effect |
|---|---|---|---|---|
| Profile QR | `roamies://user/<profile-uuid>` | Profile tab | Trip details, "Add via QR" (admin-only after `E4`) | Adds that user to the trip |
| Trip QR | `roamies://trip/join?code=<invite_code>` | After trip creation, trip share screen | Join screen or the camera app | Joins the trip through `join_trip_by_code` |

Both payloads carry no personal data. Always validate payloads before acting on them.

## 7. Suggested order

1. **In parallel right now:**
   - Backend: **C2** (`POST/GET /trips/{id}/itinerary`) + **C3** (hosting) + **B2** (geo proxy).
   - Mobile (Member 1 — Itinerary lead): **E1** (sync & pull-to-refresh) → **E4** (multi-admin & members) → **C4** (trip generation & itinerary screen).
   - Mobile (Member 2 — UX, media & feed): **E2** (username inline error) → **E3** (profile pictures everywhere) → **E5** (city/activity photos & custom cover) → **E6** (activity notifications feed).
2. Verify **A4** on two devices once **E4** lands.
3. Run **D1** (RLS audit) and **D2** (user testing prep) before the first user test.
