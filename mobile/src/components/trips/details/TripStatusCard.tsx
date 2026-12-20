import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useTripPlaces } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import { getTripStatusView, hasGeneratedTripItinerary } from '@/lib/trips';
import type { Trip, TripStatus } from '@/types/trip';

type Props = {
  trip: Trip;
  isAdmin?: boolean;
  onAction: () => void;
};

const STATUS_SUMMARY: Record<TripStatus, (trip: Trip, isAdmin: boolean) => string> = {
  'no-dates': (_trip, isAdmin) =>
    isAdmin
      ? 'Pick dates with your group before swiping on places.'
      : 'Waiting for the trip admin to set dates before voting opens.',
  'no-places': (_trip, isAdmin) =>
    isAdmin
      ? 'Add activities for your group to swipe on before voting starts.'
      : 'Waiting for a trip admin to add activities before voting opens.',
  voting: (trip) =>
    trip.placesLeft === 1
      ? 'One more place left to swipe, Roamie!'
      : `Continue swiping for an adventure, Roamie!`,
  waiting: () => 'Your votes are in. Waiting for everyone else to finish.',
  building: () => 'Everyone voted. Putting your group route together now.',
  ready: (trip, isAdmin) =>
    trip.hasItinerary || hasGeneratedTripItinerary(trip.id)
      ? 'All votes are counted and your route is ready to explore.'
      : isAdmin
        ? 'All votes are counted! Open the itinerary screen to generate your group route.'
        : 'All votes are counted! Waiting for a trip admin to generate the route.',
  past: () => 'This trip has wrapped up. Revisit the saved plan anytime.',
};

/**
 * Primary state + next-step card for the trip.
 *
 * Reuses `getTripStatusView` and `VoteProgressBar` so the status copy and CTA
 * stay identical to the home screen.
 */
export function TripStatusCard({ trip, isAdmin = true, onAction }: Props) {
  const theme = useTheme();
  const status = getTripStatusView(trip);
  const showProgress = trip.status === 'voting' || trip.status === 'waiting';
  const showAction = Boolean(
    status.action &&
      ((trip.status !== 'no-dates' && trip.status !== 'no-places') || isAdmin),
  );
  const {
    status: placesStatus,
    votedCount,
    totalCount,
  } = useTripPlaces(showProgress ? trip : null);
  const placesLeft = Math.max(0, totalCount - votedCount);
  const progress = totalCount > 0 ? (votedCount / totalCount) * 100 : 0;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <Text style={[styles.summary, { color: theme.text }]}>
        {STATUS_SUMMARY[trip.status](trip, isAdmin)}
      </Text>

      {showProgress && placesStatus === 'ready' && totalCount > 0 ? (
        <View style={styles.progressWrap}>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${votedCount} of ${totalCount} places swiped; ${placesLeft} left`}
            accessibilityValue={{ min: 0, max: totalCount, now: votedCount }}
            style={[styles.progressTrack, { backgroundColor: theme.borderSubtle }]}
          >
            <View
              style={[
                styles.progressFill,
                { backgroundColor: theme.accent, width: `${progress}%` },
              ]}
            />
          </View>
          <Text style={[styles.progressLabel, { color: theme.textMuted }]}>
            {placesLeft} {placesLeft === 1 ? 'place' : 'places'} left to swipe
          </Text>
        </View>
      ) : null}

      {showAction && status.action ? (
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
    gap: 8,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  buttonWrap: {
    marginTop: 16,
  },
});
