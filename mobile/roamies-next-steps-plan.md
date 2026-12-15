# Roamies: remaining steps before user testing

Audience: the whole team and our coding agents.
Snapshot: updated after completing real Supabase trips, invites, voting persistence, admin editing/deletion, `trip_places`, and email auth.

Conventions (from `docs/PROJECT.md` and `AGENTS.md`): one issue, one branch, one pull request into `dev`, conventional commits (`feat(trips): ...`), no direct pushes to `main`. Branches start from `dev`.

---

## 1. Where we are

Working today:
- Email/password + Google sign-in, session persistence, profile editing + avatar upload (`public.profiles` + `avatars`).
- Real Supabase trips (`useTrips`, `useTrip`, `createTrip`, `updateTripDetails`, `deleteTrip`), 6-char invite codes (`join_trip_by_code` RPC), Trip QR + Share Link + Clipboard copy (`TripInviteCard`), and `/trips/join` (code + Trip QR scanner).
- Per-trip places (`public.trip_places`, `add_place_to_trip`, `remove_place_from_trip`), city-biased Photon place autocomplete in trip creation & editing, and persistent voting (`public.votes` + `get_trip_vote_counts`).
- Admin-only trip editing/deletion (`created_by`) and `no-dates` voting guard.

Remaining:
- **A4:** Verify two-device profile QR scanning (`Add via QR`) end-to-end.
- **B2 / B4 (optional for production):** Move Photon/Nominatim geo search behind a rate-limited FastAPI `/geo/*` proxy.
- **C1–C4:** Merge fairness/route algorithms (`dev`), implement `POST/GET /trips/{id}/itinerary`, host FastAPI over HTTPS, and build the mobile itinerary screen.
- **D1–D2:** Full RLS audit with two accounts and user-testing prep.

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

## 4. Remaining Dependency Map

```
A4 profile-qr-add-member (verify on two devices)

B2 geo-proxy (backend) --> B4 osm-search-mobile (optional: replace direct Photon calls)

C1 backend-merge-algorithms --> C2 backend-itinerary-endpoint --> C4 itinerary-screen
C3 backend-hosting (needed by B2, C2 and for user tests)

D1 rls-audit, D2 user-testing-prep (after C is done)
```

Independent branches that can start today: **A4 (verify), B2, C1, C3**.

## 5. Remaining Tasks

Each task: branch, owner area, dependencies, a short issue text you can paste, and what "done" means.

### A4. Mobile: verify adding a member by scanning their profile QR
- Branch: `feature/profile-qr-add-member`. Area: mobile.
- Issue: Verify "Add via QR" in trip details (`roamies://user/<profile-uuid>`) end-to-end on two devices: validate payload, handle repeated scans, denied camera permission, and confirm the added member appears on both phones.
- Done when: scanning a profile QR makes that user appear in the member list on both phones.

### B2. Backend: OpenStreetMap search proxy (production compliance)
- Branch: `feature/backend-geo-proxy`. Area: backend. Depends on: nothing (needs C3 for phones).
- Issue: Add `GET /geo/cities?q=` and `GET /geo/places?q=&city=` that query OpenStreetMap data and return a normalized list.
- Rules from the public Nominatim usage policy: at most **1 request per second for the whole application**, custom `User-Agent` identifying Roamies, cache results, show OSM attribution, and require a valid Supabase JWT.
- Done when: endpoints return results for "Vienna" and "Stephansdom", repeated queries hit cache, bursts do not exceed 1 request/s upstream.

### B4. Mobile: switch city/place search to backend geo proxy
- Branch: `feature/osm-search-mobile`. Area: mobile. Depends on: B2.
- Issue: Point `mobile/src/lib/geo.ts` (`searchDestinations` / `searchCityPlaces`) to the FastAPI `/geo/*` proxy and add "© OpenStreetMap contributors" to the credits screen and `assets/images/CREDITS.md`.
- Done when: trip creation and edit search go through FastAPI instead of calling Photon/Nominatim directly from the client.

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

1. Start **C1**, **C3**, **B2**, and **A4** verification in parallel.
2. Build **C2** (`POST/GET /trips/{id}/itinerary`) and **C4** (mobile itinerary screen).
3. Run **D1** (RLS audit) and **D2** (user testing prep) before the first user test.
