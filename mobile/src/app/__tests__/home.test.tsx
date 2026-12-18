import { render, screen } from '@testing-library/react-native';
import { useFocusEffect } from 'expo-router';
import { isValidElement } from 'react';
import { RefreshControl, type RefreshControlProps } from 'react-native';

import HomeScreen from '@/app/(tabs)/home';
import { useTrips } from '@/lib/trips';

jest.mock('@/lib/trips', () => ({
  useTrips: jest.fn(),
}));

jest.mock('@/components/navigation/TabBar', () => ({
  useTabBarSpace: () => 80,
}));

jest.mock('@/components/home/EmptyState', () => ({
  EmptyState: () => null,
}));

jest.mock('@/components/home/HomeHeader', () => ({
  HomeHeader: () => null,
}));

jest.mock('@/components/home/HomeSkeleton', () => ({
  HomeSkeleton: () => null,
}));

jest.mock('@/components/home/CreateTripCard', () => ({
  CreateTripCard: () => null,
}));

jest.mock('@/components/home/JoinTripCard', () => ({
  JoinTripCard: () => null,
}));

jest.mock('@/components/home/NextUpCard', () => ({
  NextUpCard: () => null,
}));

jest.mock('@/components/home/TripCard', () => ({
  TripCard: () => null,
}));

jest.mock('@/components/ui/FadeIn', () => ({
  FadeIn: ({ children }: { children: React.ReactNode }) => children,
}));

describe('HomeScreen sync and refresh', () => {
  const mockRefresh = jest.fn(() => Promise.resolve());
  const mockRetry = jest.fn();
  let focusCallback: (() => void) | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    focusCallback = undefined;

    (useFocusEffect as jest.Mock).mockImplementation((cb: () => void) => {
      focusCallback = cb;
    });

    (useTrips as jest.Mock).mockReturnValue({
      status: 'ready',
      trips: [],
      nextUp: null,
      user: { name: 'Ada', initials: 'AD' },
      refreshing: false,
      refresh: mockRefresh,
      retry: mockRetry,
    });
  });

  it('wires RefreshControl.onRefresh to refresh() and silently refreshes only after initial focus', async () => {
    const rendered = await render(<HomeScreen />);

    expect(focusCallback).toBeDefined();

    // First focus corresponds to initial mount — should not double-fetch.
    focusCallback?.();
    expect(mockRefresh).not.toHaveBeenCalled();

    // Returning to Home triggers a silent refresh.
    focusCallback?.();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledWith({ silent: true });

    // Pull-to-refresh calls refresh() with no silent option.
    const findRefreshControl = (node: unknown): RefreshControlProps | null => {
      if (!node || typeof node !== 'object') return null;
      const candidate = node as {
        props?: { refreshControl?: unknown };
        children?: unknown[];
      };
      const rc = candidate.props?.refreshControl;
      if (isValidElement<RefreshControlProps>(rc) && rc.type === RefreshControl) {
        return rc.props;
      }
      if (Array.isArray(candidate.children)) {
        for (const child of candidate.children) {
          const found = findRefreshControl(child);
          if (found) return found;
        }
      }
      return null;
    };

    const refreshControlProps = findRefreshControl(rendered.container);
    expect(refreshControlProps).not.toBeNull();
    expect(refreshControlProps?.refreshing).toBe(false);

    refreshControlProps?.onRefresh?.();
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(mockRefresh).toHaveBeenLastCalledWith();
    expect(screen.queryByText('Syncing trips…')).not.toBeOnTheScreen();
  });

  it('shows the SyncStatusPill while refreshing is true', async () => {
    (useTrips as jest.Mock).mockReturnValue({
      status: 'ready',
      trips: [],
      nextUp: null,
      user: { name: 'Ada', initials: 'AD' },
      refreshing: true,
      refresh: mockRefresh,
      retry: mockRetry,
    });

    await render(<HomeScreen />);
    expect(screen.getByText('Syncing trips…')).toBeOnTheScreen();
  });
});
