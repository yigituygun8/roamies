import { render, screen } from '@testing-library/react-native';
import { useFocusEffect } from 'expo-router';

import ActivityScreen from '@/app/(tabs)/activity';
import { useTripActivities } from '@/lib/activity';
import type { TripActivityItem } from '@/types/activity';

jest.mock('@/lib/activity', () => {
  const actual = jest.requireActual('@/lib/activity');
  return {
    ...actual,
    useTripActivities: jest.fn(),
  };
});

jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = require('react');
  const { View: MockView } = require('react-native');
  const MockSwipeable = React.forwardRef(
    ({ children }: { children: React.ReactNode }, ref: React.Ref<unknown>) => {
      React.useImperativeHandle(ref, () => ({ close: jest.fn() }));
      return React.createElement(MockView, null, children);
    },
  );
  MockSwipeable.displayName = 'MockSwipeable';
  return { __esModule: true, default: MockSwipeable };
});

const sampleItems: TripActivityItem[] = [
  {
    id: 'act-1',
    tripId: 'trip-1',
    tripName: 'Madrid',
    tripCity: 'Madrid',
    tripCoverUrl: null,
    actorId: 'u1',
    actorName: 'Leyla',
    actorAvatarUrl: null,
    eventType: 'member_joined',
    metadata: {},
    createdAt: '2026-12-21T10:00:00Z',
  },
];

describe('ActivityScreen FlatList optimization', () => {
  const mockRefresh = jest.fn(() => Promise.resolve());
  const mockLoadMore = jest.fn(() => Promise.resolve());
  const mockRetry = jest.fn();
  const mockDelete = jest.fn(() => Promise.resolve());
  let focusCallback: (() => void) | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    focusCallback = undefined;

    (useFocusEffect as jest.Mock).mockImplementation((cb: () => void) => {
      focusCallback = cb;
    });

    (useTripActivities as jest.Mock).mockReturnValue({
      items: sampleItems,
      status: 'ready',
      refreshing: false,
      loadingMore: false,
      hasMore: false,
      refresh: mockRefresh,
      retry: mockRetry,
      loadMore: mockLoadMore,
      deleteActivity: mockDelete,
    });
  });

  it('refreshes silently on tab refocus and configures bounded FlatList windowing', async () => {
    await render(<ActivityScreen />);

    // Initial mount focus should not double-fetch
    focusCallback?.();
    expect(mockRefresh).not.toHaveBeenCalled();

    // Returning to tab performs a silent refresh instead of spinning RefreshControl
    focusCallback?.();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledWith({ silent: true });

    const list = screen.getByTestId('activity-list');
    expect(list.props.windowSize).toBeLessThanOrEqual(7);
    expect(list.props.maxToRenderPerBatch).toBeLessThanOrEqual(10);
    expect(list.props.initialNumToRender).toBeLessThanOrEqual(10);
  });
});
