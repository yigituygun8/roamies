import type { PlaceCategory } from '@/types/place';

/** Generation lifecycle status returned by `GET /trips/{tripId}/itinerary`. */
export type ItineraryStatus = 'idle' | 'building' | 'ready' | 'failed';

/** Whether the displayed plan came from FastAPI or the local preview builder. */
export type ItinerarySource = 'api' | 'preview';

export interface ItineraryStop {
  placeId: string;
  order: number;
  name: string;
  category: PlaceCategory | null;
  lat: number;
  lng: number;
  openingHours: string | null;
  imageUrl: string | null;
  isMust: boolean;
  likedByCount: number;
  totalMembers: number;
  inMajorityPlan: boolean;
  helpedMemberNames: string[];
  reason: string;
}

export interface ItineraryLeg {
  fromPlaceId: string;
  toPlaceId: string;
  /** Walking distance in metres; null when ORS found no walking path. */
  distanceMeters: number | null;
  /** Walking duration in seconds; null when unavailable. */
  durationSeconds: number | null;
  /** Optional road-snapped polyline as `[lat, lng]` pairs. */
  geometry?: [number, number][] | null;
}

export interface ItineraryDay {
  day: number;
  /** ISO date string (YYYY-MM-DD), or null if the trip has no dates. */
  date: string | null;
  /** Total walking distance for the day; null if any leg has no walking path. */
  totalDistanceMeters: number | null;
  /** Total walking duration in seconds; null if unavailable. */
  totalDurationSeconds: number | null;
  stops: ItineraryStop[];
  legs: ItineraryLeg[];
}

export interface MemberFairnessScore {
  userId: string;
  name: string;
  likedCount: number;
  includedCount: number;
}

export interface FairnessSummary {
  /** Lowest satisfaction ratio among members who liked at least one place. */
  minSatisfaction: number | null;
  /** Lowest satisfaction ratio under a plain majority plan (comparison). */
  majorityMinSatisfaction: number | null;
  memberScores: MemberFairnessScore[];
}

export interface UnassignedStop {
  placeId: string;
  name: string;
  category: PlaceCategory | null;
  reason?: string | null;
}

export interface TripItinerary {
  tripId: string;
  status: ItineraryStatus;
  generatedAt: string | null;
  explanation: string | null;
  fairnessSummary: FairnessSummary | null;
  days: ItineraryDay[];
  unassignedStops: UnassignedStop[];
  error: string | null;
}
