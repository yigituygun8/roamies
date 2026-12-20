import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatDayDate, getDayColor } from '@/lib/itinerary';
import { useTheme } from '@/lib/theme';
import type { ItineraryDay } from '@/types/itinerary';

type Props = {
  days: ItineraryDay[];
  selectedDay: 'all' | number;
  onSelectDay: (day: 'all' | number) => void;
};

/**
 * Horizontal selector bar switching between the full multi-day route and
 * individual trip days.
 */
export function DaySelectorPills({ days, selectedDay, onSelectDay }: Props) {
  const theme = useTheme();

  if (days.length <= 1) {
    return null;
  }

  const allActive = selectedDay === 'all';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      <Pressable
        onPress={() => onSelectDay('all')}
        accessibilityRole="button"
        accessibilityState={{ selected: allActive }}
        accessibilityLabel="Show all days"
        style={({ pressed }) => [
          styles.pill,
          {
            backgroundColor: allActive ? theme.accent : theme.surface,
            borderColor: allActive ? theme.accent : theme.borderSubtle,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Text
          style={[
            styles.label,
            { color: allActive ? '#0B1220' : theme.text },
          ]}
        >
          All Days
        </Text>
      </Pressable>

      {days.map((day) => {
        const isActive = selectedDay === day.day;
        const formattedDate = formatDayDate(day.date);
        const shortDate = formattedDate ? formattedDate.split(', ')[1] ?? formattedDate : null;
        const dotColor = isActive ? '#0B1220' : getDayColor(day.day, false);

        return (
          <Pressable
            key={day.day}
            onPress={() => onSelectDay(day.day)}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`Day ${day.day}${formattedDate ? `, ${formattedDate}` : ''}`}
            style={({ pressed }) => [
              styles.pill,
              {
                backgroundColor: isActive ? theme.accent : theme.surface,
                borderColor: isActive ? theme.accent : theme.borderSubtle,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text
              style={[
                styles.label,
                { color: isActive ? '#0B1220' : theme.text },
              ]}
            >
              Day {day.day}
              {shortDate ? ` · ${shortDate}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
});
