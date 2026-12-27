# Roamies: Next Steps & Current Plan

Audience: the whole team and our coding agents.
Snapshot: updated 2026-12-27. Single consolidated plan (merged `mobile/mobile-fixes-task-distribution.md` into this file).

Conventions (from `docs/PROJECT.md` and `AGENTS.md`): one issue, one branch, one pull request into `dev`, conventional commits (`feat(trips): ...`), no direct pushes to `main` or `dev`. Branches start from `dev`. Keep JSON/TypeScript fields `camelCase` and Postgres columns `snake_case`. Enable RLS on every Supabase table and storage bucket.

---

## 1. Where we are

### Completed (merged into `dev`)

| Area | Task | Owner | PR / Commit | Summary |
|---|---|---|---|---|
| Auth & Profile | Auth, profile & avatars | Mobile | merged | Email/password + Google sign-in, session persistence, profile editing + avatar upload (`public.profiles` + `avatars`). |
| Trips & Voting | Real trips, invites, `trip_places`, voting | Mobile | PR #43 | `useTrips`, `useTrip`, CRUD, 6-char invite codes (`join_trip_by_code`), Trip QR/link/copy, city-biased Photon autocomplete, persistent `votes` + `get_trip_vote_counts`, `no-dates` guard. |
| Backend | **C1** Fairness & routing | Backend | PR #4, PR #10 | `backend/app/services/fairness.py` (least-misery) and `backend/app/services/routing.py` (ORS matrix + VROOM). |
| Backend | LLM explanation | Backend | PR #52 | `backend/app/services/llm.py` (Gemini/Groq OpenAI-compatible client, validated JSON, template fallback). |
| Mobile | **C4** Itinerary screen (UI + preview) | Osman | PR #50 | View itinerary screen, OSM map (`react-native-webview` + Leaflet), preview engine. Ready to wire to live FastAPI once **C2** and **C3** land. |
| Mobile | **E1 / M1** Sync & pull-to-refresh | Osman | PR #45 | Silent `refresh()` + `refreshing`, `useFocusEffect` + `RefreshControl` across Home, Trip Details, Lobby, and Swipe. |
| Mobile | **E2 / F1** Duplicate username inline error | Julia | PR #47 | Detects Postgres `23505` unique violation in `saveProfile()` and shows inline error under Username field. |
| Mobile | **E3 / F2** Profile pictures everywhere | Julia | PR #48 | Reusable `UserAvatar` component integrated in Home header, avatar stacks, trip member list, and voting lobby. |
| Mobile & DB | **E4 / M2** Multi-admin & member mgmt | Osman | PR #46, PR #49 | `trip_members.role`, `is_trip_admin()`, admin-only QR/username invites, remove member, promote/demote RPCs, `UserAvatar` in modals. |
| Mobile & DB | **E5 / F3** City/place photos & trip covers | Julia | PR #53 | Wikimedia/Wikidata photo fetching, public `trip-covers` storage bucket (admin-only writes), custom cover upload in create/edit modals. |
| Mobile & DB | **E6 / F4** Activity notifications feed | Julia & Osman | PR #55 | `trip_activities` + triggers, `trip_activity_dismissals` per-user RLS, cascade delete trigger guard, `FlatList` feed with swipe-to-dismiss and rollback fix. |
| Mobile & DB | **M3** Past-trip lock & real group votes | Osman | PR #56 | `get_trip_place_like_counts` RPC (blind-vote gated), `prevent_past_trip_mutation()` triggers, friendly `join_trip_by_code` past-trip error (`20261227000003`), removed all place/vote mocks and synthetic 62% preview votes, read-only past-trip UI (`Review Votes` + creator `Delete trip`), trip-name Home cards, expandable `Description` card. |
| Mobile | **M4** Unified Maps links & one-shot GPS | Osman | PR #57 (`e90f71a`) | Unified Google Maps Universal Links on iOS/Android, foreground-only `expo-location` **My location** (pulsing SVG person marker on dedicated Leaflet layer, Settings alert on denial) separate from **Fit route**. Works in Expo Go; standalone/dev-client builds need a rebuild for the native module and custom `app.json` prompt. |
| Mobile CI | Stale Jest expectations | Copilot | PR #54 | Fixed stale mobile typecheck/lint/Jest expectations. |

> **Why C2 is now the #1 blocker:** PR #56 removed the fake 62% synthetic preview votes from `mobile/src/lib/itinerary.ts`. Until FastAPI **C2** (`service_role`) aggregates real multi-member votes across devices, local preview can only see the current user's own votes plus revealed aggregate counts.

---

## 2. Dependency map

```
[DONE] C1 fairness + routing (PR #4, #10) + LLM (PR #52)
   |
   v
[PHASE 1] C2 backend-itinerary-endpoint (also fixes /health 404 + adds trip_itineraries)
   |
   +--> [DONE: UI] C4 itinerary-screen (connect live API once C2 + C3 are up)
   |
   +--> [PHASE 2] C5 trip-assistant-chat (backend POST /trips/{id}/chat + mobile (tabs)/chat.tsx)

C3 backend-hosting (HTTPS URL + EXPO_PUBLIC_API_URL, needed for phones on mobile data)
A4 profile-qr-add-member (manual two-device check of admin-only QR add)
D1 rls-audit (audit all tables/RPCs/buckets with two accounts, after C2 migration)
D2 user-testing-prep (docs/user-testing.md: task script + SUS questionnaire)
B2 geo-proxy --> B4 osm-search-mobile (optional for production Nominatim compliance)
```

---

## 3. Architecture decision (Option A)

The app talks to Supabase directly for auth, trips, membership, votes, activity feed, and profiles, protected by RLS. FastAPI is used only for logic that needs secrets, `service_role` cross-user reads, or heavy orchestration.

| Feature | Where it lives | FastAPI endpoint needed? |
|---|---|---|
| Sign up, sign in, sign out, Google | Supabase Auth | No |
| Create, list, read, update, delete trip | Supabase tables + RLS | No |
| Invite code, join by code / link / trip QR | Postgres function (RPC) | No |
| Member management (username/QR, remove, admin roles) | Supabase `trip_members.role` + admin RPCs | No |
| Vote, vote progress, revealed place like counts | Supabase `votes` + RPCs | No |
| Trip cover upload & avatars | Supabase Storage (`avatars`, `trip-covers`) + RLS | No |
| Activity feed | Supabase `trip_activities` + `trip_activity_dismissals` + triggers | No |
| Health check | FastAPI `GET /health` | **Yes** (restore; currently 404) |
| Itinerary generation (fairness + routing + LLM text) | FastAPI `POST /trips/{id}/itinerary` | **Yes (Phase 1 / C2)** |
| Read itinerary | FastAPI `GET /trips/{id}/itinerary` (backed by `trip_itineraries`) | **Yes (Phase 1 / C2)** |
| Trip assistant chatbot | FastAPI `POST /trips/{id}/chat` | **Yes (Phase 2 / C5)** |
| City and place search (OpenStreetMap) | FastAPI `GET /geo/cities`, `GET /geo/places` | **Yes (Optional / B2)** |

The unused `groups/*` and `users/*` routers in `backend/app/routers/` (and open PR #44 targeting `feature/crud`) are not used by the app under Option A.

---

## 4. Security model

- The anon key is public by design (bundled in the app). All client security comes from RLS policies + `auth.uid()`.
- `EXPO_PUBLIC_*` variables are shipped inside the app. Never put `service_role`, LLM keys, or `ORS_API_KEY` there.
- Every table (including new `trip_itineraries`) needs RLS enabled and explicit grants (`anon` / `authenticated` revoked where writes are server-only).
- `security definer` functions must set `search_path = ''`, read `auth.uid()` from the session, validate input, avoid dynamic SQL, and revoke `EXECUTE` from `public`.
- Storage buckets need their own policies (`avatars`: per-user folder; `trip-covers`: admin-only write under `{trip_id}/*`).
- FastAPI talks to Supabase with `service_role`, which **bypasses RLS**, so every FastAPI route must:
  1. Verify the Supabase JWT from `Authorization: Bearer <token>` (`401` if invalid/missing).
  2. Never trust user IDs from body or query string.
  3. Check trip existence (`404`) and membership or admin role (`403`) itself.
  4. Cover `401`, `403`, `404`, and `409` in pytest.
- Known hardening item: 6-char invite codes should eventually get attempt limiting or expiry before wide public launch.

---

## 5. Remaining Tasks

### Phase 1 — C2. Backend: itinerary endpoints + `/health` fix + `trip_itineraries`
- **Branch:** `feature/backend-itinerary-endpoint`. **Area:** backend + Supabase migration.
- **Confirmed decisions:**
  - **Migration:** `supabase/migrations/20261228000001_create_trip_itineraries.sql` (table `public.trip_itineraries` with RLS allowing member `SELECT` only, `service_role` writes, plus `trg_log_itinerary_ready_activity` inserting `itinerary_ready` into `trip_activities`).
  - **ORS routing fallback (Option A):** Always call OpenRouteService (`routing.plan_days`) first for real street walking times and VROOM day clustering. If `RoutingUnavailable` occurs (missing `ORS_API_KEY`, rate limit, or network failure), catch it in `services/itinerary.py`, log a warning, and fall back to a deterministic Haversine nearest-neighbor day split so demos never break. Keep `routing.py` itself strict so all 28 `test_routing.py` tests stay untouched.
  - **Voting completion & past-trip rules (`409 Conflict` on `POST`):**
    - Reject if `end_date < date.today()` (matches PR #56 past-trip lock).
    - Reject if dates are missing/invalid or `trip_places` is empty.
    - Reject if non-must (`is_must = false`) places exist and any member has not voted on all of them.
    - If **all** places are `is_must = true` (zero votable places), everyone automatically counts as finished voting so the itinerary can be generated immediately.
    - Reject if zero must-visit places AND zero positive (`liked = true`) votes exist.
- **Key deliverables:**
  - Restore `backend/app/routers/health.py` (`GET /health` -> `{"status": "ok"}`), fixing currently failing `test_health.py`.
  - Add `backend/app/core/auth.py` (JWT verify), `get_supabase_admin_client()` in `supabase_client.py`, missing settings in `config.py`, and `CORSMiddleware` in `main.py`.
  - Add `backend/app/schemas/base.py` (`CamelModel`) and `backend/app/schemas/itinerary.py` matching `docs/PROJECT.md` and `mobile/src/types/itinerary.ts`.
  - Add optional `duration_s: int | None = None` to `Leg` in `routing.py` (zero extra ORS calls, backward-compatible).
  - Add `backend/app/services/itinerary.py` and `backend/app/routers/itinerary_router.py`:
    - `POST /trips/{trip_id}/itinerary` (`202 Accepted`, marks `building`, runs pipeline in `BackgroundTasks`).
    - `GET /trips/{trip_id}/itinerary` (`200 OK`, or `404` when none generated yet).
  - Tests in `backend/tests/test_itinerary.py` covering `401`, `403`, `404`, `409`, all-must auto-ready, `202 -> ready`, ORS fallback, and LLM template fallback.
- **Done when:** `pytest backend/tests` is fully green and a real voted trip generates and displays a multi-day route end-to-end from FastAPI.

### Phase 2 — C5. Grounded Trip Assistant Chatbot (Backend + Mobile UI)
- **Branch:** `feature/trip-assistant-chat`. **Area:** backend + mobile. **Depends on:** Phase 1 (`C2`).
- **Context:** No chatbot algorithm exists yet (`llm.py` only does single-shot `explain_plan`, and `mobile/src/app/(tabs)/chat.tsx` is a placeholder).
- **Key deliverables:**
  - Backend:
    - Extend `backend/app/services/llm.py` with `complete_messages(...)` (reusing Gemini/Groq OpenAI-compatible client config; existing `complete()` delegates to it).
    - Add `backend/app/schemas/chat.py`, `backend/app/services/chat.py`, and `backend/app/routers/chat_router.py` exposing `POST /trips/{trip_id}/chat`.
    - Ground replies strictly on the trip's `places`, `fairnessSummary`, and generated `trip_itineraries` payload (validating every `referencedPlaceIds` entry against real trip places). Stateless history passed in request body (no new DB table for v1).
    - Return deterministic fallback summary (`source: "fallback"`) if `LLM_API_KEY` is missing or the LLM fails.
    - Tests in `backend/tests/test_chat.py`.
  - Mobile:
    - Add `mobile/src/types/chat.ts`, `mobile/src/lib/chat.ts` (API helper + local preview fallback when `EXPO_PUBLIC_API_URL` is unset + `useTripChat` hook).
    - Add `mobile/src/components/chat/` (`ChatTripPicker`, `ChatMessageBubble`, `ChatSuggestions`).
    - Replace `mobile/src/app/(tabs)/chat.tsx` placeholder with the full Trip Assistant screen above the floating tab bar.
    - Add unit/component tests for chat hook and screen.
- **Done when:** Members can pick a trip on the Chat tab, ask why places were chosen or what to do on a rainy day, and get grounded responses in both live API and local preview modes.

### C3. Backend hosting
- **Branch:** `chore/backend-hosting`. **Area:** backend. **Depends on:** nothing.
- Run FastAPI over HTTPS and set `EXPO_PUBLIC_API_URL` so physical phones can reach it on mobile data. Document required env vars (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ORS_API_KEY`, `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `CORS_ORIGINS`).
- Options: free-tier host (Render / Railway / Fly.io) or a tunnel (ngrok / Cloudflare Tunnel) for moderated user tests.
- **Done when:** a phone on mobile data can call `GET /health`.

### A4. Mobile: verify profile QR add on two physical devices
- **Area:** mobile QA.
- Verify "Add via QR" (`roamies://user/<profile-uuid>`) end-to-end on two devices: valid scan, repeated scan, denied camera permission, non-admin blocked (`E4`), and member appears on both phones.

### D1. RLS audit
- **Branch:** `chore/rls-audit`. **Depends on:** C2 migration.
- Review every table, RPC, and storage bucket against section 4 (including `trip_members.role`, `trip-covers`, `trip_activities`, `trip_activity_dismissals`, `get_trip_place_like_counts`, past-trip triggers, and `trip_itineraries`). Test with two accounts, run Supabase Security Advisor, document findings in `docs/PROJECT.md`.

### D2. User testing prep
- **Branch:** `docs/user-testing`. **Depends on:** C2 + C3 (and C5 if included in testing).
- Write `docs/user-testing.md`: moderated ~15 min sessions (5+ peers), task script (register, create trip, invite via QR/code, vote, generate & view itinerary, ask chat assistant), notes template, and 10-question SUS questionnaire.

### B2 / B4. Optional: OpenStreetMap search proxy
- **Branches:** `feature/backend-geo-proxy` (backend) -> `feature/osm-search-mobile` (mobile).
- Move Photon/Nominatim search behind rate-limited FastAPI `GET /geo/cities?q=` and `GET /geo/places?q=&city=` (max 1 req/s upstream, custom `User-Agent`, caching, valid JWT) and update `mobile/src/lib/geo.ts` + credits.

---

## 6. QR types

| QR | Payload | Shown where | Scanned where | Effect |
|---|---|---|---|---|
| Profile QR | `roamies://user/<profile-uuid>` | Profile tab | Trip details, "Add via QR" (admin-only) | Adds that user to the trip |
| Trip QR | `roamies://trip/join?code=<invite_code>` | After trip creation, trip share card | Join screen or camera app | Joins via `join_trip_by_code` |

Both payloads carry no personal data. Always validate payloads before acting on them.

---

## 7. Suggested order

1. Sync local `dev` with `origin/dev` (includes PR #57 `e90f71a`).
2. **Phase 1 (`C2`):** Build `feature/backend-itinerary-endpoint` (restores `/health`, adds `trip_itineraries`, wires `POST/GET /trips/{id}/itinerary` with Option A ORS fallback and strict voting rules).
3. **Phase 2 (`C5`):** Build `feature/trip-assistant-chat` (backend `POST /trips/{id}/chat` + mobile Chat tab UI).
4. **C3:** Host FastAPI over HTTPS (or tunnel) and set `EXPO_PUBLIC_API_URL` to connect `C4` and `C5` live on phones.
5. **A4**, **D1** (RLS audit), and **D2** (`docs/user-testing.md`) before the first user test.
6. Optional for production: **B2 / B4** (geo proxy).
