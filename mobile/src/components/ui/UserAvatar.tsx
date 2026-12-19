import {
  StyleSheet,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Image, type ImageProps } from 'expo-image';

import { useTheme } from '@/lib/theme';

export interface UserAvatarProps {
  source?: ImageProps['source'] | string | null;
  name?: string;
  /** Optional precomputed initials (falls back to `getInitials(name)`). */
  initials?: string;
  size?: number;
  /** Custom fallback fill color (defaults to `theme.accent`). */
  backgroundColor?: string;
  /** Custom fallback text color (defaults to `#FFFFFF`). */
  textColor?: string;
  style?: StyleProp<ViewStyle | ImageStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export function getInitials(fullName: string): string {
  if (!fullName) return 'R';
  return (
    fullName
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .filter(Boolean)
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'R'
  );
}

/**
 * Standardized user avatar component. Renders the user's avatar image if available,
 * or falls back to an initials badge with the theme's accent color.
 */
export function UserAvatar({
  source,
  name = '',
  initials,
  size = 64,
  backgroundColor,
  textColor = '#FFFFFF',
  style,
  textStyle,
}: UserAvatarProps) {
  const theme = useTheme();
  const borderRadius = Math.round(size / 2);
  const fontSize = Math.round(size * 0.35);

  const imageSource = typeof source === 'string' ? { uri: source } : source;

  if (imageSource) {
    return (
      <Image
        source={imageSource}
        style={[
          { width: size, height: size, borderRadius },
          style as StyleProp<ImageStyle>,
        ]}
        contentFit="cover"
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: backgroundColor ?? theme.accent,
        },
        style as StyleProp<ViewStyle>,
      ]}
    >
      <Text style={[styles.initials, { fontSize, color: textColor }, textStyle]}>
        {initials ?? getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  initials: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});