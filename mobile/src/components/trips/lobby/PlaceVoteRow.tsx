import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import { Image } from 'expo-image';

import { PLACE_CATEGORY_ICONS } from '@/components/trips/placeCategoryIcon';
import { PLACE_CATEGORY_LABELS } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import type { PlaceCategory, PlaceWithVote } from '@/types/place';

type Props = {
  place: PlaceWithVote;
  isBlind: boolean;
  onToggleVote?: (placeId: string, nextLiked: boolean) => void;
  /** Optional tap handler in revealed mode to inspect who liked or passed. */
  onPress?: (place: PlaceWithVote) => void;
};

function categoryLabel(category: PlaceCategory | null): string {
  return category ? PLACE_CATEGORY_LABELS[category] : 'Place';
}

/** `null -> true -> false -> true`, so a place already voted can be flipped. */
function nextVote(userVote: boolean | null): boolean {
  return userVote !== true;
}

/**
 * One place in the lobby.
 *
 * While voting is blind the row exposes only the current user's own vote as a
 * tappable pill. Once the round is revealed it shows a compact read-only group
 * count and, when `onPress` is provided, opens a modal with individual voters.
 */
export function PlaceVoteRow({ place, isBlind, onToggleVote, onPress }: Props) {
  const theme = useTheme();
  const [imageFailed, setImageFailed] = useState(false);

  const showImage = place.imageUrl !== null && !imageFailed;
  const icon = place.category
    ? PLACE_CATEGORY_ICONS[place.category]
    : 'location-outline';
  const meta = `${categoryLabel(place.category)}${place.openingHours ? ` · ${place.openingHours}` : ''}`;

  const voteLabel =
    place.userVote === true ? 'Liked' : place.userVote === false ? 'Passed' : 'Not voted';
  const voteFill = place.userVote === true;
  const groupLikes = place.groupLikes ?? 0;
  const groupTotal = Math.max(1, place.groupTotal);
  const groupPercent = Math.round((groupLikes / groupTotal) * 100);
  const canInspectVoters = !isBlind && Boolean(onPress);

  const revealedA11yLabel = `Roamies' votes: ${groupLikes} of ${groupTotal} ${
    groupTotal === 1 ? 'Roamie' : 'Roamies'
  } liked ${place.name}. ${
    place.userVote === true
      ? 'You liked it.'
      : place.userVote === false
        ? 'You passed.'
        : 'You did not vote.'
  }${canInspectVoters ? ' Tap to see who liked or passed.' : ''}`;

  const content = (
    <>
      <View style={[styles.thumb, { backgroundColor: theme.surfaceSubtle }]}>
        {showImage ? (
          <Image
            source={{ uri: place.imageUrl ?? undefined }}
            style={styles.thumbImage}
            contentFit="cover"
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
        <View style={styles.revealedRight}>
          <View
            accessible={!canInspectVoters}
            accessibilityLabel={canInspectVoters ? undefined : revealedA11yLabel}
            style={styles.groupVotes}
          >
            <Text style={[styles.groupLabel, { color: theme.textMuted }]}>Roamies</Text>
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
              {groupLikes}/{groupTotal} {groupTotal === 1 ? 'Roamie' : 'Roamies'}
            </Text>
            <Text style={[styles.ownBadge, { color: theme.textMuted }]}>
              {place.userVote === true
                ? 'You liked'
                : place.userVote === false
                  ? 'You passed'
                  : 'Not voted'}
            </Text>
          </View>
          {canInspectVoters ? (
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          ) : null}
        </View>
      )}
    </>
  );

  if (canInspectVoters) {
    return (
      <Pressable
        onPress={() => onPress?.(place)}
        accessibilityRole="button"
        accessibilityLabel={revealedA11yLabel}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: theme.surface,
            borderColor: theme.borderSubtle,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      {content}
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
  revealedRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
