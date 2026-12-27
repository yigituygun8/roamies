import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { Alert } from 'react-native';

import { ItineraryMapCard } from '@/components/trips/itinerary/ItineraryMapCard';
import type { ItineraryDay } from '@/types/itinerary';

const mockInjectJavaScript = jest.fn();

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const MockWebView = React.forwardRef((props: { testID?: string }, ref: React.Ref<unknown>) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: mockInjectJavaScript,
      postMessage: jest.fn(),
      reload: jest.fn(),
    }));
    return React.createElement(View, { testID: props.testID ?? 'mock-webview' });
  });
  MockWebView.displayName = 'MockWebView';
  return {
    __esModule: true,
    WebView: MockWebView,
    default: MockWebView,
  };
});

const sampleDays: ItineraryDay[] = [
  {
    day: 1,
    date: '2026-12-16',
    totalDistanceMeters: 800,
    totalDurationSeconds: 600,
    stops: [
      {
        placeId: 'p1',
        order: 1,
        name: "St. Stephen's Cathedral",
        category: 'landmark',
        lat: 48.2085,
        lng: 16.3731,
        isMust: true,
        likedByCount: 2,
        totalMembers: 3,
        inMajorityPlan: true,
        helpedMemberNames: [],
        reason: 'Must-see landmark',
        imageUrl: null,
        openingHours: null,
      },
    ],
    legs: [],
  },
];

describe('ItineraryMapCard GPS and route controls', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('renders separate My location and Fit route buttons', async () => {
    await render(
      <ItineraryMapCard
        days={sampleDays}
        selectedDay={1}
        selectedPlaceId={null}
        onSelectStop={jest.fn()}
        onSelectDay={jest.fn()}
      />,
    );

    expect(screen.getByLabelText('Show my current location')).toBeTruthy();
    expect(screen.getByLabelText('Fit route on map')).toBeTruthy();
  });

  it('requests permission, fetches GPS once, and injects setUserLocation on grant', async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'granted',
      granted: true,
    });
    (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValueOnce({
      coords: { latitude: 48.368, longitude: 14.514 },
    });
    const user = userEvent.setup();

    await render(
      <ItineraryMapCard
        days={sampleDays}
        selectedDay={1}
        selectedPlaceId={null}
        onSelectStop={jest.fn()}
        onSelectDay={jest.fn()}
      />,
    );

    await user.press(screen.getByLabelText('Show my current location'));

    await waitFor(() => {
      expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
      expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({
        accuracy: Location.Accuracy.Balanced,
      });
      expect(mockInjectJavaScript).toHaveBeenCalledWith(
        'window.setUserLocation && window.setUserLocation(48.368, 14.514, true); true;',
      );
    });
  });

  it('shows a Settings alert and skips GPS fetch when permission is denied', async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'denied',
      granted: false,
    });
    const user = userEvent.setup();

    await render(
      <ItineraryMapCard
        days={sampleDays}
        selectedDay={1}
        selectedPlaceId={null}
        onSelectStop={jest.fn()}
        onSelectDay={jest.fn()}
      />,
    );

    await user.press(screen.getByLabelText('Show my current location'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Location permission needed',
        expect.any(String),
        expect.any(Array),
      );
      expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
    });
  });

  it('fits the route without requesting location permission', async () => {
    const user = userEvent.setup();

    await render(
      <ItineraryMapCard
        days={sampleDays}
        selectedDay={1}
        selectedPlaceId={null}
        onSelectStop={jest.fn()}
        onSelectDay={jest.fn()}
      />,
    );

    await user.press(screen.getByLabelText('Fit route on map'));

    expect(mockInjectJavaScript).toHaveBeenCalledWith(
      'window.fitItineraryRoute && window.fitItineraryRoute(); true;',
    );
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('shows an error alert when GPS lookup throws', async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'granted',
      granted: true,
    });
    (Location.getCurrentPositionAsync as jest.Mock).mockRejectedValueOnce(
      new Error('Location services disabled'),
    );
    const user = userEvent.setup();

    await render(
      <ItineraryMapCard
        days={sampleDays}
        selectedDay={1}
        selectedPlaceId={null}
        onSelectStop={jest.fn()}
        onSelectDay={jest.fn()}
      />,
    );

    await user.press(screen.getByLabelText('Show my current location'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Location unavailable',
        expect.any(String),
      );
    });
  });
});
