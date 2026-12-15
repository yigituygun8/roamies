import {
  getLobbyCta,
  getMockPlaces,
  isBlindVotingStatus,
} from '@/lib/places';
import type { Trip, TripStatus } from '@/types/trip';

function makeTrip(status: TripStatus): Trip {
  return {
    id: 'trip-1',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '10-14 May',
    startDate: '2027-05-10',
    endDate: '2027-05-14',
    status,
    cover: null,
    placesLeft: 3,
    members: [],
  };
}

describe('isBlindVotingStatus', () => {
  it('returns true while voting round is open (no-dates, voting, waiting)', () => {
    expect(isBlindVotingStatus('no-dates')).toBe(true);
    expect(isBlindVotingStatus('voting')).toBe(true);
    expect(isBlindVotingStatus('waiting')).toBe(true);
  });

  it('returns false once voting closes (building, ready, past)', () => {
    expect(isBlindVotingStatus('building')).toBe(false);
    expect(isBlindVotingStatus('ready')).toBe(false);
    expect(isBlindVotingStatus('past')).toBe(false);
  });
});

describe('getLobbyCta', () => {
  it('disables CTA when trip has no dates yet', () => {
    expect(getLobbyCta(makeTrip('no-dates'), 0, 8)).toEqual({
      label: 'Set Dates Before Voting',
      action: 'none',
      disabled: true,
    });
  });

  it('disables CTA while itinerary is building', () => {
    expect(getLobbyCta(makeTrip('building'), 0, 8)).toEqual({
      label: 'Building Itinerary…',
      action: 'none',
      disabled: true,
    });
  });

  it('shows View Itinerary for ready and past trips regardless of vote counts', () => {
    expect(getLobbyCta(makeTrip('ready'), 0, 8)).toEqual({
      label: 'View Itinerary',
      action: 'itinerary',
      disabled: false,
    });
    expect(getLobbyCta(makeTrip('past'), 8, 8)).toEqual({
      label: 'View Itinerary',
      action: 'itinerary',
      disabled: false,
    });
  });

  it('handles start, partial progress, and completed voting states', () => {
    expect(getLobbyCta(makeTrip('voting'), 0, 8)).toEqual({
      label: 'Start Swiping',
      action: 'swipe',
      disabled: false,
    });

    expect(getLobbyCta(makeTrip('voting'), 3, 8)).toEqual({
      label: 'Continue Swiping (5 left)',
      action: 'swipe',
      disabled: false,
    });

    expect(getLobbyCta(makeTrip('waiting'), 8, 8)).toEqual({
      label: 'Modify Your Votes',
      action: 'modify',
      disabled: false,
    });
  });

  it('handles edge case when votedCount exceeds totalCount', () => {
    expect(getLobbyCta(makeTrip('voting'), 9, 8)).toEqual({
      label: 'Modify Your Votes',
      action: 'modify',
      disabled: false,
    });
  });

  it('disables CTA when there are no places to swipe (totalCount <= 0)', () => {
    expect(getLobbyCta(makeTrip('voting'), 0, 0)).toEqual({
      label: 'No Places Yet',
      action: 'none',
      disabled: true,
    });
  });
});

describe('getMockPlaces', () => {
  it('returns curated places for known cities regardless of casing or whitespace', () => {
    const places = getMockPlaces('  Vienna  ');
    expect(places.length).toBeGreaterThan(0);
    expect(places[0].id).toBe('vie-albertina');
    expect(places.every((p) => p.city === 'vienna')).toBe(true);
  });

  it('falls back to generic places with slugified ids for unknown cities', () => {
    const places = getMockPlaces('Prague');
    expect(places.length).toBeGreaterThan(0);
    expect(places.every((p) => p.id.startsWith('gen-prague-'))).toBe(true);
    expect(places.every((p) => p.city === 'Prague')).toBe(true);
  });

  it('handles empty or symbol-only city names without crashing', () => {
    const places = getMockPlaces('   ');
    expect(places.length).toBeGreaterThan(0);
    expect(places[0].id.startsWith('gen-city-')).toBe(true);
  });
});
