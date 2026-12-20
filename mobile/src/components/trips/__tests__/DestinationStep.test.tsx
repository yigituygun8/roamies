import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { DestinationStep } from '@/components/trips/DestinationStep';

jest.mock('@/lib/media', () => ({
  fetchCityPhoto: jest.fn().mockResolvedValue(null),
  fetchPlacePhoto: jest.fn().mockResolvedValue(null),
}));

describe('DestinationStep', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
  });

  it('fetches Photon suggestions after debounce and lets user select one', async () => {
    const onChange = jest.fn();
    const onClearError = jest.fn();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            properties: {
              name: 'Vienna',
              country: 'Austria',
              osm_key: 'place',
              osm_value: 'city',
            },
          },
          {
            // Should be filtered out because osm_value is not an allowed place type
            properties: {
              name: 'Vienna Cafe',
              country: 'Austria',
              osm_key: 'amenity',
              osm_value: 'cafe',
            },
          },
        ],
      }),
    }) as jest.Mock;

    await render(
      <DestinationStep
        value="Vie"
        onChange={onChange}
        onClearError={onClearError}
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    await waitFor(() => {
      expect(screen.getByText('Vienna, Austria')).toBeOnTheScreen();
    });
    expect(screen.queryByText('Vienna Cafe, Austria')).not.toBeOnTheScreen();

    await user.press(screen.getByText('Vienna, Austria'));
    expect(onChange).toHaveBeenCalledWith('Vienna, Austria');
    expect(onClearError).toHaveBeenCalled();
  });

  it('falls back to Nominatim when Photon returns no results', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ features: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            display_name: 'Salzburg, Austria',
            class: 'place',
            type: 'city',
            addresstype: 'city',
          },
        ],
      }) as jest.Mock;

    await render(
      <DestinationStep
        value="Salz"
        onChange={jest.fn()}
        onClearError={jest.fn()}
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    await waitFor(() => {
      expect(screen.getByText('Salzburg, Austria')).toBeOnTheScreen();
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
