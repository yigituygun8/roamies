import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/lib/theme';
import { InviteCard } from './InviteCard';

interface InviteLinkSectionProps {
  onShare: () => void;
}

export function InviteLinkSection({ onShare }: InviteLinkSectionProps) {
  const theme = useTheme();

  return (
    <InviteCard title="INVITE LINK">
      <Pressable
        onPress={onShare}
        style={[
          styles.shareButton,
          {
            backgroundColor: theme.background,
            borderColor: theme.accent,
          },
        ]}
        accessibilityRole="button"
      >
        <Ionicons name="share-social-outline" size={18} color={theme.accent} />
        <Text style={[styles.shareButtonText, { color: theme.text }]}>
          Share trip link
        </Text>
      </Pressable>
    </InviteCard>
  );
}

const styles = StyleSheet.create({
  shareButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  shareButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});