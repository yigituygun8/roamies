import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateFieldRow } from '@/components/trips/DateFieldRow';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { TextField } from '@/components/ui/TextField';
import {
  searchCityPlaces,
  searchDestinations,
  type DestinationSuggestion,
  type PlaceSuggestion,
} from '@/lib/geo';
import { useTheme } from '@/lib/theme';
import {
  addPlaceToTrip,
  deleteTrip,
  fetchTripPlacesList,
  removePlaceFromTrip,
  updateTripDetails,
  type TripPlaceItem,
} from '@/lib/trips';
import type { PlaceCategory } from '@/types/place';
import type { Trip } from '@/types/trip';

import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { uploadTripCover } from '@/lib/media';
import { supabase } from '@/lib/supabase';

import { fetchPlacePhoto } from '@/lib/media';

type Props = {
  visible: boolean;
  trip: Trip;
  canDelete?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
};

interface EditablePlace {
  placeId: string;
  name: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  isMust: boolean;
  imageUrl?: string | null;    
  imageCredit?: string | null; 
  isNew?: boolean;
}

function parseIsoToDate(iso: string | null): Date {
  if (iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
  }
  return new Date();
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDestinationText(raw: string): { city: string; country: string | null } {
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return { city: raw.trim(), country: null };
  if (parts.length === 1) return { city: parts[0], country: null };
  return { city: parts[0], country: parts[parts.length - 1] };
}

/**
 * Admin-only modal to edit all trip details: name, destination city/country,
 * description, travel dates, and trip activities.
 */
export function EditTripModal({
  visible,
  trip,
  canDelete = true,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      {visible ? (
        <EditTripForm
          key={trip.id}
          trip={trip}
          canDelete={canDelete}
          onClose={onClose}
          onSaved={onSaved}
          onDeleted={onDeleted}
        />
      ) : null}
    </Modal>
  );
}

function EditTripForm({
  trip,
  canDelete = true,
  onClose,
  onSaved,
  onDeleted,
}: Omit<Props, 'visible'>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [name, setName] = useState(trip.name ?? trip.city);
  const [destination, setDestination] = useState(
    trip.country ? `${trip.city}, ${trip.country}` : trip.city,
  );
  const [selectedCity, setSelectedCity] = useState(trip.city);
  const [selectedCountry, setSelectedCountry] = useState<string | null>(
    trip.country || null,
  );
  const [cityCoords, setCityCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [destSuggestions, setDestSuggestions] = useState<DestinationSuggestion[]>([]);
  const [destSearching, setDestSearching] = useState(false);
  const [destLocked, setDestLocked] = useState(true);

  const [coverUrl, setCoverUrl] = useState<string | null>(
    typeof trip.cover === 'object' && trip.cover && 'uri' in trip.cover
      ? String(trip.cover.uri ?? '') || null
      : null,
  );
  const [pendingCoverBase64, setPendingCoverBase64] = useState<string | null>(null);
  const [coverDirty, setCoverDirty] = useState(false);

  const [description, setDescription] = useState(trip.description ?? '');
  const [hasNoDates, setHasNoDates] = useState(!trip.startDate || !trip.endDate);
  const [startDate, setStartDate] = useState(() => parseIsoToDate(trip.startDate));
  const [endDate, setEndDate] = useState(() => parseIsoToDate(trip.endDate));
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const [places, setPlaces] = useState<EditablePlace[]>([]);
  const [removedPlaceIds, setRemovedPlaceIds] = useState<string[]>([]);
  const [placesLoading, setPlacesLoading] = useState(true);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [placeSearching, setPlaceSearching] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    destination?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchTripPlacesList(trip.id)
      .then((items: TripPlaceItem[]) => {
        if (!active) return;
        setPlaces(
          items.map((item) => ({
            placeId: item.placeId,
            name: item.name,
            category: item.category,
            lat: item.lat,
            lng: item.lng,
            isMust: item.isMust,
            imageUrl: item.imageUrl,     
            imageCredit: item.imageCredit,
          })),
        );
      })
      .finally(() => {
        if (active) setPlacesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [trip.id]);

  useEffect(() => {
    if (destLocked) return;
    const trimmed = destination.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setDestSearching(true);
      try {
        const results = await searchDestinations(trimmed, controller.signal);
        if (!controller.signal.aborted) setDestSuggestions(results);
      } catch {
        if (!controller.signal.aborted) setDestSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setDestSearching(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [destination, destLocked]);

  useEffect(() => {
    const trimmed = placeQuery.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPlaceSearching(true);
      try {
        const results = await searchCityPlaces({
          query: trimmed,
          city: selectedCity,
          coords: cityCoords,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setPlaceSuggestions(results);
      } catch {
        if (!controller.signal.aborted) setPlaceSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setPlaceSearching(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [placeQuery, selectedCity, cityCoords]);

  const handleSelectDestination = (item: DestinationSuggestion) => {
    setDestination(item.label);
    setSelectedCity(item.city);
    setSelectedCountry(item.country);
    if (item.lat !== null && item.lng !== null) {
      setCityCoords({ lat: item.lat, lng: item.lng });
    }
    setDestLocked(true);
    setDestSuggestions([]);
  };

  const handleAddSuggestedPlace = (suggestion: PlaceSuggestion) => {
    if (!places.some((p) => p.placeId === suggestion.placeId)) {
      setPlaces((prev) => [
        ...prev,
        {
          placeId: suggestion.placeId,
          name: suggestion.name,
          category: suggestion.category,
          lat: suggestion.lat,
          lng: suggestion.lng,
          isMust: false,
          imageUrl: suggestion.imageUrl ?? null, 
          imageCredit: suggestion.imageCredit ?? null,
          isNew: true,
        },
      ]);
      setRemovedPlaceIds((prev) => prev.filter((id) => id !== suggestion.placeId));
    }
    setPlaceQuery('');
    setPlaceSuggestions([]);
  };

  const handleToggleMust = (placeId: string) => {
    setPlaces((prev) =>
      prev.map((item) =>
        item.placeId === placeId ? { ...item, isMust: !item.isMust } : item,
      ),
    );
  };

  const handleRemovePlace = (placeId: string) => {
    setPlaces((prev) => prev.filter((item) => item.placeId !== placeId));
    setRemovedPlaceIds((prev) => (prev.includes(placeId) ? prev : [...prev, placeId]));
  };

  const handlePickCover = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to change the cover.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
      base64: true,
    });

    if (result.canceled) return;
    const asset = result.assets?.[0];
    if (!asset?.uri || !asset.base64) {
      Alert.alert('Error', 'Could not read the selected image.');
      return;
    }

    setCoverUrl(asset.uri);
    setPendingCoverBase64(asset.base64);
    setCoverDirty(true);
    setError(null);
  };

  const handleRemoveCover = () => {
    setCoverUrl(null);
    setPendingCoverBase64(null);
    setCoverDirty(true);
    setError(null);
  };

  const handleSave = async () => {
    const nextFieldErrors: { name?: string; destination?: string } = {};
    if (!name.trim()) {
      nextFieldErrors.name = 'Trip name cannot be empty.';
    }

    const parsed = destLocked
      ? { city: selectedCity.trim() || trip.city, country: selectedCountry }
      : parseDestinationText(destination);

    if (!destination.trim() || !parsed.city) {
      nextFieldErrors.destination = 'Destination city cannot be empty.';
    }

    if (nextFieldErrors.name || nextFieldErrors.destination) {
      setFieldErrors(nextFieldErrors);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    setFieldErrors({});

    const formattedStart = hasNoDates ? null : toIsoDate(startDate);
    const formattedEnd = hasNoDates
      ? null
      : toIsoDate(endDate < startDate ? startDate : endDate);

    setError(null);
    setSaving(true);

    try {
      const updateRes = await updateTripDetails(trip.id, {
        name: name.trim(),
        city: parsed.city,
        country: parsed.country,
        description: description.trim() || null,
        startDate: formattedStart,
        endDate: formattedEnd,
      });
      
      if (coverDirty) {
        let finalCoverUrl: string | null = coverUrl;
        if (coverUrl && pendingCoverBase64) {
          const uploaded = await uploadTripCover(trip.id, coverUrl, pendingCoverBase64);
          finalCoverUrl = uploaded.coverUrl;
        } else if (coverUrl === null) {
          finalCoverUrl = null;
        }

        const { error: coverError } = await supabase
          .from('trips')
          .update({ cover_url: finalCoverUrl })
          .eq('id', trip.id);

        if (coverError) {
          setError(coverError.message);
          return;
        }
      }

      if (!updateRes.ok) {
        setError(updateRes.error);
        return;
      }

      for (const removedId of removedPlaceIds) {
        const res = await removePlaceFromTrip(trip.id, removedId);
        if (!res.ok) {
          setError(res.error);
          return;
        }
      }

      for (const place of places) {
        let photo =
          place.imageUrl
            ? { imageUrl: place.imageUrl, imageCredit: place.imageCredit ?? 'Wikimedia Commons' }
            : null;
        if (!photo) {
          try {
            photo = await fetchPlacePhoto(place.name, parsed.city, null);
          } catch {
            photo = null;
          }
        }
        place.imageUrl = photo?.imageUrl ?? null;
        place.imageCredit = photo?.imageCredit ?? null;

        const res = await addPlaceToTrip(trip.id, {
          placeId: place.placeId,
          city: parsed.city,
          name: place.name,
          category: place.category,
          lat: place.lat,
          lng: place.lng,
          isMust: place.isMust,
          imageUrl: place.imageUrl ?? null,        
          imageCredit: place.imageCredit ?? null,  
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
      }

      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePress = () => {
    Alert.alert(
      'Delete trip?',
      `This will permanently delete "${trip.name ?? trip.city}" and remove all members, places, and votes.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete trip',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setError(null);
              setDeleting(true);
              try {
                const res = await deleteTrip(trip.id);
                if (!res.ok) {
                  setError(res.error);
                  return;
                }
                onClose();
                onDeleted();
              } finally {
                setDeleting(false);
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
        <View
          style={[
            styles.header,
            {
              paddingTop: Platform.OS === 'ios' ? 16 : insets.top + 12,
              borderBottomColor: theme.borderSubtle,
            },
          ]}
        >
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Cancel editing trip"
          >
            <Text style={[styles.cancelText, { color: theme.textMuted }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Edit trip</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TextField
            label="Trip name"
            placeholder="e.g., Vienna Spring"
            value={name}
            onChangeText={(text) => {
              setName(text);
              if (fieldErrors.name && text.trim()) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
              if (error) setError(null);
            }}
            error={fieldErrors.name}
            editable={!saving && !deleting}
          />

          <View>
            <TextField
              label="Destination (1 city per trip)"
              placeholder="Search city..."
              value={destination}
              onChangeText={(text) => {
                setDestination(text);
                setDestLocked(false);
                if (text.trim().length < 2) {
                  setDestSuggestions([]);
                  setDestSearching(false);
                }
                if (fieldErrors.destination && text.trim()) {
                  setFieldErrors((prev) => ({ ...prev, destination: undefined }));
                }
                if (error) setError(null);
              }}
              error={fieldErrors.destination}
              editable={!saving && !deleting}
            />
            {destSearching ? (
              <ActivityIndicator size="small" color={theme.accent} style={styles.loader} />
            ) : null}
            {destSuggestions.length > 0 ? (
              <View
                style={[
                  styles.suggestionsBox,
                  { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
                ]}
              >
                {destSuggestions.map((item) => (
                  <Pressable
                    key={item.label}
                    style={[styles.suggestionRow, { borderBottomColor: theme.borderSubtle }]}
                    onPress={() => handleSelectDestination(item)}
                  >
                    <Ionicons name="location-outline" size={16} color={theme.accentText} />
                    <Text style={[styles.suggestionText, { color: theme.text }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          <View
            style={[
              styles.sectionCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Cover photo</Text>
            {coverUrl ? (
              <Image source={{ uri: coverUrl }} style={styles.coverImage} contentFit="cover" />
            ) : (
              <Text style={[styles.switchSub, { color: theme.textMuted }]}>
                Using default background.
              </Text>
            )}
            <View style={styles.coverButtonsRow}>
              <Pressable onPress={() => void handlePickCover()}>
                <Text style={[styles.coverLink, { color: theme.accentText }]}>
                  {coverUrl ? 'Replace photo' : 'Upload photo'}
                </Text>
              </Pressable>
              {coverUrl ? (
                <Pressable onPress={handleRemoveCover}>
                  <Text style={[styles.coverLink, { color: theme.danger }]}>
                    Remove photo
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <TextField
            label="Description (optional)"
            placeholder="What is the vibe of this trip?"
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
            editable={!saving}
          />

          <View
            style={[
              styles.sectionCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Travel dates</Text>
                <Text style={[styles.switchSub, { color: theme.textMuted }]}>
                  {hasNoDates ? 'Dates not decided yet' : 'Voting opens when dates are set'}
                </Text>
              </View>
              <Switch
                value={!hasNoDates}
                onValueChange={(enabled) => {
                  setHasNoDates(!enabled);
                  if (!enabled) {
                    setShowStartPicker(false);
                    setShowEndPicker(false);
                  }
                }}
                trackColor={{ false: theme.borderSubtle, true: theme.accent }}
              />
            </View>

            {!hasNoDates ? (
              <View style={styles.pickersWrap}>
                <DateFieldRow
                  label="Start Date"
                  value={startDate}
                  disabled={false}
                  showPicker={showStartPicker}
                  onOpenPicker={() => {
                    setShowEndPicker(false);
                    setShowStartPicker(true);
                  }}
                  onClosePicker={() => setShowStartPicker(false)}
                  onSelectDate={(selected) => {
                    setStartDate(selected);
                    if (selected > endDate) setEndDate(selected);
                  }}
                />
                <DateFieldRow
                  label="End Date"
                  value={endDate}
                  disabled={false}
                  showPicker={showEndPicker}
                  onOpenPicker={() => {
                    setShowStartPicker(false);
                    setShowEndPicker(true);
                  }}
                  onClosePicker={() => setShowEndPicker(false)}
                  onSelectDate={(selected) => {
                    setEndDate(selected);
                    if (selected < startDate) setStartDate(selected);
                  }}
                />
              </View>
            ) : null}
          </View>

          <View
            style={[
              styles.sectionCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Activities ({places.length})
            </Text>
            <Text style={[styles.switchSub, { color: theme.textMuted }]}>
              Search real places in {selectedCity} to add to this trip.
            </Text>

            <TextField
              label="Add a place"
              placeholder={`e.g., St. Stephen's in ${selectedCity}`}
              value={placeQuery}
              onChangeText={(text) => {
                setPlaceQuery(text);
                if (text.trim().length < 2) {
                  setPlaceSuggestions([]);
                  setPlaceSearching(false);
                }
              }}
              editable={!saving}
            />

            {placeSearching ? (
              <ActivityIndicator size="small" color={theme.accent} style={styles.loader} />
            ) : null}

            {placeSuggestions.length > 0 ? (
              <View
                style={[
                  styles.suggestionsBox,
                  { backgroundColor: theme.background, borderColor: theme.borderSubtle },
                ]}
              >
                {placeSuggestions.map((item) => (
                  <Pressable
                    key={item.placeId}
                    style={[styles.suggestionRow, { borderBottomColor: theme.borderSubtle }]}
                    onPress={() => handleAddSuggestedPlace(item)}
                  >
                    <Ionicons name="add-circle-outline" size={18} color={theme.accentText} />
                    <View style={styles.suggestionCopy}>
                      <Text style={[styles.suggestionText, { color: theme.text }]}>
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

            {placesLoading ? (
              <ActivityIndicator size="small" color={theme.accent} style={styles.loader} />
            ) : places.length === 0 ? (
              <Text style={[styles.emptyPlacesText, { color: theme.textMuted }]}>
                No activities added yet—search above to add places for your group to vote on.
              </Text>
            ) : (
              places.map((item) => (
                <View
                  key={item.placeId}
                  style={[styles.placeRow, { borderTopColor: theme.borderSubtle }]}
                >
                  <View style={styles.placeCopy}>
                    <Text style={[styles.placeName, { color: theme.text }]}>{item.name}</Text>
                    <Text style={[styles.placeMeta, { color: theme.textMuted }]}>
                      {item.category} · {item.isMust ? 'Must-visit' : 'Open to vote'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleToggleMust(item.placeId)}
                    hitSlop={6}
                    style={[
                      styles.mustPill,
                      {
                        backgroundColor: item.isMust ? theme.accent : theme.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.mustPillText,
                        { color: item.isMust ? '#0B0F19' : theme.textMuted },
                      ]}
                    >
                      {item.isMust ? 'Must' : 'Vote'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleRemovePlace(item.placeId)}
                    hitSlop={8}
                    accessibilityLabel={`Remove ${item.name}`}
                  >
                    <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  </Pressable>
                </View>
              ))
            )}
          </View>

          {error ? <InlineBanner tone="error" message={error} /> : null}

          <PrimaryButton
            label={saving ? 'Saving changes...' : 'Save changes'}
            loading={saving}
            disabled={saving || deleting}
            onPress={() => void handleSave()}
            fullWidth
            marginBottom={0}
          />

          {canDelete ? (
            <Pressable
              onPress={handleDeletePress}
              disabled={saving || deleting}
              accessibilityRole="button"
              accessibilityLabel="Delete trip"
              style={({ pressed }) => [
                styles.deleteButton,
                {
                  backgroundColor: 'rgba(220, 38, 38, 0.10)',
                  borderColor: 'rgba(220, 38, 38, 0.28)',
                  opacity: pressed || deleting ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="trash-outline" size={17} color={theme.danger} />
              <Text style={[styles.deleteText, { color: theme.danger }]}>
                {deleting ? 'Deleting trip...' : 'Delete trip'}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cancelText: { fontSize: 15, fontWeight: '600', width: 56 },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerSpacer: { width: 56 },
  content: { padding: 20, gap: 16 },
  loader: { marginTop: 8 },
  suggestionsBox: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestionCopy: { flex: 1 },
  suggestionText: { fontSize: 14, fontWeight: '600' },
  suggestionSub: { fontSize: 12, marginTop: 2 },
  sectionCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchCopy: { flex: 1, gap: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  switchSub: { fontSize: 12 },
  pickersWrap: { gap: 12, marginTop: 4 },
  emptyPlacesText: { fontSize: 13, lineHeight: 18 },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  placeCopy: { flex: 1, gap: 2 },
  placeName: { fontSize: 14, fontWeight: '600' },
  placeMeta: { fontSize: 12, textTransform: 'capitalize' },
  mustPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  mustPillText: { fontSize: 12, fontWeight: '700' },
  deleteButton: {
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
  deleteText: {
    fontSize: 15,
    fontWeight: '700',
  },
  coverImage: {
    width: '100%',
    height: 150,
    borderRadius: 14,
  },
  coverButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 4,
  },
  coverLink: {
    fontSize: 14,
    fontWeight: '600',
  },
});
