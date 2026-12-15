import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';

import { TripInviteCard } from '@/components/trips/details/TripInviteCard';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('react-native-qrcode-svg', () => 'QRCode');

describe('TripInviteCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders invite code, copies it to clipboard, and shares invite link', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });

    await render(<TripInviteCard tripCity="Dolomites" inviteCode="dolo27" />);

    expect(screen.getByLabelText('Invite code DOLO27')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Copy invite code'));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('DOLO27');
    });
    expect(screen.getByLabelText('Invite code copied')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Share trip invite link'));
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'roamies://trips/join?code=DOLO27',
        }),
      );
    });

    shareSpy.mockRestore();
  });
});
