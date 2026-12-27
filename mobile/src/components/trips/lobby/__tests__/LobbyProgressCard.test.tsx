import { render, screen } from '@testing-library/react-native';

import { LobbyProgressCard } from '@/components/trips/lobby/LobbyProgressCard';
import type { Trip, TripStatus } from '@/types/trip';

jest.mock('@/components/home/NextUpCard', () => ({
  VoteProgressBar: () => null,
}));

function makeTrip(status: TripStatus): Trip {
  return {
    id: 'trip-1',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '16-20 Dec',
    startDate: '2026-12-16',
    endDate: '2026-12-20',
    status,
    cover: null,
    placesLeft: 0,
    hasItinerary: true,
    members: [],
  };
}

describe('LobbyProgressCard', () => {
  it('explains that a past trip is over and votes are revealed', async () => {
    await render(
      <LobbyProgressCard trip={makeTrip('past')} votedCount={1} totalCount={3} isBlind={false} />,
    );
    expect(
      screen.getByText("This trip has ended, voting is closed and Roamies' votes are revealed."),
    ).toBeTruthy();
  });

  it('keeps the itinerary-built copy for non-past revealed trips', async () => {
    await render(
      <LobbyProgressCard trip={makeTrip('ready')} votedCount={3} totalCount={3} isBlind={false} />,
    );
    expect(screen.getByText(/the itinerary is built/)).toBeTruthy();
  });

  it('keeps the blind hint while voting is open', async () => {
    await render(
      <LobbyProgressCard trip={makeTrip('voting')} votedCount={1} totalCount={3} isBlind />,
    );
    expect(screen.getByText(/stay hidden until the itinerary is generated/)).toBeTruthy();
  });
});
