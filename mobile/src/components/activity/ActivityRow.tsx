import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { UserAvatar } from '@/components/ui/UserAvatar';
import { formatRelativeTime, getActivityCopy } from '@/lib/activity';
import { useTheme } from '@/lib/theme';
import type { TripActivityItem } from '@/types/activity';

interface ActivityRowProps {
  item: TripActivityItem;
  onPress: (tripId: string) => void;
  onDelete: (activityId: string) => void | Promise<void>;
}

function renderRightActions() {
  return (
    <View style={styles.deleteAction}>
      <Ionicons name="trash-outline" size={20} color="#eb3434" />
      <Text style={styles.deleteText}>Delete</Text>
    </View>
  );
}

function ActivityRowComponent({ item, onPress, onDelete }: ActivityRowProps) {
  const theme = useTheme();
  const swipeableRef = useRef<SwipeableMethods>(null);
  const triggeredDeleteRef = useRef(false);

  useEffect(() => {
    triggeredDeleteRef.current = false;
  }, [item.id]);

  const actionCopy = getActivityCopy(item);
  const relativeTime = formatRelativeTime(item.createdAt);

  const containerStyle = useMemo(
    () => ({ backgroundColor: theme.background }),
    [theme.background],
  );

  const handleDeleteSwipe = useCallback(() => {
    if (triggeredDeleteRef.current) return;
    triggeredDeleteRef.current = true;
    swipeableRef.current?.close();
    Promise.resolve(onDelete(item.id)).catch(() => {
      triggeredDeleteRef.current = false;
    });
  }, [item.id, onDelete]);

  const handleSwipeOpen = useCallback(() => {
    if (!triggeredDeleteRef.current) {
      handleDeleteSwipe();
      return;
    }
    swipeableRef.current?.close();
  }, [handleDeleteSwipe]);

  const handleSwipeClose = useCallback(() => {
    if (!triggeredDeleteRef.current) {
      swipeableRef.current?.close();
    }
  }, []);

  const handlePress = useCallback(() => {
    if (triggeredDeleteRef.current) return;
    onPress(item.tripId);
  }, [item.tripId, onPress]);

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      friction={1.8}
      rightThreshold={88}
      overshootRight={false}
      containerStyle={containerStyle}
      renderRightActions={renderRightActions}
      onSwipeableWillOpen={handleDeleteSwipe}
      onSwipeableOpen={handleSwipeOpen}
      onSwipeableClose={handleSwipeClose}
    >
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${item.actorName} ${actionCopy}, ${relativeTime}`}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: theme.background,
            borderBottomColor: theme.borderSubtle,
            opacity: pressed ? 0.78 : 1,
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

        <View pointerEvents="none">
          {item.tripCoverUrl ? (
            <Image
              source={{ uri: item.tripCoverUrl }}
              recyclingKey={item.id}
              cachePolicy="memory-disk"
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
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}

export const ActivityRow = memo(ActivityRowComponent);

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
  deleteAction: {
    width: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  deleteText: {
    color: '#eb3434',
    fontSize: 12,
    fontWeight: '700',
  },
});
