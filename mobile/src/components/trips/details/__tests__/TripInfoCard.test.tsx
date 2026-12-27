import { render, screen, userEvent } from '@testing-library/react-native';

import { TripInfoCard } from '@/components/trips/details/TripInfoCard';
import type { Trip } from '@/types/trip';

function makeTrip(description: string | null): Trip {
  return {
    id: 'trip-1',
    name: 'Vienna Christmas',
    city: 'Vienna',
    country: 'Austria',
    description,
    dateLabel: '16-20 Dec',
    startDate: '2026-12-16',
    endDate: '2026-12-20',
    status: 'voting',
    cover: null,
    placesLeft: 2,
    members: [],
  };
}

describe('TripInfoCard description', () => {
  it('hides the description card when description is empty', async () => {
    await render(<TripInfoCard trip={makeTrip(null)} />);
    expect(screen.queryByText('Description')).toBeNull();
  });

  it('shows a short description in its own card without an expand toggle', async () => {
    await render(<TripInfoCard trip={makeTrip('Short weekend trip for markets and coffee.')} />);

    expect(screen.getByText('Description')).toBeTruthy();
    expect(screen.getByText('Short weekend trip for markets and coffee.')).toBeTruthy();
    expect(screen.queryByText('Read more')).toBeNull();
  });

  it('collapses a long description and toggles full text when tapped', async () => {
    const longDesc =
      'We are flying into Vienna early Wednesday morning, visiting the Christmas markets at Rathausplatz and Schonbrunn, catching a concert, and grabbing Sachertorte together before heading back.';
    const user = userEvent.setup();

    await render(<TripInfoCard trip={makeTrip(longDesc)} />);

    const descText = screen.getByText(longDesc);
    expect(descText.props.numberOfLines).toBe(3);
    expect(screen.getByText('Read more')).toBeTruthy();

    await user.press(screen.getByLabelText('Read full trip description'));

    expect(screen.getByText(longDesc).props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Show less')).toBeTruthy();

    await user.press(screen.getByLabelText('Collapse trip description'));

    expect(screen.getByText(longDesc).props.numberOfLines).toBe(3);
    expect(screen.getByText('Read more')).toBeTruthy();
  });
});
