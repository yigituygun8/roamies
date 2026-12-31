import { fireEvent, render, screen } from '@testing-library/react-native';

import { ItineraryDayTimeline } from '@/components/trips/itinerary/ItineraryDayTimeline';
import type { ItineraryDay, UnassignedStop } from '@/types/itinerary';

const days: ItineraryDay[] = [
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
        openingHours: 'Mo-Su 06:00-22:00',
        imageUrl: null,
        isMust: true,
        likedByCount: 3,
        totalMembers: 3,
        inMajorityPlan: true,
        helpedMemberNames: [],
        reason: 'Must-visit locked in by a trip admin.',
      },
      {
        placeId: 'vie-albertina',
        order: 2,
        name: 'Albertina',
        category: 'museum',
        lat: 48.2047,
        lng: 16.3685,
        openingHours: null,
        imageUrl: null,
        isMust: false,
        likedByCount: 2,
        totalMembers: 3,
        inMajorityPlan: false,
        helpedMemberNames: ['Cem'],
        reason: 'Added so Cem gets one of their picks.',
      },
    ],
    legs: [
      {
        fromPlaceId: 'vie-stephansdom',
        toPlaceId: 'vie-albertina',
        distanceMeters: 680,
        durationSeconds: 510,
        geometry: null,
      },
    ],
  },
  {
    day: 2,
    date: '2026-05-15',
    totalDistanceMeters: 0,
    totalDurationSeconds: 0,
    stops: [],
    legs: [],
  },
];

const unassigned: UnassignedStop[] = [
  {
    placeId: 'vie-kahlenberg',
    name: 'Kahlenberg',
    category: 'viewpoint',
    reason: 'Too far from the rest of the day.',
  },
];

describe('ItineraryDayTimeline', () => {
  it('renders ordered stops, must-visit chip, fairness boost only, legs, free day, and unassigned stops', async () => {
    const regularDay: ItineraryDay = {
      ...days[0],
      stops: [
        days[0].stops[0],
        days[0].stops[1],
        {
          placeId: 'vie-belvedere',
          order: 3,
          name: 'Belvedere',
          category: 'museum',
          lat: 48.1915,
          lng: 16.3809,
          openingHours: null,
          imageUrl: null,
          isMust: false,
          likedByCount: 2,
          totalMembers: 3,
          inMajorityPlan: true,
          helpedMemberNames: [],
          reason: 'Liked by 2 of 3 members.',
        },
      ],
    };
    const onFocusStop = jest.fn();
    const onOpenUrl = jest.fn();

    await render(
      <ItineraryDayTimeline
        days={[regularDay, days[1]]}
        selectedDay="all"
        selectedPlaceId={null}
        unassignedStops={unassigned}
        onFocusStop={onFocusStop}
        onOpenUrl={onOpenUrl}
      />,
    );

    expect(screen.getByText('Day 1 · Thu, 14 May')).toBeOnTheScreen();
    expect(screen.getByText("St. Stephen's Cathedral")).toBeOnTheScreen();
    expect(screen.getByText('Albertina')).toBeOnTheScreen();
    expect(screen.getByText('Belvedere')).toBeOnTheScreen();
    expect(screen.getByText('Must-visit')).toBeOnTheScreen();
    // Must-visit and regular non-must reasons stay hidden to avoid repetition.
    expect(screen.queryByText('Must-visit locked in by a trip admin.')).not.toBeOnTheScreen();
    expect(screen.queryByText('Liked by 2 of 3 members.')).not.toBeOnTheScreen();
    // Fairness-boosted minority picks keep their reason pill.
    expect(screen.getByText('Added so Cem gets one of their picks.')).toBeOnTheScreen();
    expect(screen.getByText('680 m · 9 min walk')).toBeOnTheScreen();
    expect(screen.getByText('Open day to explore')).toBeOnTheScreen();
    expect(screen.getByText("Couldn't fit in the schedule (1)")).toBeOnTheScreen();
    expect(screen.getByText('Kahlenberg')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Focus Albertina on map'));
    expect(onFocusStop).toHaveBeenCalledWith(1, 'vie-albertina');

    await fireEvent.press(screen.getByLabelText('Open Day 1 route in Maps'));
    expect(onOpenUrl).toHaveBeenCalledWith(
      expect.stringContaining('origin=48.2085,16.3731'),
    );

    await fireEvent.press(screen.getByLabelText('Directions to Albertina'));
    expect(onOpenUrl).toHaveBeenCalledTimes(2);
  });

  it('shows Transit recommended when a walking leg has null distance', async () => {
    const transitDay: ItineraryDay = {
      ...days[0],
      totalDistanceMeters: null,
      totalDurationSeconds: null,
      legs: [
        {
          fromPlaceId: 'vie-stephansdom',
          toPlaceId: 'vie-albertina',
          distanceMeters: null,
          durationSeconds: null,
          geometry: null,
        },
      ],
    };

    await render(
      <ItineraryDayTimeline
        days={[transitDay]}
        selectedDay={1}
        selectedPlaceId="vie-albertina"
        unassignedStops={[]}
        onFocusStop={jest.fn()}
      />,
    );

    expect(screen.getAllByText(/Transit recommended/).length).toBeGreaterThanOrEqual(1);
  });
});
