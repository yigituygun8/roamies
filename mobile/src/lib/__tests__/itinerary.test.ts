import { apiFetch } from '@/lib/api';
import {
  ItineraryApiError,
  buildDayRouteMapsUrl,
  buildPreviewItinerary,
  buildStopDirectionsUrl,
  fetchTripItinerary,
  formatDayDate,
  formatDistance,
  formatWalkDuration,
  getDayColor,
  isBackendConfigured,
  isItineraryOutdated,
  triggerItineraryGeneration,
  type PreviewPlaceInput,
} from '@/lib/itinerary';
import type { ItineraryStop } from '@/types/itinerary';
import type { Trip } from '@/types/trip';

jest.mock('@/lib/api', () => ({
  apiFetch: jest.fn(),
}));

const mockedApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

function mockResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const sampleTrip: Trip = {
  id: 'trip-vienna',
  name: 'Vienna Weekend',
  city: 'Vienna',
  country: 'Austria',
  dateLabel: '14-16 May',
  startDate: '2026-05-14',
  endDate: '2026-05-16',
  status: 'ready',
  cover: null,
  placesLeft: 0,
  members: [
    { id: 'u1', name: 'Osman', initials: 'OS', finishedVoting: true },
    { id: 'u2', name: 'Julia', initials: 'JU', finishedVoting: true },
    { id: 'u3', name: 'Cem', initials: 'CE', finishedVoting: true },
  ],
};

const samplePlaces: PreviewPlaceInput[] = [
  {
    placeId: 'p-must',
    name: 'Stephansdom',
    category: 'landmark',
    lat: 48.2085,
    lng: 16.3731,
    openingHours: 'Mo-Su 06:00-22:00',
    imageUrl: null,
    isMust: true,
  },
  {
    placeId: 'p-a',
    name: 'Albertina',
    category: 'museum',
    lat: 48.2047,
    lng: 16.3685,
    openingHours: null,
    imageUrl: null,
    isMust: false,
  },
  {
    placeId: 'p-b',
    name: 'Naschmarkt',
    category: 'food',
    lat: 48.1983,
    lng: 16.3622,
    openingHours: null,
    imageUrl: null,
    isMust: false,
  },
  {
    placeId: 'p-c',
    name: 'Belvedere',
    category: 'museum',
    lat: 48.1915,
    lng: 16.3809,
    openingHours: null,
    imageUrl: null,
    isMust: false,
  },
  {
    placeId: 'p-d',
    name: 'Prater',
    category: 'park',
    lat: 48.2167,
    lng: 16.4,
    openingHours: null,
    imageUrl: null,
    isMust: false,
  },
];

describe('itinerary API client', () => {
  const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_API_URL = 'http://localhost:8000';
  });

  afterEach(() => {
    if (originalApiUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_URL;
    } else {
      process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
    }
  });

  it('detects backend configuration via EXPO_PUBLIC_API_URL', () => {
    expect(isBackendConfigured()).toBe(true);
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(isBackendConfigured()).toBe(false);
    process.env.EXPO_PUBLIC_API_URL = '   ';
    expect(isBackendConfigured()).toBe(false);
  });

  it('maps GET 200 ready response to normalized TripItinerary', async () => {
    mockedApiFetch.mockResolvedValueOnce(
      mockResponse(200, {
        tripId: 'trip-1',
        status: 'ready',
        generatedAt: '2026-12-20T18:30:00Z',
        explanation: 'Great route.',
        fairnessSummary: {
          minSatisfaction: 0.75,
          majorityMinSatisfaction: 0.5,
          memberScores: [{ userId: 'u1', name: 'Osman', likedCount: 4, includedCount: 3 }],
        },
        days: [
          {
            day: 1,
            date: '2026-05-14',
            totalDistanceMeters: 680,
            totalDurationSeconds: 510,
            stops: [
              {
                placeId: 'vie-stephansdom',
                order: 1,
                name: "St. Stephen's Cathedral",
                category: 'landmark',
                lat: 48.2085,
                lng: 16.3731,
                openingHours: null,
                imageUrl: null,
                isMust: true,
                likedByCount: 3,
                totalMembers: 3,
                inMajorityPlan: true,
                helpedMemberNames: [],
                reason: 'Must-visit.',
              },
            ],
            legs: [
              {
                fromPlaceId: 'vie-stephansdom',
                toPlaceId: 'vie-albertina',
                distanceMeters: 680,
                durationSeconds: 510,
                geometry: [
                  [48.2085, 16.3731],
                  [48.2047, 16.3685],
                ],
              },
            ],
          },
        ],
        unassignedStops: [],
        error: null,
      }),
    );

    const result = await fetchTripItinerary('trip-1');
    expect(mockedApiFetch).toHaveBeenCalledWith('/trips/trip-1/itinerary');
    expect(result.status).toBe('ready');
    expect(result.days[0].stops[0].name).toBe("St. Stephen's Cathedral");
    expect(result.days[0].legs[0].geometry).toHaveLength(2);
    expect(result.fairnessSummary?.minSatisfaction).toBe(0.75);
  });

  it('maps GET 200 building response cleanly', async () => {
    mockedApiFetch.mockResolvedValueOnce(
      mockResponse(200, { tripId: 'trip-1', status: 'building' }),
    );
    const result = await fetchTripItinerary('trip-1');
    expect(result.status).toBe('building');
    expect(result.days).toEqual([]);
  });

  it('maps GET 404 to idle state', async () => {
    mockedApiFetch.mockResolvedValueOnce(mockResponse(404, { detail: 'Not found' }));
    const result = await fetchTripItinerary('trip-1');
    expect(result.status).toBe('idle');
    expect(result.tripId).toBe('trip-1');
  });

  it('throws ItineraryApiError on GET 401 and 403', async () => {
    mockedApiFetch.mockResolvedValueOnce(mockResponse(401));
    await expect(fetchTripItinerary('trip-1')).rejects.toMatchObject({ status: 401 });

    mockedApiFetch.mockResolvedValueOnce(mockResponse(403));
    await expect(fetchTripItinerary('trip-1')).rejects.toMatchObject({ status: 403 });
  });

  it('handles POST 202 accepted', async () => {
    mockedApiFetch.mockResolvedValueOnce(
      mockResponse(202, { tripId: 'trip-1', status: 'building', generatedAt: null }),
    );
    const res = await triggerItineraryGeneration('trip-1');
    expect(mockedApiFetch).toHaveBeenCalledWith('/trips/trip-1/itinerary', {
      method: 'POST',
    });
    expect(res).toEqual({ tripId: 'trip-1', status: 'building', generatedAt: null });
  });

  it('throws typed ItineraryApiError on POST 403 and 409', async () => {
    mockedApiFetch.mockResolvedValueOnce(mockResponse(403));
    await expect(triggerItineraryGeneration('trip-1')).rejects.toBeInstanceOf(
      ItineraryApiError,
    );

    mockedApiFetch.mockResolvedValueOnce(
      mockResponse(409, { detail: 'Not everyone has voted yet.' }),
    );
    await expect(triggerItineraryGeneration('trip-1')).rejects.toMatchObject({
      status: 409,
      message: 'Not everyone has voted yet.',
    });
  });
});

describe('buildPreviewItinerary', () => {
  it('locks in must-visit places and uses least-misery fairness to lift neglected members', () => {
    // u1 and u2 like p-a & p-b; u3 only likes p-c (so plain majority picks p-a & p-b,
    // leaving u3 at 0%, while least-misery picks p-c so everyone gets >= 50%/100%)
    const itinerary = buildPreviewItinerary({
      trip: sampleTrip,
      places: samplePlaces,
      maxStops: 3, // p-must + 2 optional picks
      nowIso: '2026-12-20T12:00:00Z',
      votesByMember: {
        u1: { 'p-a': true, 'p-b': true, 'p-c': false },
        u2: { 'p-a': true, 'p-b': true, 'p-c': false },
        u3: { 'p-a': false, 'p-b': false, 'p-c': true },
      },
    });

    const allStops = itinerary.days.flatMap((d) => d.stops);
    const stopIds = allStops.map((s) => s.placeId);

    expect(stopIds).toContain('p-must');
    expect(stopIds).toContain('p-c');
    expect(itinerary.fairnessSummary?.majorityMinSatisfaction).toBe(0);
    expect(itinerary.fairnessSummary?.minSatisfaction).toBeGreaterThan(0);

    const cemStop = allStops.find((s) => s.placeId === 'p-c');
    expect(cemStop?.helpedMemberNames).toContain('Cem');
    expect(cemStop?.reason).toContain('Cem');

    const mustStop = allStops.find((s) => s.placeId === 'p-must');
    expect(mustStop?.isMust).toBe(true);
    expect(mustStop?.reason).toContain('Must-visit');
  });

  it('keeps empty free days when trip has more days than selected stops', () => {
    const itinerary = buildPreviewItinerary({
      trip: sampleTrip, // 3 days
      places: samplePlaces.slice(0, 2),
      votesByMember: {
        u1: { 'p-a': true },
        u2: { 'p-a': true },
        u3: {},
      },
    });

    expect(itinerary.days).toHaveLength(3);
    expect(itinerary.days[0].stops).toHaveLength(1);
    expect(itinerary.days[1].stops).toHaveLength(1);
    expect(itinerary.days[2].stops).toHaveLength(0);
    expect(itinerary.days[2].totalDistanceMeters).toBe(0);
  });

  it('computes leg walking distances and durations for multi-stop days', () => {
    const oneDayTrip: Trip = {
      ...sampleTrip,
      startDate: '2026-05-14',
      endDate: '2026-05-14',
    };
    const itinerary = buildPreviewItinerary({
      trip: oneDayTrip,
      places: samplePlaces.slice(0, 3),
      votesByMember: {
        u1: { 'p-a': true, 'p-b': true },
        u2: { 'p-a': true, 'p-b': true },
        u3: { 'p-a': true, 'p-b': true },
      },
    });

    expect(itinerary.days).toHaveLength(1);
    expect(itinerary.days[0].stops).toHaveLength(3);
    expect(itinerary.days[0].legs).toHaveLength(2);
    expect(itinerary.days[0].totalDistanceMeters).toBeGreaterThan(0);
    expect(itinerary.days[0].totalDurationSeconds).toBeGreaterThan(0);
  });
});

describe('maps URL and formatting helpers', () => {
  const stop = (id: string, lat: number, lng: number, name: string): ItineraryStop => ({
    placeId: id,
    order: 1,
    name,
    category: 'landmark',
    lat,
    lng,
    openingHours: null,
    imageUrl: null,
    isMust: false,
    likedByCount: 1,
    totalMembers: 1,
    inMajorityPlan: true,
    helpedMemberNames: [],
    reason: 'Test',
  });

  it('builds Google Maps route URLs for 0, 1, and multiple stops', () => {
    expect(buildDayRouteMapsUrl([])).toBeNull();

    const s1 = stop('1', 48.2085, 16.3731, 'Stephansdom');
    expect(buildDayRouteMapsUrl([s1])).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=48.2085,16.3731&travelmode=walking',
    );

    const s2 = stop('2', 48.2047, 16.3685, 'Albertina');
    const s3 = stop('3', 48.1983, 16.3622, 'Naschmarkt');
    const url = buildDayRouteMapsUrl([s1, s2, s3]);
    expect(url).toContain('origin=48.2085,16.3731');
    expect(url).toContain('destination=48.1983,16.3622');
    expect(url).toContain('waypoints=48.2047%2C16.3685');
    expect(url).toContain('travelmode=walking');
  });

  it('builds unified Google Maps stop directions URLs across platforms', () => {
    const s1 = stop('1', 48.2085, 16.3731, 'Stephansdom');
    expect(buildStopDirectionsUrl(s1, 'ios')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=48.2085,16.3731&travelmode=walking',
    );
    expect(buildStopDirectionsUrl(s1, 'android')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=48.2085,16.3731&travelmode=walking',
    );
  });

  it('formats distance, walk duration, day dates, and route colors', () => {
    expect(formatDistance(null)).toBe('Transit recommended');
    expect(formatDistance(680)).toBe('680 m');
    expect(formatDistance(2150)).toBe('2.1 km');

    expect(formatWalkDuration(510)).toBe('9 min walk');
    expect(formatWalkDuration(null, 800)).toBe('10 min walk');
    expect(formatWalkDuration(3900)).toBe('1h 5m walk');

    expect(formatDayDate('2026-05-14')).toBe('Thu, 14 May');
    expect(formatDayDate(null)).toBeNull();

    expect(getDayColor(2, true)).toBe('#09E2A1');
    expect(getDayColor(2, false)).toBe('#38BDF8');
  });
});

describe('isItineraryOutdated', () => {
  it('detects when a new member joined, dates changed, or place signature changed', () => {
    const built = buildPreviewItinerary({
      trip: sampleTrip,
      places: samplePlaces,
      votesByMember: {
        u1: { 'p-a': true },
        u2: { 'p-a': true },
        u3: { 'p-b': true },
      },
    });

    expect(isItineraryOutdated(sampleTrip, built)).toBe(false);

    // New 4th member joined and finished voting
    const tripWithNewMember: Trip = {
      ...sampleTrip,
      members: [
        ...sampleTrip.members,
        { id: 'u4', name: 'Ada', initials: 'AD', finishedVoting: true },
      ],
    };
    expect(isItineraryOutdated(tripWithNewMember, built)).toBe(true);

    // Dates shifted
    const tripWithNewDates: Trip = {
      ...sampleTrip,
      startDate: '2026-05-15',
      endDate: '2026-05-18',
    };
    expect(isItineraryOutdated(tripWithNewDates, built)).toBe(true);

    // Place signature changed
    expect(
      isItineraryOutdated(sampleTrip, built, {
        cachedPlaceSignature: 'p-a:0|p-must:1',
        currentPlaceSignature: 'p-a:0|p-b:0|p-must:1',
      }),
    ).toBe(true);
  });
});
