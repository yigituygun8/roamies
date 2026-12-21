import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { UserAvatar } from '@/components/ui/UserAvatar';
import { formatRelativeTime, getActivityCopy } from '@/lib/activity';
import { useTheme } from '@/lib/theme';
import type { TripActivityItem } from '@/types/activity';

interface ActivityRowProps {
  item: TripActivityItem;
  onPress: (tripId: string) => void;
}

export function ActivityRow({ item, onPress }: ActivityRowProps) {
  const theme = useTheme();
  const actionCopy = getActivityCopy(item);
  const relativeTime = formatRelativeTime(item.createdAt);

  return (
    <Pressable
      onPress={() => onPress(item.tripId)}
      accessibilityRole="button"
      accessibilityLabel={`${item.actorName} ${actionCopy}, ${relativeTime}`}
      style={({ pressed }) => [
        styles.row,
        {
          borderBottomColor: theme.borderSubtle,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <UserAvatar
        source={item.actorAvatarUrl}
        name={item.actorName}
        size={44}
      />

      <View style={styles.body}>
        <Text style={[styles.copy, { color: theme.text }]} numberOfLines={3}>
          <Text style={styles.actor}>{item.actorName} </Text>
          {actionCopy}
          {relativeTime ? (
            <Text style={[styles.time, { color: theme.textMuted }]}>
              {' '}· {relativeTime}
            </Text>
          ) : null}
        </Text>
      </View>

      {item.tripCoverUrl ? (
        <Image
          source={{ uri: item.tripCoverUrl }}
          style={styles.thumbnail}
          contentFit="cover"
        />
      ) : (
        <View
          style={[
            styles.thumbnail,
            styles.thumbnailFallback,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="compass-outline" size={18} color={theme.textMuted} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  copy: {
    fontSize: 14,
    lineHeight: 20,
  },
  actor: {
    fontWeight: '700',
  },
  time: {
    fontSize: 13,
    fontWeight: '400',
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: 10,
  },
  thumbnailFallback: {
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});