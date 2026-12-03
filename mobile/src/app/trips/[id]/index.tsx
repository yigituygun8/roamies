import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { TripDetailsSkeleton } from '@/components/trips/details/TripDetailsSkeleton';
import { TripHero } from '@/components/trips/details/TripHero';
import { TripInfoCard } from '@/components/trips/details/TripInfoCard';
import { TripMembersCard } from '@/components/trips/details/TripMembersCard';
import { TripStatusCard } from '@/components/trips/details/TripStatusCard';
import { FadeIn } from '@/components/ui/FadeIn';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useTheme } from '@/lib/theme';
import { useTrip } from '@/lib/trips';

/**
 * Trip details hub for a single trip (`/trips/[id]`).
 *
 * Shows the trip cover hero, current group voting status and primary action,
 * structured trip facts, and the member roster with QR invite entry.
 */
export default function TripDetailsScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(id) ? id[0] : id;

  const { status, trip, retry } = useTrip(tripId);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  if (status === 'loading') {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <TripDetailsSkeleton />
      </View>
    );
  }

  if (status === 'error' || status === 'not-found' || !trip) {
    const isError = status === 'error';

    return (
      <View
        style={[
          styles.container,
          styles.fallbackWrap,
          { backgroundColor: theme.background, paddingTop: insets.top + 12 },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Pressable
          onPress={handleBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back to trips"
          style={[
            styles.fallbackBack,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </Pressable>

        {isError ? (
          <View style={styles.fallbackBody}>
            <InlineBanner
              tone="error"
              message="We could not load this trip. Check your connection and try again."
              actionLabel="Retry"
              onAction={retry}
            />
          </View>
        ) : (
          <View style={styles.notFound}>
            <View
              style={[
                styles.notFoundIcon,
                { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
              ]}
            >
              <Ionicons name="compass-outline" size={28} color={theme.textMuted} />
            </View>
            <Text style={[styles.notFoundTitle, { color: theme.text }]}>
              Trip not found
            </Text>
            <Text style={[styles.notFoundCopy, { color: theme.textMuted }]}>
              This trip may have been removed or the link is no longer valid.
            </Text>
            <PrimaryButton
              label="Back to trips"
              onPress={handleBack}
              marginBottom={0}
            />
          </View>
        )}
      </View>
    );
  }

  const handlePrimaryAction = () => {
    router.push({ pathname: '/trips/[id]/lobby', params: { id: trip.id } });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
      >
        <TripHero trip={trip} onBack={handleBack} />

        <View style={styles.content}>
          <FadeIn>
            <TripStatusCard trip={trip} onAction={handlePrimaryAction} />
          </FadeIn>

          <FadeIn delay={60}>
            <TripInfoCard trip={trip} />
          </FadeIn>

          <FadeIn delay={120}>
            <TripMembersCard
              members={trip.members}
              onScanInvite={() =>
                router.push({ pathname: '/trips/[id]/scan', params: { id: trip.id } })
              }
            />
          </FadeIn>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 14,
  },
  fallbackWrap: {
    paddingHorizontal: 20,
  },
  fallbackBack: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  fallbackBody: {
    marginTop: 24,
  },
  notFound: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingBottom: 64,
  },
  notFoundIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  notFoundTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  notFoundCopy: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
  },
});
