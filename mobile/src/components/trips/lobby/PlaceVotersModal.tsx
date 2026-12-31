import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { avatarColor } from '@/components/ui/AvatarStack';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { PLACE_CATEGORY_LABELS, formatVoterLabel } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import type { PlaceVoter, PlaceWithVote } from '@/types/place';
import type { TripMember } from '@/types/trip';

type Props = {
  visible: boolean;
  place: PlaceWithVote | null;
  members: TripMember[];
  currentUserId?: string | null;
  onClose: () => void;
};

/**
 * Centered modal opened when a member taps a place row on the revealed Votes
 * page. Shows who liked, passed, or did not vote using `@username` (falling
 * back to first name).
 */
export function PlaceVotersModal({
  visible,
  place,
  members,
  currentUserId,
  onClose,
}: Props) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const neutralFill = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(22,27,41,0.06)';

  const voters = place?.voters ?? [];
  const liked = voters.filter((voter) => voter.liked);
  const passed = voters.filter((voter) => !voter.liked);
  const votedIds = new Set(voters.map((voter) => voter.userId));
  const missing: PlaceVoter[] = members
    .filter((member) => !votedIds.has(member.id))
    .map((member) => ({
      userId: member.id,
      username: member.username ?? null,
      fullName: member.name,
      avatarUrl: member.avatarUrl ?? null,
      liked: false,
    }));

  const categoryLabel = place?.category ? PLACE_CATEGORY_LABELS[place.category] : 'Place';
  const metaParts = [categoryLabel, place?.openingHours].filter(Boolean);

  return (
    <Modal
      visible={visible && Boolean(place)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {visible && place ? (
        <View style={styles.overlay}>
          <Pressable
            style={[StyleSheet.absoluteFill, styles.backdrop]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close voters dialog"
            testID="place-voters-backdrop"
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
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text numberOfLines={2} style={[styles.title, { color: theme.text }]}>
                  {place.name}
                </Text>
                <Text numberOfLines={1} style={[styles.meta, { color: theme.textMuted }]}>
                  {metaParts.join(' · ')}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [
                  styles.closeBtn,
                  { backgroundColor: neutralFill, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="close" size={17} color={theme.text} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sections}
            >
              <VoterSection
                icon="heart"
                iconColor={theme.accentText}
                title={`Liked (${liked.length})`}
                voters={liked}
                emptyText="No one liked this place."
                currentUserId={currentUserId}
              />

              <VoterSection
                icon="close-circle-outline"
                iconColor={theme.textMuted}
                title={`Passed (${passed.length})`}
                voters={passed}
                emptyText="No one passed."
                currentUserId={currentUserId}
              />

              {missing.length > 0 ? (
                <VoterSection
                  icon="ellipse-outline"
                  iconColor={theme.textMuted}
                  title={`Didn't vote (${missing.length})`}
                  voters={missing}
                  emptyText=""
                  currentUserId={currentUserId}
                />
              ) : null}
            </ScrollView>

            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={({ pressed }) => [
                styles.doneButton,
                { backgroundColor: neutralFill, opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text style={[styles.doneText, { color: theme.text }]}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

type VoterSectionProps = {
  icon: 'heart' | 'close-circle-outline' | 'ellipse-outline';
  iconColor: string;
  title: string;
  voters: PlaceVoter[];
  emptyText: string;
  currentUserId?: string | null;
};

function VoterSection({
  icon,
  iconColor,
  title,
  voters,
  emptyText,
  currentUserId,
}: VoterSectionProps) {
  const theme = useTheme();

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={15} color={iconColor} />
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
      </View>

      {voters.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.textMuted }]}>{emptyText}</Text>
      ) : (
        <View style={[styles.list, { borderColor: theme.borderSubtle }]}>
          {voters.map((voter, idx) => {
            const isSelf = Boolean(currentUserId && voter.userId === currentUserId);
            return (
              <View
                key={voter.userId}
                style={[
                  styles.voterRow,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: theme.borderSubtle,
                  },
                ]}
              >
                <UserAvatar
                  source={voter.avatarUrl}
                  name={voter.fullName}
                  size={30}
                  backgroundColor={avatarColor(voter.userId)}
                  textColor="#0B1220"
                />
                <Text numberOfLines={1} style={[styles.voterName, { color: theme.text }]}>
                  {formatVoterLabel(voter)}
                </Text>
                {isSelf ? (
                  <View
                    style={[
                      styles.youBadge,
                      {
                        backgroundColor: theme.surfaceSubtle,
                        borderColor: theme.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={[styles.youText, { color: theme.textMuted }]}>You</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '78%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  meta: {
    fontSize: 12,
    fontWeight: '500',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sections: {
    gap: 16,
  },
  section: {
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingLeft: 2,
  },
  list: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  voterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  voterName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  youBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  youText: {
    fontSize: 11,
    fontWeight: '700',
  },
  doneButton: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
