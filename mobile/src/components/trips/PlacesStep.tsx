import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { TextField } from '@/components/ui/TextField';
import { searchCityPlaces, type PlaceSuggestion } from '@/lib/geo';
import { useTheme } from '@/lib/theme';
import type { PlaceCategory } from '@/types/place';
import { StepLayoutProps } from './StepLayout';

export interface ProposedPlace {
  id: string;
  placeId?: string;
  name: string;
  subtitle?: string;
  category?: PlaceCategory;
  lat?: number;
  lng?: number;
  wikidataId?: string | null;
  imageUrl?: string | null;
  imageCredit?: string | null;
  isMust: boolean;
}

interface PlacesStepProps {
  places: ProposedPlace[];
  destinationCity?: string;
  destinationCoords?: { lat: number; lng: number } | null;
  onChangePlaces: (places: ProposedPlace[]) => void;
}

function createEmptyPlace(): ProposedPlace {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    isMust: false,
  };
}

/**
 * Step 5: Dynamic list of proposed places, marked as "Must" or "Open to Vote".
 */
export function PlacesStep({
  places,
  destinationCity,
  destinationCoords,
  onChangePlaces,
}: PlacesStepProps) {
  const theme = useTheme();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const activeQuery =
    activeIndex !== null ? (places[activeIndex]?.name ?? '').trim() : '';

  useEffect(() => {
    if (activeIndex === null || activeQuery.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchCityPlaces({
          query: activeQuery,
          city: destinationCity,
          coords: destinationCoords,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setSuggestions(results);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeIndex, activeQuery, destinationCity, destinationCoords]);

  const handlePlaceNameChange = (text: string, index: number) => {
    const updated = [...places];
    updated[index] = {
      ...updated[index],
      name: text,
      placeId: undefined,
      subtitle: undefined,
      lat: undefined,
      lng: undefined,
      wikidataId: undefined,
      imageUrl: undefined,
      imageCredit: undefined,
    };
    onChangePlaces(updated);
    if (text.trim().length < 2) {
      setSuggestions([]);
      setIsSearching(false);
    }
    setActiveIndex(index);
  };

  const handleSelectSuggestion = (index: number, item: PlaceSuggestion) => {
    Keyboard.dismiss();
    const updated = [...places];
    updated[index] = {
      ...updated[index],
      name: item.name,
      placeId: item.placeId,
      subtitle: item.subtitle,
      category: item.category,
      lat: item.lat,
      lng: item.lng,
      wikidataId: item.wikidataId ?? null,
      imageUrl: item.imageUrl ?? null,
      imageCredit: item.imageCredit ?? null,
    };
    onChangePlaces(updated);
    setActiveIndex(null);
    setSuggestions([]);
  };

  const handleSetMust = (index: number, isMust: boolean) => {
    const updated = [...places];
    updated[index] = { ...updated[index], isMust };
    onChangePlaces(updated);
  };

  const handleAddPlace = () => {
    setActiveIndex(null);
    setSuggestions([]);
    onChangePlaces([...places, createEmptyPlace()]);
  };

  const handleRemovePlace = (index: number) => {
    setActiveIndex(null);
    setSuggestions([]);
    if (places.length > 1) {
      onChangePlaces(places.filter((_, i) => i !== index));
    } else {
      onChangePlaces([createEmptyPlace()]);
    }
  };

  return (
    <StepLayoutProps
      eyebrow="Highlights"
      title="Places you want to visit"
      subtitle="Lock in your non-negotiables as a Must, or let the group vote in the swipe deck. (Optional)"
    >
      <View style={styles.placesListContainer}>
        {places.map((place, index) => (
          <View
            key={place.id}
            style={[
              styles.placeCard,
              {
                backgroundColor: theme.surfaceLight,
                borderColor: place.isMust ? theme.accent : theme.borderSubtle,
              },
            ]}
          >
            {/* Card Header: Index badge + Delete action */}
            <View style={styles.cardHeader}>
              <View style={styles.indexRow}>
                <View
                  style={[
                    styles.indexPill,
                    {
                      backgroundColor: place.isMust
                        ? theme.accent
                        : 'rgba(255, 255, 255, 0.08)',
                    },
                  ]}
                >
                  <Text style={styles.indexText}>{index + 1}</Text>
                </View>
                <Text style={[styles.cardHeaderLabel, { color: theme.textMuted }]}>
                  {place.isMust ? 'Locked in · Skips swiping' : 'Swipe deck · Group vote'}
                </Text>
              </View>

              {places.length > 1 && (
                <Pressable
                  style={styles.removeIconButton}
                  onPress={() => handleRemovePlace(index)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove place ${index + 1}`}
                >
                  <Ionicons name="close-circle" size={20} color={theme.textMuted} />
                </Pressable>
              )}
            </View>

            {/* Place Name Input */}
            <TextField
              label="Place name"
              placeholder={
                destinationCity
                  ? `Search places in ${destinationCity}...`
                  : "e.g., St. Stephen's Cathedral"
              }
              value={place.name ?? ''}
              onChangeText={(text) => handlePlaceNameChange(text, index)}
            />

            {place.subtitle ? (
              <View style={styles.verifiedRow}>
                <Ionicons name="checkmark-circle" size={14} color={theme.accentText} />
                <Text style={[styles.verifiedText, { color: theme.textMuted }]}>
                  {place.subtitle} · {place.category ?? 'activity'}
                </Text>
              </View>
            ) : null}

            {activeIndex === index && isSearching ? (
              <ActivityIndicator size="small" color={theme.accent} style={styles.searchLoader} />
            ) : null}

            {activeIndex === index && suggestions.length > 0 ? (
              <View
                style={[
                  styles.suggestionsBox,
                  { backgroundColor: theme.background, borderColor: theme.borderSubtle },
                ]}
              >
                {suggestions.map((item) => (
                  <Pressable
                    key={item.placeId}
                    style={[styles.suggestionItem, { borderBottomColor: theme.borderSubtle }]}
                    onPress={() => handleSelectSuggestion(index, item)}
                  >
                    <Ionicons name="location-outline" size={16} color={theme.accentText} />
                    <View style={styles.suggestionCopy}>
                      <Text style={[styles.suggestionTitle, { color: theme.text }]}>
                        {item.name}
                      </Text>
                      {item.subtitle ? (
                        <Text style={[styles.suggestionSub, { color: theme.textMuted }]}>
                          {item.subtitle}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {/* Segmented Mode Selector: Open to Vote vs Must */}
            <View
              style={[
                styles.segmentedControl,
                { backgroundColor: 'rgba(0, 0, 0, 0.22)' },
              ]}
            >
              <Pressable
                style={[
                  styles.segmentOption,
                  !place.isMust && {
                    backgroundColor: 'rgba(255, 255, 255, 0.43)',
                  },
                ]}
                onPress={() => handleSetMust(index, false)}
                accessibilityRole="radio"
                accessibilityState={{ checked: !place.isMust }}
              >
                <Ionicons
                  name="swap-horizontal"
                  size={15}
                  color={!place.isMust ? theme.text : theme.textMuted}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: !place.isMust ? theme.text : theme.textMuted },
                  ]}
                >
                  Open to Vote
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.segmentOption,
                  place.isMust && {
                    backgroundColor: theme.accent,
                  },
                ]}
                onPress={() => handleSetMust(index, true)}
                accessibilityRole="radio"
                accessibilityState={{ checked: place.isMust }}
              >
                <Ionicons
                  name="star"
                  size={14}
                  color={place.isMust ? '#0B0F19' : theme.textMuted}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: place.isMust ? '#0B0F19' : theme.textMuted },
                  ]}
                >
                  Must
                </Text>
              </Pressable>
            </View>
          </View>
        ))}

        {/* Dashed Add Place Button */}
        <Pressable
          style={[
            styles.addButton,
            { borderColor: theme.borderSubtle },
          ]}
          onPress={handleAddPlace}
          accessibilityRole="button"
          accessibilityLabel="Add another place"
        >
          <View style={[styles.addIconCircle, { backgroundColor: 'rgba(255, 255, 255, 0.08)' }]}>
            <Ionicons name="add" size={18} color={theme.accent} />
          </View>
          <Text style={[styles.addButtonText, { color: theme.text }]}>
            Add another place
          </Text>
        </Pressable>
      </View>
    </StepLayoutProps>
  );
}

const styles = StyleSheet.create({
  placesListContainer: {
    gap: 16,
  },
  placeCard: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  indexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  indexPill: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  indexText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardHeaderLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  removeIconButton: {
    padding: 2,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -6,
  },
  verifiedText: {
    fontSize: 12,
    textTransform: 'capitalize',
  },
  searchLoader: {
    marginTop: 4,
  },
  suggestionsBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestionCopy: {
    flex: 1,
  },
  suggestionTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  suggestionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  segmentedControl: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  segmentOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 9,
    gap: 6,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    gap: 10,
    marginTop: 2,
  },
  addIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});