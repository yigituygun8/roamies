import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';

import { PLACE_CATEGORY_LABELS } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import type { PlaceCategory, PlaceWithVote } from '@/types/place';

const CATEGORY_ICONS: Record<PlaceCategory, keyof typeof Ionicons.glyphMap> = {
  landmark: 'location-outline',
  museum: 'business-outline',
  food: 'restaurant-outline',
  park: 'leaf-outline',
  viewpoint: 'eye-outline',
  activity: 'walk-outline',
};

type Props = {
  place: PlaceWithVote;
  isBlind: boolean;
  onToggleVote?: (placeId: string, nextLiked: boolean) => void;
};

function categoryLabel(category: PlaceCategory | null): string {
  return category ? PLACE_CATEGORY_LABELS[category] : 'Place';
}

/** `null → true → false → true`, so a place already voted can be flipped. */
function nextVote(userVote: boolean | null): boolean {
  return userVote !== true;
}

/**
 * One place in the lobby.
 *
 * While voting is blind the row exposes only the current user's own vote as a
 * tappable pill. Once the round is revealed it shows a read-only raw group
 * count, never an itinerary claim.
 */
export function PlaceVoteRow({ place, isBlind, onToggleVote }: Props) {
  const theme = useTheme();
  const [imageFailed, setImageFailed] = useState(false);

  const showImage = place.imageUrl !== null && !imageFailed;
  const icon = place.category ? CATEGORY_ICONS[place.category] : 'location-outline';
  const meta = `${categoryLabel(place.category)}${place.openingHours ? ` · ${place.openingHours}` : ''}`;

  const voteLabel =
    place.userVote === true ? 'Liked' : place.userVote === false ? 'Passed' : 'Not voted';
  const voteFill = place.userVote === true;
  const groupLikes = place.groupLikes ?? 0;
  const groupTotal = Math.max(1, place.groupTotal);
  const groupPercent = Math.round((groupLikes / groupTotal) * 100);

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={[styles.thumb, { backgroundColor: theme.surfaceSubtle }]}>
        {showImage ? (
          <Image
            source={{ uri: place.imageUrl ?? undefined }}
            style={styles.thumbImage}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Ionicons name={icon} size={24} color={theme.textMuted} />
        )}
      </View>

      <View style={styles.info}>
        <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
          {place.name}
        </Text>
        <Text numberOfLines={1} style={[styles.meta, { color: theme.textMuted }]}>
          {meta}
        </Text>
      </View>

      {isBlind ? (
        <Pressable
          onPress={() => onToggleVote?.(place.id, nextVote(place.userVote))}
          disabled={!onToggleVote}
          accessibilityRole="button"
          accessibilityLabel={`${place.name}: ${voteLabel}. Tap to change your vote.`}
          accessibilityState={{ disabled: !onToggleVote }}
          hitSlop={6}
          style={({ pressed }) => [
            styles.votePill,
            {
              backgroundColor: voteFill ? theme.accent : theme.surfaceSubtle,
              borderColor: place.userVote === null ? theme.borderSubtle : 'transparent',
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons
            name={
              place.userVote === true
                ? 'heart'
                : place.userVote === false
                  ? 'close-circle-outline'
                  : 'ellipse-outline'
            }
            size={14}
            color={voteFill ? '#0B1220' : theme.textMuted}
          />
          <Text
            numberOfLines={1}
            style={[styles.voteText, { color: voteFill ? '#0B1220' : theme.textMuted }]}
          >
            {voteLabel}
          </Text>
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={`Group votes: ${groupLikes} of ${groupTotal} members liked ${place.name}. ${
            place.userVote === true
              ? 'You liked it.'
              : place.userVote === false
                ? 'You passed.'
                : 'You did not vote.'
          }`}
          style={styles.groupVotes}
        >
          <Text style={[styles.groupLabel, { color: theme.textMuted }]}>Group Votes</Text>
          <View style={[styles.groupTrack, { backgroundColor: theme.surfaceSubtle }]}>
            <View
              style={[
                styles.groupFill,
                {
                  backgroundColor: theme.accent,
                  width: `${groupPercent}%` as DimensionValue,
                },
              ]}
            />
          </View>
          <Text style={[styles.groupCount, { color: theme.text }]}>
            {groupLikes}/{groupTotal} liked
          </Text>
          <Text style={[styles.ownBadge, { color: theme.textMuted }]}>
            {place.userVote === true
              ? 'You liked'
              : place.userVote === false
                ? 'You passed'
                : 'Not voted'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  meta: {
    fontSize: 12,
  },
  votePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 11,
    paddingVertical: 7,
    maxWidth: 118,
  },
  voteText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  groupVotes: {
    alignItems: 'flex-end',
    gap: 3,
    width: 96,
  },
  groupLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  groupTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginVertical: 2,
  },
  groupFill: {
    height: '100%',
    borderRadius: 3,
  },
  groupCount: {
    fontSize: 12,
    fontWeight: '700',
  },
  ownBadge: {
    fontSize: 11,
    fontWeight: '500',
  },
});
