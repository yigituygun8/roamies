import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import JoinTripScreen from '@/app/trips/join';
import { joinTripByCode } from '@/lib/trips';

jest.mock('@/lib/trips', () => ({
  ...jest.requireActual('@/lib/trips'),
  joinTripByCode: jest.fn(),
}));

jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false }, jest.fn()],
}));

describe('JoinTripScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows a clear message when joining a past trip returns the generic trigger error', async () => {
    (joinTripByCode as jest.Mock).mockResolvedValue({
      ok: false,
      error: 'Past trips cannot be modified',
    });
    const user = userEvent.setup();

    await render(<JoinTripScreen />);

    await user.type(screen.getByLabelText('Invite code'), 'PAST26');
    await user.press(screen.getByLabelText('Join trip'));

    await waitFor(() => {
      expect(joinTripByCode).toHaveBeenCalledWith('PAST26');
      expect(screen.getByText('You cannot join a past trip.')).toBeTruthy();
    });
  });

  it('shows a clear message when the invite code is invalid', async () => {
    (joinTripByCode as jest.Mock).mockResolvedValue({
      ok: false,
      error: 'invalid code',
    });
    const user = userEvent.setup();

    await render(<JoinTripScreen />);

    await user.type(screen.getByLabelText('Invite code'), 'NOPE99');
    await user.press(screen.getByLabelText('Join trip'));

    await waitFor(() => {
      expect(joinTripByCode).toHaveBeenCalledWith('NOPE99');
      expect(
        screen.getByText('No trip found for that invite code. Double-check and try again.'),
      ).toBeTruthy();
    });
  });
});
