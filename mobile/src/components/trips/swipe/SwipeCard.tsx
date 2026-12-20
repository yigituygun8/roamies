import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { PLACE_CATEGORY_ICONS } from '@/components/trips/placeCategoryIcon';
import { Scrim } from '@/components/ui/Scrim';
import { PLACE_CATEGORY_LABELS } from '@/lib/places';
import { onPhoto, useTheme } from '@/lib/theme';
import type { PlaceWithVote } from '@/types/place';

type Props = {
  place: PlaceWithVote;
  /** Only passed in modify mode: the vote this card started with. */
  currentVote?: boolean | null;
};

/**
 * Full-height place card for the swipe deck.
 *
 * A missing or broken image falls back to a category illustration instead of a
 * blank block, and the bottom copy stays on a scrim so it is legible over any
 * photo.
 */
export function SwipeCard({ place, currentVote }: Props) {
  const theme = useTheme();
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [place.imageUrl]);

  const showImage = Boolean(place.imageUrl?.trim()) && !imageFailed;
  const icon = place.category ? PLACE_CATEGORY_ICONS[place.category] : 'location-outline';
  const categoryLabel = place.category ? PLACE_CATEGORY_LABELS[place.category] : 'Place';

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.borderSubtle }]}>
      {showImage ? (
                <Image
          source={{ uri: place.imageUrl ?? undefined }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={() => console.log('[SwipeCard] OK', place.imageUrl)}
          onError={(e) => {
            console.warn('[SwipeCard] FAILED', place.imageUrl, e.error);
            setImageFailed(true);
          }}
          accessible={false}
        />
      ) : (
        <View style={styles.fallback}>
          <View style={[styles.blob, styles.blobTop]} />
          <View style={[styles.blob, styles.blobBottom]} />
          <Ionicons name={icon} size={104} color="rgba(255, 255, 255, 0.26)" />
        </View>
      )}

      <Scrim />

      <View style={styles.topRow}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>{categoryLabel}</Text>
        </View>

        {currentVote !== undefined ? (
          <View style={styles.pill}>
            <Ionicons
              name={
                currentVote === true
                  ? 'heart'
                  : currentVote === false
                    ? 'close-circle-outline'
                    : 'ellipse-outline'
              }
              size={13}
              color={onPhoto.text}
            />
            <Text style={styles.pillText}>
              {currentVote === true
                ? 'Previously Liked'
                : currentVote === false
                  ? 'Previously Passed'
                  : 'Not voted yet'}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottom}>
        <Text numberOfLines={2} style={styles.name}>
          {place.name}
        </Text>
        {place.openingHours ? (
          <Text numberOfLines={1} style={styles.meta}>
            {place.openingHours}
          </Text>
        ) : null}
        {place.description ? (
          <Text numberOfLines={3} style={styles.description}>
            {place.description}
          </Text>
        ) : null}
        {place.imageCredit && showImage ? (
          <Text numberOfLines={1} style={styles.credit}>
            Photo: {place.imageCredit}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  fallback: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#12352D',
  },
  blob: {
    position: 'absolute',
    borderRadius: 999,
  },
  blobTop: {
    width: 260,
    height: 260,
    top: -70,
    right: -60,
    backgroundColor: 'rgba(9, 226, 161, 0.20)',
  },
  blobBottom: {
    width: 320,
    height: 320,
    bottom: -120,
    left: -90,
    backgroundColor: 'rgba(191, 208, 255, 0.14)',
  },
  topRow: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: onPhoto.glassBorder,
    backgroundColor: `rgba(${onPhoto.scrimRgb}, 0.55)`,
    paddingHorizontal: 11,
    paddingVertical: 7,
    maxWidth: '62%',
  },
  pillText: {
    color: onPhoto.text,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  bottom: {
    paddingHorizontal: 22,
    paddingBottom: 24,
    gap: 6,
  },
  name: {
    color: onPhoto.text,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
    lineHeight: 34,
  },
  meta: {
    color: onPhoto.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  description: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 14,
    lineHeight: 21,
  },
  credit: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
});
