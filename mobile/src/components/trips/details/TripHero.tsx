import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TripCover } from '@/components/home/TripCover';
import { AvatarStack } from '@/components/ui/AvatarStack';
import { Scrim } from '@/components/ui/Scrim';
import { StatusChip } from '@/components/ui/StatusChip';
import { onPhoto } from '@/lib/theme';
import { formatFriendCount, getTripStatusView } from '@/lib/trips';
import type { Trip } from '@/types/trip';

export const HERO_BASE_HEIGHT = 272;

type Props = {
  trip: Trip;
  onBack: () => void;
};

/**
 * Full-bleed photo hero for the trip details screen.
 *
 * Mirrors `NextUpCard`'s editorial overlay so the home card feels like it
 * expands directly into this header.
 */
export function TripHero({ trip, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const status = getTripStatusView(trip);
  const dates = trip.dateLabel ?? 'Dates to be decided';

  return (
    <View style={[styles.container, { height: HERO_BASE_HEIGHT + insets.top }]}>
      <TripCover trip={trip} initialSize={84} />
      <Scrim height="80%" from={0} to={0.78} curve={1.25} steps={24} />

      <View style={[styles.overlay, { paddingTop: insets.top + 12 }]}>
        <View style={styles.topRow}>
          <Pressable
            onPress={onBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back to trips"
            style={({ pressed }) => [
              styles.backButton,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <Ionicons name="arrow-back" size={20} color={onPhoto.text} />
          </Pressable>

          <StatusChip label={status.heroChip} tone={status.tone} onPhoto />
        </View>

        <View style={styles.bottom}>
          <Text style={styles.country}>{trip.country.toUpperCase()}</Text>
          <Text numberOfLines={2} style={styles.city}>
            {trip.city}
          </Text>
          <Text style={styles.meta}>
            {[dates, formatFriendCount(trip.members.length)].join(' · ')}
          </Text>
          <View style={styles.avatars}>
            <AvatarStack members={trip.members} max={5} onPhoto size={28} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 22,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `rgba(${onPhoto.scrimRgb}, 0.55)`,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: onPhoto.glassBorder,
  },
  bottom: {
    gap: 2,
  },
  country: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: onPhoto.textMuted,
  },
  city: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.7,
    color: onPhoto.text,
  },
  meta: {
    fontSize: 14,
    fontWeight: '500',
    color: onPhoto.textMuted,
    marginTop: 2,
  },
  avatars: {
    marginTop: 10,
  },
});
