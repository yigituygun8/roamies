import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityRow } from '@/components/activity/ActivityRow';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { useTripActivities } from '@/lib/activity';
import { useTheme } from '@/lib/theme';
import type { TripActivityItem } from '@/types/activity';

export default function ActivityScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const hasFocusedOnceRef = useRef(false);

  const {
    items,
    status,
    refreshing,
    loadingMore,
    refresh,
    retry,
    loadMore,
    deleteActivity,
  } = useTripActivities();

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refresh();
    }, [refresh]),
  );

  const handlePressRow = useCallback(
    (tripId: string) => {
      router.push({ pathname: '/trips/[id]', params: { id: tripId } });
    },
    [router],
  );

  const handleDeleteRow = useCallback(
    async (activityId: string) => {
      try {
        await deleteActivity(activityId);
      } catch {
        Alert.alert('Could not delete', 'Please try again.');
      }
    },
    [deleteActivity],
  );

  const renderItem = useCallback(
    ({ item }: { item: TripActivityItem }) => (
      <ActivityRow
        item={item}
        onPress={handlePressRow}
        onDelete={handleDeleteRow}
      />
    ),
    [handleDeleteRow, handlePressRow],
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      <View
        style={[
          styles.header,
          { paddingTop: insets.top + 12, borderBottomColor: theme.borderSubtle },
        ]}
      >
        <Text style={[styles.title, { color: theme.text }]}>Activity</Text>
      </View>

      {status === 'loading' ? (
        <View style={styles.centered}>
          <RoamiesSpinner size={48} label="Loading activity…" />
        </View>
      ) : status === 'error' ? (
        <View style={styles.centered}>
          <InlineBanner
            tone="error"
            message="We could not load your activity feed. Check your connection and try again."
            actionLabel="Retry"
            onAction={retry}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            items.length === 0 ? styles.emptyContainer : undefined,
            { paddingBottom: insets.bottom + 96 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={theme.accent}
            />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={theme.accent} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
                ]}
              >
                <Ionicons name="notifications-outline" size={28} color={theme.textMuted} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No activity yet
              </Text>
              <Text style={[styles.emptyCopy, { color: theme.textMuted }]}>
                Updates when friends join a trip, change dates, add places, or finish voting
                will show up here.
              </Text>
              <PrimaryButton
                label="Go to your trips"
                onPress={() => router.replace('/home')}
                marginBottom={0}
              />
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyState: {
    alignItems: 'center',
    gap: 12,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  emptyCopy: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: 8,
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: 'center',
  },
});