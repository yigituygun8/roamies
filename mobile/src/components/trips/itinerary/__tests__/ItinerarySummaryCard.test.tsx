import { fireEvent, render, screen } from '@testing-library/react-native';

import { ItinerarySummaryCard } from '@/components/trips/itinerary/ItinerarySummaryCard';
import type { FairnessSummary } from '@/types/itinerary';

const fairnessSummary: FairnessSummary = {
  minSatisfaction: 0.75,
  majorityMinSatisfaction: 0.5,
  memberScores: [
    { userId: 'u1', name: 'Osman', likedCount: 4, includedCount: 3 },
    { userId: 'u2', name: 'Julia', likedCount: 2, includedCount: 2 },
  ],
};

describe('ItinerarySummaryCard', () => {
  it('renders a compact trigger bar and opens a modal with summary and fairness bars', async () => {
    await render(
      <ItinerarySummaryCard
        explanation="Grouped 5 stops across 2 days to keep walking compact."
        fairnessSummary={fairnessSummary}
      />,
    );

    expect(screen.getByText('Why this route works')).toBeOnTheScreen();
    expect(screen.getByText('Fairness ≥75% · Up from 50% majority')).toBeOnTheScreen();
    // Full explanation and member bars stay hidden until tapped.
    expect(
      screen.queryByText('Grouped 5 stops across 2 days to keep walking compact.'),
    ).not.toBeOnTheScreen();
    expect(screen.queryByText('Osman')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Why this route works' }));

    expect(
      screen.getByText('Grouped 5 stops across 2 days to keep walking compact.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Osman')).toBeOnTheScreen();
    expect(screen.getByText('3/4 picks (75%)')).toBeOnTheScreen();
    expect(screen.getByText('Julia')).toBeOnTheScreen();
    expect(screen.getByText('2/2 picks (100%)')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('Osman')).not.toBeOnTheScreen();
  });

  it('returns null when both explanation and fairnessSummary are missing', async () => {
    await render(<ItinerarySummaryCard explanation={null} fairnessSummary={null} />);
    expect(screen.queryByText('Why this route works')).not.toBeOnTheScreen();
  });
});
