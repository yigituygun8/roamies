import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import type { Trip } from '@/types/trip';

const DESCRIPTION_COLLAPSED_LINES = 3;
const DESCRIPTION_EXPAND_THRESHOLD = 90;

type Props = {
  trip: Trip;
};

type InfoRowItem = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
};

/**
 * Structured trip facts (destination, dates, voting status) plus a separate
 * expandable description card so long descriptions are never stuck truncated.
 */
export function TripInfoCard({ trip }: Props) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  const votesValue =
    trip.status === 'no-dates'
      ? 'Starts once dates are set'
      : trip.status === 'no-places'
        ? 'No activities added yet'
        : trip.placesLeft > 0
          ? `${trip.placesLeft} place${trip.placesLeft === 1 ? '' : 's'} left`
          : 'All caught up';

  const destinationValue = trip.country ? `${trip.city}, ${trip.country}` : trip.city;
  const description = trip.description?.trim() ?? '';
  const isLongDescription =
    description.length > DESCRIPTION_EXPAND_THRESHOLD ||
    description.split('\n').length > DESCRIPTION_COLLAPSED_LINES;

  const rows: InfoRowItem[] = [
    ...(trip.name
      ? [
          {
            icon: 'pricetag-outline' as const,
            label: 'Trip name',
            value: trip.name,
          },
        ]
      : []),
    {
      icon: 'location-outline',
      label: 'Destination',
      value: destinationValue,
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

  const descriptionContent = (
    <>
      <View style={styles.descriptionHeader}>
        <View style={styles.rowLeft}>
          <Ionicons name="document-text-outline" size={18} color={theme.textMuted} />
          <Text style={[styles.label, { color: theme.textMuted }]}>Description</Text>
        </View>
        {isLongDescription ? (
          <View style={styles.expandHint}>
            <Text style={[styles.expandLabel, { color: theme.accentText }]}>
              {expanded ? 'Show less' : 'Read more'}
            </Text>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={theme.accentText}
            />
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={isLongDescription && !expanded ? DESCRIPTION_COLLAPSED_LINES : undefined}
        style={[styles.descriptionText, { color: theme.text }]}
      >
        {description}
      </Text>
    </>
  );

  return (
    <View style={styles.stack}>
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

      {description ? (
        isLongDescription ? (
          <Pressable
            onPress={() => setExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Collapse trip description' : 'Read full trip description'}
            accessibilityState={{ expanded }}
            style={({ pressed }) => [
              styles.descriptionCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderSubtle,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            {descriptionContent}
          </Pressable>
        ) : (
          <View
            style={[
              styles.descriptionCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            {descriptionContent}
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
  },
  descriptionCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingVertical: 15,
    gap: 8,
  },
  descriptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  expandHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  expandLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  descriptionText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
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
