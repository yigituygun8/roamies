import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { avatarColor } from '@/components/ui/AvatarStack';
import { UserAvatar } from '@/components/ui/UserAvatar';

import { useTheme } from '@/lib/theme';
import type { TripMember } from '@/types/trip';


type Props = {
  members: TripMember[];
  adminId?: string | null;
  isAdmin?: boolean;
  isCreator?: boolean;
  currentUserId?: string | null;
  onScanInvite: () => void;
  onAddByUsername?: () => void;
  onSelectMember?: (member: TripMember) => void;
};

/**
 * Group roster with per-member voting status, role badges, and admin-only
 * member management actions (add via username or QR, tap member to manage).
 */
export function TripMembersCard({
  members,
  adminId,
  isAdmin = false,
  isCreator = false,
  currentUserId = null,
  onScanInvite,
  onAddByUsername,
  onSelectMember,
}: Props) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>
          Group ({members.length})
        </Text>

        {isAdmin ? (
          <View style={styles.headerActions}>
            {onAddByUsername ? (
              <Pressable
                onPress={onAddByUsername}
                accessibilityRole="button"
                accessibilityLabel="Add member by username"
                hitSlop={8}
                style={({ pressed }) => [
                  styles.scanButton,
                  {
                    backgroundColor: theme.surfaceSubtle,
                    borderColor: theme.borderSubtle,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="person-add-outline"
                  size={15}
                  color={theme.accentText}
                />
                <Text style={[styles.scanLabel, { color: theme.accentText }]}>
                  Add
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={onScanInvite}
              accessibilityRole="button"
              accessibilityLabel="Scan Roamie QR code to add a member"
              hitSlop={8}
              style={({ pressed }) => [
                styles.scanButton,
                {
                  backgroundColor: theme.surfaceSubtle,
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="qr-code-outline" size={15} color={theme.accentText} />
              <Text style={[styles.scanLabel, { color: theme.accentText }]}>QR</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {members.map((member, index) => {
        const isMemberCreator = Boolean(adminId && member.id === adminId);
        const isMemberAdmin = member.role === 'admin' || isMemberCreator;
        const canManageRow = Boolean(
          isAdmin &&
            onSelectMember &&
            member.id !== currentUserId &&
            !isMemberCreator &&
            (isCreator || !isMemberAdmin),
        );

        const rowContent = (
          <>
            <View style={styles.memberLeft}>
              <UserAvatar
                source={member.avatarUrl}
                name={member.name}
                initials={member.initials}
                size={34}
                backgroundColor={avatarColor(member.id)}
                textColor="#0B1220"
                textStyle={styles.initials}
              />
              
              <View style={styles.memberCopy}>
                <View style={styles.nameLine}>
                  <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
                    {member.name}
                  </Text>
                  {isMemberCreator ? (
                    <View
                      style={[
                        styles.adminBadge,
                        {
                          backgroundColor: theme.surfaceSubtle,
                          borderColor: theme.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={[styles.adminBadgeText, { color: theme.accentText }]}>
                        Creator
                      </Text>
                    </View>
                  ) : isMemberAdmin ? (
                    <View
                      style={[
                        styles.adminBadge,
                        {
                          backgroundColor: theme.surfaceSubtle,
                          borderColor: theme.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={[styles.adminBadgeText, { color: theme.accentText }]}>
                        Admin
                      </Text>
                    </View>
                  ) : null}
                </View>
                {member.username ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.username, { color: theme.textMuted }]}
                  >
                    @{member.username}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.rightWrap}>
              <View style={styles.status}>
                <Ionicons
                  name={member.finishedVoting ? 'checkmark-circle' : 'time-outline'}
                  size={15}
                  color={member.finishedVoting ? theme.accentText : theme.textMuted}
                />
                <Text
                  style={[
                    styles.statusText,
                    { color: member.finishedVoting ? theme.accentText : theme.textMuted },
                  ]}
                >
                  {member.finishedVoting ? 'Voted' : 'Pending'}
                </Text>
              </View>
              {canManageRow ? (
                <Ionicons
                  name="ellipsis-horizontal"
                  size={16}
                  color={theme.textMuted}
                />
              ) : null}
            </View>
          </>
        );

        const rowStyle = [
          styles.memberRow,
          index > 0 && {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.borderSubtle,
          },
        ];

        if (canManageRow && onSelectMember) {
          return (
            <Pressable
              key={member.id}
              onPress={() => onSelectMember(member)}
              accessibilityRole="button"
              accessibilityLabel={`Manage ${member.name}`}
              style={({ pressed }) => [...rowStyle, { opacity: pressed ? 0.7 : 1 }]}
            >
              {rowContent}
            </Pressable>
          );
        }

        return (
          <View key={member.id} style={rowStyle}>
            {rowContent}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  scanLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  memberLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  memberCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  username: {
    fontSize: 12,
    fontWeight: '500',
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#0B1220',
    fontSize: 12,
    fontWeight: '700',
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  adminBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  adminBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
