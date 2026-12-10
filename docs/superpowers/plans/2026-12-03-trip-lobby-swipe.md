# Trip Lobby & Swipe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Trip Lobby (`/trips/[id]/lobby`) voting dashboard and the full-screen Swipe Deck (`/trips/[id]/swipe`), backed by a resilient places/votes data layer that works with Supabase and mock data without modifying DB schemas.

**Architecture:** `mobile/src/lib/places.ts` fetches `places` (by `trip.city`) and the current user's `votes` from Supabase with deterministic mock-place and mock-tally fallbacks when DB tables are empty or unseeded. Recording or toggling a vote updates reactive state and calls `syncTripVoteProgress` in `mobile/src/lib/trips.ts` so Trip Details and Home stay synchronized. UI is split into focused components under `mobile/src/components/trips/lobby/` and `mobile/src/components/trips/swipe/`, reusing existing theme and UI primitives.

**Tech Stack:** React Native (Expo SDK 58), Expo Router, TypeScript, `@supabase/supabase-js`, `@expo/vector-icons` (`Ionicons`), `react-native-safe-area-context`, React Native `Animated` + `PanResponder`.

**Spec:** `docs/superpowers/specs/2026-12-03-trip-lobby-swipe-design.md`

## Global Constraints

- Follow `docs/PROJECT.md` §3 & §7: camelCase for app/network-boundary types; no new npm dependencies without asking; no secrets in code.
- Reuse `useTheme()`, `onPhoto` from `mobile/src/lib/theme.ts` and existing UI primitives (`StatusChip`, `VoteProgressBar`, `PrimaryButton`, `Skeleton`, `InlineBanner`, `Scrim`).
- Blind voting rule: hide other members' per-place votes while `trip.status` is `'no-dates' | 'voting' | 'waiting'`.
- Revealed mode rule: when `trip.status` is `'building' | 'ready' | 'past'`, show raw **Group Votes** (`X/N liked`, never labeled as final itinerary) and lock votes as **read-only**.
- Do not modify Supabase migrations/schemas or backend FastAPI endpoints in this plan.
- Verification uses `npx tsc --noEmit` and `$env:EXPO_NO_TELEMETRY="1"; npx eslint .` inside `mobile/` (no JS test runner is configured in `mobile/package.json`).

## Implementation rulings (as built)

- `Place.category` stays `PlaceCategory | null`; a missing or unknown category renders as "Place".
- `theme.surfaceSubtle` and `borderRadius: 24` replace the plan's `surfaceMuted` / `radius.card` tokens.
- Supabase unavailable or unseeded falls back silently to deterministic mock places and votes. Mock trip ids are not UUIDs, so they never write to `votes`.
- Mock trips seed their already-voted places from the hand-written `placesLeft`, so Trip Details, Lobby and the swipe deck agree before the first vote. Seeding is deterministic and happens once per app session.
- The swipe completion card takes precedence over the read-only guard; the guard applies while cards remain, including after Undo.
- The lobby route uses `headerShown: false` because the screen draws its own header; the swipe route disables the back gesture so a right-swipe cannot pop the screen.
- Verification is `npx tsc --noEmit` plus `EXPO_NO_TELEMETRY=1 npx eslint .` inside `mobile/`; there is no JS test runner and no new dependency.

## Review Focus

- Unknown or malformed `id` route parameter on `/trips/[id]/lobby` or `/trips/[id]/swipe`: must show a clean not-found state with a back action instead of crashing.
- Attempting to open `/trips/[id]/swipe?mode=modify` when `trip.status` is `'building' | 'ready' | 'past'`: must block editing with a clear read-only notice and a button back to Lobby.
- Place with `imageUrl === null` or failed image load, and long place names/descriptions: `SwipeCard` and `PlaceVoteRow` must render a clean category/gradient fallback and truncate/wrap gracefully.
- Empty category filter result (e.g. a city has no `'park'` places): Lobby must render a clean empty-filter message without hiding the category pills or crashing.
- Rapid Undo or back-navigation mid-swipe: `undoLastSwipe` must restore the exact previous vote (`liked: boolean | null`) and keep `placesLeft` accurate.

---

### Task 1: Define Place & Vote Types and Sync Helper in `trips.ts`

**Files:**
- Create: `mobile/src/types/place.ts`
- Modify: `mobile/src/lib/trips.ts`

**Interfaces:**
- Consumes: `Trip`, `TripStatus`, `notifyTripListeners` (internal to `mobile/src/lib/trips.ts`)
- Produces:
  - `mobile/src/types/place.ts`: `PlaceCategory`, `Place`, `PlaceWithVote`, `LobbyCta`
  - `mobile/src/lib/trips.ts`: `export function syncTripVoteProgress(tripId: string, placesLeft: number): void`

- [ ] **Step 1: Create `mobile/src/types/place.ts`**

Define:
```ts
export type PlaceCategory =
  | 'museum'
  | 'landmark'
  | 'food'
  | 'park'
  | 'viewpoint'
  | 'activity';

export interface Place {
  id: string;
  city: string;
  name: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  openingHours: string | null;
  description: string | null;
  imageUrl: string | null;
  imageCredit: string | null;
}

export interface PlaceWithVote extends Place {
  /** Current user's vote: true = liked, false = passed, null = not voted yet */
  userVote: boolean | null;
  /** Raw group likes count (only populated/shown in revealed mode) */
  groupLikes: number | null;
  /** Total members in the trip for ratio display */
  groupTotal: number;
}

export interface LobbyCta {
  label: string;
  action: 'swipe' | 'modify' | 'itinerary' | 'none';
  disabled: boolean;
}
```

- [ ] **Step 2: Export `syncTripVoteProgress(tripId: string, placesLeft: number): void` in `mobile/src/lib/trips.ts`**

Add `syncTripVoteProgress` near `addMemberFromQr`:
- Find matching trip in `mockTrips` (or cached trip state if extended later).
- Update `trip.placesLeft = Math.max(0, placesLeft)`.
- Update the current user's member entry (`finishedVoting: placesLeft === 0`).
- Transition `trip.status` when appropriate:
  - If `trip.status === 'voting'` and `placesLeft === 0`: set to `'ready'` if all members have `finishedVoting === true`, otherwise `'waiting'`.
  - If `trip.status === 'waiting'` and `placesLeft > 0`: set back to `'voting'`.
- Call `notifyTripListeners()` so `useTrips()` and `useTrip(id)` re-render immediately.

- [ ] **Step 3: Type-check**

Run in `mobile/`: `npx tsc --noEmit`
Expected: 0 errors.

---

### Task 2: Build Places & Votes Data Layer (`mobile/src/lib/places.ts`)

**Files:**
- Create: `mobile/src/lib/places.ts`

**Interfaces:**
- Consumes: `Place`, `PlaceCategory`, `PlaceWithVote`, `LobbyCta` from `mobile/src/types/place`; `Trip`, `TripStatus` from `mobile/src/types/trip`; `supabase` from `mobile/src/lib/supabase`; `syncTripVoteProgress` from `mobile/src/lib/trips`
- Produces:
  - `export const PLACE_CATEGORY_LABELS: Record<PlaceCategory | 'all', string>`
  - `export function isBlindVotingStatus(status: TripStatus): boolean`
  - `export function getLobbyCta(trip: Trip, votedCount: number, totalCount: number): LobbyCta`
  - `export interface TripPlacesState` (`status: 'loading' | 'error' | 'ready'`, `places: PlaceWithVote[]`, `isBlind: boolean`, `votedCount: number`, `totalCount: number`, `castVote(placeId: string, liked: boolean | null): Promise<void>`, `refresh(): void`)
  - `export function useTripPlaces(trip: Trip | null): TripPlacesState`

- [ ] **Step 1: Add deterministic mock places dataset and helpers in `mobile/src/lib/places.ts`**

- Include realistic mock places (8–10 each) for cities in `mockTrips` (e.g., Vienna, Lisbon, Rome, Barcelona, Tokyo) plus a generic city fallback template so any newly created trip city still has votable places when Supabase `places` is empty.
- Implement `isBlindVotingStatus(status)`: returns `true` for `'no-dates' | 'voting' | 'waiting'`, `false` for `'building' | 'ready' | 'past'`.
- Implement `getLobbyCta(trip, votedCount, totalCount)`:
  - `'building'` → `{ label: 'Building Itinerary…', action: 'none', disabled: true }`
  - `'ready' | 'past'` → `{ label: 'View Itinerary', action: 'itinerary', disabled: false }`
  - `'no-dates' | 'voting' | 'waiting'`:
    - `votedCount === 0` → `{ label: 'Start Swiping', action: 'swipe', disabled: false }`
    - `votedCount < totalCount` → `{ label: \`Continue Swiping (\${totalCount - votedCount} left)\`, action: 'swipe', disabled: false }`
    - otherwise → `{ label: 'Modify Your Votes', action: 'modify', disabled: false }`

- [ ] **Step 2: Implement `useTripPlaces(trip: Trip | null)` with Supabase + in-memory reactive store**

- Keep an in-memory map `voteOverridesByTrip: Record<string, Record<string, boolean | null>>` and listener set `placeListeners` so Lobby and Swipe share instantaneous state without stale reads.
- On load for a `trip`:
  - Query `supabase.from('places').select('*').ilike('city', trip.city)` and `supabase.auth.getUser()` + `supabase.from('votes').select('place_id, liked').eq('trip_id', trip.id).eq('user_id', user.id)`.
  - If Supabase `places` returns rows, map snake_case columns (`opening_hours`, `image_url`, `image_credit`) to camelCase `Place`; otherwise use mock places for `trip.city`.
  - For revealed statuses (`!isBlindVotingStatus(trip.status)`), compute deterministic mock `groupLikes` (`0..trip.members.length`) when no backend tally is present.
- In `castVote(placeId, liked)`:
  - Update `voteOverridesByTrip` immediately and notify `placeListeners`.
  - Compute new `placesLeft` and call `syncTripVoteProgress(trip.id, placesLeft)`.
  - If authenticated and using real Supabase `places`, `upsert` (when `liked !== null`) or `delete` (when `liked === null` on undo) in `public.votes` (`{ trip_id, user_id, place_id, liked }`, `onConflict: 'trip_id,user_id,place_id'`).

- [ ] **Step 3: Type-check & lint**

Run in `mobile/`: `npx tsc --noEmit` and `$env:EXPO_NO_TELEMETRY="1"; npx eslint src/types/place.ts src/lib/places.ts src/lib/trips.ts`
Expected: 0 errors.

---

### Task 3: Create Lobby UI Components (`mobile/src/components/trips/lobby/`)

**Files:**
- Create: `mobile/src/components/trips/lobby/LobbyProgressCard.tsx`
- Create: `mobile/src/components/trips/lobby/PlaceVoteRow.tsx`
- Create: `mobile/src/components/trips/lobby/LobbySkeleton.tsx`

**Interfaces:**
- Consumes: `PlaceWithVote`, `Trip`, `useTheme`, `VoteProgressBar`, `Skeleton`, `AvatarStack` / `avatarColor`
- Produces:
  - `LobbyProgressCard({ trip, votedCount, totalCount, isBlind }: { trip: Trip; votedCount: number; totalCount: number; isBlind: boolean })`
  - `PlaceVoteRow({ place, isBlind, onToggleVote }: { place: PlaceWithVote; isBlind: boolean; onToggleVote?: (placeId: string, nextLiked: boolean) => void })`
  - `LobbySkeleton()`

- [ ] **Step 1: Create `LobbyProgressCard.tsx`**

- Card showing:
  - Group completion row: `"{finished}/{total} members finished"` + `VoteProgressBar` + compact member pills (`Voted` / `Pending` with `avatarColor`).
  - Personal swipe row: `"Your swipes: {votedCount}/{totalCount} places"` + subtle blind-mode hint (`"Group votes stay hidden until everyone finishes"` when `isBlind`, or `"Group votes unlocked — ready for itinerary"` when `!isBlind`).

- [ ] **Step 2: Create `PlaceVoteRow.tsx`**

- Clean card/row with:
  - Left: square place thumbnail (`Image` if `imageUrl` else category icon on `theme.surfaceMuted`).
  - Middle: `place.name` (1 line truncated) + category label + optional opening hours.
  - Right / Bottom:
    - In **blind mode** (`isBlind === true`): interactive pill showing `"Liked"` (accent/positive), `"Passed"` (muted), or `"Not voted"` (outline). Tapping cycles/toggles (`null` → `true` → `false` → `true`) via `onToggleVote` so users can also tweak votes right from Lobby.
    - In **revealed mode** (`isBlind === false`): read-only `"Group Votes"` bar (`"{groupLikes}/{groupTotal} liked"`) + small badge for user's own vote (`"You liked"` / `"You passed"`). Never labeled as selected/confirmed.

- [ ] **Step 3: Create `LobbySkeleton.tsx`**

- Skeleton layout matching header + progress card + 5 place rows using `Skeleton` and `useTheme()`.

- [ ] **Step 4: Type-check & lint**

Run in `mobile/`: `npx tsc --noEmit` and `$env:EXPO_NO_TELEMETRY="1"; npx eslint src/components/trips/lobby/`
Expected: 0 errors.

---

### Task 4: Implement Trip Lobby Screen (`mobile/src/app/trips/[id]/lobby.tsx`)

**Files:**
- Modify: `mobile/src/app/trips/[id]/lobby.tsx`

**Interfaces:**
- Consumes: `useTrip` from `mobile/src/lib/trips`, `useTripPlaces`, `getLobbyCta`, `PLACE_CATEGORY_LABELS` from `mobile/src/lib/places`, `LobbyProgressCard`, `PlaceVoteRow`, `LobbySkeleton`, `StatusChip`, `PrimaryButton`, `InlineBanner`, `getTripStatusView`
- Produces: `LobbyScreen` default export at `/trips/[id]/lobby`

- [ ] **Step 1: Implement `LobbyScreen` in `mobile/src/app/trips/[id]/lobby.tsx`**

- Normalize `id` from `useLocalSearchParams<{ id: string | string[] }>()`.
- Handle `loading` (`LobbySkeleton`), `error` (`InlineBanner` + retry), and `not-found` (clean empty state + `"Back"` button).
- When `ready`:
  - Top header with safe-area padding, back button (`router.back()`), trip city/title, and `StatusChip`.
  - Scrollable body containing:
    - `LobbyProgressCard`
    - Section header (`"Places"` in blind mode, `"Group Votes"` in revealed mode) + horizontal scrollable category filter chips (`All`, `Landmark`, `Museum`, `Food`, `Park`, `Viewpoint`, `Activity`).
    - Filtered `PlaceVoteRow` list (sorted by `groupLikes` descending when `!isBlind`, or unvoted-first when `isBlind`).
    - Clean empty-filter state if no places match the selected category.
  - Sticky bottom bar with `PrimaryButton` driven by `getLobbyCta(trip, votedCount, totalCount)`:
    - `'swipe'` → `router.push(\`/trips/\${trip.id}/swipe\`)`
    - `'modify'` → `router.push(\`/trips/\${trip.id}/swipe?mode=modify\`)`
    - `'itinerary'` → show a clean `InlineBanner` or `Alert` noting itinerary view is coming next (since itinerary screen is out of scope).

- [ ] **Step 2: Type-check & lint**

Run in `mobile/`: `npx tsc --noEmit` and `$env:EXPO_NO_TELEMETRY="1"; npx eslint src/app/trips/[id]/lobby.tsx`
Expected: 0 errors.

---

### Task 5: Build Swipe Card & Swipe Screen (`/trips/[id]/swipe`)

**Files:**
- Create: `mobile/src/components/trips/swipe/SwipeCard.tsx`
- Create: `mobile/src/app/trips/[id]/swipe.tsx`
- Modify: `mobile/src/app/_layout.tsx`

**Interfaces:**
- Consumes: `PlaceWithVote`, `useTrip`, `useTripPlaces`, `Scrim`, `PrimaryButton`, `InlineBanner`, `useTheme`, `onPhoto`
- Produces:
  - `SwipeCard({ place, currentVote }: { place: PlaceWithVote; currentVote?: boolean | null })`
  - `SwipeScreen` default export at `/trips/[id]/swipe`
  - Stack registration for `trips/[id]/swipe` (`headerShown: false`) in `mobile/src/app/_layout.tsx`

- [ ] **Step 1: Create `SwipeCard.tsx`**

- Full-height rounded card (`radius.card`) displaying:
  - Background `Image` (or warm gradient/icon fallback when `place.imageUrl === null` or load fails) + `Scrim` for legible text.
  - Top-left category pill (`PLACE_CATEGORY_LABELS[place.category]`); top-right current-vote pill when in modify mode (`"Previously Liked"` / `"Previously Passed"`).
  - Bottom overlay: `place.name`, optional `openingHours` line, and `place.description` (up to 3 lines).

- [ ] **Step 2: Create `mobile/src/app/trips/[id]/swipe.tsx`**

- Read `id` and `mode` (`'unvoted' | 'modify'`) from `useLocalSearchParams`.
- Guard: if `!isBlind` (trip is `building` / `ready` / `past`), render a read-only notice (`"Voting is closed for this trip"`) and `"Back to Lobby"` button.
- Build deck queue once on mount/mode entry:
  - `mode === 'modify'`: all places for the city.
  - default: places where `userVote === null`.
- Track `currentIndex` and `history: Array<{ placeId: string; previousVote: boolean | null }>`.
- Implement horizontal swipe gesture with `PanResponder` + `Animated.ValueXY` (with rotation + `LIKE`/`PASS` stamp opacity) alongside explicit **Pass**, **Undo**, and **Like** buttons at the bottom.
- On swipe/button commit: call `castVote(place.id, liked)` and advance `currentIndex`.
- On Undo: pop `history`, step `currentIndex` back, and call `castVote(entry.placeId, entry.previousVote)`.
- Completion state when `currentIndex >= deck.length`: clean card (`"All caught up!"`) with `"Back to Lobby"` `PrimaryButton`.

- [ ] **Step 3: Register `trips/[id]/swipe` in `mobile/src/app/_layout.tsx`**

Add `<Stack.Screen name="trips/[id]/swipe" options={{ headerShown: false }} />` alongside `trips/[id]/index` and `trips/[id]/scan`.

- [ ] **Step 4: Full Verification & Graphify Update**

1. Run in `mobile/`: `npx tsc --noEmit` -> Expected: 0 errors.
2. Run in `mobile/`: `$env:EXPO_NO_TELEMETRY="1"; npx eslint .` -> Expected: 0 errors.
3. Run at repo root (with `BypassSandbox: true`): `graphify update .` -> Expected: exit code 0.
