import { StyleSheet, Text, View } from 'react-native';

import { VoteProgressBar } from '@/components/home/NextUpCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useTheme } from '@/lib/theme';
import { getTripStatusView, getVoteProgress } from '@/lib/trips';
import type { Trip, TripStatus } from '@/types/trip';

type Props = {
  trip: Trip;
  onAction: () => void;
};

const STATUS_SUMMARY: Record<TripStatus, (trip: Trip) => string> = {
  'no-dates': () => 'Pick dates with your group before swiping on places.',
  voting: (trip) =>
    trip.placesLeft === 1
      ? 'You have 1 place left to swipe before your votes are in.'
      : `You have ${trip.placesLeft} places left to swipe before your votes are in.`,
  waiting: () => 'Your votes are in. Waiting for everyone else to finish.',
  building: () => 'Everyone voted. Putting your group route together now.',
  ready: () => 'All votes are counted and your route is ready to explore.',
  past: () => 'This trip has wrapped up. Revisit the saved plan anytime.',
};

/**
 * Primary state + next-step card for the trip.
 *
 * Reuses `getTripStatusView` and `VoteProgressBar` so the status copy and CTA
 * stay identical to the home screen.
 */
export function TripStatusCard({ trip, onAction }: Props) {
  const theme = useTheme();
  const status = getTripStatusView(trip);
  const progress = getVoteProgress(trip);
  const showProgress = trip.status === 'voting' || trip.status === 'waiting';

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <Text style={[styles.summary, { color: theme.text }]}>
        {STATUS_SUMMARY[trip.status](trip)}
      </Text>

      {showProgress ? (
        <View style={styles.progressWrap}>
          <VoteProgressBar done={progress.done} total={progress.total} />
        </View>
      ) : null}

      {status.action ? (
        <View style={styles.buttonWrap}>
          <PrimaryButton
            label={status.action.label}
            variant={status.action.variant}
            icon={status.action.busy ? undefined : 'arrow-forward'}
            iconPosition="right"
            loading={status.action.busy}
            fullWidth
            marginBottom={0}
            onPress={onAction}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
  },
  summary: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    letterSpacing: -0.1,
  },
  progressWrap: {
    marginTop: 14,
  },
  buttonWrap: {
    marginTop: 16,
  },
});
