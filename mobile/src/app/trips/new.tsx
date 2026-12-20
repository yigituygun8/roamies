import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';

import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { TextField } from '@/components/ui/TextField';
import { FadeIn } from '@/components/ui/FadeIn';
import { StepLayoutProps } from '@/components/trips/StepLayout';
import { DestinationStep, type DestinationSuggestion } from '@/components/trips/DestinationStep';
import { DatesStep } from '@/components/trips/DatesStep';
import { PlacesStep, type ProposedPlace } from '@/components/trips/PlacesStep';
import { LoadingNewTripView } from '@/components/trips/LoadingNewTripView';
import { fetchCityPhoto, fetchPlacePhoto, uploadTripCover } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { addPlaceToTrip, createTrip } from '@/lib/trips';

const TOTAL_STEPS = 5;

function parseDestination(raw: string): { city: string; country: string | null } {
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return { city: raw.trim(), country: null };
  if (parts.length === 1) return { city: parts[0], country: null };
  return { city: parts[0], country: parts[parts.length - 1] };
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Multi-step wizard to create a new trip.
 */
export default function NewTripScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(1);

  const [tripName, setTripName] = useState('');

  const [destination, setDestination] = useState('');
  const [selectedDest, setSelectedDest] = useState<DestinationSuggestion | null>(null);

  const [description, setDescription] = useState('');

  // Default fetched cover or custom local photo picked by the user.
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [pendingCoverBase64, setPendingCoverBase64] = useState<string | null>(null);
  const [isCustomCover, setIsCustomCover] = useState(false);

  const [hasNoDates, setHasNoDates] = useState(false);
  const [startDate, setStartDate] = useState(new Date());
  const [endDate, setEndDate] = useState(new Date());

  const [places, setPlaces] = useState<ProposedPlace[]>([
    { id: 'initial-1', name: '', isMust: false },
  ]);

  // Final array of valid places, filtering out any empty names to send to the backend.
  const validPlaces = (Array.isArray(places) ? places : [])
    .map((p) => ({
      ...p,
      name: String(p?.name ?? '').trim(),
      isMust: Boolean(p?.isMust),
    }))
    .filter((p) => p.name.length > 0);

  const [error, setError] = useState('');

  // Auto-populate a default Wikimedia/Wikipedia photo when destination changes.
  useEffect(() => {
    if (isCustomCover) return;

    const parsed = parseDestination(destination);
    const cityName = selectedDest?.city ?? parsed.city;
    const countryName = selectedDest?.country ?? parsed.country;
    if (!cityName.trim()) return;

    let active = true;
    const controller = new AbortController();

    fetchCityPhoto(cityName, countryName, controller.signal)
      .then((photo) => {
        if (!active || isCustomCover) return;
        if (photo?.imageUrl) {
          setCoverUrl(photo.imageUrl);
        } else if (!selectedDest?.imageUrl) {
          setCoverUrl(null);
        }
      })
      .catch(() => {
        if (!active || isCustomCover) return;
        if (!selectedDest?.imageUrl) {
          setCoverUrl(null);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [destination, selectedDest, isCustomCover]);

  const handlePickCustomCover = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permission needed',
        'Allow photo library access to pick a custom trip cover.',
      );
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
      base64: true,
    });

    if (picked.canceled) return;
    const asset = picked.assets?.[0];
    if (!asset?.uri || !asset.base64) {
      Alert.alert('Error', 'Could not read the selected image.');
      return;
    }

    setCoverUrl(asset.uri);
    setPendingCoverBase64(asset.base64);
    setIsCustomCover(true);
  };

  const handleResetCoverToDefault = () => {
    setPendingCoverBase64(null);
    setIsCustomCover(false);
  };

  const handleNext = async () => {
    setError('');

    if (step === 1 && !tripName.trim()) {
      setError('Please enter a trip name.');
      return;
    }
    if (step === 2 && !destination.trim()) {
      setError('Please enter a destination.');
      return;
    }

    if (step < TOTAL_STEPS) {
      setStep(step + 1);
      return;
    }

    const parsed =
      selectedDest && selectedDest.label === destination.trim()
        ? { city: selectedDest.city, country: selectedDest.country }
        : parseDestination(destination);
    const formattedStart = hasNoDates ? null : toIsoDate(startDate);
    const formattedEnd = hasNoDates
      ? null
      : toIsoDate(endDate < startDate ? startDate : endDate);

    setStep(6);
    const result = await createTrip({
      name: tripName.trim(),
      city: parsed.city,
      country: parsed.country,
      description: description.trim() || null,
      startDate: formattedStart,
      endDate: formattedEnd,
    });

    if (!result.ok) {
      setStep(TOTAL_STEPS);
      setError(result.error);
      return;
    }

    const tripId = result.tripId;

    // Upload custom local cover if chosen; otherwise persist the fetched city photo URL.
    let finalCoverUrl: string | null = coverUrl ?? selectedDest?.imageUrl ?? null;
    if (coverUrl && pendingCoverBase64 && coverUrl.startsWith('file://')) {
      try {
        const uploaded = await uploadTripCover(tripId, coverUrl, pendingCoverBase64);
        finalCoverUrl = uploaded.coverUrl;
      } catch {
        setStep(TOTAL_STEPS);
        setError('Could not upload your custom trip cover.');
        return;
      }
    } else if (!finalCoverUrl) {
      const fallbackPhoto = await fetchCityPhoto(parsed.city, parsed.country);
      finalCoverUrl = fallbackPhoto?.imageUrl ?? null;
    }

    if (finalCoverUrl) {
      const { error: coverError } = await supabase
        .from('trips')
        .update({ cover_url: finalCoverUrl })
        .eq('id', tripId);

      if (coverError) {
        console.warn('Could not persist trip cover_url:', coverError.message);
      }
    }

    for (const item of validPlaces) {
      const slug = item.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 32);
      const placeId = item.placeId ?? `custom-${slug || 'place'}-${item.id}`;

      let resolvedPhoto = item.imageUrl
        ? {
            imageUrl: item.imageUrl,
            imageCredit: item.imageCredit ?? 'Wikimedia Commons',
          }
        : null;

      if (!resolvedPhoto) {
        resolvedPhoto = await fetchPlacePhoto(
          item.name,
          parsed.city,
          item.wikidataId ?? null,
        );
      }

      const placeRes = await addPlaceToTrip(tripId, {
        placeId,
        city: parsed.city,
        name: item.name,
        category: item.category ?? 'activity',
        lat: item.lat ?? selectedDest?.lat ?? 0,
        lng: item.lng ?? selectedDest?.lng ?? 0,
        isMust: item.isMust,
        imageUrl: resolvedPhoto?.imageUrl ?? null,
        imageCredit: resolvedPhoto?.imageCredit ?? null,
      });

      if (!placeRes.ok) {
        setStep(TOTAL_STEPS);
        setError(placeRes.error);
        return;
      }
    }

    router.replace({ pathname: '/trips/[id]', params: { id: tripId } });
  };

  const handleBack = () => {
    setError('');
    if (step > 1 && step <= TOTAL_STEPS) {
      setStep(step - 1);
    } else {
      router.back();
    }
  };

  if (step === 6) {
    // Creating trip, show loading state.
    return <LoadingNewTripView />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.topBar}>
          <Pressable
            style={[
              styles.backButton,
              {
                backgroundColor: theme.surfaceLight ?? 'rgba(0, 0, 0, 0.05)',
                borderColor: theme.borderSubtle,
              },
            ]}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color={theme.text} />
          </Pressable>

          <Text style={[styles.progressText, { color: theme.textMuted }]}>
            Step {step} of {TOTAL_STEPS}
          </Text>
        </View>

        <FadeIn key={step}>
          <View style={styles.stepContainer}>
            {step === 1 && (
              <StepLayoutProps
                eyebrow="Name your journey"
                title="What is your trip called?"
                subtitle="Give your adventure a catchy name that your group will easily recognize."
              >
                <TextField
                  label="Trip Name"
                  placeholder="e.g., Winter in Vienna"
                  value={tripName}
                  onChangeText={(text) => {
                    setTripName(text);
                    if (text.trim()) setError('');
                  }}
                  error={error}
                />
              </StepLayoutProps>
            )}

            {step === 2 && (
              <DestinationStep
                value={destination}
                error={error}
                onChange={(text) => {
                  setDestination(text);
                  if (selectedDest && text !== selectedDest.label) {
                    setSelectedDest(null);
                  }
                }}
                onSelectDestination={(dest) => {
                  setSelectedDest(dest);
                  if (!isCustomCover && dest.imageUrl) {
                    setCoverUrl(dest.imageUrl);
                  }
                }}
                onClearError={() => setError('')}
              />
            )}

            {step === 3 && (
              <StepLayoutProps
                eyebrow="About the trip"
                title="Add a short description"
                subtitle="What is the vibe or main goal of this trip? (Optional)"
              >
                <TextField
                  label="Description"
                  placeholder="e.g., Food tour, temples, adventures..."
                  value={description}
                  onChangeText={setDescription}
                />
              </StepLayoutProps>
            )}

            {step === 4 && (
              <DatesStep
                startDate={startDate}
                endDate={endDate}
                hasNoDates={hasNoDates}
                onToggleNoDates={setHasNoDates}
                onChangeStartDate={setStartDate}
                onChangeEndDate={setEndDate}
              />
            )}

            {step === 5 && (
              <>
                {error ? <InlineBanner tone="error" message={error} /> : null}
                <PlacesStep
                  places={places}
                  destinationCity={
                    selectedDest && selectedDest.label === destination.trim()
                      ? selectedDest.city
                      : parseDestination(destination).city
                  }
                  destinationCoords={
                    selectedDest &&
                    selectedDest.lat !== null &&
                    selectedDest.lng !== null
                      ? { lat: selectedDest.lat, lng: selectedDest.lng }
                      : null
                  }
                  onChangePlaces={setPlaces}
                />
              </>
            )}
          </View>
        </FadeIn>

        <View style={styles.actions}>
          <PrimaryButton
            label={step === TOTAL_STEPS ? 'Create Trip' : 'Continue'}
            fullWidth
            onPress={handleNext}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '600',
  },
  stepContainer: {
    flex: 1,
  },
  actions: {
    width: '100%',
    marginTop: 20,
  },
});