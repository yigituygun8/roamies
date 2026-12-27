import { useCallback, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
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

import { AddMemberModal } from '@/components/trips/details/AddMemberModal';
import { EditTripModal } from '@/components/trips/details/EditTripModal';
import { MemberActionsModal } from '@/components/trips/details/MemberActionsModal';
import { TripDetailsSkeleton } from '@/components/trips/details/TripDetailsSkeleton';
import { TripHero } from '@/components/trips/details/TripHero';
import { TripInfoCard } from '@/components/trips/details/TripInfoCard';
import { TripInviteCard } from '@/components/trips/details/TripInviteCard';
import { TripMembersCard } from '@/components/trips/details/TripMembersCard';
import { TripStatusCard } from '@/components/trips/details/TripStatusCard';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { FadeIn } from '@/components/ui/FadeIn';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { invalidateTripPlaces } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import { leaveTrip } from '@/lib/tripMembers';
import { deleteTrip, useTrip } from '@/lib/trips';
import type { TripMember } from '@/types/trip';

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

  const { status, trip, isAdmin, isCreator, currentUserId, refreshing, refresh, retry } =
    useTrip(tripId);
  const [editVisible, setEditVisible] = useState(false);
  const [addMemberVisible, setAddMemberVisible] = useState(false);
  const [selectedMember, setSelectedMember] = useState<TripMember | null>(null);
  const [leaveVisible, setLeaveVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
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
    if (trip.status === 'no-dates' || trip.status === 'no-places') {
      if (isAdmin) setEditVisible(true);
      return;
    }
    if (
      trip.status === 'ready' ||
      trip.status === 'past' ||
      trip.status === 'building'
    ) {
      router.push(`/trips/${trip.id}/itinerary` as Href);
      return;
    }
    router.push({ pathname: '/trips/[id]/lobby', params: { id: trip.id } });
  };

  const canLeaveTrip = !isCreator && Boolean(currentUserId);
  // Past trips are read-only: only deleting (creator) or leaving (member) remain.
  const isPast = trip.status === 'past';
  const canEditTrip = isAdmin && !isPast;
  const canDeleteTrip = isCreator && isPast;

  const handleDeleteTrip = async () => {
    if (deleting) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await deleteTrip(trip.id);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeleteVisible(false);
      router.replace('/home');
    } finally {
      setDeleting(false);
    }
  };

  const handleLeaveTrip = async () => {
    if (!trip || leaving) return;
    setLeaveError(null);
    setLeaving(true);
    try {
      const res = await leaveTrip(trip.id);
      if (!res.ok) {
        setLeaveError(res.error);
        return;
      }
      setLeaveVisible(false);
      invalidateTripPlaces(trip.id);
      router.replace('/home');
    } finally {
      setLeaving(false);
    }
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
              {canEditTrip ? (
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
              isAdmin={canEditTrip}
              isCreator={isCreator}
              currentUserId={currentUserId}
              onScanInvite={() =>
                router.push({ pathname: '/trips/[id]/scan', params: { id: trip.id } })
              }
              onAddByUsername={() => setAddMemberVisible(true)}
              onSelectMember={(member) => setSelectedMember(member)}
            />
          </FadeIn>

          {trip.inviteCode && !isPast ? (
            <FadeIn delay={180}>
              <TripInviteCard
                tripCity={trip.city}
                inviteCode={trip.inviteCode}
              />
            </FadeIn>
          ) : null}

          {canDeleteTrip ? (
            <FadeIn delay={240}>
              <Pressable
                onPress={() => {
                  setDeleteError(null);
                  setDeleteVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Delete trip"
                style={({ pressed }) => [
                  styles.leaveButton,
                  {
                    backgroundColor: 'rgba(220, 38, 38, 0.10)',
                    borderColor: 'rgba(220, 38, 38, 0.28)',
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons name="trash-outline" size={17} color={theme.danger} />
                <Text style={[styles.leaveText, { color: theme.danger }]}>
                  Delete trip
                </Text>
              </Pressable>
            </FadeIn>
          ) : null}

          {canLeaveTrip ? (
            <FadeIn delay={240}>
              <Pressable
                onPress={() => {
                  setLeaveError(null);
                  setLeaveVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Leave trip"
                style={({ pressed }) => [
                  styles.leaveButton,
                  {
                    backgroundColor: 'rgba(220, 38, 38, 0.10)',
                    borderColor: 'rgba(220, 38, 38, 0.28)',
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons name="exit-outline" size={17} color={theme.danger} />
                <Text style={[styles.leaveText, { color: theme.danger }]}>
                  Leave trip
                </Text>
              </Pressable>
            </FadeIn>
          ) : null}
        </View>
      </ScrollView>

      {canDeleteTrip ? (
        <ConfirmModal
          visible={deleteVisible}
          title="Delete trip?"
          message={`This will permanently delete "${trip.name ?? trip.city}" and remove all members, places, and votes.`}
          confirmLabel="Delete trip"
          cancelLabel="Cancel"
          isDestructive
          loading={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) {
              setDeleteError(null);
              setDeleteVisible(false);
            }
          }}
          onConfirm={() => void handleDeleteTrip()}
        />
      ) : null}

      {canEditTrip ? (
        <>
          <EditTripModal
            visible={editVisible}
            trip={trip}
            canDelete={isCreator}
            onClose={() => setEditVisible(false)}
            onSaved={() => {
              void refresh({ silent: true });
              if (tripId) invalidateTripPlaces(tripId);
            }}
            onDeleted={() => router.replace('/home')}
          />

          <AddMemberModal
            visible={addMemberVisible}
            tripId={trip.id}
            existingMemberIds={trip.members.map((member) => member.id)}
            onClose={() => setAddMemberVisible(false)}
            onMemberAdded={() => {
              void refresh({ silent: true });
            }}
          />

          <MemberActionsModal
            visible={Boolean(selectedMember)}
            tripId={trip.id}
            member={selectedMember}
            creatorId={trip.createdBy}
            isCreator={isCreator}
            onClose={() => setSelectedMember(null)}
            onUpdated={() => {
              void refresh({ silent: true });
            }}
          />
        </>
      ) : null}

      {canLeaveTrip ? (
        <ConfirmModal
          visible={leaveVisible}
          title="Leave trip?"
          message={`You will leave "${trip.name ?? trip.city}" and your votes for this trip will be removed. You will need a new invite to rejoin.`}
          confirmLabel="Leave trip"
          cancelLabel="Cancel"
          isDestructive
          loading={leaving}
          error={leaveError}
          onCancel={() => {
            if (!leaving) {
              setLeaveError(null);
              setLeaveVisible(false);
            }
          }}
          onConfirm={() => void handleLeaveTrip()}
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
  leaveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 4,
  },
  leaveText: {
    fontSize: 15,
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
