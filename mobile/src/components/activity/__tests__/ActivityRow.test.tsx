import { render } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { ActivityRow } from '@/components/activity/ActivityRow';
import type { TripActivityItem } from '@/types/activity';

let swipeableRenderCount = 0;

jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = require('react');
  const { View: MockView } = require('react-native');
  const MockSwipeable = React.forwardRef(
    ({ children }: { children: React.ReactNode }, ref: React.Ref<unknown>) => {
      swipeableRenderCount += 1;
      React.useImperativeHandle(ref, () => ({ close: jest.fn() }));
      return React.createElement(MockView, null, children);
    },
  );
  MockSwipeable.displayName = 'MockReanimatedSwipeable';
  return {
    __esModule: true,
    default: MockSwipeable,
  };
});

const sampleItem: TripActivityItem = {
  id: 'act-1',
  tripId: 'trip-1',
  tripName: 'Vienna Weekend',
  tripCity: 'Vienna',
  tripCoverUrl: 'https://example.com/vienna.jpg',
  actorId: 'user-1',
  actorName: 'Leyla',
  actorAvatarUrl: null,
  eventType: 'place_added',
  metadata: { place_name: 'Schönbrunn Palace', is_must: false },
  createdAt: new Date().toISOString(),
};

describe('ActivityRow memoization', () => {
  beforeEach(() => {
    swipeableRenderCount = 0;
  });

  it('does not re-render when parent state updates with unchanged row props', async () => {
    const onPress = jest.fn();
    const onDelete = jest.fn();

    function ParentHarness({ tick, item }: { tick: number; item: TripActivityItem }) {
      return (
        <View>
          <Text>tick:{tick}</Text>
          <ActivityRow item={item} onPress={onPress} onDelete={onDelete} />
        </View>
      );
    }

    const view = await render(<ParentHarness tick={0} item={sampleItem} />);
    expect(swipeableRenderCount).toBe(1);

    // Parent re-renders with identical item & callbacks -> memoized row bails out
    await view.rerender(<ParentHarness tick={1} item={sampleItem} />);
    expect(swipeableRenderCount).toBe(1);

    // Changing the item reference updates the row
    const updatedItem: TripActivityItem = {
      ...sampleItem,
      actorName: 'Ada',
    };
    await view.rerender(<ParentHarness tick={2} item={updatedItem} />);
    expect(swipeableRenderCount).toBe(2);
  });
});
