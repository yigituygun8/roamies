# Trip Lobby & Swipe Design

**Date:** 2026-12-03  
**Route(s):** `/trips/[id]/lobby`, `/trips/[id]/swipe`  
**Status:** Draft (pending user approval)

## Intent & Why

Trip Details (`/trips/[id]`) handles the trip overview, member roster, and QR member invites, and hands off to `/trips/[id]/lobby` via its primary CTA. The Lobby screen gives group members a clear, low-clutter dashboard of the voting round and each place's status, plus a clear action to cast or modify their votes.

A core product constraint is **preventing social/herding bias** during active voting: members must not see how other members voted on individual places while the round is still open. Once everyone has finished voting, the Lobby can reveal the raw group vote counts per place—explicitly framed as **vote results**, *not* the final selected itinerary (which is computed later by the backend Least Misery / fairness algorithm).

## Goals, Non-Goals, Anti-Goals

### Goals
- **Clear voting dashboard (`/trips/[id]/lobby`)**: Show overall group completion (who finished vs. pending), personal swipe progress (`Y / M` places), and a scannable breakdown of places for the trip's destination city.
- **Bias-free blind voting**: Hide other members' per-place votes while the voting round is open (`no-dates`, `voting`, `waiting`); show only the current user's own vote (`Liked`, `Passed`, `Not voted`) per place.
- **Raw vote reveal on completion**: When the trip reaches `building`, `ready`, or `past`, unlock per-place group vote tallies (e.g., `3/4 liked` with a simple proportion bar), sorted by likes, and lock votes as read-only.
- **Dynamic CTA**: Adapt the primary action to the user's state (`Start Swiping`, `Continue Swiping`, `Modify Your Votes`, or `View Itinerary` when `ready` / `past`).
- **Full-screen swipe deck (`/trips/[id]/swipe`)**: Focused card-swiping experience for unvoted places (or all places when modifying votes), with Like, Pass, and Undo.
- **Resilient mobile-first data layer**: Read from Supabase `places` and own `votes` when populated, with deterministic client-side mock places, vote state, and mock group tallies when Supabase `places` or a backend group-tally endpoint isn't available yet.

### Non-Goals
- Running the Least Misery / fairness algorithm or generating the final itinerary (owned by the FastAPI backend and a separate Itinerary screen).
- Modifying Supabase table schemas/migrations or adding new FastAPI endpoints in this task (mobile-only for now; backend group-tally endpoint will be wired once teammates finalize the DB schema).
- Adding new npm dependencies without explicit user approval.

### Anti-Goals
- Revealing other members' per-place votes before everyone finishes voting.
- Labeling Lobby vote tallies as "Selected" or "Confirmed for Itinerary".
- Cramming the swipe deck inside the Lobby dashboard or duplicating the Trip Details hero/roster.

## Constraints

- **Routing**: Expo Router under `mobile/src/app/trips/[id]/lobby.tsx` and `mobile/src/app/trips/[id]/swipe.tsx`, registered in `mobile/src/app/_layout.tsx`.
- **Existing Supabase schema & RLS**:
  - `places` (`id`, `city`, `name`, `category`, `lat`, `lng`, `opening_hours`, `description`, `image_url`, `image_credit`). Currently 0 rows in Supabase.
  - `votes` (`trip_id`, `user_id`, `place_id`, `liked`, `created_at`) with RLS restricting `SELECT` to `user_id = auth.uid()`.
- **Design system**: Reuse `useTheme()`, `StatusChip`, `VoteProgressBar`, `PrimaryButton`, `AvatarStack`, `Skeleton`, `InlineBanner`, and existing typography/radius tokens.
- **No unapproved dependencies**: Build the swipe deck using packages already present in `mobile/package.json`.

## Approaches Considered

1. **Approach A — Separate Dashboard Lobby + Full-Screen Swipe (`/trips/[id]/lobby` + `/trips/[id]/swipe`) (Chosen)**  
   Lobby stays clean and scannable as a status + places overview; tapping the CTA opens a dedicated, distraction-free swipe deck. Chosen because it keeps both screens focused and avoids cramping swipe gestures inside a scrollable list/tab view.
2. **Approach B — Single-Screen Segmented Lobby (`Overview | Swipe`) (Rejected)**  
   Switches modes via a top segmented control inside `lobby.tsx`. Rejected because header tabs steal vertical space from swipe cards and mix two distinct responsibilities in one screen.
3. **Approach C — Direct-to-Swipe with Post-Swipe Summary (Rejected)**  
   Opens straight into swipe cards and only shows the summary after finishing. Rejected because users should be able to inspect voting status and places before deciding to swipe or modify votes.

## Architecture & Screen Design (Decided)

### 1. Trip Lobby (`/trips/[id]/lobby`)
- **Header**: Back button to Trip Details, trip title/city subtitle, and `StatusChip`.
- **Progress Summary Card**:
  - Group completion: `X / N members finished` with `VoteProgressBar` and member completion indicators.
  - Personal progress: `Y / M places voted`.
- **Places Breakdown**:
  - Compact horizontal category filter (`All`, `Landmark`, `Museum`, `Food`, `Park`, `Viewpoint`, `Activity`).
  - Place rows/cards showing thumbnail/category icon, place name, category badge, and:
    - **Blind mode (`no-dates`, `voting`, `waiting`)**: Shows only the current user's status (`Liked`, `Passed`, or `Not voted`) plus a subtle note that group tallies unlock once everyone finishes. Users can tap a place's vote badge to quickly toggle/change their own vote or use the main CTA to re-swipe.
    - **Revealed mode (`building`, `ready`, `past`)**: Votes are **read-only/locked** (to preserve fairness and prevent post-reveal bias). Shows a raw **Group Votes** proportion bar (`3/4 liked`) alongside the user's own vote badge, sorted by likes—clearly titled as *Group Votes* (pre-itinerary), never *Final Itinerary*.
- **Bottom Primary CTA (by `TripStatus`)**:
  - `no-dates` / `voting` & 0 voted → `"Start Swiping"` → `/trips/[id]/swipe`
  - `no-dates` / `voting` & partial → `"Continue Swiping (K left)"` → `/trips/[id]/swipe`
  - `waiting` (or `no-dates`/`voting` with all voted) → `"Modify Your Votes"` → `/trips/[id]/swipe?mode=modify`
  - `building` → Disabled/info state (`"Building Itinerary…"`) while group votes are visible read-only
  - `ready` / `past` → `"View Itinerary"` (routes to `/trips/[id]/itinerary` or shows an inline notice if not built yet)

### 2. Swipe Deck (`/trips/[id]/swipe`)
- **Header**: Close/back button to Lobby, progress counter (`3 of 12`), and Undo button for the last card.
- **Card Stack**: Displays place image (with fallback), category pill, place name, opening hours (if available), and concise description.
- **Controls**: Swipe right / Like button, Swipe left / Pass button.
- **Modes**:
  - Default (`unvoted`): Shows only places the user hasn't voted on yet.
  - `mode=modify`: Lets the user step through all places (showing their current vote pre-highlighted) to update any decision (available only while in blind mode: `no-dates`, `voting`, `waiting`).
- **Completion State**: When the deck is empty/finished, show a clean completion card ("All places voted!") with a button returning to Lobby.

### 3. Data & Sync Layer
- Add a dedicated places/votes module (e.g. `mobile/src/lib/places.ts`) that:
  - Queries `places` filtered by `city` and `votes` for `(tripId, currentUser.id)` from Supabase.
  - Falls back cleanly to deterministic mock places per city (covering `mockTrips` cities), in-memory vote state, and deterministic mock group tallies (for revealed states when no backend tally endpoint exists yet).
  - Updates `placesLeft`, `finishedVoting`, and transitions `trip.status` (`voting` → `waiting`, or `ready` if all members finished) via `trips.ts` listeners so Lobby and Trip Details stay synchronized immediately.

## Left to the Builder

- Choice of gesture/animation implementation for the swipe card stack using packages already installed in `mobile/package.json`.
- Exact visual styling, spacing, and component decomposition under `mobile/src/components/trips/lobby/` (or similar), following `mobile/src/lib/theme.ts`.
- Authoring realistic mock places for the cities present in `mockTrips`.
