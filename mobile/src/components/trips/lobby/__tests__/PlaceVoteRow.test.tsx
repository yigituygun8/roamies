import { render, screen, userEvent } from '@testing-library/react-native';

import { PlaceVoteRow } from '@/components/trips/lobby/PlaceVoteRow';
import type { PlaceWithVote } from '@/types/place';

const basePlace: PlaceWithVote = {
  id: 'vie-albertina',
  city: 'Vienna',
  name: 'Albertina',
  category: 'museum',
  lat: 48.2047,
  lng: 16.3685,
  openingHours: 'Mo-Su 10:00-18:00',
  description: 'Art museum with graphic art collection.',
  imageUrl: null,
  imageCredit: null,
  userVote: null,
  groupLikes: 3,
  groupTotal: 4,
  voters: null,
};

describe('PlaceVoteRow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders place name and category/hours metadata', async () => {
    await render(<PlaceVoteRow place={basePlace} isBlind onToggleVote={jest.fn()} />);

    expect(screen.getByText('Albertina')).toBeOnTheScreen();
    expect(screen.getByText('Museum · Mo-Su 10:00-18:00')).toBeOnTheScreen();
  });

  it('cycles vote from null -> true and true -> false in blind mode', async () => {
    const onToggleVote = jest.fn();
    const user = userEvent.setup();

    const { rerender } = await render(
      <PlaceVoteRow
        place={{ ...basePlace, userVote: null }}
        isBlind
        onToggleVote={onToggleVote}
      />,
    );

    const unvotedBtn = screen.getByRole('button', {
      name: 'Albertina: Not voted. Tap to change your vote.',
    });
    await user.press(unvotedBtn);
    expect(onToggleVote).toHaveBeenCalledWith('vie-albertina', true);

    await rerender(
      <PlaceVoteRow
        place={{ ...basePlace, userVote: true }}
        isBlind
        onToggleVote={onToggleVote}
      />,
    );

    const likedBtn = screen.getByRole('button', {
      name: 'Albertina: Liked. Tap to change your vote.',
    });
    await user.press(likedBtn);
    expect(onToggleVote).toHaveBeenCalledWith('vie-albertina', false);
  });

  it('disables vote pill when onToggleVote is not provided', async () => {
    await render(<PlaceVoteRow place={basePlace} isBlind />);

    const btn = screen.getByRole('button', {
      name: 'Albertina: Not voted. Tap to change your vote.',
    });
    expect(btn).toBeDisabled();
  });

  it('shows read-only Roamies vote summary in revealed mode', async () => {
    await render(
      <PlaceVoteRow
        place={{ ...basePlace, userVote: false, groupLikes: 3, groupTotal: 4 }}
        isBlind={false}
      />,
    );

    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
    expect(screen.getByText('3/4 Roamies')).toBeOnTheScreen();
    expect(screen.getByText('You passed')).toBeOnTheScreen();
  });

  it('calls onPress when tapped in revealed mode with a handler', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    const revealedPlace: PlaceWithVote = {
      ...basePlace,
      userVote: true,
      groupLikes: 3,
      groupTotal: 4,
    };

    await render(
      <PlaceVoteRow place={revealedPlace} isBlind={false} onPress={onPress} />,
    );

    await user.press(screen.getByRole('button', { name: /Tap to see who liked or passed/ }));
    expect(onPress).toHaveBeenCalledWith(revealedPlace);
  });
});
