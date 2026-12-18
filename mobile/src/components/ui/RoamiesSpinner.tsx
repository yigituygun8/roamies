import { useEffect } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { onPhoto, useTheme } from '@/lib/theme';
import { useAnimatedValue } from '@/lib/useAnimatedValue';
import { useReducedMotion } from '@/lib/useReducedMotion';

type Props = {
  /** Outer diameter in px (default 44). */
  size?: number;
  /** Optional status copy shown below the spinner (centered). */
  label?: string;
  /** Use `'onPhoto'` when rendered over dark photo/scrim backgrounds. */
  tone?: 'default' | 'onPhoto';
  accessibilityLabel?: string;
};

/**
 * Branded Roamies loader: a pulsing compass rose surrounded by an orbiting
 * mint flight-path arc and paper plane.
 *
 * Skips the motion loops when the OS asks for reduced motion so the icon stays
 * crisp and readable.
 */
export function RoamiesSpinner({
  size = 44,
  label,
  tone = 'default',
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const rotation = useAnimatedValue(0);
  const pulse = useAnimatedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      rotation.setValue(0);
      pulse.setValue(1);
      return;
    }

    const orbitLoop = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.86,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    orbitLoop.start();
    pulseLoop.start();

    return () => {
      orbitLoop.stop();
      pulseLoop.stop();
    };
  }, [pulse, reducedMotion, rotation]);

  const strokeWidth = size <= 24 ? 3.2 : 2.6;
  const accentColor = tone === 'onPhoto' ? '#09E2A1' : theme.accent;
  const starColor = tone === 'onPhoto' ? onPhoto.text : theme.accentText;
  const trackColor =
    tone === 'onPhoto' ? 'rgba(255, 255, 255, 0.25)' : theme.borderSubtle;
  const centerDotColor = tone === 'onPhoto' ? onPhoto.ink : theme.surface;
  const labelColor = tone === 'onPhoto' ? onPhoto.text : theme.textMuted;

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? label ?? 'Loading'}
      style={styles.wrapper}
    >
      <View style={{ width: size, height: size }}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { transform: [{ scale: pulse }] }]}
        >
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Circle
              cx="24"
              cy="24"
              r="19"
              stroke={trackColor}
              strokeWidth={strokeWidth - 0.6}
              strokeDasharray="3 4"
              fill="none"
            />
            <Path
              d="M24 12 L27.2 20.8 L36 24 L27.2 27.2 L24 36 L20.8 27.2 L12 24 L20.8 20.8 Z"
              fill={starColor}
            />
            <Circle cx="24" cy="24" r="2.3" fill={centerDotColor} />
          </Svg>
        </Animated.View>

        <Animated.View
          style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}
        >
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Path
              d="M 24 5 A 19 19 0 0 1 43 24"
              stroke={accentColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d="M43 29.5 L39 21.5 L43 23.3 L47 21.5 Z"
              fill={accentColor}
            />
          </Svg>
        </Animated.View>
      </View>

      {label ? (
        <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
    textAlign: 'center',
  },
});
