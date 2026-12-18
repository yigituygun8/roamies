import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { onPhoto, useTheme } from '@/lib/theme';

type Props = {
  visible: boolean;
  label: string;
  tone?: 'default' | 'onPhoto';
  style?: StyleProp<ViewStyle>;
};

/**
 * Compact pill displaying the branded `RoamiesSpinner` alongside short status
 * copy during initial loads and pull-to-refresh syncs.
 */
export function SyncStatusPill({
  visible,
  label,
  tone = 'default',
  style,
}: Props) {
  const theme = useTheme();

  if (!visible) return null;

  const isOnPhoto = tone === 'onPhoto';

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: isOnPhoto ? onPhoto.glassFill : theme.surface,
          borderColor: isOnPhoto ? onPhoto.glassBorder : theme.borderSubtle,
        },
        style,
      ]}
    >
      <RoamiesSpinner size={18} tone={tone} accessibilityLabel={label} />
      <Text
        style={[
          styles.label,
          { color: isOnPhoto ? onPhoto.text : theme.text },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});
