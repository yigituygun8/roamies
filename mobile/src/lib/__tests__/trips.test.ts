import {
  formatFriendCount,
  getTripStatusView,
  getVoteProgress,
  parseRoamieQrUserId,
  pickNextUp,
} from '@/lib/trips';
import type { Trip, TripMember, TripStatus } from '@/types/trip';

function makeMember(
  id: string,
  finishedVoting: boolean,
  name = `User ${id}`,
): TripMember {
  return {
    id,
    name,
    initials: name.slice(0, 2).toUpperCase(),
    finishedVoting,
  };
}

function makeTrip(
  overrides: Partial<Trip> & { status?: TripStatus } = {},
): Trip {
  return {
    id: 'trip-1',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '10-14 May',
    startDate: '2027-05-10',
    endDate: '2027-05-14',
    status: 'voting',
    cover: null,
    placesLeft: 2,
    members: [makeMember('u1', false), makeMember('u2', true)],
    ...overrides,
  };
}

describe('pickNextUp', () => {
  it('returns null when trips array is empty', () => {
    expect(pickNextUp([])).toBeNull();
  });

  it('picks the highest-priority status (voting > no-dates > waiting > building > ready > past)', () => {
    const past = makeTrip({ id: 'past', status: 'past' });
    const ready = makeTrip({ id: 'ready', status: 'ready' });
    const building = makeTrip({ id: 'building', status: 'building' });
    const waiting = makeTrip({ id: 'waiting', status: 'waiting' });
    const noDates = makeTrip({ id: 'no-dates', status: 'no-dates' });
    const voting = makeTrip({ id: 'voting', status: 'voting' });

    expect(pickNextUp([past, ready, building, waiting, noDates])?.id).toBe(
      'no-dates',
    );
    expect(pickNextUp([past, waiting, building])?.id).toBe('waiting');
    expect(pickNextUp([past, ready, building])?.id).toBe('building');
    expect(pickNextUp([past, ready])?.id).toBe('ready');
    expect(pickNextUp([past, voting, noDates])?.id).toBe('voting');
  });

  it('does not mutate the input trips array order', () => {
    const trips = [
      makeTrip({ id: 'first-past', status: 'past' }),
      makeTrip({ id: 'second-voting', status: 'voting' }),
    ];

    const picked = pickNextUp(trips);

    expect(picked?.id).toBe('second-voting');
    expect(trips.map((t) => t.id)).toEqual(['first-past', 'second-voting']);
  });
});

describe('getVoteProgress', () => {
  it('counts members who finished voting out of total members', () => {
    const trip = makeTrip({
      members: [
        makeMember('1', true),
        makeMember('2', false),
        makeMember('3', true),
      ],
    });

    expect(getVoteProgress(trip)).toEqual({ done: 2, total: 3 });
  });

  it('handles a trip with zero members', () => {
    const trip = makeTrip({ members: [] });
    expect(getVoteProgress(trip)).toEqual({ done: 0, total: 0 });
  });
});

describe('formatFriendCount', () => {
  it('uses singular only for 1 and plural for 0 or > 1', () => {
    expect(formatFriendCount(0)).toBe('0 friends');
    expect(formatFriendCount(1)).toBe('1 friend');
    expect(formatFriendCount(2)).toBe('2 friends');
    expect(formatFriendCount(10)).toBe('10 friends');
  });
});

describe('getTripStatusView', () => {
  const members = [
    makeMember('1', true),
    makeMember('2', true),
    makeMember('3', false),
  ];

  it('returns expected copy and tone for all 6 trip statuses', () => {
    expect(
      getTripStatusView(makeTrip({ status: 'no-dates', members })),
    ).toEqual({
      heroChip: 'No dates yet',
      cardChip: 'Pick dates',
      tone: 'accent',
      action: { label: 'Set dates', variant: 'accent' },
    });

    expect(getTripStatusView(makeTrip({ status: 'voting', members }))).toEqual({
      heroChip: '2 of 3 Roamies voted',
      cardChip: '2 of 3 voted',
      tone: 'accent',
      action: { label: 'Continue swiping', variant: 'accent' },
    });

    expect(getTripStatusView(makeTrip({ status: 'waiting', members }))).toEqual(
      {
        heroChip: '2 of 3 voted',
        cardChip: '2 of 3 voted',
        tone: 'muted',
        action: { label: 'View votes', variant: 'accent' },
      },
    );

    expect(
      getTripStatusView(makeTrip({ status: 'building', members })),
    ).toEqual({
      heroChip: 'Building your plan',
      cardChip: 'Building plan',
      tone: 'muted',
      action: { label: 'Building your plan', variant: 'accent', busy: true },
    });

    expect(getTripStatusView(makeTrip({ status: 'ready', members }))).toEqual({
      heroChip: 'Your plan is ready',
      cardChip: 'Plan ready',
      tone: 'accent',
      action: { label: 'See route', variant: 'accent' },
    });

    expect(getTripStatusView(makeTrip({ status: 'past', members }))).toEqual({
      heroChip: 'Last trip',
      cardChip: 'Past trip',
      tone: 'muted',
      action: { label: 'Relive your memories', variant: 'accent' },
    });
  });
});

describe('parseRoamieQrUserId', () => {
  it('extracts userId from a valid roamies QR payload and trims surrounding whitespace', () => {
    expect(parseRoamieQrUserId('roamies://user/u-123')).toBe('u-123');
    expect(
      parseRoamieQrUserId('  roamies://user/550e8400-e29b-41d4-a716-446655440000  '),
    ).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('returns null for non-roamies URLs, empty userId, or nested paths', () => {
    expect(parseRoamieQrUserId('')).toBeNull();
    expect(parseRoamieQrUserId('   ')).toBeNull();
    expect(parseRoamieQrUserId('https://roamies.app/user/123')).toBeNull();
    expect(parseRoamieQrUserId('roamies://trip/123')).toBeNull();
    expect(parseRoamieQrUserId('roamies://user/')).toBeNull();
    expect(parseRoamieQrUserId('roamies://user/   ')).toBeNull();
    expect(parseRoamieQrUserId('roamies://user/123/extra')).toBeNull();
  });
});
