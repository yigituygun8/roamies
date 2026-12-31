import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LobbyProgressCard } from '@/components/trips/lobby/LobbyProgressCard';
import { LobbySkeleton } from '@/components/trips/lobby/LobbySkeleton';
import { PlaceVoteRow } from '@/components/trips/lobby/PlaceVoteRow';
import { PlaceVotersModal } from '@/components/trips/lobby/PlaceVotersModal';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { syncTripItineraryPresence } from '@/lib/itinerary';
import {
  PLACE_CATEGORY_LABELS,
  getLobbyCta,
  useTripPlaces,
} from '@/lib/places';
import { useTheme } from '@/lib/theme';
import { useTrip } from '@/lib/trips';
import type { PlaceCategory, PlaceWithVote } from '@/types/place';

type CategoryFilter = 'all' | PlaceCategory;

const CATEGORY_FILTERS: CategoryFilter[] = [
  'all',
  'landmark',
  'museum',
  'food',
  'park',
  'viewpoint',
  'activity',
];

/**
 * Voting dashboard for one trip (`/trips/[id]/lobby`).
 *
 * Blind while the round is open: only the user's own vote per place. Once the
 * round is revealed the rows become read-only group counts. The sticky CTA
 * follows the trip state through `getLobbyCta`.
 */
export default function LobbyScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(id) ? id[0] : id;

  const { status, trip, currentUserId, refresh: refreshTrip, retry } = useTrip(tripId);
  const {
    status: placesStatus,
    places,
    isBlind,
    votedCount,
    totalCount,
    castVote,
    refresh: refreshPlaces,
  } = useTripPlaces(trip);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [selectedPlace, setSelectedPlace] = useState<PlaceWithVote | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const hasFocusedOnceRef = useRef(false);

  useEffect(() => {
    if (trip?.status === 'ready') {
      void syncTripItineraryPresence(trip.id);
    }
  }, [trip?.id, trip?.status]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshTrip({ silent: true }),
        refreshPlaces({ silent: true }),
        ...(tripId ? [syncTripItineraryPresence(tripId)] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [refreshTrip, refreshPlaces, tripId]);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refreshTrip({ silent: true });
    }, [refreshTrip]),
  );

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  if (status === 'loading' || (status === 'ready' && placesStatus === 'loading')) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: theme.background, paddingTop: insets.top },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <LobbySkeleton />
      </View>
    );
  }

  if (status === 'error' || status === 'not-found' || !trip) {
    const isError = status === 'error';

    return (
      <View
        style={[
          styles.container,
          styles.fallbackWrap,
          { backgroundColor: theme.background, paddingTop: insets.top + 12 },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Pressable
          onPress={handleBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[
            styles.backButton,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </Pressable>

        {isError ? (
          <View style={styles.fallbackBody}>
            <InlineBanner
              tone="error"
              message="We could not load this lobby. Check your connection and try again."
              actionLabel="Retry"
              onAction={retry}
            />
          </View>
        ) : (
          <View style={styles.notFound}>
            <View
              style={[
                styles.notFoundIcon,
                { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
              ]}
            >
              <Ionicons name="compass-outline" size={28} color={theme.textMuted} />
            </View>
            <Text style={[styles.notFoundTitle, { color: theme.text }]}>
              Trip not found
            </Text>
            <Text style={[styles.notFoundCopy, { color: theme.textMuted }]}>
              This trip may have been removed or the link is no longer valid.
            </Text>
            <PrimaryButton label="Back" onPress={handleBack} marginBottom={0} />
          </View>
        )}
      </View>
    );
  }

  const cta = getLobbyCta(trip, votedCount, totalCount);
  const sectionTitle = isBlind ? 'Places' : "Roamies' Votes";
  const showDualReadyActions = trip.status === 'ready' && isBlind;

  const sortedPlaces = places
    .filter((place) => category === 'all' || place.category === category)
    .sort((a, b) => {
      if (!isBlind) {
        return (b.groupLikes ?? 0) - (a.groupLikes ?? 0);
      }
      const aUnvoted = a.userVote === null ? 1 : 0;
      const bUnvoted = b.userVote === null ? 1 : 0;
      return bUnvoted - aUnvoted;
    });

  const openSwipe = (mode?: 'modify') => {
    const suffix = mode === 'modify' ? '?mode=modify' : '';
    // Typed routes only pick up the new file after Expo regenerates its types.
    router.push(`/trips/${trip.id}/swipe${suffix}` as Href);
  };

  const handleCta = () => {
    switch (cta.action) {
      case 'swipe':
        openSwipe();
        break;
      case 'modify':
        openSwipe('modify');
        break;
      case 'itinerary':
        router.push(`/trips/${trip.id}/itinerary` as Href);
        break;
      default:
        break;
    }
  };

  const handleToggleVote = (placeId: string, nextLiked: boolean) => {
    void castVote(placeId, nextLiked);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={handleBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back to trip"
          style={[
            styles.backButton,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </Pressable>

        <View style={styles.headerText}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.title, { color: theme.text }]}
          >
            {trip.city}
          </Text>
          <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textMuted }]}>
            {trip.dateLabel ?? 'Dates to be decided'} · {trip.members.length}{' '}
            {trip.members.length === 1 ? 'Roamie' : 'Roamies'}
          </Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.accentText}
            colors={[theme.accent]}
          />
        }
        contentContainerStyle={styles.body}
      >
        <SyncStatusPill visible={refreshing} label="Refreshing votes…" />

        <LobbyProgressCard
          trip={trip}
          votedCount={votedCount}
          totalCount={totalCount}
          isBlind={isBlind}
        />

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, { color: theme.text }]}
            >
              {sectionTitle}
            </Text>
            <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
              {sortedPlaces.length} {sortedPlaces.length === 1 ? 'place' : 'places'}
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {CATEGORY_FILTERS.map((filter) => {
              const isActive = filter === category;
              return (
                <Pressable
                  key={filter}
                  onPress={() => setCategory(filter)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`Filter by ${PLACE_CATEGORY_LABELS[filter]}`}
                  style={({ pressed }) => [
                    styles.filterChip,
                    {
                      backgroundColor: isActive ? theme.accent : theme.surface,
                      borderColor: isActive ? theme.accent : theme.borderSubtle,
                      opacity: pressed ? 0.82 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterLabel,
                      { color: isActive ? '#0B1220' : theme.text },
                    ]}
                  >
                    {PLACE_CATEGORY_LABELS[filter]}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {sortedPlaces.length === 0 ? (
            <View
              style={[
                styles.emptyFilter,
                { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
              ]}
            >
              <Ionicons name="filter-outline" size={24} color={theme.textMuted} />
              <Text style={[styles.emptyFilterText, { color: theme.textMuted }]}>
                {category === 'all'
                  ? 'No places for this trip yet.'
                  : `No ${PLACE_CATEGORY_LABELS[category]} places in ${trip.city}.`}
              </Text>
            </View>
          ) : (
            <View style={styles.rows}>
              {sortedPlaces.map((place) => (
                <PlaceVoteRow
                  key={place.id}
                  place={place}
                  isBlind={isBlind}
                  onToggleVote={isBlind ? handleToggleVote : undefined}
                  onPress={!isBlind ? setSelectedPlace : undefined}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: theme.background,
            borderTopColor: theme.borderSubtle,
            paddingBottom: insets.bottom + 12,
          },
        ]}
      >
        {showDualReadyActions ? (
          <View style={styles.dualButtons}>
            <PrimaryButton
              label={cta.label}
              variant="outline"
              icon="swap-horizontal-outline"
              fullWidth
              marginBottom={0}
              onPress={handleCta}
            />
            <PrimaryButton
              label="Go to Itinerary"
              variant="accent"
              icon="arrow-forward"
              iconPosition="right"
              fullWidth
              marginBottom={0}
              onPress={() => router.push(`/trips/${trip.id}/itinerary` as Href)}
            />
          </View>
        ) : (
          <PrimaryButton
            label={cta.label}
            variant={cta.disabled ? 'outline' : 'accent'}
            disabled={cta.disabled}
            loading={trip.status === 'building'}
            icon={cta.action === 'none' ? undefined : 'arrow-forward'}
            iconPosition="right"
            fullWidth
            marginBottom={0}
            onPress={handleCta}
          />
        )}
      </View>
      <PlaceVotersModal
        visible={Boolean(selectedPlace)}
        place={selectedPlace}
        members={trip.members}
        currentUserId={currentUserId}
        onClose={() => setSelectedPlace(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 24,
    gap: 18,
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionCount: {
    fontSize: 13,
    fontWeight: '500',
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  rows: {
    gap: 10,
  },
  emptyFilter: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyFilterText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  dualButtons: {
    gap: 10,
  },
  fallbackWrap: {
    paddingHorizontal: 20,
  },
  fallbackBody: {
    marginTop: 24,
  },
  notFound: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingBottom: 64,
  },
  notFoundIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 18,
  },
  notFoundTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 8,
    textAlign: 'center',
  },
  notFoundCopy: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: 24,
  },
});
