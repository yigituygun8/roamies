import { fireEvent, render, screen } from '@testing-library/react-native';

import { MemberActionsModal } from '@/components/trips/details/MemberActionsModal';
import type { TripMember } from '@/types/trip';

const MEMBER: TripMember = {
  id: 'member-1',
  name: 'Jonas Member',
  username: 'jonas',
  initials: 'JM',
  role: 'member',
  finishedVoting: false,
};

describe('MemberActionsModal', () => {
  it('closes when tapping the backdrop', async () => {
    const onClose = jest.fn();

    await render(
      <MemberActionsModal
        visible
        tripId="trip-1"
        member={MEMBER}
        creatorId="creator-1"
        isCreator
        onClose={onClose}
        onUpdated={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('member-actions-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
