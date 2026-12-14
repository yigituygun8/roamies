# Roamies: next steps before user testing

Audience: the whole team and our coding agents.
Snapshot: based on the repo as of 6 Dec 2026 (`dev` plus the remote feature branches). Verify anything marked **(verify)** against the current code before building on it.

Conventions (from `docs/PROJECT.md` and `AGENTS.md`): one issue, one branch, one pull request into `dev`, conventional commits (`feat(trips): ...`), no direct pushes to `main`. Branches start from `dev`.

---

## 1. Where we are

Working today:
- Google sign-in (Supabase OAuth + PKCE), session persistence, profile screen, avatar upload.
- Voting reads and writes `votes` in Supabase with RLS (`lib/places.ts`).
- Trip lobby and swipe deck UI, QR scan screen, profile QR, invite UI (PR #37).
- Supabase tables with RLS: `places`, `trips`, `trip_members`, `votes`, `profiles`.
- Backend branches (not yet in `dev`): fairness algorithm with tests, route ordering with tests, a CRUD API (`feature/crud`).

Not real yet:
- Creating a trip does not insert into `trips`. The 6-digit invite code is generated on the client and never stored. Joining by code does nothing in the database. The home list uses mock data (`lib/trips.ts`, marked TEMPORARY).
- Email/password forms are not wired to Supabase. Sign-out has a `TODO` in `(tabs)/profile.tsx`.
- Cities and places come from a hand-picked JSON (Linz). `useTripPlaces` selects all places of a city, so there is no per-trip place list.
- There is no itinerary screen, and no deployed backend phones can reach.

## 2. Architecture decision (team must confirm)

**Proposal (option A):** the app talks to Supabase directly for auth, trips, membership, votes and profiles, protected by RLS. FastAPI is used only for things that need secrets or heavy logic: itinerary generation and the OpenStreetMap search proxy.

Why: it is how votes and profiles already work, `PROJECT.md` describes FastAPI as "algorithm and LLM calls", and it avoids maintaining the same rules twice (RLS and a REST layer).

Option B (everything through FastAPI) is possible, but then FastAPI must verify the user's JWT on every route and use the service key to write, so authorization rules move from RLS into Python. If the team prefers B, tasks A1 to A5 change, the rest stays.

### Which feature needs a backend endpoint?

| Feature | Where it lives | FastAPI endpoint needed? |
|---|---|---|
| Sign up, sign in, sign out, Google | Supabase Auth | No |
| Create, list, read, update, delete trip | Supabase tables + RLS | No |
| Invite code, join by code or link or trip QR | Postgres function (RPC) | No |
| Add member by scanning a profile QR | Supabase insert (policy exists, verify) | No |
| Vote, vote progress | Supabase tables (progress can be a view or computed on the client) | No |
| City and place search (OpenStreetMap) | FastAPI proxy | **Yes** |
| Itinerary generation (fairness + routing + LLM text) | FastAPI | **Yes** |
| Read itinerary | FastAPI (or store result in a Supabase table and read it directly) | Yes, or No if stored |

Final backend endpoint list:
- `GET /health` (exists)
- `GET /geo/cities?q=` and `GET /geo/places?q=&city=` (new)
- `POST /trips/{id}/itinerary` returns 202 and starts generation (exists on `feature/crud`, rewire to Supabase)
- `GET /trips/{id}/itinerary` returns status and result (exists on `feature/crud`, rewire to Supabase)

The existing `groups/*`, `trips` CRUD, `votes/*` and `users/*` routers on `feature/crud` are not used by the app under option A. Do not merge them as the app-facing API. Reuse their DTOs and services where they help the itinerary endpoint. Also align the name: `PROJECT.md` says `/plan`, code says `/itinerary`. Use `/itinerary` and update the doc.

## 3. Security model: is calling Supabase from the client safe?

Yes, this is the intended model, but only because of RLS.

- The anon key is public by design (it is bundled into the app, anyone can extract it). All security comes from RLS policies plus the user's JWT (`auth.uid()`).
- `EXPO_PUBLIC_*` variables are shipped inside the app. Never put the `service_role` key, LLM keys or the openrouteservice key there. Those live only in backend env vars.
- Every table needs RLS enabled. Insert and update policies need `with check` clauses that bind rows to `auth.uid()` (for example a vote's `user_id` must equal `auth.uid()`).
- Postgres functions with `security definer` run with elevated rights: set `search_path`, take `auth.uid()` from the session (never a user id argument), validate input, avoid dynamic SQL.
- Storage buckets need their own policies (avatars already have them).
- A 6-digit invite code has only 1,000,000 values. Add attempt limiting or expiry before public use, or use a longer alphanumeric code.
- FastAPI endpoints must verify the Supabase JWT and check trip membership before returning anything.
- Test it: with two accounts, try to read another user's trip, vote as someone else, edit a trip as a non-admin. Also check the Supabase dashboard's security advisor for tables without RLS.

### Who checks what

When the app calls Supabase directly, Supabase verifies the token and RLS policies decide what the user may do. When the app calls FastAPI, FastAPI is a separate server: it must verify the token itself and run the permission checks itself. FastAPI normally talks to Supabase with the `service_role` key, which **bypasses RLS**, so the database will not check anything for it.

| Endpoint | Option A (proposed) | Option B (everything through FastAPI) |
|---|---|---|
| `GET /geo/cities`, `GET /geo/places` | valid token | valid token |
| `POST /trips/{id}/itinerary` | valid token + caller is the trip admin | same |
| `GET /trips/{id}/itinerary` | valid token + caller is a trip member | same |
| Create trip | no endpoint, RLS | valid token, `created_by` = token user |
| List and read trips | no endpoint, RLS | valid token + member check |
| Edit and delete trip | no endpoint, RLS | valid token + admin check |
| Join by code | no endpoint, RPC | valid token, look up code, add token user |
| Vote | no endpoint, RLS | valid token + member check |
| Add member by QR | no endpoint, RLS | valid token + member (or admin) check |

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
    trip = admin_db.table("trips").select("created_by").eq("id", trip_id).single().execute().data
    if trip["created_by"] != user.id:               # permission check is ours, not the database's
        raise HTTPException(status_code=403, detail="only the admin can generate")
    ...
```

The snippet is a sketch, check the exact `supabase-py` calls for the installed version.

## 4. Dependency map

```
A1 db-trips-invite-join --> A2 trips-real-data --> A3 join-trip
                                   |--> A4 profile-qr-add-member
                                   |--> A5 trip-admin-edit

B1 auth-email                 (independent)
B2 geo-proxy (backend) --+
B3 db-places-osm --------+--> B4 osm-search-mobile  (also needs A2 to attach places to a trip)

C1 backend-merge-algorithms --> C2 backend-itinerary-endpoint --> C4 itinerary-screen
C3 backend-hosting (needed by B2, C2 and for user tests)

D1 rls-audit, D2 user-testing-prep (after A and B are mostly done)
```

Independent branches that can start today: **A1, B1, B2, B3, C1, C3**.

## 5. Tasks

Each task: branch, owner area, dependencies, a short issue text you can paste, and what "done" means.

### A1. DB: invite code and join function
- Branch: `feature/db-trips-invite-join`. Area: database. Depends on: nothing.
- Issue: Add `trips.invite_code` (unique, generated on the server) and a `join_trip_by_code(code)` RPC that adds the current user to `trip_members`. Non-members cannot read trips under current RLS, so the function uses `security definer`.
- Notes:
  - Reuse the existing 6-digit format for now. Check `20261119000001_add_trip_creator.sql` (`created_by`) and `20261118000001_trip_membership_helper.sql` **(verify)**.
  - Make sure the creator becomes a member on trip creation (trigger or in the create flow).
  - Sketch (verify column names and types against the migrations):

```sql
alter table public.trips
  add column invite_code text unique
  default lpad((floor(random() * 1000000))::int::text, 6, '0');

create or replace function public.join_trip_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_trip uuid;
begin
  select id into v_trip from trips where invite_code = p_code;
  if v_trip is null then raise exception 'invalid code'; end if;
  insert into trip_members (trip_id, user_id)
  values (v_trip, auth.uid())
  on conflict do nothing;
  return v_trip;
end $$;
```
- Done when: valid code adds the caller once, wrong code errors, joining twice is harmless, a stranger still cannot read other trips. Client call: `supabase.rpc('join_trip_by_code', { p_code })`.

### A2. Mobile: real trips data
- Branch: `feature/trips-real-data`. Area: mobile. Depends on: A1.
- Issue: Replace the mock trips in `lib/trips.ts` with Supabase. Creating a trip inserts into `trips`, home lists the user's trips through `trip_members`, trip details load from the database. Remove `mockTrips` usage.
- Done when: two phones see the same trip after one joins; loading, error and empty states exist; no mock data is imported by screens.

### A3. Mobile: join a trip (code, link, trip QR)
- Branch: `feature/join-trip`. Area: mobile. Depends on: A1, A2.
- Issue: Make the join screen real. Entering the 6-digit code, opening the deep link (`roamies://trip/join?code=...`) or scanning the trip QR all call `join_trip_by_code`. The QR shown after trip creation encodes the same link and uses the stored `invite_code`.
- Notes: trust only the code, never a `tripId` from the link. Handle invalid code, already a member, not signed in (sign in first, then continue).
- Done when: all three entry points join the same trip and land on the trip lobby or details.

### A4. Mobile: add a member by scanning their profile QR
- Branch: `feature/profile-qr-add-member`. Area: mobile. Depends on: A2.
- Issue: In trip details, "Add via QR" scans another user's profile QR (payload `roamies://user/<profile-uuid>`, no personal data) and adds them to the trip.
- Notes: the add-member insert already exists in `lib/trips.ts` and the policy "Members add members" exists **(verify)**. Validate the payload (scheme, host, UUID format), ignore unknown QR codes with a friendly message, ignore repeated scans of the same code, handle denied camera permission, show who was added.
- Open decision: may any member add people this way, or only the admin? Recommendation: any member, because anyone with the invite code can join anyway.
- Done when: scanning a profile QR makes that user appear in the member list on both phones.

### A5. Trip admin editing
- Branch: `feature/trip-admin-edit`. Area: mobile + RLS check. Depends on: A2 (and B3/B4 for editing places).
- Issue: Only the trip admin can edit the trip. Show edit controls in trip details only for the admin and enforce it in RLS.
- Design decision: admin is **per trip, not a global user role**. A person is admin of trips they created and a normal member of others, so a `role` column on the users or profiles table does not fit. For now `admin = trips.created_by`. If we later need several admins or transfers, add `trip_members.role` (`'admin' | 'member'`).
- UI check: `const isAdmin = trip.createdBy === session.user.id`. Hiding buttons is not security. Server-side, policies "Creators update trips" and "Creators delete trips" already exist **(verify)**, and place management needs equivalent policies.

| Action | Admin | Member |
|---|---|---|
| View trip, vote, leave trip | yes | yes |
| Edit title and description | yes | no |
| Edit dates | yes, until an itinerary exists. After that warn and mark the itinerary stale | no |
| Change destination city | no. It is locked after creation because places and votes depend on it. Create a new trip instead | no |
| Add or remove candidate places | yes | no (later: members suggest, admin approves) |
| Remove members | yes | no |
| Delete trip | yes | no |
| Generate itinerary | yes | no |

- Done when: a non-admin sees a read-only details page, a non-admin API call to update the trip is rejected by RLS, and removing a place also removes its votes for that trip.

### B1. Email and password auth
- Branch: `feature/auth-email`. Area: mobile. Depends on: nothing.
- Issue: Wire register and login forms to `supabase.auth.signUp` and `signInWithPassword`. Replace the `TODO` in `(tabs)/profile.tsx` with `supabase.auth.signOut()` and redirect to `/welcome`.
- Notes:
  - Decide the email confirmation setting for user tests (Supabase can require a confirmed email before sign-in). Simplest for moderated tests: confirmation off.
  - Check that a `profiles` row is created for new users (trigger or client) **(verify)**.
  - Check the Google OAuth consent screen status. If it is in "Testing", only listed test users can sign in.
  - Show clear errors (wrong password, email taken, weak password).
- Done when: register, login, logout and session restore work on a fresh install.

### B2. Backend: OpenStreetMap search proxy
- Branch: `feature/backend-geo-proxy`. Area: backend. Depends on: nothing (needs C3 for phones).
- Issue: Add `GET /geo/cities?q=` and `GET /geo/places?q=&city=` that query OpenStreetMap data and return a normalized list.
- Rules from the public Nominatim usage policy (read it again before building, it can change): at most **1 request per second for the whole application** (summed over all users), a custom `User-Agent` identifying Roamies, cache results, show OSM attribution, and **no client-side autocomplete**. A backend proxy with a global rate limiter and cache is the compliant design. Photon is a search-as-you-type geocoder built on the same data, check its current usage terms before relying on its public instance.
- Response fields: `osm_type`, `osm_id`, `name` (localized, for example "Wien, Österreich" or "St. Stephen's Cathedral"), `category`, `lat`, `lon`, `country`, optional bounding box. Use the `accept-language` parameter.
- Requirements: require a valid Supabase JWT (stops anonymous abuse), user agent and limits from env vars, pytest with mocked HTTP.
- Done when: the endpoints return correct results for "Wien" and "Stephansdom", repeated queries hit the cache, bursts do not exceed 1 request per second upstream.

### B3. DB: places from OSM and per-trip places
- Branch: `feature/db-places-osm`. Area: database. Depends on: nothing.
- Issue: Add OSM identity to `places` and a per-trip place list.
- Changes **(verify against current migrations)**:
  - `places`: add `osm_type`, `osm_id`, `lat`, `lon`, `category`, `source`; unique on (`osm_type`, `osm_id`).
  - New `trip_places (trip_id, place_id, added_by, created_at)` with unique (`trip_id`, `place_id`). Today there is no such table and the app selects all places by city.
  - RLS: members read `trip_places`, only the trip admin inserts or deletes. Removing a row must also delete that trip's votes for the place.
  - Decide how places are inserted: through a small RPC (`add_place_to_trip`) that upserts into `places`, or through the backend.
- Done when: the same OSM place used by two trips is one row in `places`, and each trip has its own list.

### B4. Mobile: real city and place search
- Branch: `feature/osm-search-mobile`. Area: mobile. Depends on: B2, B3, A2.
- Issue: In trip creation, city search and place search call the backend proxy instead of the local JSON. The user picks real names. Selected places are saved to `trip_places`.
- Notes: minimum 3 characters, search on submit (or debounce at 500 ms if the provider allows autocomplete), loading and empty states, offline and rate-limit errors. Add "© OpenStreetMap contributors" to the credits screen and `assets/images/CREDITS.md`. OSM has few photos, so keep the existing category illustration fallback in `SwipeCard`.
- Done when: searching "Wien" lists "Wien, Österreich", a searched landmark can be added to the trip, and it appears in the lobby and swipe deck.

### C1. Backend: merge fairness and routing into `dev`
- Branch: use the existing `feature/backend-fairness-algorithm` and `feature/route-ordering` (open PRs). Area: backend. Depends on: nothing.
- Issue: Open PRs for the finished fairness algorithm (16 tests) and route ordering (nearest neighbour + 2-opt, with tests) so they land in `dev`.
- Done when: both are merged and `pytest` passes on `dev`.

### C2. Backend: itinerary endpoints
- Branch: `feature/backend-itinerary-endpoint`. Area: backend. Depends on: C1, A2.
- Issue: Implement `POST /trips/{id}/itinerary` (returns 202, starts generation) and `GET /trips/{id}/itinerary` (status and result). Verify the Supabase JWT, check the caller is the trip admin (POST) or a member (GET), read votes, run fairness and route ordering, add the LLM explanation, store the result.
- Contract: keep the shape in `PROJECT.md` (`stops` with `placeId`, `order`, `reason`, plus `explanation`) and add `status`. Errors: 401, 403, 404, 409 when there are not enough votes.
- Done when: a trip with votes returns an ordered itinerary; errors behave as listed; tests cover each error.

### C3. Backend hosting
- Branch: `chore/backend-hosting`. Area: backend. Depends on: nothing.
- Issue: Run FastAPI somewhere phones can reach over HTTPS and set `EXPO_PUBLIC_API_URL`. Document env vars (Supabase URL and keys, LLM key, openrouteservice key, user agent).
- Options: a free-tier host (for example Render, Railway or Fly.io, check current limits) or, for moderated tests only, a laptop with a tunnel (ngrok or Cloudflare Tunnel).
- Done when: a phone on mobile data can call `GET /health`.

### C4. Mobile: itinerary screen
- Branch: `feature/itinerary-screen`. Area: mobile. Depends on: C2 (can start earlier against a fixture that follows the contract).
- Issue: After voting, the admin can generate the plan. Show ordered stops by day with the reason for each stop and the explanation text. Handle pending, failed and "not enough votes".
- Done when: all members see the same itinerary and the admin can regenerate it.

### D1. RLS audit
- Branch: `chore/rls-audit`. Depends on: A1 to A5.
- Issue: Review every table and function against section 3, test with two accounts, fix gaps, add a short note to `PROJECT.md`.

### D2. User testing prep
- Branch: `docs/user-testing`. Depends on: most of A and B.
- Issue: Write `docs/user-testing.md`: moderated sessions on team phones (about 15 minutes each, five or more peers), a task script (register, create a trip, invite a friend by QR and by code, vote, view the plan), notes template, and a 10-question SUS (System Usability Scale) questionnaire. iOS distribution needs a paid Apple developer account, so moderated tests on our own devices avoid that. An Android build through EAS internal distribution is optional.

## 6. QR types

| QR | Payload | Shown where | Scanned where | Effect |
|---|---|---|---|---|
| Profile QR | `roamies://user/<profile-uuid>` | Profile tab | Trip details, "Add via QR" | Adds that user to the trip |
| Trip QR | `roamies://trip/join?code=<invite_code>` | After trip creation, trip share screen | Join screen or the camera app | Joins the trip through `join_trip_by_code` |

Both payloads carry no personal data. Always validate payloads before acting on them.

## 7. Suggested order

1. Today: start A1, B1, B2, B3, C1, C3 in parallel (different people, no overlap).
2. As A1 lands: A2, then A3, A4, A5.
3. B4 and C2 once their inputs exist, then C4.
4. D1 and D2 last, with at least one full day for a bug bash before the first user test.
