# Roamies: Project Guide

The single shared guide for the team and for AI agents. If something here is wrong or outdated, fix it in the same PR that changes the code.

Contents: [1. What we are building](#1-what-we-are-building) | [2. Tech stack and structure](#2-tech-stack-and-structure) | [3. Conventions](#3-conventions) | [4. Data and API contract](#4-data-and-api-contract) | [5. Open questions](#5-open-questions) | [6. Decision log](#6-decision-log) | [7. Rules for AI agents](#7-rules-for-ai-agents)

## 1. What we are building

Roamies is a group trip planning app. Members of a group swipe yes or no on places (sights, food, activities) in a destination city. The system combines everyone's votes with a fairness-aware strategy, orders the chosen places into a sensible route, and an LLM explains the plan in plain language.

First version scope: one city, about 50 curated places, swipe voting, group aggregation, route ordering, AI explanation. Out of scope for now: live data feeds, payments, booking, continuous location tracking.

Course context: Semester Project (SEM1PR_INT2PT), FH Oberösterreich, Hagenberg, WS26/27. See the shared proposal document for the full proposal and evaluation plan.

## 2. Tech stack and structure

| Layer | Choice | Why |
|---|---|---|
| Mobile app | React Native (Expo) + TypeScript | Team decision, native feel, swipe gestures. Uses Development Builds (`expo-dev-client`). |
| Backend | FastAPI (Python) | Fairness algorithm and LLM calls live in Python |
| Database, auth, realtime | Supabase (PostgreSQL) | Hosted, auth and realtime included |
| LLM | Groq API or Gemini (to be decided) | Behind a small interface in `backend/app/services/llm.py` so the provider can be swapped |
| Maps | react-native-maps or MapLibre with OpenStreetMap tiles (to be decided) | Check Expo compatibility and API key requirements |
| Hosting | Local-first for now | To be decided later, check free-tier limits before choosing |

### How the parts work together

- **Supabase** handles login, the database, and realtime updates (for example showing who has finished voting).
- **FastAPI** is the "brain": fairness algorithm, route ordering, LLM call. It keeps API keys on the server.
- The **app** talks to Supabase directly for auth, reading places, writing votes, and realtime. It calls FastAPI only to generate a plan, sending the Supabase access token in the `Authorization` header.
- The fairness algorithm chooses the places. The LLM only explains the result. LLM output is always validated against known place ids.

### Repository layout

```
roamies/
├── data/
│   └── places.json              # Curated place dataset (source of truth in git)
├── scripts/
│   └── load_places.py           # Script to load data/places.json into Supabase
├── supabase/
│   └── migrations/              # Database migration SQL files
├── mobile/                      # Expo + React Native + TypeScript
│   ├── src/
│   │   ├── app/                 # Expo Router file-based screens
│   │   │   ├── _layout.tsx      # Root Stack navigation
│   │   │   ├── index.tsx        # Splash intro
│   │   │   ├── onboarding.tsx   # First-launch onboarding (3-slide photo FlatList)
│   │   │   ├── welcome.tsx      # Photo hero with the Login / Register choice
│   │   │   ├── login.tsx        # Login
│   │   │   ├── register.tsx     # Register
│   │   │   ├── (tabs)/          # Bottom tabs (headless `expo-router/ui`)
│   │   │   │   ├── _layout.tsx  # Custom bar: Trips · Activity · (+) · Chat · Profile
│   │   │   │   ├── home.tsx     # Trips tab / home dashboard
│   │   │   │   ├── activity.tsx # Trip activity notifications feed
│   │   │   │   ├── chat.tsx     # Placeholder (future LLM assistant)
│   │   │   │   └── profile.tsx  # Placeholder
│   │   │   └── trips/
│   │   │       ├── new.tsx      # Create trip
│   │   │       ├── join.tsx     # Placeholder: join with an invite code
│   │   │       └── [id]/
│   │   │           ├── index.tsx    # Trip details
│   │   │           ├── lobby.tsx    # Trip voting lobby
│   │   │           ├── scan.tsx     # QR invite scanner
│   │   │           └── swipe.tsx    # Full-screen swipe deck
│   │   ├── components/          # Reusable UI
│   │   │   ├── auth/            # AuthLayout, OAuthButtons
│   │   │   ├── home/            # HomeHeader, NextUpCard, TripCard, TripCover,
│   │   │   │                    # CreateTripCard, EmptyState, HomeSkeleton
│   │   │   ├── navigation/      # TabBar (headless tabs, centre + action)
│   │   │   ├── onboarding/      # OnboardingSlide, PaginationDots
│   │   │   ├── trips/           # Trip details, lobby and swipe building blocks
│   │   │   └── ui/              # AvatarStack, PrimaryButton, PhotoHero, Scrim,
│   │   │                        # Skeleton, StatusChip, SectionHeader,
│   │   │                        # InlineBanner, FadeIn, ScreenPlaceholder, TextField
│   │   ├── lib/
│   │   │   ├── supabase.ts      # Supabase client (lazy init, AsyncStorage persistence, PKCE)
│   │   │   ├── oauth.ts         # Google sign-in via Supabase hosted OAuth
│   │   │   ├── api.ts           # apiFetch helper (attaches Supabase Bearer token)
│   │   │   ├── onboarding.ts    # hasSeenOnboarding flag (AsyncStorage)
│   │   │   ├── theme.ts         # Light/dark tokens and useTheme
│   │   │   ├── trips.ts         # Mock trips, useTrips, status copy (Supabase later)
│   │   │   ├── places.ts        # Places, votes, mock fallback, useTripPlaces
│   │   │   ├── useReducedMotion.ts
│   │   │   └── useAnimatedValue.ts
│   │   └── types/
│   │       ├── place.ts         # Place and PlaceCategory definitions
│   │       └── trip.ts          # Trip, TripMember, TripStatus (design assumptions)
│   ├── .env.example
│   └── tsconfig.json            # Path alias: `@/*` maps to `./src/*`
└── backend/                     # FastAPI (Python)
    ├── app/
    │   ├── core/
    │   │   └── config.py        # Settings (pydantic-settings) & env config
    │   ├── routers/
    │   │   └── health.py        # /health endpoint
    │   ├── schemas/             # Pydantic models (CamelModel for camelCase JSON)
    │   │   ├── base.py
    │   │   └── place.py
    │   └── services/            # Pure domain logic functions
    │       ├── fairness.py      # Fairness aggregation (deterministic, no LLM)
    │       ├── routing.py       # Route ordering (distance-based)
    │       └── llm.py           # LLM plan explanation (validates place IDs)
    ├── tests/
    │   └── test_health.py       # pytest test suite
    ├── pytest.ini               # Sets pythonpath = .
    ├── requirements.txt
    └── .env.example
```

## 3. Conventions

**Naming**
- All JSON field names that cross the network are camelCase (`placeId`, `openingHours`).
- Python code and database columns use snake_case. The conversion happens at the boundary: Pydantic models use a camelCase alias (`CamelModel`), and the app converts Supabase rows once in one place.
- Place `id` is a readable slug such as `vie-albertina`.

**Git**
- Branches: `main` (stable, demo and hand-in versions), `dev` (integration, default branch), short-lived `feature/...`, `fix/...`, `docs/...` created from `dev`.
- Feature branch → PR into `dev` (squash merge). `dev` → `main` by PR every week or at each milestone (merge commit, not squash).
- One issue = one branch = one pull request, linked with `Closes #N`.
- No direct pushes to `main` or `dev`. Every change needs at least one review.

**Secrets**
- Real values live only in local `.env` files, which are never committed. `.env.example` files list the variable names with empty values.
- The Supabase **service role key** is for the backend and local scripts only. It never goes into `mobile/`.
- Row Level Security (RLS) must be enabled on every Supabase table. The anon key in the app is only safe because of RLS.

**Code**
- Backend data shapes are Pydantic classes in `backend/app/schemas/`. Logic is plain functions in `backend/app/services/`.
- Add or update tests for any logic you change (backend: pytest).

**API contract rule**
- When the contract changes, change this file first, then the code, and mention it in the PR.

## 4. Data and API contract

### Place data format (draft, team to confirm)

`data/places.json` is a JSON array. It is the source of truth in git and is loaded into the Supabase `places` table.

```json
{
  "id": "vie-albertina",
  "city": "Vienna",
  "name": "Albertina",
  "category": "museum",
  "lat": 48.2047,
  "lng": 16.3685,
  "openingHours": "Mo-Su 10:00-18:00",
  "description": "Art museum with a large collection of graphic art.",
  "imageUrl": null,
  "imageCredit": null
}
```

- `category` is one of: `museum`, `landmark`, `food`, `park`, `viewpoint`, `activity`. Do not invent new values without updating this file.
- Missing data is `null`, never an empty string.
- `openingHours` is display text only for now. Parsing it is out of scope for the first version.
- Images need a recorded source and license in `imageCredit`.
- Place data from OpenStreetMap must credit "© OpenStreetMap contributors".


### Supabase tables (to be updated)

All columns are required (`NOT NULL`) unless explicitly marked nullable.
See migrations in `supabase/migrations`.

`users`: Supabase already provides `auth.users` for login accounts. We do not create another login table or store passwords ourselves. Each user has an `id uuid primary key`, which other tables reference.
  Auth: use Supabase Auth for signup and login. FastAPI verifies the user's access token to obtain their user ID.
  Access: `auth.users` is not exposed through the normal table API. Use the Auth SDK to retrieve authenticated user information.

`profiles`: `id uuid primary key references auth.users(id) on delete cascade`, `username text unique nullable`, `full_name text not null`, `avatar_path text nullable`, `bio text nullable`, `home_city text nullable`, `travel_style text nullable check (travel_style in ('foodie', 'culture', 'relaxed', 'active', 'budget'))`, `dietary_preferences text[] default '{}'`, `created_at timestamptz default now()`, `updated_at timestamptz default now()`.
  Purpose: stores user profile information, personal details, travel style, and dietary preferences for group trip matching and lobby display.
  RLS: all authenticated users can read; only the user themselves can insert or update their row (`auth.uid() = id`).
  Trigger: `on_auth_user_created` trigger automatically inserts a default row on signup in `auth.users`.
  Storage: `avatars` public storage bucket. Relative path stored as `avatar_path` (e.g. `{user_id}/avatar_{timestamp}.jpg`). Authenticated users can upload/update only within their own `{user_id}/*` path.

`places`: `id text primary key`, `city text`, `name text`, `category text`, `lat double precision`, `lng double precision`, `opening_hours text nullable`, `description text nullable`, `image_url text nullable`, `image_credit text nullable`.
  RLS: any signed-in user can read; nobody can insert, update, or delete from the app.
  Open question: should we add `country text` to `places` and `trips` to record which country the city is in?

`trips`: `id uuid primary key`, `name text`, `city text`, `country text nullable`, `description text nullable`, `start_date date nullable`, `end_date date nullable`, `cover_url text nullable`, `invite_code text unique not null` (6-char uppercase code), `created_by uuid references auth.users(id)`, `created_at timestamptz default now()`.
  Purpose: stores each trip, its destination, optional description and date range, invite code, and creator.
  RLS: signed-in users can create trips with themselves as the creator. The creator and members can read; any trip admin (`trip_members.role = 'admin'`) can update; only the original creator (`created_by`) can delete.
  RPCs: `join_trip_by_code(p_code text)` (`security definer`) joins the signed-in user to the matching trip in `trip_members` and returns `trip_id` (rejecting ended trips with `'You cannot join a past trip.'`); `get_trip_vote_counts(p_trip_id uuid)` (`security definer`) returns `(user_id, vote_count)` for members of `p_trip_id` without exposing individual yes/no votes; `get_trip_place_like_counts(p_trip_id uuid)` (`security definer`, members only) returns `(place_id text, like_count bigint)` for every non-must `trip_places` row (`0` for unvoted places). It returns zero rows while voting is still blind: the trip must be past (`end_date < current_date`) or every member must have voted on every non-must place; `get_trip_place_voters(p_trip_id uuid)` (`security definer`, members only) returns `(place_id, user_id, username, full_name, avatar_path, liked)` per non-must place only after the itinerary is `ready` (`trip_itineraries.status = 'ready'`) or the trip is past (`end_date < current_date`).
  Past-trip lock: once `end_date < current_date`, `BEFORE` triggers (`private.prevent_past_trip_mutation()`) reject updates to `trips` and any insert, update, or delete on `trip_places`, `votes`, and `trip_members` (errcode `22023`). Still allowed: the creator deleting the trip (cascade) and a member leaving on their own.

`trip_places`: `trip_id uuid references trips(id) on delete cascade`, `place_id text references places(id) on delete cascade`, `is_must boolean default false`, `added_by uuid references auth.users(id)`, `created_at timestamptz default now()`, `primary key (trip_id, place_id)`.
  Purpose: links curated or user-selected OSM places to a specific trip, tracking whether each place is locked in (`is_must = true`) or open for voting.
  RLS: trip members can read; any trip admin (`trip_members.role = 'admin'`) can add, update, or remove places.
  RPCs: `add_place_to_trip(...)` (`security definer`) verifies `private.is_trip_admin(p_trip_id)`, upserts the place into `places`, and links it in `trip_places`; `remove_place_from_trip(p_trip_id, p_place_id)` (`security definer`) verifies `private.is_trip_admin(p_trip_id)` and removes the place and its votes for that trip.

`trip_members`: `trip_id uuid references trips(id)`, `user_id uuid references auth.users(id)`, `role text not null default 'member' check (role in ('admin', 'member'))`, `joined_at timestamptz default now()`, `primary key (trip_id, user_id)`.
  Purpose: links users to trips, stores per-trip admin/member role, and prevents duplicate membership.
  RLS: the creator and members can read their trip's membership list. `authenticated` cannot insert or update `role` directly. Only trip admins can add members directly (e.g., via Profile QR scan). Non-creator members can leave; the original creator (`trips.created_by`) can remove any other member or demote promoted admins; promoted admins can promote regular members and remove regular members only (cannot demote/remove the creator or other admins).
  RPCs: `add_trip_member_by_username(p_trip_id uuid, p_username text)` (`security definer`, admin-only) looks up a profile by username case-insensitively and adds them as `'member'`; `set_trip_member_role(p_trip_id uuid, p_user_id uuid, p_role text)` (`security definer`, enforces Creator > Admin > Member and keeps at least 1 admin); `remove_trip_member(p_trip_id uuid, p_user_id uuid)` (`security definer`, enforces Creator > Admin > Member and cascades votes on removal).
  **The trip creator must also have a row in `trip_members` with `role = 'admin'` so they can vote and manage the trip. The `add_trip_creator` trigger inserts this row automatically on trip creation.**

`votes`: `trip_id uuid`, `user_id uuid`, `place_id text references places(id)`, `liked boolean`, `created_at timestamptz default now()`, `primary key (trip_id, user_id, place_id)`, `foreign key (trip_id, user_id) references trip_members(trip_id, user_id)`.
  Purpose: stores one yes/no vote per member, place, and trip. `true` means yes; `false` means no; no row means not voted.
  RLS: members can read and change only their own votes. The fairness backend needs authorized access to the group's votes after verifying the requesting user's trip membership.

`trip_activities`: `id uuid primary key default gen_random_uuid()`, `trip_id uuid references trips(id) on delete cascade`, `actor_id uuid references auth.users(id) on delete set null`, `event_type text not null` (`trip_dates_updated`, `place_added`, `place_removed`, `member_joined`, `voting_finished`, `itinerary_ready`), `metadata jsonb not null default '{}'`, `created_at timestamptz default now()`.
  Purpose: stores chronological trip events for the Activity notifications feed.
  RLS: trip members and creators can `select`; writes happen only via `security definer` triggers on `trips`, `trip_places`, `trip_members`, and `votes` (with `execute` revoked from `public`). The `trip_places` delete trigger skips logging when the parent `trips` row no longer exists (`ON DELETE CASCADE`).

`trip_activity_dismissals`: `user_id uuid references auth.users(id) on delete cascade`, `activity_id uuid references trip_activities(id) on delete cascade`, `dismissed_at timestamptz default now()`, `primary key (user_id, activity_id)`.
  Purpose: tracks which activity rows an individual user has swiped to dismiss so dismissing an item only hides it from that user's feed.
  RLS: authenticated users can `select`, `insert` (for activities belonging to trips they are a member/creator of), and `delete` only their own rows (`user_id = auth.uid()`).

All app tables require RLS and explicit table permissions. These are intended access rules; they still need implementing and testing. Backend requests using a secret/service-role key bypass RLS and require their own authorization checks.

Still to design in separate issues: user-added places (see open questions).

### Database validation
Manually tested through the Python Supabase client with two test users:
trip creation, automatic creator membership, trip updates, place reads, vote creation and updates, membership addition and leaving, restricted access for unrelated users, blocked trip updates by non-creators, and trip deletion with cascading membership and vote cleanup.


### FastAPI endpoints

`GET /health`
- Response 200: `{ "status": "ok" }`

`POST /trips/{tripId}/itinerary`
- Header: `Authorization: Bearer <Supabase access token>`
- Permissions: valid JWT and caller must be a trip admin (`trip_members.role = 'admin'`).
- Body: none for now.
- Response `202 Accepted`:

```json
{
  "tripId": "t_123",
  "status": "building",
  "generatedAt": null
}
```

- Errors: `401` invalid or missing token, `403` caller is not a trip admin, `404` unknown trip, `409` trip cannot be planned yet (not all members voted, missing dates, no places, or no positive votes).

`GET /trips/{tripId}/itinerary`
- Header: `Authorization: Bearer <Supabase access token>`
- Permissions: valid JWT and caller must be a trip member.
- Response `200 OK`:

```json
{
  "tripId": "t_123",
  "status": "ready",
  "generatedAt": "2026-12-20T18:30:00Z",
  "explanation": "Plain language summary of the plan.",
  "fairnessSummary": {
    "minSatisfaction": 0.75,
    "majorityMinSatisfaction": 0.5,
    "memberScores": [
      { "userId": "u_1", "name": "Osman", "likedCount": 6, "includedCount": 5 }
    ]
  },
  "days": [
    {
      "day": 1,
      "date": "2026-05-14",
      "totalDistanceMeters": 2150,
      "totalDurationSeconds": 1620,
      "stops": [
        {
          "placeId": "vie-stephansdom",
          "order": 1,
          "name": "St. Stephen's Cathedral",
          "category": "landmark",
          "lat": 48.2085,
          "lng": 16.3731,
          "openingHours": "Mo-Su 06:00-22:00",
          "imageUrl": null,
          "isMust": false,
          "likedByCount": 4,
          "totalMembers": 4,
          "inMajorityPlan": true,
          "helpedMemberNames": [],
          "reason": "Liked by all 4 members."
        }
      ],
      "legs": [
        {
          "fromPlaceId": "vie-stephansdom",
          "toPlaceId": "vie-albertina",
          "distanceMeters": 680,
          "durationSeconds": 510,
          "geometry": null
        }
      ]
    }
  ],
  "unassignedStops": [],
  "error": null
}
```

- `status` is one of: `idle`, `building`, `ready`, `failed` (`404` when no itinerary has been generated yet is treated as `idle` by the app).
- `leg.geometry` is optional (`Array<[lat, lng]> | null`). When present, the app draws the street-following walking path; when `null`/omitted, it draws a styled curved polyline between consecutive stops.
- `distanceMeters` and `totalDistanceMeters` are nullable (`null` when ORS finds no walking path).
- Errors: `401` invalid or missing token, `403` caller is not a trip member, `404` unknown trip or no itinerary generated yet.

Add one section per new endpoint in the same format (request, response, errors).

### Auth

- Email and password screens exist, but the forms are not wired to Supabase yet (separate issue).
- **Google:** Supabase hosted OAuth with PKCE (`flowType: 'pkce'` + `exchangeCodeForSession`) opened in `expo-web-browser`, so the app can use a browser session without extra native modules. App scheme `roamies://`, bundle/package `com.roamies.app`.
- **Apple:** not implemented. Sign in with Apple requires a paid Apple Developer account (App ID capability, Services ID and a `.p8` key), so it is deferred until that account exists.
- The session is persisted in AsyncStorage; the splash sends a signed-in user straight to `/home`, and a sign-out on a protected screen returns to `/welcome`.
- Google client id/secret live only in the Google Cloud and Supabase dashboards. The app reads only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

## 5. Open questions

- **User-added places:** members may add their own activities to a trip, and these should appear in other members' swipes. Where do they live (same `places` table with a trip reference, or a separate table), and who may add?
- **LLM provider:** Groq or Gemini, and what are the free-tier limits?
- **Maps library and tile source:** which one works with Expo, and does it need an API key?
- **Place data source:** OpenStreetMap often lacks reviews, ratings, and descriptions. Where do we get them, and under which license?
- **Supabase setup:** cloud project or local, and how does the whole team share it?
- **Hosting:** where does FastAPI run for user tests? A phone needs to reach it.
- **Auth method:** email and password, or guest login with a nickname for easier user testing.
- **`country` field:** should we add `country text` to `places` and `trips` to record which country the city is in?

## 6. Decision log

Add a row whenever we choose a technology, change direction, or solve a notable problem. This is the raw material for the reflective report.

| Date | Decision or problem | Why |
|---|---|---|
| 2026-10-19 | Stack: React Native (Expo), Supabase, FastAPI | Team decision. Supabase covers auth, database, realtime. FastAPI hosts the algorithm and LLM calls. |
| 2026-10-20 | Expo SDK 58 + `src/` layout + `expo-dev-client` | Default Expo SDK 58 scaffolds under `src/` with `@/*` alias. Adopted development builds (`expo-dev-client`) over Expo Go due to SDK compatibility. Supabase client works with native URL support (no polyfill required). |
| 2026-10-30 | Splash intro video: baked background instead of transparency | iOS only plays transparent video as HEVC with alpha in a `.mov`, which cannot be encoded reliably on Windows. Because the splash background is a single flat colour, the animation is rendered on `#080C22` and shipped as H.264 `.mp4` with `expo-video`. The colour lives in `mobile/src/lib/theme.ts`, `app.json` and the video file, so all three must stay in sync. |
| 2026-10-30 | Splash video must be re-timed from raw frames, not composited with `overlay` | The WebM master has 1 ms-quantised timestamps. Merging it with a 30 fps background through ffmpeg `overlay` duplicated every third frame at uneven intervals, which reads as judder on device. Decoding the source frames and resampling them in code (premultiplied alpha, 60 fps) removed it. Lesson: verify video output with raw frame-by-frame diffs, not with `tblend`. |
| 2026-11-01 | Onboarding gated by a local `hasSeenOnboarding` AsyncStorage flag, shown once before login, Skip supported | Onboarding happens before login so the flag cannot live on the user account. Local flag needs no new dependency and no backend change. |
| 2026-11-04 | Onboarding and login use a photo-first layout: full-bleed photo, copy on a scrim, pill buttons. New `welcome` screen between onboarding and login holds the Login / Register choice. | Matches the shared design reference and keeps the two forms free of auth-method decisions, so OAuth buttons can be added to `welcome` later without touching the forms. Photo scrims are baked into the JPEGs because a runtime band gradient shows stripes on smooth skies, and `expo-linear-gradient` was not worth a new native module plus dev-client rebuild. |
| 2026-11-05 | Auth: Google through Supabase hosted OAuth with PKCE and `expo-web-browser`; app scheme `roamies`, bundle/package `com.roamies.app`. Apple Sign-In deferred. | PKCE keeps tokens out of the redirect URL and needs no new dependency (`expo-web-browser` and `expo-linking` were already installed). Apple Sign-In needs a paid Apple Developer account, so it cannot be built or tested yet. The session is persisted, so the splash now skips onboarding for a signed-in user. |
| 2026-11-05 | The Supabase client is created lazily (Proxy) instead of at import time | `web.output: "server"` prerenders routes in Node, where `EXPO_PUBLIC_*` values are not inlined. Eager `createClient` made `expo export` throw on every route that imports `lib/supabase.ts`. Lazy init keeps the missing-env error, but only at the first real request. |
| 2026-11-06 | Home navigation uses the headless tabs from `expo-router/ui` with a custom floating bar; the screen moved to `app/(tabs)/home.tsx` | The stock tab bar cannot express the floating pill with the protruding mint `+` from the mockup. Headless tabs keep routing (URLs, focus, per-tab state, deep links) inside the router and only the bar's appearance is ours. The file stays `home.tsx` instead of `index.tsx` so the URL stays `/home` and does not collide with the splash at `/`. Active tab labels use `accentText` because mint fails contrast as small text on a light surface. |
| 2026-11-22 | Trip dates use `@expo/ui/community/datetime-picker` instead of `@react-native-community/datetimepicker`; start and end dates auto-correct each other | The `@expo/ui` wrapper has the same props, is already linked (the profile QR sheet uses `@expo/ui`), and gives a themed iOS SwiftUI calendar (`accentColor`, `themeVariant`) plus a Material 3 dialog on Android, so the community package could be dropped. The trigger card stays ours: iOS shows the calendar in an app-styled modal with a draft value and a Done button. Instead of greying out impossible days, picking a start after the end drags the end along (and the reverse), which keeps the trip window easy to shift and removes the need for any error copy. |
| 2026-12-20 | Itinerary map uses `react-native-webview` with Leaflet + OpenStreetMap raster tiles (with a tile-only CSS dark-mode filter and `https://roamies.app` baseUrl referer); external routes use Google Maps multi-stop walking deep links | CARTO's unauthenticated basemaps now stamp tiles with an `"API KEY REQUIRED"` watermark. Standard OpenStreetMap tiles with a compliant `Referer` (`baseUrl`) and `User-Agent` work without any API key on both iOS and Android, while a CSS filter applied strictly to the tile layer adapts the map to dark mode without altering mint route pins or polylines. External "Open route" buttons launch full multi-stop walking directions in Google Maps (`travelmode=walking`), while individual stop directions open Apple Maps on iOS and Google Maps on Android. |

| 2026-12-27 | Unify external stop directions to Google Maps Universal Links and add one-shot foreground GPS (`expo-location`) on the itinerary map | Plain `http://maps.apple.com/...` links on iOS opened Chrome instead of a native maps app, while multi-stop day routes already used `https://www.google.com/maps/dir/?api=1&...&travelmode=walking`. Using Google Maps Universal Links everywhere keeps all directions actions consistent across iOS and Android. The itinerary map's **My location** button now uses one-shot foreground `expo-location` (`getCurrentPositionAsync` on explicit tap only; continuous tracking remains out of scope) with a vector person marker on a dedicated Leaflet layer, separate from **Fit route**. Requires an Expo dev-client rebuild. |

## 7. Rules for AI agents

- Read this file before every task.
- Do only what the assigned issue describes. No unrelated refactors.
- Never commit or push unless the user explicitly asks for a commit. Leave finished work in the working tree and say it is ready.
- Ask before adding a new dependency.
- Never write secrets into any file. Never touch `.env` files with real values.
- LLM output must be structured JSON and validated. Place ids must be checked against the dataset, never trust invented places.
- Keep the fairness algorithm deterministic and tested. The LLM never chooses places.
- Follow the conventions in section 3, including camelCase JSON at the network boundary.
- If the API contract has to change, update section 4 in the same change and say so in the PR description.
- Add or update tests for any logic you change.
- Explain your changes in plain language in the PR, so a human reviewer can understand them.
