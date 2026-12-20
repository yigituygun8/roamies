import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  ItineraryBuildingView,
  ItineraryErrorView,
  ItineraryIdleView,
  ItineraryNotReadyView,
} from '@/components/trips/itinerary/ItineraryStateViews';

describe('ItineraryStateViews', () => {
  it('shows Generate Itinerary CTA for admins in idle state', async () => {
    const onGenerate = jest.fn();
    await render(
      <ItineraryIdleView isAdmin isPreview generating={false} onGenerate={onGenerate} />,
    );

    await fireEvent.press(screen.getByText('Generate Itinerary'));
    expect(onGenerate).toHaveBeenCalledTimes(1);
  });

  it('hides Generate Itinerary CTA for regular members in idle state', async () => {
    await render(
      <ItineraryIdleView
        isAdmin={false}
        isPreview={false}
        generating={false}
        onGenerate={jest.fn()}
      />,
    );

    expect(screen.queryByText('Generate Itinerary')).not.toBeOnTheScreen();
    expect(screen.getByText(/Waiting for a trip admin/)).toBeOnTheScreen();
  });

  it('renders building spinner message', async () => {
    await render(<ItineraryBuildingView />);
    expect(screen.getByText('Balancing everyone’s votes…')).toBeOnTheScreen();
  });

  it('renders not-ready view and navigates back to lobby', async () => {
    const onBackToLobby = jest.fn();
    await render(<ItineraryNotReadyView onBackToLobby={onBackToLobby} />);

    await fireEvent.press(screen.getByText('Back to voting lobby'));
    expect(onBackToLobby).toHaveBeenCalledTimes(1);
  });

  it('renders conflict and error states with matching actions', async () => {
    const onRetry = jest.fn();
    const onBackToLobby = jest.fn();

    await render(
      <ItineraryErrorView
        message="Not enough votes yet."
        isConflict
        onRetry={onRetry}
        onBackToLobby={onBackToLobby}
      />,
    );
    await fireEvent.press(screen.getByText('Back to voting lobby'));
    expect(onBackToLobby).toHaveBeenCalledTimes(1);

    await render(
      <ItineraryErrorView message="Server error" isAdmin onRetry={onRetry} />,
    );
    await fireEvent.press(screen.getByText('Try generating again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
