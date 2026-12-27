import { render, screen } from '@testing-library/react-native';

import { NextUpCard } from '@/components/home/NextUpCard';
import { TripCard } from '@/components/home/TripCard';
import type { Trip } from '@/types/trip';

jest.mock('@/components/home/TripCover', () => ({
  TripCover: () => null,
}));

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'trip-1',
    name: 'Vienna Christmas',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '16-20 Dec',
    startDate: '2026-12-16',
    endDate: '2026-12-20',
    status: 'past',
    cover: null,
    placesLeft: 0,
    hasItinerary: true,
    members: [
      { id: 'u1', name: 'Ada', initials: 'AD', finishedVoting: true },
      { id: 'u2', name: 'Bob', initials: 'BO', finishedVoting: true },
    ],
    ...overrides,
  };
}

describe('TripCard', () => {
  it('shows the trip name as title and city next to the date', async () => {
    await render(<TripCard trip={makeTrip()} />);

    expect(screen.getByText('Vienna Christmas')).toBeTruthy();
    expect(screen.getByText('16-20 Dec · Vienna')).toBeTruthy();
  });

  it('falls back to the city without duplicating it when name is missing or matches city', async () => {
    await render(<TripCard trip={makeTrip({ name: undefined })} />);

    expect(screen.getByText('Vienna')).toBeTruthy();
    expect(screen.getByText('16-20 Dec')).toBeTruthy();
  });

  it('does not duplicate city when trip name matches city ignoring case', async () => {
    await render(<TripCard trip={makeTrip({ name: 'vienna' })} />);

    expect(screen.getByText('vienna')).toBeTruthy();
    expect(screen.getByText('16-20 Dec')).toBeTruthy();
  });

  it('places the city on its own line below when dates are to be decided', async () => {
    await render(<TripCard trip={makeTrip({ dateLabel: null, startDate: null, endDate: null })} />);

    expect(screen.getByText('Vienna Christmas')).toBeTruthy();
    expect(screen.getByText('Dates to be decided')).toBeTruthy();
    expect(screen.getByText('Vienna')).toBeTruthy();
  });
});

describe('NextUpCard', () => {
  it('shows the trip name as title and city next to the date', async () => {
    await render(<NextUpCard trip={makeTrip({ status: 'voting' })} />);

    expect(screen.getByText('Vienna Christmas')).toBeTruthy();
    expect(screen.getByText('16-20 Dec · Vienna · 2 friends')).toBeTruthy();
  });

  it('falls back to the city without duplicating it when name is missing', async () => {
    await render(<NextUpCard trip={makeTrip({ status: 'voting', name: undefined })} />);

    expect(screen.getByText('Vienna')).toBeTruthy();
    expect(screen.getByText('16-20 Dec · 2 friends')).toBeTruthy();
  });
});
