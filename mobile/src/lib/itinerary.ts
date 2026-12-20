import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { apiFetch } from '@/lib/api';
import { getMockPlaces } from '@/lib/places';
import { supabase } from '@/lib/supabase';
import { markTripItineraryState } from '@/lib/trips';
import type {
  FairnessSummary,
  ItineraryDay,
  ItineraryLeg,
  ItinerarySource,
  ItineraryStatus,
  ItineraryStop,
  MemberFairnessScore,
  TripItinerary,
  UnassignedStop,
} from '@/types/itinerary';
import type { PlaceCategory } from '@/types/place';
import type { Trip } from '@/types/trip';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POLL_INTERVAL_MS = 2500;
const MAX_POLL_ATTEMPTS = 36; // ~90s
const PREVIEW_BUILD_DELAY_MS = 900;
const WALKING_METERS_PER_MIN = 80; // ~4.8 km/h
const URBAN_DETOUR_FACTOR = 1.28;
const MAX_GOOGLE_WAYPOINTS = 9;

const PLACE_CATEGORIES: PlaceCategory[] = [
  'museum',
  'landmark',
  'food',
  'park',
  'viewpoint',
  'activity',
];

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const DAY_ROUTE_PALETTE = [
  '#09E2A1',
  '#38BDF8',
  '#F59E0B',
  '#A78BFA',
  '#FB7185',
  '#34D399',
] as const;

export function getDayColor(dayNumber: number, isSingleDay: boolean): string {
  if (isSingleDay) return DAY_ROUTE_PALETTE[0];
  const idx = Math.max(0, dayNumber - 1) % DAY_ROUTE_PALETTE.length;
  return DAY_ROUTE_PALETTE[idx];
}

export class ItineraryApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ItineraryApiError';
    this.status = status;
  }
}

export interface PreviewPlaceInput {
  placeId: string;
  name: string;
  category: PlaceCategory | null;
  lat: number;
  lng: number;
  openingHours: string | null;
  imageUrl: string | null;
  isMust: boolean;
}

export type PreviewVotesByMember = Record<string, Record<string, boolean>>;

export type ItineraryHookState =
  | 'loading'
  | 'not-ready'
  | 'idle'
  | 'building'
  | 'ready'
  | 'failed'
  | 'error';

export interface UseTripItineraryResult {
  state: ItineraryHookState;
  itinerary: TripItinerary | null;
  source: ItinerarySource;
  isOutdated: boolean;
  error: string | null;
  conflictMessage: string | null;
  refreshing: boolean;
  generating: boolean;
  generate: () => Promise<void>;
  refresh: () => Promise<void>;
}

interface CachedPreviewEntry {
  itinerary: TripItinerary;
  placeSignature: string;
}

const previewItineraryCache = new Map<string, CachedPreviewEntry>();
const observedSessionVotesByTrip = new Map<string, PreviewVotesByMember>();

export function clearPreviewItineraryCache(tripId?: string): void {
  if (tripId) {
    previewItineraryCache.delete(tripId);
    observedSessionVotesByTrip.delete(tripId);
  } else {
    previewItineraryCache.clear();
    observedSessionVotesByTrip.clear();
  }
}

function buildPlaceSignature(
  items: { placeId: string; isMust: boolean }[],
): string {
  return [...items]
    .sort((a, b) => a.placeId.localeCompare(b.placeId))
    .map((item) => `${item.placeId}:${item.isMust ? '1' : '0'}`)
    .join('|');
}

export function isBackendConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_API_URL?.trim());
}

function emptyIdleItinerary(tripId: string): TripItinerary {
  return {
    tripId,
    status: 'idle',
    generatedAt: null,
    explanation: null,
    fairnessSummary: null,
    days: [],
    unassignedStops: [],
    error: null,
  };
}

function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === 'string' && PLACE_CATEGORIES.includes(value as PlaceCategory);
}

function isItineraryStatus(value: unknown): value is ItineraryStatus {
  return value === 'idle' || value === 'building' || value === 'ready' || value === 'failed';
}

function normalizeStop(raw: unknown, fallbackOrder: number): ItineraryStop {
  const s = (raw ?? {}) as Record<string, unknown>;
  const helped = Array.isArray(s.helpedMemberNames)
    ? s.helpedMemberNames.filter((item): item is string => typeof item === 'string')
    : [];

  return {
    placeId: String(s.placeId ?? ''),
    order: typeof s.order === 'number' && Number.isFinite(s.order) ? s.order : fallbackOrder,
    name: String(s.name ?? 'Unnamed place'),
    category: isPlaceCategory(s.category) ? s.category : null,
    lat: typeof s.lat === 'number' && Number.isFinite(s.lat) ? s.lat : 0,
    lng: typeof s.lng === 'number' && Number.isFinite(s.lng) ? s.lng : 0,
    openingHours: typeof s.openingHours === 'string' ? s.openingHours : null,
    imageUrl: typeof s.imageUrl === 'string' ? s.imageUrl : null,
    isMust: Boolean(s.isMust),
    likedByCount: typeof s.likedByCount === 'number' ? s.likedByCount : 0,
    totalMembers: typeof s.totalMembers === 'number' ? s.totalMembers : 0,
    inMajorityPlan: Boolean(s.inMajorityPlan),
    helpedMemberNames: helped,
    reason: typeof s.reason === 'string' ? s.reason : '',
  };
}

function normalizeLeg(raw: unknown): ItineraryLeg {
  const l = (raw ?? {}) as Record<string, unknown>;
  const geometry = Array.isArray(l.geometry)
    ? l.geometry.filter(
        (point): point is [number, number] =>
          Array.isArray(point) &&
          point.length >= 2 &&
          typeof point[0] === 'number' &&
          typeof point[1] === 'number',
      )
    : null;

  return {
    fromPlaceId: String(l.fromPlaceId ?? ''),
    toPlaceId: String(l.toPlaceId ?? ''),
    distanceMeters:
      typeof l.distanceMeters === 'number' && Number.isFinite(l.distanceMeters)
        ? l.distanceMeters
        : null,
    durationSeconds:
      typeof l.durationSeconds === 'number' && Number.isFinite(l.durationSeconds)
        ? l.durationSeconds
        : null,
    geometry: geometry && geometry.length > 0 ? geometry : null,
  };
}

function normalizeDay(raw: unknown, fallbackDay: number): ItineraryDay {
  const d = (raw ?? {}) as Record<string, unknown>;
  const rawStops = Array.isArray(d.stops) ? d.stops : [];
  const rawLegs = Array.isArray(d.legs) ? d.legs : [];

  return {
    day: typeof d.day === 'number' && Number.isFinite(d.day) ? d.day : fallbackDay,
    date: typeof d.date === 'string' ? d.date : null,
    totalDistanceMeters:
      typeof d.totalDistanceMeters === 'number' && Number.isFinite(d.totalDistanceMeters)
        ? d.totalDistanceMeters
        : null,
    totalDurationSeconds:
      typeof d.totalDurationSeconds === 'number' && Number.isFinite(d.totalDurationSeconds)
        ? d.totalDurationSeconds
        : null,
    stops: rawStops.map((stop, idx) => normalizeStop(stop, idx + 1)),
    legs: rawLegs.map(normalizeLeg),
  };
}

function normalizeFairnessSummary(raw: unknown): FairnessSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  const rawScores = Array.isArray(f.memberScores) ? f.memberScores : [];
  const memberScores: MemberFairnessScore[] = rawScores.map((item) => {
    const m = (item ?? {}) as Record<string, unknown>;
    return {
      userId: String(m.userId ?? ''),
      name: String(m.name ?? 'Roamie'),
      likedCount: typeof m.likedCount === 'number' ? m.likedCount : 0,
      includedCount: typeof m.includedCount === 'number' ? m.includedCount : 0,
    };
  });

  return {
    minSatisfaction:
      typeof f.minSatisfaction === 'number' && Number.isFinite(f.minSatisfaction)
        ? f.minSatisfaction
        : null,
    majorityMinSatisfaction:
      typeof f.majorityMinSatisfaction === 'number' &&
      Number.isFinite(f.majorityMinSatisfaction)
        ? f.majorityMinSatisfaction
        : null,
    memberScores,
  };
}

function normalizeUnassignedStop(raw: unknown): UnassignedStop {
  const u = (raw ?? {}) as Record<string, unknown>;
  return {
    placeId: String(u.placeId ?? ''),
    name: String(u.name ?? 'Unnamed place'),
    category: isPlaceCategory(u.category) ? u.category : null,
    reason: typeof u.reason === 'string' ? u.reason : null,
  };
}

function normalizeItineraryPayload(tripId: string, raw: unknown): TripItinerary {
  const data = (raw ?? {}) as Record<string, unknown>;
  const status = isItineraryStatus(data.status) ? data.status : 'idle';
  const rawDays = Array.isArray(data.days) ? data.days : [];
  const rawUnassigned = Array.isArray(data.unassignedStops) ? data.unassignedStops : [];

  return {
    tripId: typeof data.tripId === 'string' && data.tripId ? data.tripId : tripId,
    status,
    generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : null,
    explanation: typeof data.explanation === 'string' ? data.explanation : null,
    fairnessSummary: normalizeFairnessSummary(data.fairnessSummary),
    days: rawDays.map((day, idx) => normalizeDay(day, idx + 1)),
    unassignedStops: rawUnassigned.map(normalizeUnassignedStop),
    error: typeof data.error === 'string' ? data.error : null,
  };
}

async function readErrorDetail(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as { detail?: unknown; message?: unknown; error?: unknown };
    if (typeof body.detail === 'string' && body.detail.trim()) return body.detail.trim();
    if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
    if (typeof body.error === 'string' && body.error.trim()) return body.error.trim();
  } catch {
    // Non-JSON error body
  }
  return null;
}

export async function fetchTripItinerary(tripId: string): Promise<TripItinerary> {
  const res = await apiFetch(`/trips/${encodeURIComponent(tripId)}/itinerary`);

  if (res.status === 404) {
    return emptyIdleItinerary(tripId);
  }
  if (res.status === 401) {
    throw new ItineraryApiError(401, 'Please sign in again to view this itinerary.');
  }
  if (res.status === 403) {
    throw new ItineraryApiError(403, 'You do not have access to this trip itinerary.');
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new ItineraryApiError(
      res.status,
      detail || 'Could not load the itinerary right now.',
    );
  }

  const payload = await res.json();
  return normalizeItineraryPayload(tripId, payload);
}

export async function triggerItineraryGeneration(
  tripId: string,
): Promise<{ tripId: string; status: ItineraryStatus; generatedAt: string | null }> {
  const res = await apiFetch(`/trips/${encodeURIComponent(tripId)}/itinerary`, {
    method: 'POST',
  });

  if (res.status === 401) {
    throw new ItineraryApiError(401, 'Please sign in again to generate this itinerary.');
  }
  if (res.status === 403) {
    throw new ItineraryApiError(403, 'Only a trip admin can generate the itinerary.');
  }
  if (res.status === 409) {
    const detail = await readErrorDetail(res);
    throw new ItineraryApiError(
      409,
      detail || 'Not enough votes or trip details yet to build a route.',
    );
  }
  if (res.status === 404) {
    throw new ItineraryApiError(404, 'Trip not found.');
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new ItineraryApiError(
      res.status,
      detail || 'Could not start itinerary generation.',
    );
  }

  const payload = (await res.json()) as Record<string, unknown>;
  return {
    tripId: typeof payload.tripId === 'string' && payload.tripId ? payload.tripId : tripId,
    status: isItineraryStatus(payload.status) ? payload.status : 'building',
    generatedAt: typeof payload.generatedAt === 'string' ? payload.generatedAt : null,
  };
}

// ---------------------------------------------------------------------------
// Formatting & external Maps deep-link helpers
// ---------------------------------------------------------------------------

export function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) {
    return 'Transit recommended';
  }
  if (meters < 1000) {
    return `${Math.max(0, Math.round(meters))} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatWalkDuration(
  seconds: number | null,
  fallbackMeters?: number | null,
): string {
  let resolvedSeconds = seconds;
  if (
    (resolvedSeconds === null || !Number.isFinite(resolvedSeconds)) &&
    typeof fallbackMeters === 'number' &&
    Number.isFinite(fallbackMeters)
  ) {
    resolvedSeconds = (fallbackMeters / WALKING_METERS_PER_MIN) * 60;
  }

  if (resolvedSeconds === null || !Number.isFinite(resolvedSeconds)) {
    return '';
  }

  const mins = Math.max(1, Math.round(resolvedSeconds / 60));
  if (mins < 60) {
    return `${mins} min walk`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m walk` : `${hrs}h walk`;
}

function parseIsoDateLocal(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function formatDayDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const dt = parseIsoDateLocal(isoDate);
  if (!dt) return null;
  const weekday = WEEKDAYS_SHORT[dt.getUTCDay()];
  const day = dt.getUTCDate();
  const month = MONTHS_SHORT[dt.getUTCMonth()];
  return `${weekday}, ${day} ${month}`;
}

export function buildDayRouteMapsUrl(stops: ItineraryStop[]): string | null {
  if (stops.length === 0) return null;
  if (stops.length === 1) {
    const only = stops[0];
    return `https://www.google.com/maps/dir/?api=1&destination=${only.lat},${only.lng}&travelmode=walking`;
  }

  const origin = stops[0];
  const destination = stops[stops.length - 1];
  const middle = stops.slice(1, -1).slice(0, MAX_GOOGLE_WAYPOINTS);
  const base = `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}`;
  const waypointsParam =
    middle.length > 0
      ? `&waypoints=${encodeURIComponent(middle.map((s) => `${s.lat},${s.lng}`).join('|'))}`
      : '';
  return `${base}${waypointsParam}&travelmode=walking`;
}

export function buildStopDirectionsUrl(
  stop: Pick<ItineraryStop, 'lat' | 'lng' | 'name'>,
  platform: string = Platform.OS,
): string {
  if (platform === 'ios') {
    return `http://maps.apple.com/?daddr=${stop.lat},${stop.lng}&dirflg=w&q=${encodeURIComponent(stop.name)}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${stop.lat},${stop.lng}&travelmode=walking`;
}

// ---------------------------------------------------------------------------
// Local Preview Engine (mirrors backend/app/services/fairness.py + routing)
// ---------------------------------------------------------------------------

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function walkLegEstimate(a: PreviewPlaceInput, b: PreviewPlaceInput): ItineraryLeg {
  const rawMeters = haversineMeters(a.lat, a.lng, b.lat, b.lng);
  const distanceMeters = Math.round(rawMeters * URBAN_DETOUR_FACTOR);
  const durationSeconds = Math.max(60, Math.round((distanceMeters / WALKING_METERS_PER_MIN) * 60));
  return {
    fromPlaceId: a.placeId,
    toPlaceId: b.placeId,
    distanceMeters,
    durationSeconds,
    geometry: null,
  };
}

function listTripDates(startDate: string | null, endDate: string | null): string[] {
  if (!startDate || !endDate) return [];
  const start = parseIsoDateLocal(startDate);
  const end = parseIsoDateLocal(endDate);
  if (!start || !end || end < start) return [];

  const dates: string[] = [];
  const cursor = new Date(start.getTime());
  // Cap at 30 days to guard against absurd spans in preview mode
  while (cursor <= end && dates.length < 30) {
    const y = cursor.getUTCFullYear();
    const m = String(cursor.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cursor.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function compareRanking(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function computeMemberSatisfaction(
  memberIds: string[],
  likesByMember: Map<string, Set<string>>,
  plan: Set<string>,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const id of memberIds) {
    const liked = likesByMember.get(id);
    if (liked && liked.size > 0) {
      let hit = 0;
      liked.forEach((pid) => {
        if (plan.has(pid)) hit += 1;
      });
      result.set(id, hit / liked.size);
    }
  }
  return result;
}

function lowestOf(map: Map<string, number>): number | null {
  if (map.size === 0) return null;
  let min = Infinity;
  map.forEach((v) => {
    if (v < min) min = v;
  });
  return min;
}

function orderNearestNeighbor(places: PreviewPlaceInput[]): PreviewPlaceInput[] {
  if (places.length <= 2) return [...places];

  // Start at the westernmost/northernmost edge stop so paths don't backtrack
  const remaining = [...places].sort((a, b) => a.lng - b.lng || b.lat - a.lat);
  const ordered: PreviewPlaceInput[] = [remaining.shift()!];

  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const dist = haversineMeters(current.lat, current.lng, candidate.lat, candidate.lng);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

function splitIntoDayBuckets(
  stops: PreviewPlaceInput[],
  activeDays: number,
): PreviewPlaceInput[][] {
  if (stops.length === 0) return [];
  const dayCount = Math.max(1, Math.min(activeDays, stops.length));
  if (dayCount === 1) return [orderNearestNeighbor(stops)];

  // Sweep geographically along the widest axis so neighbouring stops stay on the same day
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const s of stops) {
    if (s.lat < minLat) minLat = s.lat;
    if (s.lat > maxLat) maxLat = s.lat;
    if (s.lng < minLng) minLng = s.lng;
    if (s.lng > maxLng) maxLng = s.lng;
  }
  const sortByLat = maxLat - minLat > maxLng - minLng;
  const sorted = [...stops].sort((a, b) =>
    sortByLat ? a.lat - b.lat || a.lng - b.lng : a.lng - b.lng || a.lat - b.lat,
  );

  const buckets: PreviewPlaceInput[][] = [];
  const baseSize = Math.floor(sorted.length / dayCount);
  const remainder = sorted.length % dayCount;
  let cursor = 0;
  for (let i = 0; i < dayCount; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    buckets.push(orderNearestNeighbor(sorted.slice(cursor, cursor + size)));
    cursor += size;
  }
  return buckets;
}

function formatHelpedNames(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function buildPreviewItinerary(params: {
  trip: Trip;
  places: PreviewPlaceInput[];
  votesByMember: PreviewVotesByMember;
  maxStops?: number;
  nowIso?: string;
}): TripItinerary {
  const { trip, places, votesByMember, nowIso } = params;
  const placeById = new Map(places.map((p) => [p.placeId, p]));
  const memberIds = trip.members.map((m) => m.id);
  const memberNameById = new Map(trip.members.map((m) => [m.id, m.name]));
  const totalMembers = memberIds.length;

  const likesByMember = new Map<string, Set<string>>();
  const yesByPlace = new Map<string, Set<string>>();
  const noByPlace = new Map<string, Set<string>>();

  for (const userId of memberIds) {
    const userVotes = votesByMember[userId] ?? {};
    const liked = new Set<string>();
    for (const [placeId, isLiked] of Object.entries(userVotes)) {
      if (!placeById.has(placeId)) continue;
      if (isLiked) {
        liked.add(placeId);
        if (!yesByPlace.has(placeId)) yesByPlace.set(placeId, new Set());
        yesByPlace.get(placeId)!.add(userId);
      } else {
        if (!noByPlace.has(placeId)) noByPlace.set(placeId, new Set());
        noByPlace.get(placeId)!.add(userId);
      }
    }
    likesByMember.set(userId, liked);
  }

  const tripDates = listTripDates(trip.startDate, trip.endDate);
  const totalTripDays = tripDates.length > 0 ? tripDates.length : 1;
  const mustPlaces = places
    .filter((p) => p.isMust)
    .sort((a, b) => a.placeId.localeCompare(b.placeId));
  const mustIds = new Set(mustPlaces.map((p) => p.placeId));

  // Candidate non-must places that at least one member liked
  const likedCandidates = places
    .filter((p) => !mustIds.has(p.placeId) && (yesByPlace.get(p.placeId)?.size ?? 0) > 0)
    .map((p) => p.placeId)
    .sort();

  const defaultMaxStops = Math.max(mustPlaces.length, Math.min(places.length, totalTripDays * 4));
  const targetK = params.maxStops ?? defaultMaxStops;
  const optionalQuota = Math.max(0, targetK - mustPlaces.length);

  // Plain majority plan (for comparison against least-misery fairness)
  const netOf = (pid: string) =>
    (yesByPlace.get(pid)?.size ?? 0) - (noByPlace.get(pid)?.size ?? 0);
  const yesOf = (pid: string) => yesByPlace.get(pid)?.size ?? 0;
  const noOf = (pid: string) => noByPlace.get(pid)?.size ?? 0;

  const majorityOptional = [...likedCandidates]
    .sort((a, b) => {
      if (netOf(b) !== netOf(a)) return netOf(b) - netOf(a);
      if (yesOf(b) !== yesOf(a)) return yesOf(b) - yesOf(a);
      if (noOf(a) !== noOf(b)) return noOf(a) - noOf(b);
      return a.localeCompare(b);
    })
    .slice(0, optionalQuota);
  const majorityPlanSet = new Set<string>([...mustIds, ...majorityOptional]);

  // Least-misery selection loop mirroring backend/app/services/fairness.py
  const selectedIds: string[] = mustPlaces.map((p) => p.placeId);
  const remaining = [...likedCandidates];
  const helpedByPlace = new Map<string, string[]>();

  while (selectedIds.length < targetK && remaining.length > 0) {
    const soFar = new Set(selectedIds);
    const before = computeMemberSatisfaction(memberIds, likesByMember, soFar);
    const lowestBefore = lowestOf(before);

    let bestPlace = remaining[0];
    let bestTuple: number[] | null = null;
    for (const pid of remaining) {
      const candidatePlan = new Set(soFar);
      candidatePlan.add(pid);
      const after = computeMemberSatisfaction(memberIds, likesByMember, candidatePlan);
      const lowest = lowestOf(after) ?? 0;
      let total = 0;
      let stuckAtZero = 0;
      after.forEach((v) => {
        total += v;
        if (v === 0) stuckAtZero += 1;
      });
      const tuple = [lowest, total, -stuckAtZero, netOf(pid), yesOf(pid), -noOf(pid)];
      if (bestTuple === null || compareRanking(tuple, bestTuple) > 0) {
        bestTuple = tuple;
        bestPlace = pid;
      }
    }

    const afterBestPlan = new Set(soFar);
    afterBestPlan.add(bestPlace);
    const lowestAfter = lowestOf(computeMemberSatisfaction(memberIds, likesByMember, afterBestPlan));
    const lifted =
      lowestBefore !== null && lowestAfter !== null && lowestAfter > lowestBefore;
    if (!majorityPlanSet.has(bestPlace) && lifted) {
      const likers = yesByPlace.get(bestPlace) ?? new Set();
      const helpedIds = memberIds
        .filter((uid) => before.get(uid) === lowestBefore && likers.has(uid))
        .sort();
      helpedByPlace.set(
        bestPlace,
        helpedIds.map((uid) => memberNameById.get(uid) ?? 'a Roamie'),
      );
    }

    selectedIds.push(bestPlace);
    remaining.splice(remaining.indexOf(bestPlace), 1);
  }

  const selectedSet = new Set(selectedIds);
  const selectedPlaces = selectedIds
    .map((pid) => placeById.get(pid))
    .filter((p): p is PreviewPlaceInput => Boolean(p));

  const finalSat = computeMemberSatisfaction(memberIds, likesByMember, selectedSet);
  const majoritySat = computeMemberSatisfaction(memberIds, likesByMember, majorityPlanSet);

  const memberScores: MemberFairnessScore[] = trip.members.map((member) => {
    const liked = likesByMember.get(member.id) ?? new Set();
    let includedCount = 0;
    liked.forEach((pid) => {
      if (selectedSet.has(pid)) includedCount += 1;
    });
    return {
      userId: member.id,
      name: member.name,
      likedCount: liked.size,
      includedCount,
    };
  });

  const fairnessSummary: FairnessSummary = {
    minSatisfaction: lowestOf(finalSat),
    majorityMinSatisfaction: lowestOf(majoritySat),
    memberScores,
  };

  // Build days and ordered stops
  const dayBuckets = splitIntoDayBuckets(selectedPlaces, totalTripDays);
  const days: ItineraryDay[] = [];

  for (let dayIdx = 0; dayIdx < totalTripDays; dayIdx++) {
    const dayNumber = dayIdx + 1;
    const date = tripDates[dayIdx] ?? null;
    const bucket = dayBuckets[dayIdx] ?? [];

    const stops: ItineraryStop[] = bucket.map((place, idx) => {
      const likedCount = yesByPlace.get(place.placeId)?.size ?? 0;
      const helpedNames = helpedByPlace.get(place.placeId) ?? [];
      let reason: string;
      if (place.isMust) {
        reason = 'Must-visit locked in by a trip admin.';
      } else if (helpedNames.length > 0) {
        reason = `Added so ${formatHelpedNames(helpedNames)} gets one of their picks.`;
      } else if (totalMembers > 1 && likedCount === totalMembers) {
        reason = `Unanimous favourite — liked by all ${totalMembers} Roamies.`;
      } else if (totalMembers > 0) {
        reason = `Liked by ${likedCount} of ${totalMembers} ${totalMembers === 1 ? 'Roamie' : 'Roamies'}.`;
      } else {
        reason = 'Selected for your group route.';
      }

      return {
        placeId: place.placeId,
        order: idx + 1,
        name: place.name,
        category: place.category,
        lat: place.lat,
        lng: place.lng,
        openingHours: place.openingHours,
        imageUrl: place.imageUrl,
        isMust: place.isMust,
        likedByCount: likedCount,
        totalMembers,
        inMajorityPlan: majorityPlanSet.has(place.placeId),
        helpedMemberNames: helpedNames,
        reason,
      };
    });

    const legs: ItineraryLeg[] = [];
    for (let i = 0; i < bucket.length - 1; i++) {
      legs.push(walkLegEstimate(bucket[i], bucket[i + 1]));
    }

    const totalDistanceMeters =
      legs.length === 0
        ? 0
        : legs.some((l) => l.distanceMeters === null)
          ? null
          : legs.reduce((sum, l) => sum + (l.distanceMeters ?? 0), 0);
    const totalDurationSeconds =
      legs.length === 0
        ? 0
        : legs.some((l) => l.durationSeconds === null)
          ? null
          : legs.reduce((sum, l) => sum + (l.durationSeconds ?? 0), 0);

    days.push({
      day: dayNumber,
      date,
      totalDistanceMeters,
      totalDurationSeconds,
      stops,
      legs,
    });
  }

  const unassignedStops: UnassignedStop[] = [];
  const activeDayCount = days.filter((d) => d.stops.length > 0).length;
  const minPct =
    fairnessSummary.minSatisfaction !== null
      ? Math.round(fairnessSummary.minSatisfaction * 100)
      : null;

  const explanationParts = [
    `Built a ${activeDayCount}-day ${trip.city} route with ${selectedPlaces.length} ${selectedPlaces.length === 1 ? 'stop' : 'stops'} grouped to keep daily walks compact.`,
  ];
  if (minPct !== null) {
    explanationParts.push(
      `Using least-misery fairness, every Roamie gets at least ${minPct}% of their liked places.`,
    );
  }
  if (mustPlaces.length > 0) {
    explanationParts.push(
      `${mustPlaces.length} must-visit ${mustPlaces.length === 1 ? 'spot is' : 'spots are'} locked into the schedule.`,
    );
  }

  return {
    tripId: trip.id,
    status: 'ready',
    generatedAt: nowIso ?? new Date().toISOString(),
    explanation: explanationParts.join(' '),
    fairnessSummary,
    days,
    unassignedStops,
    error: null,
  };
}

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

interface TripPlaceJoinRow {
  place_id: string;
  is_must: boolean | null;
  places: {
    id: string;
    name: string;
    category: string | null;
    lat: number | null;
    lng: number | null;
    opening_hours: string | null;
    image_url: string | null;
  } | null;
}

async function loadPreviewInputsFromSupabase(trip: Trip): Promise<{
  places: PreviewPlaceInput[];
  votesByMember: PreviewVotesByMember;
}> {
  let places: PreviewPlaceInput[] = [];
  const votesByMember: PreviewVotesByMember = {};

  if (UUID_REGEX.test(trip.id)) {
    const { data: tpRows, error: tpError } = await supabase
      .from('trip_places')
      .select(
        'place_id, is_must, places(id, name, category, lat, lng, opening_hours, image_url)',
      )
      .eq('trip_id', trip.id);

    if (tpError) {
      throw new ItineraryApiError(500, 'Could not load trip places for preview.');
    }

    const joined = (tpRows ?? []) as unknown as TripPlaceJoinRow[];
    places = joined
      .filter((row) => row.places && typeof row.places.lat === 'number' && typeof row.places.lng === 'number')
      .map((row) => ({
        placeId: row.places!.id,
        name: row.places!.name,
        category: isPlaceCategory(row.places!.category) ? row.places!.category : null,
        lat: row.places!.lat ?? 0,
        lng: row.places!.lng ?? 0,
        openingHours: row.places!.opening_hours ?? null,
        imageUrl: row.places!.image_url ?? null,
        isMust: Boolean(row.is_must),
      }));

    // Seed with any real votes observed earlier in this session on the same device
    const priorObserved = observedSessionVotesByTrip.get(trip.id);
    if (priorObserved) {
      for (const [uid, map] of Object.entries(priorObserved)) {
        votesByMember[uid] = { ...map };
      }
    }

    const { data: voteRows } = await supabase
      .from('votes')
      .select('user_id, place_id, liked')
      .eq('trip_id', trip.id);

    const freshByUser: PreviewVotesByMember = {};
    for (const row of (voteRows ?? []) as {
      user_id: string;
      place_id: string;
      liked: boolean;
    }[]) {
      if (!freshByUser[row.user_id]) freshByUser[row.user_id] = {};
      freshByUser[row.user_id][row.place_id] = Boolean(row.liked);
    }
    for (const [uid, map] of Object.entries(freshByUser)) {
      votesByMember[uid] = map;
    }
    if (Object.keys(freshByUser).length > 0) {
      observedSessionVotesByTrip.set(trip.id, {
        ...(priorObserved ?? {}),
        ...freshByUser,
      });
    }
  } else {
    places = getMockPlaces(trip.city).map((p, idx) => ({
      placeId: p.id,
      name: p.name,
      category: p.category,
      lat: p.lat,
      lng: p.lng,
      openingHours: p.openingHours,
      imageUrl: p.imageUrl,
      isMust: idx === 0,
    }));
  }

  if (places.length === 0) {
    throw new ItineraryApiError(
      409,
      'Add at least one activity before generating an itinerary.',
    );
  }

  // Because `votes` RLS only exposes the current user's own rows, fill in
  // deterministic preview votes for other members so multi-person fairness can
  // be previewed locally before the FastAPI service_role endpoint is live.
  for (const member of trip.members) {
    if (votesByMember[member.id] && Object.keys(votesByMember[member.id]).length > 0) {
      continue;
    }
    const synthetic: Record<string, boolean> = {};
    for (const place of places) {
      const score = deterministicHash(`${trip.id}:${member.id}:${place.placeId}`) % 100;
      synthetic[place.placeId] = score < 62;
    }
    // Guarantee at least one like in synthetic preview votes
    if (!Object.values(synthetic).some(Boolean) && places.length > 0) {
      synthetic[places[0].placeId] = true;
    }
    votesByMember[member.id] = synthetic;
  }

  const hasAnyMust = places.some((p) => p.isMust);
  const hasAnyLike = Object.values(votesByMember).some((map) =>
    Object.values(map).some(Boolean),
  );
  if (!hasAnyMust && !hasAnyLike) {
    throw new ItineraryApiError(
      409,
      'Nobody liked any places yet — swipe right on at least one place first.',
    );
  }

  return { places, votesByMember };
}

// ---------------------------------------------------------------------------
// Outdated / Stale Detection & React Hook
// ---------------------------------------------------------------------------

export function isItineraryOutdated(
  trip: Trip | null,
  itinerary: TripItinerary | null,
  options?: {
    cachedPlaceSignature?: string | null;
    currentPlaceSignature?: string | null;
  },
): boolean {
  if (!trip || !itinerary || itinerary.status !== 'ready') return false;

  // 1. Member roster changed since generation (new member joined & voted, or someone left)
  const scores = itinerary.fairnessSummary?.memberScores;
  if (scores) {
    const scoredIds = new Set(scores.map((s) => s.userId));
    if (scoredIds.size !== trip.members.length) return true;
    if (trip.members.some((m) => !scoredIds.has(m.id))) return true;
  }

  // 2. Trip dates changed since generation
  if (trip.startDate && trip.endDate) {
    const expectedDates = listTripDates(trip.startDate, trip.endDate);
    if (expectedDates.length > 0) {
      if (itinerary.days.length !== expectedDates.length) return true;
      const firstDayDate = itinerary.days[0]?.date;
      if (firstDayDate && firstDayDate !== expectedDates[0]) return true;
    }
  }

  // 3. Trip places or must-visit flags changed (when place signatures are available)
  if (
    options?.cachedPlaceSignature &&
    options?.currentPlaceSignature &&
    options.cachedPlaceSignature !== options.currentPlaceSignature
  ) {
    return true;
  }

  return false;
}

async function capturePreviewSnapshotFromSupabase(
  tripId: string,
): Promise<string | null> {
  if (!UUID_REGEX.test(tripId)) return null;
  try {
    const [{ data: tpRows }, { data: voteRows }] = await Promise.all([
      supabase
        .from('trip_places')
        .select('place_id, is_must')
        .eq('trip_id', tripId),
      supabase
        .from('votes')
        .select('user_id, place_id, liked')
        .eq('trip_id', tripId),
    ]);

    const freshByUser: PreviewVotesByMember = {};
    for (const row of (voteRows ?? []) as {
      user_id: string;
      place_id: string;
      liked: boolean;
    }[]) {
      if (!freshByUser[row.user_id]) freshByUser[row.user_id] = {};
      freshByUser[row.user_id][row.place_id] = Boolean(row.liked);
    }
    if (Object.keys(freshByUser).length > 0) {
      const prior = observedSessionVotesByTrip.get(tripId) ?? {};
      observedSessionVotesByTrip.set(tripId, { ...prior, ...freshByUser });
    }

    if (!tpRows) return null;
    return buildPlaceSignature(
      (tpRows as { place_id: string; is_must: boolean | null }[]).map((r) => ({
        placeId: r.place_id,
        isMust: Boolean(r.is_must),
      })),
    );
  } catch {
    return null;
  }
}

export async function syncTripItineraryPresence(tripId: string): Promise<void> {
  if (!isBackendConfigured()) {
    markTripItineraryState(tripId, previewItineraryCache.has(tripId));
    return;
  }
  try {
    const res = await fetchTripItinerary(tripId);
    markTripItineraryState(tripId, res.status === 'ready');
  } catch {
    // Ignore transient network errors during background presence check
  }
}

function isVotingCompleteForItinerary(trip: Trip): boolean {
  return trip.status === 'ready' || trip.status === 'past' || trip.status === 'building';
}

export function useTripItinerary(trip: Trip | null, _isAdmin: boolean): UseTripItineraryResult {
  const tripId = trip?.id ?? null;
  const backendReady = isBackendConfigured();
  const source: ItinerarySource = backendReady ? 'api' : 'preview';

  const [state, setState] = useState<ItineraryHookState>('loading');
  const [itinerary, setItinerary] = useState<TripItinerary | null>(null);
  const [currentPlaceSig, setCurrentPlaceSig] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCountRef = useRef(0);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const schedulePollRef = useRef<(id: string) => void>(() => {});

  const clearTimers = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const schedulePoll = useCallback((id: string) => {
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    pollTimerRef.current = setTimeout(async () => {
      if (!mountedRef.current) return;
      pollCountRef.current += 1;
      if (pollCountRef.current > MAX_POLL_ATTEMPTS) {
        setState('failed');
        setError('Itinerary generation is taking longer than expected. Please try again.');
        return;
      }
      try {
        const next = await fetchTripItinerary(id);
        if (!mountedRef.current) return;
        setItinerary(next);
        if (next.status === 'building') {
          setState('building');
          schedulePollRef.current(id);
        } else if (next.status === 'ready') {
          pollCountRef.current = 0;
          markTripItineraryState(id, true);
          setState('ready');
          setError(null);
        } else if (next.status === 'failed') {
          pollCountRef.current = 0;
          setState('failed');
          setError(next.error || 'Could not generate the itinerary. Please try again.');
        } else {
          pollCountRef.current = 0;
          markTripItineraryState(id, false);
          setState('idle');
        }
      } catch (err) {
        if (!mountedRef.current) return;
        pollCountRef.current = 0;
        setState('error');
        setError(err instanceof Error ? err.message : 'Could not check itinerary status.');
      }
    }, POLL_INTERVAL_MS);
  }, []);

  useEffect(() => {
    schedulePollRef.current = schedulePoll;
  }, [schedulePoll]);

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!trip || !tripId) return;
      if (!isVotingCompleteForItinerary(trip)) {
        clearTimers();
        setState('not-ready');
        setItinerary(null);
        setError(null);
        setConflictMessage(null);
        return;
      }

      if (options?.silent) {
        setRefreshing(true);
      } else {
        setState('loading');
      }
      setError(null);
      setConflictMessage(null);

      try {
        if (!backendReady) {
          const cached = previewItineraryCache.get(tripId) ?? null;
          const liveSig = await capturePreviewSnapshotFromSupabase(tripId);
          if (!mountedRef.current) return;
          if (liveSig !== null) setCurrentPlaceSig(liveSig);
          if (cached) {
            markTripItineraryState(tripId, true);
            setItinerary(cached.itinerary);
            setState('ready');
          } else {
            markTripItineraryState(tripId, false);
            setItinerary(emptyIdleItinerary(tripId));
            setState('idle');
          }
          return;
        }

        const next = await fetchTripItinerary(tripId);
        if (!mountedRef.current) return;
        setItinerary(next);

        if (next.status === 'building') {
          pollCountRef.current = 0;
          setState('building');
          schedulePoll(tripId);
        } else if (next.status === 'ready') {
          clearTimers();
          markTripItineraryState(tripId, true);
          setState('ready');
        } else if (next.status === 'failed') {
          clearTimers();
          setState('failed');
          setError(next.error || 'Could not generate the itinerary. Please try again.');
        } else {
          clearTimers();
          markTripItineraryState(tripId, false);
          setState('idle');
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setState('error');
        setError(err instanceof Error ? err.message : 'Could not load the itinerary.');
      } finally {
        if (mountedRef.current && options?.silent) {
          setRefreshing(false);
        }
      }
    },
    [backendReady, clearTimers, schedulePoll, trip, tripId],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const generate = useCallback(async () => {
    if (!trip || !tripId || !isVotingCompleteForItinerary(trip)) return;
    clearTimers();
    setGenerating(true);
    setError(null);
    setConflictMessage(null);
    setState('building');

    try {
      if (!backendReady) {
        const inputs = await loadPreviewInputsFromSupabase(trip);
        await new Promise<void>((resolve) => {
          previewTimerRef.current = setTimeout(resolve, PREVIEW_BUILD_DELAY_MS);
        });
        if (!mountedRef.current) return;
        const built = buildPreviewItinerary({
          trip,
          places: inputs.places,
          votesByMember: inputs.votesByMember,
        });
        const sig = buildPlaceSignature(inputs.places);
        previewItineraryCache.set(tripId, { itinerary: built, placeSignature: sig });
        setCurrentPlaceSig(sig);
        markTripItineraryState(tripId, true);
        setItinerary(built);
        setState('ready');
        return;
      }

      const res = await triggerItineraryGeneration(tripId);
      if (!mountedRef.current) return;
      if (res.status === 'ready') {
        const full = await fetchTripItinerary(tripId);
        if (!mountedRef.current) return;
        markTripItineraryState(tripId, true);
        setItinerary(full);
        setState('ready');
      } else {
        pollCountRef.current = 0;
        schedulePoll(tripId);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ItineraryApiError && err.status === 409) {
        setConflictMessage(err.message);
        setState('error');
      } else {
        setError(err instanceof Error ? err.message : 'Could not generate the itinerary.');
        setState('failed');
      }
    } finally {
      if (mountedRef.current) {
        setGenerating(false);
      }
    }
  }, [backendReady, clearTimers, schedulePoll, trip, tripId]);

  const refresh = useCallback(async () => {
    await load({ silent: true });
  }, [load]);

  const cachedEntry = !backendReady && tripId ? previewItineraryCache.get(tripId) : undefined;
  const isOutdated = isItineraryOutdated(trip, itinerary, {
    cachedPlaceSignature: cachedEntry?.placeSignature ?? null,
    currentPlaceSignature: currentPlaceSig,
  });

  return {
    state,
    itinerary,
    source,
    isOutdated,
    error,
    conflictMessage,
    refreshing,
    generating,
    generate,
    refresh,
  };
}
