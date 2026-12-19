import { StyleSheet, Text, View } from 'react-native';

import { VoteProgressBar } from '@/components/home/NextUpCard';

import { avatarColor } from '@/components/ui/AvatarStack';
import { UserAvatar } from '@/components/ui/UserAvatar';

import { useTheme } from '@/lib/theme';
import type { Trip } from '@/types/trip';


type Props = {
  trip: Trip;
  votedCount: number;
  totalCount: number;
  isBlind: boolean;
};

/**
 * Group completion and the current user's personal swipe progress.
 *
 * The member list stays explicit ("Voted" / "Pending") instead of colour-only,
 * and the hint tells the user why the group tallies are still hidden.
 */
export function LobbyProgressCard({ trip, votedCount, totalCount, isBlind }: Props) {
  const theme = useTheme();
  const finished = trip.members.filter((member) => member.finishedVoting).length;
  const total = trip.members.length;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <Text style={[styles.title, { color: theme.text }]}>
        {finished} / {total} members finished
      </Text>

      <View style={styles.progressWrap}>
        <VoteProgressBar done={finished} total={total} showLabel={false} />
      </View>

      <View style={styles.members}>
        {trip.members.map((member) => (
          <View
            key={member.id}
            style={[
              styles.memberPill,
              { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderSubtle },
            ]}
          >
            <UserAvatar
              source={member.avatarUrl}
              name={member.name}
              initials={member.initials}
              size={22}
              backgroundColor={avatarColor(member.id)}
              textColor="#0B1220"
              textStyle={styles.initials}
            />
            
            <Text
              numberOfLines={1}
              style={[styles.memberName, { color: theme.text }]}
            >
              {member.name}
            </Text>
            <Text
              style={[
                styles.memberStatus,
                { color: member.finishedVoting ? theme.accentText : theme.textMuted },
              ]}
            >
              {member.finishedVoting ? 'Voted' : 'Pending'}
            </Text>
          </View>
        ))}
      </View>

      <View style={[styles.divider, { backgroundColor: theme.borderSubtle }]} />

      <Text style={[styles.personal, { color: theme.text }]}>
        Your swipes: {votedCount} / {totalCount} places
      </Text>
      <Text style={[styles.hint, { color: theme.textMuted }]}>
        {isBlind
          ? 'Group votes stay hidden until this round closes'
          : 'Group votes are final — raw counts, not the itinerary'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  progressWrap: {
    marginTop: 12,
  },
  members: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  memberPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 10,
    maxWidth: '100%',
  },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#0B1220',
    fontSize: 9,
    fontWeight: '700',
  },
  memberName: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  memberStatus: {
    fontSize: 11,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: 16,
    marginBottom: 14,
  },
  personal: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
});
