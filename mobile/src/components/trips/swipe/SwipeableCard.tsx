import { forwardRef, useCallback, useEffect, useImperativeHandle } from 'react';
import { StyleSheet, Text } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { SwipeCard } from '@/components/trips/swipe/SwipeCard';
import { useTheme } from '@/lib/theme';
import type { PlaceWithVote } from '@/types/place';

/** Drag distance (points) past which a release commits the swipe. */
const COMMIT_DISTANCE = 110;
/** Flick speed (points per second) that commits a shorter drag. */
const COMMIT_VELOCITY = 800;
/** Maximum tilt at the edge of the screen, in degrees. */
const MAX_ROTATION = 10;
const FLY_OUT_MS = 220;
const REDUCED_FADE_MS = 140;
const SPRING_BACK = { damping: 18, stiffness: 220, mass: 0.6 };

export type SwipeableCardHandle = {
  /** Fly the card off screen and report the vote when the animation ends. */
  swipe: (liked: boolean) => void;
};

type Props = {
  place: PlaceWithVote;
  /** Only passed in modify mode: the vote this card started with. */
  currentVote?: boolean | null;
  /** Screen width, used for the fly-out distance and the rotation range. */
  width: number;
  reducedMotion: boolean;
  /**
   * Side to animate in from. Set by undo so the restored card returns from the
   * edge it left through; the card is keyed by place id, so this only applies
   * to a fresh mount.
   */
  restoreFrom?: 'left' | 'right' | null;
  /** Swipe progress (0..1) written for the card rendered behind this one. */
  progress: SharedValue<number>;
  /** Called once, after the fly-out (or reduced-motion fade) has finished. */
  onSwiped: (liked: boolean) => void;
};

/**
 * Interactive top card of the swipe deck.
 *
 * The drag and every animation run on the UI thread: the gesture writes shared
 * values and Reanimated renders the transform, so a busy JS thread (vote
 * requests, re-renders) cannot stall the card under the finger. The vote is
 * reported back to JS only when the fly-out finishes, which also rules out
 * saving the same vote twice.
 *
 * Shared values are read and written through `get()`/`set()` rather than
 * `.value`, which is what React Compiler (and the repo's ESLint config) wants.
 *
 * `SwipeCard` stays presentational; all gesture and animation logic lives here.
 */
export const SwipeableCard = forwardRef<SwipeableCardHandle, Props>(
  function SwipeableCard(
    { place, currentVote, width, reducedMotion, restoreFrom, progress, onSwiped },
    ref,
  ) {
    const theme = useTheme();

    const startOffset =
      !reducedMotion && restoreFrom ? (restoreFrom === 'right' ? width : -width) : 0;

    const translateX = useSharedValue(startOffset);
    const translateY = useSharedValue(0);
    const opacity = useSharedValue(reducedMotion && restoreFrom ? 0 : 1);
    /** 1 while the card is flying out, so a second gesture cannot commit twice. */
    const locked = useSharedValue(0);

    const flyOut = useCallback(
      (liked: boolean) => {
        'worklet';

        locked.set(1);

        const outMs = reducedMotion ? REDUCED_FADE_MS : FLY_OUT_MS;
        // Let the card behind grow into place while this one leaves instead of
        // popping to full size on release.
        progress.set(withTiming(1, { duration: outMs }));

        if (reducedMotion) {
          opacity.set(
            withTiming(0, { duration: REDUCED_FADE_MS }, (finished) => {
              if (finished) scheduleOnRN(onSwiped, liked);
            }),
          );
          return;
        }

        const target = liked ? width * 1.4 : -width * 1.4;
        translateX.set(
          withTiming(target, { duration: FLY_OUT_MS }, (finished) => {
            if (finished) scheduleOnRN(onSwiped, liked);
          }),
        );
        translateY.set(withTiming(0, { duration: FLY_OUT_MS }));
      },
      [locked, onSwiped, opacity, progress, reducedMotion, translateX, translateY, width],
    );

    // Undo remounts the card; slide it back in from the edge it left through.
    useEffect(() => {
      if (!restoreFrom) return;

      if (reducedMotion) {
        opacity.set(withTiming(1, { duration: REDUCED_FADE_MS }));
        return;
      }

      translateX.set(withSpring(0, SPRING_BACK));
    }, [opacity, reducedMotion, restoreFrom, translateX]);

    const pan = usePanGesture({
      // Do not steal vertical drags, and give a small buffer before activating
      // so a tap on the card is still a tap.
      activeOffsetX: [-10, 10],
      failOffsetY: [-32, 32],
      onUpdate: (event) => {
        if (locked.get()) return;

        translateX.set(event.translationX);
        translateY.set(event.translationY);
        progress.set(Math.min(Math.abs(event.translationX) / width, 1));
      },
      onDeactivate: (event) => {
        if (locked.get()) return;

        if (event.canceled) {
          translateX.set(withSpring(0, SPRING_BACK));
          translateY.set(withSpring(0, SPRING_BACK));
          progress.set(withSpring(0, SPRING_BACK));
          return;
        }

        const dx = event.translationX;
        const vx = event.velocityX;
        const committed =
          Math.abs(dx) > COMMIT_DISTANCE || Math.abs(vx) > COMMIT_VELOCITY;

        if (!committed) {
          translateX.set(withSpring(0, SPRING_BACK));
          translateY.set(withSpring(0, SPRING_BACK));
          progress.set(withSpring(0, SPRING_BACK));
          return;
        }

        flyOut(dx !== 0 ? dx > 0 : vx > 0);
      },
    });

    useImperativeHandle(
      ref,
      () => ({
        swipe: (liked: boolean) => {
          if (locked.get()) return;
          flyOut(liked);
        },
      }),
      [flyOut, locked],
    );

    const cardStyle = useAnimatedStyle(() => {
      const rotate = reducedMotion
        ? 0
        : interpolate(
            translateX.get(),
            [-width, 0, width],
            [-MAX_ROTATION, 0, MAX_ROTATION],
            Extrapolation.CLAMP,
          );

      return {
        opacity: opacity.get(),
        transform: [
          { translateX: translateX.get() },
          { translateY: translateY.get() },
          { rotate: `${rotate}deg` },
        ],
      };
    });

    const likeStyle = useAnimatedStyle(() => ({
      opacity: interpolate(
        translateX.get(),
        [0, COMMIT_DISTANCE],
        [0, 1],
        Extrapolation.CLAMP,
      ),
    }));

    const passStyle = useAnimatedStyle(() => ({
      opacity: interpolate(
        translateX.get(),
        [-COMMIT_DISTANCE, 0],
        [1, 0],
        Extrapolation.CLAMP,
      ),
    }));

    return (
      <GestureDetector gesture={pan}>
        <Animated.View style={[StyleSheet.absoluteFill, cardStyle]}>
          <SwipeCard place={place} currentVote={currentVote} />

          <Animated.View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[styles.stamp, styles.likeStamp, likeStyle]}
          >
            <Text style={[styles.stampText, { color: theme.accent, borderColor: theme.accent }]}>
              LIKE
            </Text>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[styles.stamp, styles.passStamp, passStyle]}
          >
            <Text style={[styles.stampText, { color: theme.danger, borderColor: theme.danger }]}>
              PASS
            </Text>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    );
  },
);

type BackdropProps = {
  place: PlaceWithVote;
  progress: SharedValue<number>;
};

/**
 * The next card, sitting behind the interactive one. It grows from slightly
 * shrunk to full size as the top card moves away, so the deck does not flash an
 * empty background while the top card flies out.
 */
export function SwipeBackdrop({ place, progress }: BackdropProps) {
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        scale: interpolate(progress.get(), [0, 1], [0.94, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, style]}
    >
      <SwipeCard place={place} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
});
