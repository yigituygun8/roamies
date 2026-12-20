import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSharedValue } from 'react-native-reanimated';

import {
  SwipeableCard,
  SwipeBackdrop,
  type SwipeableCardHandle,
} from '@/components/trips/swipe/SwipeableCard';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { useTripPlaces } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import { useTrip } from '@/lib/trips';
import { useReducedMotion } from '@/lib/useReducedMotion';
import type { PlaceWithVote } from '@/types/place';

type SwipeMode = 'unvoted' | 'modify';

/**
 * Full-screen swipe deck (`/trips/[id]/swipe`).
 *
 * Default mode only queues places the user has not voted on; `mode=modify`
 * queues every place with the current vote shown on the card. Voting is closed
 * once the trip has been revealed, so that entry point shows a read-only
 * notice instead of the deck.
 */
export default function SwipeScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, mode: rawMode } = useLocalSearchParams<{
    id?: string | string[];
    mode?: string | string[];
  }>();
  const tripId = Array.isArray(id) ? id[0] : id;
  const modeParam = Array.isArray(rawMode) ? rawMode[0] : rawMode;
  const mode: SwipeMode = modeParam === 'modify' ? 'modify' : 'unvoted';

  const { status, trip, refresh: refreshTrip, retry } = useTrip(tripId);
  const {
    status: placesStatus,
    places,
    isBlind,
    castVote,
    refresh: refreshPlaces,
  } = useTripPlaces(trip);
  const [refreshing, setRefreshing] = useState(false);
  const [deckVersion, setDeckVersion] = useState(0);
  const hasFocusedOnceRef = useRef(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshTrip({ silent: true }),
        refreshPlaces({ silent: true }),
      ]);
      setDeckVersion((version) => version + 1);
    } finally {
      setRefreshing(false);
    }
  }, [refreshTrip, refreshPlaces]);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refreshTrip({ silent: true });
    }, [refreshTrip]),
  );

  const backToLobby = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    if (tripId) {
      router.replace({ pathname: '/trips/[id]/lobby', params: { id: tripId } });
    } else {
      router.replace('/home');
    }
  };

  if (status === 'loading' || (status === 'ready' && placesStatus === 'loading')) {
    return (
      <View
        style={[
          styles.centered,
          { backgroundColor: theme.background, paddingTop: insets.top },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <RoamiesSpinner size={56} label="Loading places…" />
      </View>
    );
  }

  if (status === 'error' || status === 'not-found' || !trip) {
    const isError = status === 'error';

    return (
      <View
        style={[
          styles.centered,
          { backgroundColor: theme.background, paddingTop: insets.top + 12 },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <View style={styles.fallback}>
          {isError ? (
            <InlineBanner
              tone="error"
              message="We could not load these places. Check your connection and try again."
              actionLabel="Retry"
              onAction={retry}
            />
          ) : (
            <>
              <View
                style={[
                  styles.stateIcon,
                  { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
                ]}
              >
                <Ionicons name="compass-outline" size={28} color={theme.textMuted} />
              </View>
              <Text style={[styles.stateTitle, { color: theme.text }]}>Trip not found</Text>
              <Text style={[styles.stateCopy, { color: theme.textMuted }]}>
                This trip may have been removed or the link is no longer valid.
              </Text>
            </>
          )}
          <PrimaryButton label="Back" variant="outline" onPress={backToLobby} marginBottom={0} />
        </View>
      </View>
    );
  }

  return (
    <SwipeDeck
      key={`${trip.id}:${mode}:${deckVersion}`}
      places={places}
      mode={mode}
      castVote={castVote}
      onBack={backToLobby}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      votingClosed={!isBlind}
      topInset={insets.top}
      bottomInset={insets.bottom}
    />
  );
}

type SwipeDeckProps = {
  places: PlaceWithVote[];
  mode: SwipeMode;
  castVote: (placeId: string, liked: boolean | null) => Promise<void>;
  onBack: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  /** Revealed trips are read-only, but a finished deck still shows its own card. */
  votingClosed: boolean;
  topInset: number;
  bottomInset: number;
};

type HistoryEntry = {
  placeId: string;
  previousVote: boolean | null;
  liked: boolean;
};

function SwipeDeck({
  places,
  mode,
  castVote,
  onBack,
  refreshing,
  onRefresh,
  votingClosed,
  topInset,
  bottomInset,
}: SwipeDeckProps) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  // How far the top card has travelled (0 = centered, 1 = off screen). The card
  // behind reads it to grow into place while the top card leaves.
  const progress = useSharedValue(0);
  const cardRef = useRef<SwipeableCardHandle>(null);

  // The queue is fixed when the deck opens: votes must not remove cards mid-flight.
  const [{ deck, initialVotes }] = useState(() => {
    const source = mode === 'modify' ? [...places] : places.filter((place) => place.userVote === null);
    const nextInitialVotes: Record<string, boolean | null> = {};
    source.forEach((place) => {
      nextInitialVotes[place.id] = place.userVote;
    });
    return { deck: source, initialVotes: nextInitialVotes };
  });

  const [votes, setVotes] = useState<Record<string, boolean | null>>(initialVotes);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  /** Set by undo: the restored card animates in from the edge it left through. */
  const [restoreSide, setRestoreSide] = useState<'left' | 'right' | null>(null);

  // Each new card starts centered; the backdrop resets its scale with it.
  useEffect(() => {
    progress.set(0);
  }, [currentIndex, progress]);

  // Called by the card only after its fly-out finished, so the vote is saved
  // exactly once and the next card slides in behind the leaving one.
  const commit = (liked: boolean) => {
    const place = deck[currentIndex];
    if (!place) return;

    setHistory((prev) => [
      ...prev,
      { placeId: place.id, previousVote: votes[place.id] ?? null, liked },
    ]);
    setVotes((prev) => ({ ...prev, [place.id]: liked }));
    setCurrentIndex((index) => index + 1);
    setRestoreSide(null);
    void castVote(place.id, liked);
  };

  const undo = () => {
    // Ignore undo while a drag or fly-out is running: the card that would be
    // reverted has not been committed yet, so the indices would drift apart.
    if (progress.get() > 0.01) return;

    const entry = history[history.length - 1];
    if (!entry) return;

    setHistory((prev) => prev.slice(0, -1));
    setVotes((prev) => ({ ...prev, [entry.placeId]: entry.previousVote }));
    setCurrentIndex((index) => Math.max(0, index - 1));
    setRestoreSide(entry.liked ? 'right' : 'left');
    void castVote(entry.placeId, entry.previousVote);
  };

  const place = deck[currentIndex];
  const nextPlace = deck[currentIndex + 1];
  const finished = !place;

  const handleDeckRefresh = () => {
    if (refreshing || progress.get() > 0.01) return;
    onRefresh();
  };

  if (votingClosed && !finished) {
    return (
      <View
        style={[
          styles.centered,
          { backgroundColor: theme.background, paddingTop: topInset + 12 },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <View style={styles.fallback}>
          <View
            style={[
              styles.stateIcon,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons name="lock-closed-outline" size={28} color={theme.textMuted} />
          </View>
          <Text style={[styles.stateTitle, { color: theme.text }]}>Voting is closed</Text>
          <Text style={[styles.stateCopy, { color: theme.textMuted }]}>
            The itinerary has been generated, so votes are now read-only. You can see how all
            Roamies voted in the lobby.
          </Text>
          <PrimaryButton
            label="Refresh places"
            variant="outline"
            loading={refreshing}
            onPress={handleDeckRefresh}
            fullWidth
            marginBottom={0}
          />
          <PrimaryButton label="Back to Lobby" onPress={onBack} fullWidth marginBottom={0} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      <View style={[styles.header, { paddingTop: topInset + 8 }]}>
        <Pressable
          onPress={onBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [
            styles.headerButton,
            {
              backgroundColor: theme.surface,
              borderColor: theme.borderSubtle,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons name="close" size={22} color={theme.text} />
        </Pressable>

        <Text style={[styles.progress, { color: theme.textMuted }]}>
          {finished ? 'Done' : `${currentIndex + 1} of ${deck.length}`}
        </Text>

        <View style={styles.headerActions}>
          <Pressable
            onPress={handleDeckRefresh}
            disabled={refreshing}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Refresh places"
            accessibilityState={{ disabled: refreshing }}
            style={({ pressed }) => [
              styles.headerButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderSubtle,
                opacity: refreshing ? 0.6 : pressed ? 0.8 : 1,
              },
            ]}
          >
            {refreshing ? (
              <RoamiesSpinner size={20} accessibilityLabel="Refreshing places" />
            ) : (
              <Ionicons name="refresh" size={19} color={theme.text} />
            )}
          </Pressable>

          <Pressable
            onPress={undo}
            disabled={history.length === 0}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Undo last swipe"
            accessibilityState={{ disabled: history.length === 0 }}
            style={({ pressed }) => [
              styles.headerButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderSubtle,
                opacity: history.length === 0 ? 0.4 : pressed ? 0.8 : 1,
              },
            ]}
          >
            <Ionicons name="arrow-undo" size={20} color={theme.text} />
          </Pressable>
        </View>
      </View>

      {place ? (
        <>
          <View style={styles.deck}>
            {nextPlace ? (
              <SwipeBackdrop key={nextPlace.id} place={nextPlace} progress={progress} />
            ) : null}

            <SwipeableCard
              key={place.id}
              ref={cardRef}
              place={place}
              currentVote={mode === 'modify' ? votes[place.id] : undefined}
              width={width}
              reducedMotion={reducedMotion}
              restoreFrom={restoreSide}
              progress={progress}
              onSwiped={commit}
            />
          </View>

          <View style={[styles.controls, { paddingBottom: bottomInset + 18 }]}>
            <Pressable
              onPress={() => cardRef.current?.swipe(false)}
              accessibilityRole="button"
              accessibilityLabel="Pass this place"
              style={({ pressed }) => [
                styles.controlButton,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons name="close" size={30} color={theme.danger} />
            </Pressable>

            <Pressable
              onPress={() => cardRef.current?.swipe(true)}
              accessibilityRole="button"
              accessibilityLabel="Like this place"
              style={({ pressed }) => [
                styles.controlButton,
                styles.likeButton,
                { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Ionicons name="heart" size={28} color="#0B1220" />
            </Pressable>
          </View>
        </>
      ) : (
        <View style={[styles.completeWrap, { paddingBottom: bottomInset + 24 }]}>
          <View
            style={[
              styles.completeCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <View style={[styles.completeIcon, { backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="checkmark" size={32} color={theme.accentText} />
            </View>
            <Text style={[styles.completeTitle, { color: theme.text }]}>All caught up!</Text>
            <Text style={[styles.completeCopy, { color: theme.textMuted }]}>
              You have voted on every place in this deck.
            </Text>
            <PrimaryButton
              label="Refresh places"
              variant="outline"
              loading={refreshing}
              onPress={handleDeckRefresh}
              fullWidth
              marginBottom={0}
            />
            <PrimaryButton label="Back to Lobby" onPress={onBack} fullWidth marginBottom={0} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
  },
  fallback: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 18,
  },
  stateIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  stateTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  stateCopy: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 320,
    marginBottom: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progress: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  deck: {
    flex: 1,
    marginHorizontal: 20,
    marginTop: 6,
    marginBottom: 12,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    paddingTop: 4,
  },
  controlButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  likeButton: {
    borderWidth: 0,
  },
  completeWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  completeCard: {
    alignItems: 'center',
    gap: 12,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
  },
  completeIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  completeTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  completeCopy: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 8,
  },
});
