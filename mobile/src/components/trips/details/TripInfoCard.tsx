import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import type { Trip } from '@/types/trip';

type Props = {
  trip: Trip;
};

type InfoRowItem = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
};

/**
 * Structured trip facts: destination, travel window, and your voting status.
 */
export function TripInfoCard({ trip }: Props) {
  const theme = useTheme();

  const votesValue =
    trip.status === 'no-dates'
      ? 'Starts once dates are set'
      : trip.placesLeft > 0
        ? `${trip.placesLeft} place${trip.placesLeft === 1 ? '' : 's'} left`
        : 'All caught up';

  const rows: InfoRowItem[] = [
    {
      icon: 'location-outline',
      label: 'Destination',
      value: `${trip.city}, ${trip.country}`,
    },
    {
      icon: 'calendar-outline',
      label: 'Dates',
      value: trip.dateLabel ?? 'Not set yet',
    },
    {
      icon: 'sparkles-outline',
      label: 'Your swipes',
      value: votesValue,
    },
  ];

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      {rows.map((row, index) => (
        <View
          key={row.label}
          style={[
            styles.row,
            index > 0 && {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: theme.borderSubtle,
            },
          ]}
        >
          <View style={styles.rowLeft}>
            <Ionicons name={row.icon} size={18} color={theme.textMuted} />
            <Text style={[styles.label, { color: theme.textMuted }]}>{row.label}</Text>
          </View>
          <Text numberOfLines={1} style={[styles.value, { color: theme.text }]}>
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 15,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
  },
  value: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
});
