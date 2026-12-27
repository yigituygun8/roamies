import { render, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import TripDetailsScreen from '@/app/trips/[id]/index';
import { useTrip } from '@/lib/trips';
import type { Trip, TripStatus } from '@/types/trip';

jest.mock('@/lib/trips', () => ({
  ...jest.requireActual('@/lib/trips'),
  useTrip: jest.fn(),
  deleteTrip: jest.fn(),
}));

jest.mock('@/lib/places', () => ({
  ...jest.requireActual('@/lib/places'),
  invalidateTripPlaces: jest.fn(),
}));

jest.mock('@/components/trips/details/EditTripModal', () => ({
  EditTripModal: () => null,
}));
jest.mock('@/components/trips/details/AddMemberModal', () => ({
  AddMemberModal: () => null,
}));
jest.mock('@/components/trips/details/MemberActionsModal', () => ({
  MemberActionsModal: () => null,
}));

function makeTrip(status: TripStatus): Trip {
  return {
    id: 'trip-1',
    name: 'Vienna',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '16-20 Dec',
    startDate: '2026-12-16',
    endDate: '2026-12-20',
    status,
    cover: null,
    placesLeft: 0,
    hasItinerary: true,
    inviteCode: 'ABC123',
    createdBy: 'user-1',
    members: [],
  } as Trip;
}

function mockUseTrip(trip: Trip, overrides: { isAdmin: boolean; isCreator: boolean }) {
  (useLocalSearchParams as jest.Mock).mockReturnValue({ id: trip.id });
  (useTrip as jest.Mock).mockReturnValue({
    status: 'ready',
    trip,
    isAdmin: overrides.isAdmin,
    isCreator: overrides.isCreator,
    currentUserId: 'user-1',
    refreshing: false,
    refresh: jest.fn(),
    retry: jest.fn(),
  });
}

describe('Trip details past-trip lock', () => {
  it('hides edit controls and shows Delete trip for the creator of a past trip', async () => {
    mockUseTrip(makeTrip('past'), { isAdmin: true, isCreator: true });
    await render(<TripDetailsScreen />);

    expect(screen.queryByLabelText('Edit trip details')).toBeNull();
    expect(screen.queryByText('ABC123')).toBeNull();
    expect(screen.getByLabelText('Delete trip')).toBeTruthy();
  });

  it('keeps Edit trip and hides Delete trip for an upcoming trip', async () => {
    mockUseTrip(makeTrip('voting'), { isAdmin: true, isCreator: true });
    await render(<TripDetailsScreen />);

    expect(screen.getByLabelText('Edit trip details')).toBeTruthy();
    expect(screen.queryByLabelText('Delete trip')).toBeNull();
  });

  it('does not offer Delete trip to non-creators on a past trip', async () => {
    mockUseTrip(makeTrip('past'), { isAdmin: true, isCreator: false });
    await render(<TripDetailsScreen />);

    expect(screen.queryByLabelText('Delete trip')).toBeNull();
    expect(screen.getByLabelText('Leave trip')).toBeTruthy();
  });
});
