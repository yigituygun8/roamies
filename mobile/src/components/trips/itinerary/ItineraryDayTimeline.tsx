import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { PLACE_CATEGORY_ICONS } from '@/components/trips/placeCategoryIcon';
import {
  buildDayRouteMapsUrl,
  buildStopDirectionsUrl,
  formatDayDate,
  formatDistance,
  formatWalkDuration,
  getDayColor,
} from '@/lib/itinerary';
import { PLACE_CATEGORY_LABELS } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import type { ItineraryDay, ItineraryStop, UnassignedStop } from '@/types/itinerary';

type Props = {
  days: ItineraryDay[];
  selectedDay: 'all' | number;
  selectedPlaceId: string | null;
  unassignedStops: UnassignedStop[];
  onFocusStop: (dayNumber: number, placeId: string) => void;
  onOpenUrl?: (url: string) => void;
};

/**
 * Day-by-day vertical route timeline with numbered stop cards, walking leg
 * connectors, fairness reasons, external Maps actions, and free-day support.
 */
export function ItineraryDayTimeline({
  days,
  selectedDay,
  selectedPlaceId,
  unassignedStops,
  onFocusStop,
  onOpenUrl,
}: Props) {
  const theme = useTheme();
  const isSingleDay = selectedDay !== 'all';
  const visibleDays = isSingleDay ? days.filter((d) => d.day === selectedDay) : days;

  const openExternal = (url: string) => {
    if (onOpenUrl) {
      onOpenUrl(url);
    } else {
      void Linking.openURL(url);
    }
  };

  return (
    <View style={styles.root}>
      {visibleDays.map((day) => {
        const dayColor = getDayColor(day.day, isSingleDay);
        const dateLabel = formatDayDate(day.date);
        const routeUrl = buildDayRouteMapsUrl(day.stops);

        const summaryParts: string[] = [
          `${day.stops.length} ${day.stops.length === 1 ? 'stop' : 'stops'}`,
        ];
        if (day.stops.length >= 2) {
          if (day.totalDistanceMeters !== null) {
            summaryParts.push(formatDistance(day.totalDistanceMeters));
            const walk = formatWalkDuration(day.totalDurationSeconds, day.totalDistanceMeters);
            if (walk) summaryParts.push(walk);
          } else {
            summaryParts.push('Transit recommended');
          }
        }

        return (
          <View key={day.day} style={styles.daySection}>
            <View style={styles.dayHeader}>
              <View style={styles.dayHeaderLeft}>
                <View style={styles.dayTitleRow}>
                  <View style={[styles.dayDot, { backgroundColor: dayColor }]} />
                  <Text
                    accessibilityRole="header"
                    style={[styles.dayTitle, { color: theme.text }]}
                  >
                    Day {day.day}
                    {dateLabel ? ` · ${dateLabel}` : ''}
                  </Text>
                </View>
                <Text style={[styles.dayMeta, { color: theme.textMuted }]}>
                  {day.stops.length === 0 ? 'Free day' : summaryParts.join(' · ')}
                </Text>
              </View>

              {routeUrl ? (
                <Pressable
                  onPress={() => openExternal(routeUrl)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open Day ${day.day} route in Maps`}
                  style={({ pressed }) => [
                    styles.openRouteBtn,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.borderSubtle,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Ionicons name="navigate-outline" size={14} color={theme.accentText} />
                  <Text style={[styles.openRouteLabel, { color: theme.accentText }]}>
                    Open route
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {day.stops.length === 0 ? (
              <View
                style={[
                  styles.freeDayCard,
                  { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
                ]}
              >
                <Ionicons name="sunny-outline" size={22} color={theme.accentText} />
                <View style={styles.freeDayText}>
                  <Text style={[styles.freeDayTitle, { color: theme.text }]}>
                    Open day to explore
                  </Text>
                  <Text style={[styles.freeDayCopy, { color: theme.textMuted }]}>
                    No scheduled stops here, perfect for cafes, shopping, or spontaneous plans.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.timeline}>
                {day.stops.map((stop, idx) => {
                  const isSelected = selectedPlaceId === stop.placeId;
                  const nextLeg =
                    day.legs.find(
                      (leg) =>
                        leg.fromPlaceId === stop.placeId &&
                        leg.toPlaceId === day.stops[idx + 1]?.placeId,
                    ) ?? day.legs[idx];
                  const hasNextStop = idx < day.stops.length - 1;

                  return (
                    <View key={stop.placeId}>
                      <StopTimelineCard
                        stop={stop}
                        dayNumber={day.day}
                        color={dayColor}
                        selected={isSelected}
                        onFocus={() => onFocusStop(day.day, stop.placeId)}
                        onDirections={() => openExternal(buildStopDirectionsUrl(stop))}
                      />

                      {hasNextStop ? (
                        <View style={styles.legRow}>
                          <View style={styles.railCol}>
                            <View
                              style={[
                                styles.railLine,
                                { backgroundColor: theme.borderSubtle },
                              ]}
                            />
                          </View>
                          <View
                            style={[
                              styles.legPill,
                              {
                                backgroundColor: theme.surfaceSubtle,
                                borderColor: theme.borderSubtle,
                              },
                            ]}
                          >
                            <Ionicons
                              name={
                                nextLeg?.distanceMeters === null
                                  ? 'bus-outline'
                                  : 'walk-outline'
                              }
                              size={13}
                              color={theme.textMuted}
                            />
                            <Text style={[styles.legText, { color: theme.textMuted }]}>
                              {formatLegLabel(nextLeg?.distanceMeters ?? null, nextLeg?.durationSeconds ?? null)}
                            </Text>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}

      {unassignedStops.length > 0 ? (
        <View
          style={[
            styles.unassignedCard,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <View style={styles.unassignedHeader}>
            <Ionicons name="time-outline" size={16} color={theme.textMuted} />
            <Text style={[styles.unassignedTitle, { color: theme.text }]}>
              Couldn&apos;t fit in the schedule ({unassignedStops.length})
            </Text>
          </View>
          <View style={styles.unassignedList}>
            {unassignedStops.map((stop) => (
              <View
                key={stop.placeId}
                style={[styles.unassignedRow, { borderTopColor: theme.borderSubtle }]}
              >
                <Ionicons
                  name={stop.category ? PLACE_CATEGORY_ICONS[stop.category] : 'location-outline'}
                  size={15}
                  color={theme.textMuted}
                />
                <View style={styles.unassignedText}>
                  <Text style={[styles.unassignedName, { color: theme.text }]}>
                    {stop.name}
                  </Text>
                  {stop.reason ? (
                    <Text style={[styles.unassignedReason, { color: theme.textMuted }]}>
                      {stop.reason}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function formatLegLabel(distanceMeters: number | null, durationSeconds: number | null): string {
  if (distanceMeters === null) {
    return 'Transit recommended';
  }
  const dist = formatDistance(distanceMeters);
  const walk = formatWalkDuration(durationSeconds, distanceMeters);
  return walk ? `${dist} · ${walk}` : dist;
}

type StopCardProps = {
  stop: ItineraryStop;
  dayNumber: number;
  color: string;
  selected: boolean;
  onFocus: () => void;
  onDirections: () => void;
};

function StopTimelineCard({
  stop,
  dayNumber,
  color,
  selected,
  onFocus,
  onDirections,
}: StopCardProps) {
  const theme = useTheme();
  const categoryIcon = stop.category ? PLACE_CATEGORY_ICONS[stop.category] : 'location-outline';
  const categoryLabel = stop.category ? PLACE_CATEGORY_LABELS[stop.category] : null;

  return (
    <View style={styles.stopRow}>
      <View style={styles.railCol}>
        <View
          style={[
            styles.orderBadge,
            {
              backgroundColor: color,
              borderColor: selected ? theme.text : 'transparent',
            },
          ]}
        >
          <Text style={styles.orderText}>{stop.order}</Text>
        </View>
      </View>

      <Pressable
        onPress={onFocus}
        accessibilityRole="button"
        accessibilityLabel={`Stop ${stop.order} on Day ${dayNumber}: ${stop.name}`}
        style={({ pressed }) => [
          styles.stopCard,
          {
            backgroundColor: theme.surface,
            borderColor: selected ? color : theme.borderSubtle,
            borderWidth: selected ? 1.5 : StyleSheet.hairlineWidth,
            opacity: pressed ? 0.88 : 1,
          },
        ]}
      >
        <View style={styles.stopTop}>
          <View style={styles.stopTitleWrap}>
            <Text style={[styles.stopName, { color: theme.text }]}>{stop.name}</Text>
            <View style={styles.metaRow}>
              <Ionicons name={categoryIcon} size={13} color={theme.textMuted} />
              {categoryLabel ? (
                <Text style={[styles.metaText, { color: theme.textMuted }]}>
                  {categoryLabel}
                </Text>
              ) : null}
              {stop.openingHours ? (
                <Text
                  numberOfLines={1}
                  style={[styles.metaText, { color: theme.textMuted }]}
                >
                  · {stop.openingHours}
                </Text>
              ) : null}
            </View>
          </View>

          {stop.isMust ? (
            <View style={styles.mustChip}>
              <Ionicons name="lock-closed" size={10} color="#92400E" />
              <Text style={styles.mustLabel}>Must-visit</Text>
            </View>
          ) : null}
        </View>

        {stop.reason && stop.helpedMemberNames.length > 0 ? (
          <View style={[styles.reasonPill, { backgroundColor: theme.surfaceSubtle }]}>
            <Ionicons name="sparkles-outline" size={12} color={theme.accentText} />
            <Text style={[styles.reasonText, { color: theme.text }]}>{stop.reason}</Text>
          </View>
        ) : null}

        <View style={styles.actionsRow}>
          <Pressable
            onPress={onFocus}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Focus ${stop.name} on map`}
            style={({ pressed }) => [styles.actionBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <Ionicons name="map-outline" size={14} color={theme.textMuted} />
            <Text style={[styles.actionText, { color: theme.textMuted }]}>
              Focus on map
            </Text>
          </Pressable>

          <Pressable
            onPress={onDirections}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Directions to ${stop.name}`}
            style={({ pressed }) => [styles.actionBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <Ionicons name="navigate-outline" size={14} color={theme.accentText} />
            <Text style={[styles.actionText, { color: theme.accentText }]}>
              Directions
            </Text>
          </Pressable>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 22,
  },
  daySection: {
    gap: 12,
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 2,
  },
  dayHeaderLeft: {
    flex: 1,
    gap: 2,
  },
  dayTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dayDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dayTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  dayMeta: {
    fontSize: 13,
    fontWeight: '500',
    marginLeft: 18,
  },
  openRouteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  openRouteLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  freeDayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  freeDayText: {
    flex: 1,
    gap: 2,
  },
  freeDayTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  freeDayCopy: {
    fontSize: 13,
    lineHeight: 18,
  },
  timeline: {
    gap: 0,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  railCol: {
    width: 30,
    alignItems: 'center',
  },
  orderBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    borderWidth: 2,
  },
  orderText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0B1220',
  },
  stopCard: {
    flex: 1,
    borderRadius: 20,
    padding: 14,
    gap: 10,
  },
  stopTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  stopTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  stopName: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  mustChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  mustLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  reasonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  reasonText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  legRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  railLine: {
    width: 2,
    height: 26,
    borderRadius: 1,
  },
  legPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  legText: {
    fontSize: 11,
    fontWeight: '600',
  },
  unassignedCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  unassignedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unassignedTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  unassignedList: {
    gap: 0,
  },
  unassignedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  unassignedText: {
    flex: 1,
    gap: 2,
  },
  unassignedName: {
    fontSize: 13,
    fontWeight: '600',
  },
  unassignedReason: {
    fontSize: 12,
  },
});
