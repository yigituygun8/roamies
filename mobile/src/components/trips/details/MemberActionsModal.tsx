import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { avatarColor } from '@/components/ui/AvatarStack';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useTheme } from '@/lib/theme';
import { removeTripMember, setTripMemberRole } from '@/lib/tripMembers';
import type { TripMember } from '@/types/trip';

type PendingAction = 'promote' | 'demote' | 'remove';

type ActionItem = {
  key: PendingAction;
  label: string;
  a11yLabel: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  color: string;
  iconBg: string;
  destructive: boolean;
};

const DESTRUCTIVE_FILL = '#E5484D';

type Props = {
  visible: boolean;
  tripId: string;
  member: TripMember | null;
  creatorId?: string | null;
  isCreator: boolean;
  onClose: () => void;
  onUpdated: () => void;
};

/**
 * Centered modal opened when an admin taps a member row on Trip Details.
 * Offers role management (Creator > Admin > Member) and member removal with an
 * explicit confirmation step.
 */
export function MemberActionsModal({
  visible,
  tripId,
  member,
  creatorId,
  isCreator,
  onClose,
  onUpdated,
}: Props) {
  return (
    <Modal
      visible={visible && Boolean(member)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {visible && member ? (
        <MemberActionsBody
          key={`${tripId}:${member.id}:${member.role ?? 'member'}`}
          tripId={tripId}
          member={member}
          creatorId={creatorId}
          isCreator={isCreator}
          onClose={onClose}
          onUpdated={onUpdated}
        />
      ) : null}
    </Modal>
  );
}

function MemberActionsBody({
  tripId,
  member,
  creatorId,
  isCreator,
  onClose,
  onUpdated,
}: Omit<Props, 'visible' | 'member'> & { member: TripMember }) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const [confirmAction, setConfirmAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isTargetCreator = Boolean(creatorId && member.id === creatorId);
  const isTargetAdmin = member.role === 'admin' || isTargetCreator;
  const canPromote = !isTargetAdmin;
  const canDemote = isTargetAdmin && !isTargetCreator && isCreator;
  const canRemove = !isTargetCreator && (isCreator || !isTargetAdmin);

  const neutralFill = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(22,27,41,0.06)';
  const neutralPressed = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(22,27,41,0.11)';

  const actions: ActionItem[] = [];
  if (canPromote) {
    actions.push({
      key: 'promote',
      label: 'Make admin',
      a11yLabel: `Make ${member.name} admin`,
      icon: 'shield-checkmark',
      color: theme.accentText,
      iconBg: isDark ? 'rgba(9,226,161,0.16)' : 'rgba(10,125,94,0.12)',
      destructive: false,
    });
  }
  if (canDemote) {
    actions.push({
      key: 'demote',
      label: 'Remove admin permissions',
      a11yLabel: `Remove admin permissions from ${member.name}`,
      icon: 'shield-outline',
      color: theme.text,
      iconBg: neutralPressed,
      destructive: false,
    });
  }
  if (canRemove) {
    actions.push({
      key: 'remove',
      label: 'Remove from trip',
      a11yLabel: `Remove ${member.name} from trip`,
      icon: 'person-remove',
      color: theme.danger,
      iconBg: isDark ? 'rgba(255,138,128,0.16)' : 'rgba(180,35,24,0.10)',
      destructive: true,
    });
  }

  const roleLabel = isTargetCreator
    ? 'Creator'
    : isTargetAdmin
      ? 'Admin'
      : 'Member';

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setError(null);
    setBusy(true);
    try {
      const res =
        confirmAction === 'remove'
          ? await removeTripMember(tripId, member.id)
          : await setTripMemberRole(
              tripId,
              member.id,
              confirmAction === 'promote' ? 'admin' : 'member',
            );

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onUpdated();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const confirmCopy =
    confirmAction === 'promote'
      ? {
          title: 'Give admin permissions?',
          message: `Make ${member.name} an admin? They will be able to edit trip details, manage places and members, and generate the itinerary.`,
          confirmLabel: 'Make admin',
          destructive: false,
        }
      : confirmAction === 'demote'
        ? {
            title: 'Remove admin permissions?',
            message: `${member.name} will become a regular member and will no longer be able to edit trip details or manage members.`,
            confirmLabel: 'Remove admin',
            destructive: false,
          }
        : {
            title: 'Remove from trip?',
            message: `Remove ${member.name} from this trip? They will lose access and their votes for this trip will be deleted.`,
            confirmLabel: 'Remove',
            destructive: true,
          };

  return (
    <View style={styles.overlay}>
      <Pressable
        style={[StyleSheet.absoluteFill, styles.backdrop]}
        onPress={onClose}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Close member actions"
        testID="member-actions-backdrop"
      />
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.surfaceLight,
            borderColor: theme.borderSubtle,
          },
        ]}
      >
        <UserAvatar
          source={member.avatarUrl}
          name={member.name}
          initials={member.initials}
          size={52}
          backgroundColor={avatarColor(member.id)}
          textColor="#0B1220"
          style={styles.avatar}
          textStyle={styles.initials}
        />

        <Text style={[styles.name, { color: theme.text }]}>{member.name}</Text>

        <View style={styles.metaRow}>
          {member.username ? (
            <Text style={[styles.username, { color: theme.textMuted }]}>
              @{member.username}
            </Text>
          ) : null}
          <View
            style={[
              styles.rolePill,
              {
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <Text
              style={[
                styles.roleText,
                { color: isTargetAdmin ? theme.accentText : theme.textMuted },
              ]}
            >
              {roleLabel}
            </Text>
          </View>
        </View>

        {error ? (
          <View style={styles.errorWrap}>
            <InlineBanner tone="error" message={error} />
          </View>
        ) : null}

        {confirmAction ? (
          <>
            <Text style={[styles.confirmTitle, { color: theme.text }]}>
              {confirmCopy.title}
            </Text>
            <Text style={[styles.confirmMessage, { color: theme.textMuted }]}>
              {confirmCopy.message}
            </Text>

            <View style={styles.buttonRow}>
              <Pressable
                onPress={() => {
                  setError(null);
                  setConfirmAction(null);
                }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={({ pressed }) => [
                  styles.halfButton,
                  {
                    backgroundColor: pressed ? neutralPressed : neutralFill,
                    opacity: busy ? 0.6 : 1,
                  },
                ]}
              >
                <Text style={[styles.cancelText, { color: theme.text }]}>Back</Text>
              </Pressable>

              <Pressable
                onPress={() => void handleConfirm()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={confirmCopy.confirmLabel}
                style={[
                  styles.halfButton,
                  {
                    backgroundColor: confirmCopy.destructive
                      ? DESTRUCTIVE_FILL
                      : theme.accent,
                    opacity: busy ? 0.75 : 1,
                  },
                ]}
              >
                {busy ? (
                  <RoamiesSpinner
                    size={18}
                    tone={confirmCopy.destructive ? 'onPhoto' : 'default'}
                    accessibilityLabel="Updating member"
                  />
                ) : (
                  <Text
                    style={[
                      styles.confirmText,
                      {
                        color: confirmCopy.destructive ? '#FFFFFF' : '#0B1220',
                      },
                    ]}
                  >
                    {confirmCopy.confirmLabel}
                  </Text>
                )}
              </Pressable>
            </View>
          </>
        ) : (
          <View style={styles.actionList}>
            <View style={[styles.actionGroup, { backgroundColor: neutralFill }]}>
              {actions.map((action, index) => (
                <Pressable
                  key={action.key}
                  onPress={() => {
                    setError(null);
                    setConfirmAction(action.key);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={action.a11yLabel}
                  style={({ pressed }) => [
                    styles.actionRow,
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: theme.borderSubtle,
                    },
                    pressed && { backgroundColor: neutralPressed },
                  ]}
                >
                  <View style={[styles.actionIcon, { backgroundColor: action.iconBg }]}>
                    <Ionicons name={action.icon} size={17} color={action.color} />
                  </View>
                  <Text
                    style={[
                      styles.actionLabel,
                      { color: action.destructive ? theme.danger : theme.text },
                    ]}
                  >
                    {action.label}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={action.destructive ? theme.danger : theme.textMuted}
                  />
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              style={({ pressed }) => [
                styles.cancelFullButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.cancelText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  avatar: {
    marginBottom: 10,
  },
  initials: {
    color: '#0B1220',
    fontSize: 18,
    fontWeight: '700',
  },
  name: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    marginBottom: 16,
  },
  username: {
    fontSize: 13,
    fontWeight: '500',
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  roleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  errorWrap: {
    width: '100%',
    marginBottom: 12,
  },
  actionList: {
    width: '100%',
    gap: 6,
  },
  actionGroup: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  cancelFullButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  confirmMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  halfButton: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '700',
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
