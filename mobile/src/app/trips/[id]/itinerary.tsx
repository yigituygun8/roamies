import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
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

import { DaySelectorPills } from '@/components/trips/itinerary/DaySelectorPills';
import { ItineraryDayTimeline } from '@/components/trips/itinerary/ItineraryDayTimeline';
import { ItineraryMapCard } from '@/components/trips/itinerary/ItineraryMapCard';
import {
  ItineraryBuildingView,
  ItineraryErrorView,
  ItineraryIdleView,
  ItineraryNotReadyView,
} from '@/components/trips/itinerary/ItineraryStateViews';
import { ItinerarySummaryCard } from '@/components/trips/itinerary/ItinerarySummaryCard';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { FadeIn } from '@/components/ui/FadeIn';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { useTripItinerary } from '@/lib/itinerary';
import { useTheme } from '@/lib/theme';
import { useTrip } from '@/lib/trips';

/**
 * Generated group itinerary screen (`/trips/[id]/itinerary`).
 *
 * Shows an interactive Leaflet route map, AI summary with expandable fairness
 * breakdown, day selector pills, and a day-by-day walking timeline with Maps
 * deep links. Supports admin generation/regeneration and falls back to a local
 * preview builder when `EXPO_PUBLIC_API_URL` is not configured.
 */
export default function TripItineraryScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(id) ? id[0] : id;

  const { status: tripStatus, trip, isAdmin, refresh: refreshTrip, retry } = useTrip(tripId);
  const {
    state,
    itinerary,
    source,
    isOutdated,
    error,
    conflictMessage,
    refreshing,
    generating,
    generate,
    refresh,
  } = useTripItinerary(trip, isAdmin);

  const [selectedDay, setSelectedDay] = useState<'all' | number>('all');
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const [regenModalVisible, setRegenModalVisible] = useState(false);
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const hasFocusedOnceRef = useRef(false);

  const effectiveSelectedDay: 'all' | number =
    selectedDay !== 'all' && itinerary && !itinerary.days.some((d) => d.day === selectedDay)
      ? 'all'
      : selectedDay;

  const handleRefresh = useCallback(async () => {
    await Promise.all([refreshTrip({ silent: true }), refresh()]);
  }, [refresh, refreshTrip]);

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
    } else if (tripId) {
      router.replace(`/trips/${tripId}` as Href);
    } else {
      router.replace('/home');
    }
  };

  const handleOpenLobby = () => {
    if (!trip) return;
    router.push(`/trips/${trip.id}/lobby` as Href);
  };

  const handleSelectDay = (day: 'all' | number) => {
    setSelectedDay(day);
    setSelectedPlaceId(null);
  };

  const handleFocusStop = (dayNumber: number, placeId: string) => {
    if (selectedDay !== 'all' && selectedDay !== dayNumber) {
      setSelectedDay(dayNumber);
    }
    setSelectedPlaceId(placeId);
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleConfirmRegenerate = () => {
    setRegenModalVisible(false);
    setSelectedPlaceId(null);
    void generate();
  };

  if (tripStatus === 'loading') {
    return (
      <View
        style={[
          styles.container,
          styles.centered,
          { backgroundColor: theme.background },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <RoamiesSpinner size={48} label="Loading trip…" />
      </View>
    );
  }

  if (tripStatus === 'error' || tripStatus === 'not-found' || !trip) {
    const isError = tripStatus === 'error';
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
            styles.iconButton,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </Pressable>

        {isError ? (
          <View style={styles.fallbackBody}>
            <InlineBanner
              tone="error"
              message="We could not load this trip. Check your connection and try again."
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

  const isPast = trip.status === 'past';
  const showRegenerate = isAdmin && state === 'ready' && !isPast;
  const showTopVotesButton = state === 'ready';
  const showPreviewBanner = source === 'preview' && state === 'ready' && !previewDismissed;
  const title = trip.name ?? trip.city;
  const subtitleParts = [
    trip.name ? trip.city : null,
    trip.dateLabel ?? 'Dates to be decided',
  ].filter(Boolean);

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
            styles.iconButton,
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
            {title}
          </Text>
          <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textMuted }]}>
            {subtitleParts.join(' · ')}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {showTopVotesButton ? (
            <Pressable
              onPress={handleOpenLobby}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="View Roamies' votes"
              style={({ pressed }) => [
                styles.votesPill,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="heart-outline" size={14} color={theme.accentText} />
              <Text style={[styles.votesLabel, { color: theme.text }]}>Votes</Text>
            </Pressable>
          ) : null}

          {showRegenerate ? (
            <Pressable
              onPress={() => setRegenModalVisible(true)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Regenerate itinerary"
              style={({ pressed }) => [
                styles.iconButton,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="refresh" size={18} color={theme.accentText} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.accentText}
            colors={[theme.accent]}
          />
        }
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]}
      >
        <SyncStatusPill visible={refreshing} label="Updating itinerary…" />

        {state === 'ready' && isOutdated && !isPast ? (
          <InlineBanner
            tone="info"
            message={
              isAdmin
                ? 'Outdated — new votes or trip changes arrived since this route was built.'
                : 'Outdated — new votes arrived after this route was built. Ask a trip admin to regenerate.'
            }
            actionLabel={isAdmin ? 'Regenerate' : undefined}
            onAction={isAdmin ? () => void generate() : undefined}
          />
        ) : null}

        {showPreviewBanner ? (
          <InlineBanner
            message="Preview mode: generated locally from your trip's places & votes until the backend URL is configured."
            actionLabel="Dismiss"
            onAction={() => setPreviewDismissed(true)}
          />
        ) : null}

        {state === 'loading' ? (
          <View style={styles.loadingCard}>
            <RoamiesSpinner size={48} label="Checking itinerary…" />
          </View>
        ) : null}

        {state === 'not-ready' ? (
          <FadeIn>
            <ItineraryNotReadyView onBackToLobby={handleOpenLobby} />
          </FadeIn>
        ) : null}

        {state === 'idle' ? (
          <FadeIn>
            <View style={styles.idleStack}>
              <ItineraryIdleView
                isAdmin={isAdmin && !isPast}
                isPreview={source === 'preview'}
                generating={generating}
                onGenerate={() => void generate()}
              />

              <View
                style={[
                  styles.votesBelowCard,
                  { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
                ]}
              >
                <View style={styles.votesBelowHeader}>
                  <Ionicons name="heart-outline" size={18} color={theme.accentText} />
                  <Text style={[styles.votesBelowTitle, { color: theme.text }]}>
                    {isPast ? 'Want to look back at the votes?' : 'Want to update your votes first?'}
                  </Text>
                </View>
                <Text style={[styles.votesBelowCopy, { color: theme.textMuted }]}>
                  {isPast
                    ? "Voting has ended for this past trip, you can review everyone's picks in the voting lobby."
                    : 'Voting stays blind until the itinerary is generated — every Roamie can still review or modify their own picks in the voting lobby.'}
                </Text>
                <PrimaryButton
                  label={isPast ? 'Review Votes' : 'Review or Modify Votes'}
                  variant="outline"
                  icon="arrow-forward"
                  iconPosition="right"
                  fullWidth
                  marginBottom={0}
                  onPress={handleOpenLobby}
                />
              </View>
            </View>
          </FadeIn>
        ) : null}

        {state === 'building' ? (
          <FadeIn>
            <ItineraryBuildingView />
          </FadeIn>
        ) : null}

        {state === 'error' || state === 'failed' ? (
          <FadeIn>
            <ItineraryErrorView
              message={
                conflictMessage ||
                error ||
                'Could not load the itinerary right now. Please try again.'
              }
              isConflict={Boolean(conflictMessage)}
              isAdmin={isAdmin}
              onRetry={() => {
                if (state === 'failed' && isAdmin) {
                  void generate();
                } else {
                  void refresh();
                }
              }}
              onBackToLobby={handleOpenLobby}
            />
          </FadeIn>
        ) : null}

        {state === 'ready' && itinerary ? (
          <FadeIn>
            <View style={styles.readyStack}>
              <DaySelectorPills
                days={itinerary.days}
                selectedDay={effectiveSelectedDay}
                onSelectDay={handleSelectDay}
              />

              <ItineraryMapCard
                days={itinerary.days}
                selectedDay={effectiveSelectedDay}
                selectedPlaceId={selectedPlaceId}
                onSelectStop={setSelectedPlaceId}
                onSelectDay={handleSelectDay}
              />

              <ItinerarySummaryCard
                explanation={itinerary.explanation}
                fairnessSummary={itinerary.fairnessSummary}
              />

              <ItineraryDayTimeline
                days={itinerary.days}
                selectedDay={effectiveSelectedDay}
                selectedPlaceId={selectedPlaceId}
                unassignedStops={itinerary.unassignedStops}
                onFocusStop={handleFocusStop}
              />
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>

      {isAdmin ? (
        <ConfirmModal
          visible={regenModalVisible}
          title="Regenerate itinerary?"
          message="This will recalculate the group route using the latest votes and must-visit places. The current plan will be replaced."
          confirmLabel="Regenerate"
          cancelLabel="Cancel"
          loading={generating}
          onCancel={() => setRegenModalVisible(false)}
          onConfirm={handleConfirmRegenerate}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  votesPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  votesLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  body: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 4,
    gap: 14,
  },
  loadingCard: {
    paddingVertical: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyStack: {
    gap: 14,
  },
  idleStack: {
    gap: 14,
  },
  votesBelowCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 10,
  },
  votesBelowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  votesBelowTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  votesBelowCopy: {
    fontSize: 13,
    lineHeight: 19,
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
