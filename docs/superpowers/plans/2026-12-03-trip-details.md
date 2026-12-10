# Trip Details Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Trip Details screen (`mobile/src/app/trips/[id]/index.tsx`) for a specific trip identified by its `id`, and wire home trip cards to open it.

**Architecture:** The screen reads a single `Trip` by `id` through a new `useTrip(id)` hook in `mobile/src/lib/trips.ts` (mock-backed like `useTrips()`, ready to swap for Supabase later). UI is split into focused components under `mobile/src/components/trips/details/` reusing existing `TripCover`, `Scrim`, `StatusChip`, `AvatarStack`, `VoteProgressBar`, `PrimaryButton`, `Skeleton`, and `InlineBanner` primitives. Home cards (`NextUpCard`, `TripCard`) navigate to `/trips/[id]`, while the Trip Details primary action routes to `/trips/[id]/lobby` when applicable.

**Tech Stack:** React Native (Expo SDK 58), Expo Router (`useLocalSearchParams`, `Stack`), TypeScript, `@expo/vector-icons` (`Ionicons`), `react-native-safe-area-context`.

**Spec:** Derived from `docs/PROJECT.md` and `docs/design/home-screen.md` (no separate spec file).

## Global Constraints

- Follow `docs/PROJECT.md` §3 & §7: camelCase for all app/network-boundary trip fields; no new npm dependencies without asking; no secrets in code.
- Reuse existing theme tokens from `mobile/src/lib/theme.ts` (`useTheme()`, `onPhoto`) and existing UI primitives in `mobile/src/components/ui/` and `mobile/src/components/home/`.
- Keep `mobile/src/lib/trips.ts` as the single data access boundary for trips so mock data can be replaced by Supabase queries without touching screen components.
- Verification uses `npx tsc --noEmit` and `npm run lint` inside `mobile/` (no JS test runner is installed in `mobile/package.json`).

## Review Focus

- Unknown or malformed `id` route parameter (e.g., `/trips/nonexistent` or `id` array from `useLocalSearchParams`): must show a clean not-found/error state with a "Back to trips" action instead of crashing.
- `trip.cover === null` (e.g., `trip-lisbon-sept`, `trip-vienna-oct`, `trip-rome-april`): hero must still render legible city/country text and back button on the `TripCover` fallback gradient + `Scrim`.
- `trip.dateLabel === null` (`no-dates` status, e.g., `trip-lisbon-sept`): must display `"Dates to be decided"` consistently rather than `null` or blank space.
- All six `TripStatus` variants (`no-dates`, `voting`, `waiting`, `building`, `ready`, `past`): status banner, vote progress bar visibility (`voting` / `waiting` only), and primary CTA must match `getTripStatusView(trip)`.
- Dark mode and long city/member names: all surfaces, borders, and text must use `theme.*` (and `onPhoto.*` over the hero photo) and handle text truncation/wrapping cleanly.

---

### Task 1: Add `useTrip(id)` Data Hook in `mobile/src/lib/trips.ts`

**Files:**
- Modify: `mobile/src/lib/trips.ts`

**Interfaces:**
- Consumes: `Trip`, `mockTrips`, `MOCK_SCENARIO`, `MOCK_LATENCY_MS` in `mobile/src/lib/trips.ts`
- Produces:
  ```ts
  export type TripDetailStatus = 'loading' | 'error' | 'not-found' | 'ready';

  export interface TripDetailState {
    status: TripDetailStatus;
    trip: Trip | null;
    retry: () => void;
  }

  export function useTrip(id: string | undefined): TripDetailState
  ```

- [ ] **Step 1: Add `TripDetailStatus`, `TripDetailState`, and `useTrip(id)` to `mobile/src/lib/trips.ts`**

Add the types and hook below `useTrips()` in `mobile/src/lib/trips.ts`. Behavior:
- Normalizes `id` (returns `'not-found'` after simulated fetch if `!id` or no trip in `mockTrips` matches `id`, or if `MOCK_SCENARIO === 'empty'`).
- Respects `MOCK_SCENARIO === 'loading'` (stays `'loading'`) and `'error'` (transitions to `'error'` with `trip: null`).
- Supports `retry()` to re-trigger the fetch cycle, matching `useTrips()`.

- [ ] **Step 2: Type-check `mobile/src/lib/trips.ts`**

Run in `mobile/`: `npx tsc --noEmit`
Expected: Exits with code 0 and no type errors.

- [ ] **Step 3: Commit**

```bash
git add mobile/src/lib/trips.ts
git commit -m "feat(trips): add useTrip hook for single trip lookup"
```

---

### Task 2: Create Trip Details UI Components

**Files:**
- Create: `mobile/src/components/trips/details/TripHero.tsx`
- Create: `mobile/src/components/trips/details/TripStatusCard.tsx`
- Create: `mobile/src/components/trips/details/TripInfoCard.tsx`
- Create: `mobile/src/components/trips/details/TripMembersCard.tsx`
- Create: `mobile/src/components/trips/details/TripDetailsSkeleton.tsx`

**Interfaces:**
- Consumes: `Trip`, `TripMember` from `@/types/trip`; `getTripStatusView`, `getVoteProgress`, `formatFriendCount` from `@/lib/trips`; `TripCover`, `VoteProgressBar` from `@/components/home/*`; `AvatarStack`, `PrimaryButton`, `Scrim`, `Skeleton`, `StatusChip` from `@/components/ui/*`; `onPhoto`, `useTheme` from `@/lib/theme`.
- Produces:
  - `export function TripHero({ trip, onBack }: { trip: Trip; onBack: () => void })`
  - `export function TripStatusCard({ trip, onAction }: { trip: Trip; onAction: () => void })`
  - `export function TripInfoCard({ trip }: { trip: Trip })`
  - `export function TripMembersCard({ members }: { members: TripMember[] })`
  - `export function TripDetailsSkeleton()`

- [ ] **Step 1: Create `TripHero.tsx`**

Full-bleed cover (`height: 280 + insets.top` or fixed cover height with `paddingTop: insets.top`) using `TripCover` + `Scrim`:
- Top row: circular/pill translucent back button (`onBack`, `Ionicons` `"arrow-back"`, `onPhoto.glassFill` / `onPhoto.glassBorder`) on the left, `StatusChip` (`label={status.heroChip}`, `tone={status.tone}`, `onPhoto`) on the right.
- Bottom overlay: `trip.city` (large bold title), `trip.country` + date label (`trip.dateLabel ?? 'Dates to be decided'`) + `formatFriendCount(trip.members.length)`, and `AvatarStack` (`onPhoto`, `size={28}`).

- [ ] **Step 2: Create `TripStatusCard.tsx`**

Surface card (`theme.surface`, `theme.borderSubtle`, `borderRadius: 20`) showing:
- Section label / status summary explaining what the group is waiting on or ready to do.
- `VoteProgressBar` when `trip.status === 'voting' || trip.status === 'waiting'`.
- `PrimaryButton` driven by `getTripStatusView(trip).action` (with `loading={action.busy}`, `onPress={onAction}`) when `action` is non-null.

- [ ] **Step 3: Create `TripInfoCard.tsx`**

Surface card displaying structured trip facts in clean icon + label + value rows:
- Destination: `${trip.city}, ${trip.country}`
- Dates: `trip.dateLabel ?? 'Dates to be decided'` (and formatted ISO range if `startDate` & `endDate` are present, or single label)
- Places to swipe: shown when `trip.status === 'voting'` (`${trip.placesLeft} left for you`) or `'Done'` when `0`.

- [ ] **Step 4: Create `TripMembersCard.tsx`**

Surface card listing every `TripMember`:
- Header with `SectionHeader` or title `"Group (${members.length})"`.
- Each row shows a circular initials avatar, `member.name`, and a status pill/text (`"Voted"` with `theme.accentText` / checkmark icon when `member.finishedVoting`, `"Voting"` with `theme.textMuted` when not).

- [ ] **Step 5: Create `TripDetailsSkeleton.tsx`**

Matches the layout of `TripHero` + `TripStatusCard` + `TripInfoCard` + `TripMembersCard` using `Skeleton` blocks so loading state has zero layout jump.

- [ ] **Step 6: Type-check and lint new components**

Run in `mobile/`: `npx tsc --noEmit` and `npm run lint`
Expected: Both exit with code 0.

- [ ] **Step 7: Commit**

```bash
git add mobile/src/components/trips/details/
git commit -m "feat(trips): add trip details UI components"
```

---

### Task 3: Create `trips/[id]/index.tsx` Screen and Register Route

**Files:**
- Create: `mobile/src/app/trips/[id]/index.tsx`
- Modify: `mobile/src/app/_layout.tsx`

**Interfaces:**
- Consumes: `useTrip` from `@/lib/trips`; `TripHero`, `TripStatusCard`, `TripInfoCard`, `TripMembersCard`, `TripDetailsSkeleton` from `@/components/trips/details/*`; `InlineBanner`, `FadeIn`, `PrimaryButton` from `@/components/ui/*`.
- Produces: Default export `TripDetailsScreen` at route `/trips/[id]`.

- [ ] **Step 1: Implement `mobile/src/app/trips/[id]/index.tsx`**

- Extract `id` via `useLocalSearchParams<{ id?: string | string[] }>()` and normalize `Array.isArray(id) ? id[0] : id`.
- Call `useTrip(tripId)`.
- Render:
  - `'loading'`: `TripDetailsSkeleton`
  - `'error'`: Safe-area header with back button + `InlineBanner` (`tone="error"`, `actionLabel="Retry"`, `onAction={retry}`).
  - `'not-found'`: Safe-area header with back button + friendly empty/not-found message (`"We couldn't find that trip."`) + `"Back to trips"` `PrimaryButton` calling `router.back()`.
  - `'ready'`: `ScrollView` with `TripHero` (`onBack={() => router.back()}`), followed by padded content (`TripStatusCard`, `TripInfoCard`, `TripMembersCard`) wrapped in `FadeIn`.
  - `handleAction`: navigates to `{ pathname: '/trips/[id]/lobby', params: { id: trip.id } }` (matching current lobby handoff until swipe/plan screens exist).

- [ ] **Step 2: Register `trips/[id]/index` in `mobile/src/app/_layout.tsx`**

Add `<Stack.Screen name="trips/[id]/index" options={{ headerShown: false }} />` alongside `trips/[id]/lobby` in `RootLayout`.

- [ ] **Step 3: Type-check and lint**

Run in `mobile/`: `npx tsc --noEmit` and `npm run lint`
Expected: Both exit with code 0.

- [ ] **Step 4: Commit**

```bash
git add mobile/src/app/trips/[id]/index.tsx mobile/src/app/_layout.tsx
git commit -m "feat(trips): add trip details screen route"
```

---

### Task 4: Wire Home Trip Cards to Trip Details & Update Graphify

**Files:**
- Modify: `mobile/src/components/home/NextUpCard.tsx`
- Modify: `mobile/src/components/home/TripCard.tsx`

**Interfaces:**
- Consumes: `/trips/[id]` route created in Task 3.

- [ ] **Step 1: Update `NextUpCard.tsx` and `TripCard.tsx` navigation**

In `mobile/src/components/home/NextUpCard.tsx` (`openTrip`) and `mobile/src/components/home/TripCard.tsx` (`onPress`), change:
```ts
router.push({ pathname: '/trips/[id]/lobby', params: { id: trip.id } })
```
to:
```ts
router.push({ pathname: '/trips/[id]', params: { id: trip.id } })
```
Update the comment in `NextUpCard.tsx` if it references going straight to the lobby.

- [ ] **Step 2: Run full verification**

Run in `mobile/`:
- `npx tsc --noEmit`
- `npm run lint`
Expected: Both exit with code 0.

- [ ] **Step 3: Update graphify knowledge graph**

Run in repo root: `graphify update .` (per `.agents/rules/graphify.md`).

- [ ] **Step 4: Commit**

```bash
git add mobile/src/components/home/NextUpCard.tsx mobile/src/components/home/TripCard.tsx
git commit -m "feat(home): navigate from trip cards to trip details"
```
