import { Ionicons } from '@expo/vector-icons';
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
        {finished} / {total} {total === 1 ? 'Roamie' : 'Roamies'} finished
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
      {isBlind ? (
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          {trip.status === 'ready'
            ? "Other Roamies' votes stay hidden until the itinerary is generated, but you can still update yours."
            : "Other Roamies' votes stay hidden until the itinerary is generated."}
        </Text>
      ) : (
        <View
          style={[
            styles.closedNote,
            { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="lock-closed-outline" size={14} color={theme.textMuted} />
          <Text style={[styles.closedText, { color: theme.textMuted }]}>
            {trip.status === 'past'
              ? "This trip has ended, voting is closed and Roamies' votes are revealed."
              : 'Voting is closed, the itinerary is built and Roamies\u2019 votes are revealed to keep the plan fair.'}
          </Text>
        </View>
      )}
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
  closedNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  closedText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
});
