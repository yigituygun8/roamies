import { fireEvent, render, screen } from '@testing-library/react-native';

import { PlaceVotersModal } from '@/components/trips/lobby/PlaceVotersModal';
import type { PlaceWithVote } from '@/types/place';
import type { TripMember } from '@/types/trip';

const members: TripMember[] = [
  { id: 'u1', name: 'Osman Yigit', username: 'yigit', initials: 'OY', role: 'admin', finishedVoting: true },
  { id: 'u2', name: 'Julia Novak', username: null, initials: 'JN', role: 'member', finishedVoting: true },
  { id: 'u3', name: 'Cem Demir', username: 'cemd', initials: 'CD', role: 'member', finishedVoting: false },
];

const place: PlaceWithVote = {
  id: 'vie-albertina',
  city: 'Vienna',
  name: 'Albertina',
  category: 'museum',
  lat: 48.2047,
  lng: 16.3685,
  openingHours: 'Mo-Su 10:00-18:00',
  description: null,
  imageUrl: null,
  imageCredit: null,
  userVote: true,
  groupLikes: 1,
  groupTotal: 3,
  voters: [
    { userId: 'u1', username: 'yigit', fullName: 'Osman Yigit', avatarUrl: null, liked: true },
    { userId: 'u2', username: null, fullName: 'Julia Novak', avatarUrl: null, liked: false },
  ],
};

describe('PlaceVotersModal', () => {
  it('shows Liked, Passed, and Didn\'t vote sections with @username and first-name fallback', async () => {
    const onClose = jest.fn();
    await render(
      <PlaceVotersModal
        visible
        place={place}
        members={members}
        currentUserId="u1"
        onClose={onClose}
      />,
    );

    expect(screen.getByText('Albertina')).toBeOnTheScreen();
    expect(screen.queryByText(/Roamies liked/)).not.toBeOnTheScreen();
    expect(screen.getByText('Liked (1)')).toBeOnTheScreen();
    expect(screen.getByText('@yigit')).toBeOnTheScreen();
    expect(screen.getByText('You')).toBeOnTheScreen();
    expect(screen.getByText('Passed (1)')).toBeOnTheScreen();
    expect(screen.getByText('Julia')).toBeOnTheScreen();
    expect(screen.getByText("Didn't vote (1)")).toBeOnTheScreen();
    expect(screen.getByText('@cemd')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows empty messages when nobody liked or passed and hides Didn\'t vote when all voted', async () => {
    await render(
      <PlaceVotersModal
        visible
        place={{ ...place, groupLikes: 0, voters: [] }}
        members={[]}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('No one liked this place.')).toBeOnTheScreen();
    expect(screen.getByText('No one passed.')).toBeOnTheScreen();
    expect(screen.queryByText(/Didn't vote/)).not.toBeOnTheScreen();
  });
});
