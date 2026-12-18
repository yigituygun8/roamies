import { useCallback, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { EditTripModal } from '@/components/trips/details/EditTripModal';
import { TripDetailsSkeleton } from '@/components/trips/details/TripDetailsSkeleton';
import { TripHero } from '@/components/trips/details/TripHero';
import { TripInfoCard } from '@/components/trips/details/TripInfoCard';
import { TripInviteCard } from '@/components/trips/details/TripInviteCard';
import { TripMembersCard } from '@/components/trips/details/TripMembersCard';
import { TripStatusCard } from '@/components/trips/details/TripStatusCard';
import { FadeIn } from '@/components/ui/FadeIn';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { invalidateTripPlaces } from '@/lib/places';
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

  const { status, trip, isAdmin, refreshing, refresh, retry } = useTrip(tripId);
  const [editVisible, setEditVisible] = useState(false);
  const hasFocusedOnceRef = useRef(false);

  const handleRefresh = useCallback(async () => {
    await refresh();
    if (tripId) invalidateTripPlaces(tripId);
  }, [refresh, tripId]);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refresh({ silent: true });
      if (tripId) invalidateTripPlaces(tripId);
    }, [refresh, tripId]),
  );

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
    if (trip.status === 'no-dates') {
      if (isAdmin) setEditVisible(true);
      return;
    }
    router.push({ pathname: '/trips/[id]/lobby', params: { id: trip.id } });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.accentText}
            colors={[theme.accent]}
          />
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 28 }}
      >
        <TripHero trip={trip} onBack={handleBack} />

        <View style={styles.content}>
          <SyncStatusPill visible={refreshing} label="Updating trip…" />

          <FadeIn>
            <TripStatusCard
              trip={trip}
              isAdmin={isAdmin}
              onAction={handlePrimaryAction}
            />
          </FadeIn>

          <FadeIn delay={60}>
            <View style={styles.infoWrap}>
              {isAdmin ? (
                <View style={styles.adminBar}>
                  <Text style={[styles.adminTitle, { color: theme.textMuted }]}>
                    TRIP DETAILS
                  </Text>
                  <Pressable
                    onPress={() => setEditVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Edit trip details"
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.editButton,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.borderSubtle,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="create-outline" size={14} color={theme.accentText} />
                    <Text style={[styles.editLabel, { color: theme.accentText }]}>
                      Edit trip
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              <TripInfoCard trip={trip} />
            </View>
          </FadeIn>

          <FadeIn delay={120}>
            <TripMembersCard
              members={trip.members}
              adminId={trip.createdBy}
              onScanInvite={() =>
                router.push({ pathname: '/trips/[id]/scan', params: { id: trip.id } })
              }
            />
          </FadeIn>

          {trip.inviteCode ? (
            <FadeIn delay={180}>
              <TripInviteCard
                tripCity={trip.city}
                inviteCode={trip.inviteCode}
              />
            </FadeIn>
          ) : null}
        </View>
      </ScrollView>

      {isAdmin ? (
        <EditTripModal
          visible={editVisible}
          trip={trip}
          onClose={() => setEditVisible(false)}
          onSaved={() => {
            void refresh({ silent: true });
            if (tripId) invalidateTripPlaces(tripId);
          }}
          onDeleted={() => router.replace('/home')}
        />
      ) : null}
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
  infoWrap: {
    gap: 8,
  },
  adminBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  adminTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  editLabel: {
    fontSize: 12,
    fontWeight: '700',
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
