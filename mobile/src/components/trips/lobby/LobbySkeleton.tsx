import { StyleSheet, View } from 'react-native';

import { Skeleton } from '@/components/ui/Skeleton';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { useTheme } from '@/lib/theme';

const PLACE_ROW_COUNT = 5;

/**
 * Loading placeholder matching the lobby header, progress card and place rows.
 */
export function LobbySkeleton() {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Skeleton width={40} height={40} radius={20} />
        <View style={styles.headerText}>
          <Skeleton width={150} height={20} />
          <Skeleton width={96} height={12} style={styles.headerLine} />
        </View>
      </View>

      <View style={styles.body}>
        <SyncStatusPill visible label="Loading voting lobby…" style={styles.loaderPill} />
        <Skeleton width="100%" height={190} radius={24} />

        <View style={styles.rows}>
          {Array.from({ length: PLACE_ROW_COUNT }, (_, index) => (
            <View
              key={index}
              style={[
                styles.row,
                { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
              ]}
            >
              <Skeleton width={56} height={56} radius={14} />
              <View style={styles.rowText}>
                <Skeleton width="75%" height={15} />
                <Skeleton width="50%" height={12} style={styles.rowLine} />
              </View>
              <Skeleton width={72} height={30} radius={15} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 18,
  },
  headerText: {
    gap: 8,
  },
  headerLine: {
    marginTop: 0,
  },
  body: {
    paddingHorizontal: 20,
    gap: 14,
  },
  loaderPill: {
    marginBottom: 2,
  },
  rows: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  rowText: {
    flex: 1,
    gap: 7,
  },
  rowLine: {
    marginTop: 0,
  },
});
