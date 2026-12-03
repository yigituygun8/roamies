import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SwipeCard } from '@/components/trips/swipe/SwipeCard';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useTripPlaces } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import { useTrip } from '@/lib/trips';
import type { PlaceWithVote } from '@/types/place';

const SWIPE_THRESHOLD = 110;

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

  const { status, trip, retry } = useTrip(tripId);
  const { status: placesStatus, places, isBlind, castVote } = useTripPlaces(trip);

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
        <ActivityIndicator size="large" color={theme.accentText} />
        <Text style={[styles.loadingText, { color: theme.textMuted }]}>
          Loading places…
        </Text>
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
      key={`${trip.id}:${mode}`}
      places={places}
      mode={mode}
      castVote={castVote}
      onBack={backToLobby}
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
  /** Revealed trips are read-only, but a finished deck still shows its own card. */
  votingClosed: boolean;
  topInset: number;
  bottomInset: number;
};

type HistoryEntry = {
  placeId: string;
  previousVote: boolean | null;
};

function SwipeDeck({
  places,
  mode,
  castVote,
  onBack,
  votingClosed,
  topInset,
  bottomInset,
}: SwipeDeckProps) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const { width } = useWindowDimensions();

  const [position] = useState(() => new Animated.ValueXY());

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

  const resetPosition = () => position.setValue({ x: 0, y: 0 });

  const commit = (liked: boolean) => {
    const place = deck[currentIndex];
    if (!place) return;

    setHistory((prev) => [
      ...prev,
      { placeId: place.id, previousVote: votes[place.id] ?? null },
    ]);
    setVotes((prev) => ({ ...prev, [place.id]: liked }));
    setCurrentIndex(currentIndex + 1);
    resetPosition();
    void castVote(place.id, liked);
  };

  const undo = () => {
    const entry = history[history.length - 1];
    if (!entry) return;

    setHistory((prev) => prev.slice(0, -1));
    setVotes((prev) => ({ ...prev, [entry.placeId]: entry.previousVote }));
    setCurrentIndex(Math.max(0, currentIndex - 1));
    resetPosition();
    void castVote(entry.placeId, entry.previousVote);
  };

  // Handlers are rebuilt per render so they always see the current deck position;
  // the gesture never outlives the render that started it.
  const panResponder = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderMove: (_event, gesture) => {
      position.setValue({ x: gesture.dx, y: gesture.dy });
    },
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx > SWIPE_THRESHOLD) {
        commit(true);
      } else if (gesture.dx < -SWIPE_THRESHOLD) {
        commit(false);
      } else {
        Animated.spring(position, {
          toValue: { x: 0, y: 0 },
          friction: 6,
          useNativeDriver: false,
        }).start();
      }
    },
    onPanResponderTerminate: () => {
      Animated.spring(position, {
        toValue: { x: 0, y: 0 },
        useNativeDriver: false,
      }).start();
    },
  });

  const place = deck[currentIndex];
  const finished = !place;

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
            Everyone has finished this round, so votes are now read-only. You can see the raw
            group votes in the lobby.
          </Text>
          <PrimaryButton label="Back to Lobby" onPress={onBack} fullWidth marginBottom={0} />
        </View>
      </View>
    );
  }

  const rotate = position.x.interpolate({
    inputRange: [-width, 0, width],
    outputRange: ['-10deg', '0deg', '10deg'],
  });
  const likeOpacity = position.x.interpolate({
    inputRange: [0, SWIPE_THRESHOLD],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const passOpacity = position.x.interpolate({
    inputRange: [-SWIPE_THRESHOLD, 0],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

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

      {place ? (
        <>
          <View style={styles.deck}>
            <Animated.View
              {...panResponder.panHandlers}
              style={[
                StyleSheet.absoluteFill,
                {
                  transform: [
                    { translateX: position.x },
                    { translateY: position.y },
                    { rotate },
                  ],
                },
              ]}
            >
              <SwipeCard
                key={place.id}
                place={place}
                currentVote={mode === 'modify' ? votes[place.id] : undefined}
              />

              <Animated.View
                pointerEvents="none"
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                style={[styles.stamp, styles.likeStamp, { opacity: likeOpacity }]}
              >
                <Text style={[styles.stampText, { color: theme.accent, borderColor: theme.accent }]}>
                  LIKE
                </Text>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                style={[styles.stamp, styles.passStamp, { opacity: passOpacity }]}
              >
                <Text style={[styles.stampText, { color: theme.danger, borderColor: theme.danger }]}>
                  PASS
                </Text>
              </Animated.View>
            </Animated.View>
          </View>

          <View style={[styles.controls, { paddingBottom: bottomInset + 18 }]}>
            <Pressable
              onPress={() => commit(false)}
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
              onPress={() => commit(true)}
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
  loadingText: {
    fontSize: 14,
    fontWeight: '500',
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
  stamp: {
    position: 'absolute',
    top: 44,
  },
  likeStamp: {
    left: 24,
    transform: [{ rotate: '-12deg' }],
  },
  passStamp: {
    right: 24,
    transform: [{ rotate: '12deg' }],
  },
  stampText: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 2,
    borderWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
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
