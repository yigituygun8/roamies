import { render, screen } from '@testing-library/react-native';

import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { useReducedMotion } from '@/lib/useReducedMotion';

jest.mock('@/lib/useReducedMotion', () => ({
  useReducedMotion: jest.fn(() => false),
}));

describe('RoamiesSpinner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useReducedMotion as jest.Mock).mockReturnValue(false);
  });

  it('renders a progressbar with default accessibility label', async () => {
    await render(<RoamiesSpinner />);
    expect(screen.getByRole('progressbar', { name: 'Loading' })).toBeOnTheScreen();
  });

  it('renders label text and custom accessibility label', async () => {
    await render(
      <RoamiesSpinner label="Loading places…" accessibilityLabel="Fetching places" />,
    );
    expect(screen.getByRole('progressbar', { name: 'Fetching places' })).toBeOnTheScreen();
    expect(screen.getByText('Loading places…')).toBeOnTheScreen();
  });

  it('renders cleanly when reduced motion is enabled', async () => {
    (useReducedMotion as jest.Mock).mockReturnValue(true);
    await render(<RoamiesSpinner label="Syncing…" tone="onPhoto" />);
    expect(screen.getByRole('progressbar', { name: 'Syncing…' })).toBeOnTheScreen();
    expect(screen.getByText('Syncing…')).toBeOnTheScreen();
  });
});

describe('SyncStatusPill', () => {
  it('renders nothing when visible is false', async () => {
    await render(<SyncStatusPill visible={false} label="Syncing trips…" />);
    expect(screen.queryByText('Syncing trips…')).not.toBeOnTheScreen();
    expect(screen.queryByRole('progressbar')).not.toBeOnTheScreen();
  });

  it('renders the spinner and label when visible is true', async () => {
    await render(<SyncStatusPill visible label="Syncing trips…" />);
    expect(screen.getByRole('progressbar', { name: 'Syncing trips…' })).toBeOnTheScreen();
    expect(screen.getByText('Syncing trips…')).toBeOnTheScreen();
  });
});
