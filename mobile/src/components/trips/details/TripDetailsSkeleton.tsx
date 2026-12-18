import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HERO_BASE_HEIGHT } from '@/components/trips/details/TripHero';
import { Skeleton } from '@/components/ui/Skeleton';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { useTheme } from '@/lib/theme';

/**
 * Loading placeholder matching the exact proportions of `TripDetailsScreen`.
 */
export function TripDetailsSkeleton() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.hero}>
        <Skeleton width="100%" height={HERO_BASE_HEIGHT + insets.top} radius={0} />
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.heroOverlay,
            { paddingTop: insets.top },
          ]}
        >
          <SyncStatusPill visible label="Loading trip…" />
        </View>
      </View>

      <View style={styles.body}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Skeleton width="85%" height={16} />
          <Skeleton width="60%" height={16} style={styles.line} />
          <Skeleton width="100%" height={48} radius={24} style={styles.button} />
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Skeleton width="45%" height={16} />
          <Skeleton width="70%" height={16} style={styles.line} />
          <Skeleton width="55%" height={16} style={styles.line} />
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Skeleton width="35%" height={18} />
          <Skeleton width="100%" height={36} style={styles.line} />
          <Skeleton width="100%" height={36} style={styles.line} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  hero: {
    position: 'relative',
  },
  heroOverlay: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 14,
  },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
  },
  line: {
    marginTop: 12,
  },
  button: {
    marginTop: 18,
  },
});
