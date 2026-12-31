import { render, screen } from '@testing-library/react-native';

import { SwipeCard } from '@/components/trips/swipe/SwipeCard';
import type { PlaceWithVote } from '@/types/place';

const samplePlace: PlaceWithVote = {
  id: 'vie-belvedere',
  city: 'Vienna',
  name: 'Belvedere Palace',
  category: 'landmark',
  lat: 48.1915,
  lng: 16.3809,
  openingHours: '09:00-18:00',
  description: 'Baroque palace complex housing Klimt works.',
  imageUrl: null,
  imageCredit: null,
  userVote: null,
  groupLikes: null,
  groupTotal: 1,
  voters: null,
};

describe('SwipeCard', () => {
  it('renders place details, category pill, hours, and description', async () => {
    await render(<SwipeCard place={samplePlace} />);

    expect(screen.getByText('Belvedere Palace')).toBeOnTheScreen();
    expect(screen.getByText('Landmark')).toBeOnTheScreen();
    expect(screen.getByText('09:00-18:00')).toBeOnTheScreen();
    expect(
      screen.getByText('Baroque palace complex housing Klimt works.'),
    ).toBeOnTheScreen();
  });

  it('omits optional hours and description when null', async () => {
    await render(
      <SwipeCard
        place={{
          ...samplePlace,
          category: null,
          openingHours: null,
          description: null,
        }}
      />,
    );

    expect(screen.getByText('Belvedere Palace')).toBeOnTheScreen();
    expect(screen.getByText('Place')).toBeOnTheScreen();
    expect(screen.queryByText('09:00-18:00')).not.toBeOnTheScreen();
  });

  it.each([
    [true, 'Previously Liked'],
    [false, 'Previously Passed'],
    [null, 'Not voted yet'],
  ] as const)('shows %s badge when currentVote is %s', async (vote, expectedText) => {
    await render(<SwipeCard place={samplePlace} currentVote={vote} />);
    expect(screen.getByText(expectedText)).toBeOnTheScreen();
  });
});
