import AsyncStorage from '@react-native-async-storage/async-storage';

import { hasSeenOnboarding, markOnboardingSeen } from '@/lib/onboarding';

describe('onboarding storage helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('hasSeenOnboarding', () => {
    it('returns true when stored value is "true"', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('true');

      await expect(hasSeenOnboarding()).resolves.toBe(true);
      expect(AsyncStorage.getItem).toHaveBeenCalledWith('hasSeenOnboarding');
    });

    it('returns false when key is missing (null) or has any value other than "true"', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(null);
      await expect(hasSeenOnboarding()).resolves.toBe(false);

      (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('false');
      await expect(hasSeenOnboarding()).resolves.toBe(false);
    });

    it('fails open (returns true) when AsyncStorage.getItem rejects so users are never trapped', async () => {
      (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(
        new Error('Disk read failed'),
      );

      await expect(hasSeenOnboarding()).resolves.toBe(true);
    });
  });

  describe('markOnboardingSeen', () => {
    it('persists "true" under hasSeenOnboarding key', async () => {
      (AsyncStorage.setItem as jest.Mock).mockResolvedValueOnce(undefined);

      await expect(markOnboardingSeen()).resolves.toBeUndefined();
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'hasSeenOnboarding',
        'true',
      );
    });

    it('swallows AsyncStorage.setItem errors without throwing', async () => {
      (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(
        new Error('Quota exceeded'),
      );

      await expect(markOnboardingSeen()).resolves.toBeUndefined();
    });
  });
});
