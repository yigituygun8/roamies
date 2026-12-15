import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { TextField } from '@/components/ui/TextField';
import { searchDestinations, type DestinationSuggestion } from '@/lib/geo';
import { useTheme } from '@/lib/theme';
import { StepLayoutProps } from './StepLayout';

export type { DestinationSuggestion };

interface DestinationStepProps {
  value: string;
  error?: string;
  onChange: (value: string) => void;
  onSelectDestination?: (selection: DestinationSuggestion) => void;
  onClearError: () => void;
}

/**
 * Step 2: Destination autocomplete using Photon with automatic Nominatim fallback,
 * filtered to countries, regions, cities, and towns.
 */
export function DestinationStep({
  value,
  error,
  onChange,
  onSelectDestination,
  onClearError,
}: DestinationStepProps) {
  const theme = useTheme();
  const [suggestions, setSuggestions] = useState<DestinationSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selected, setSelected] = useState(false);

  useEffect(() => {
    if (selected) return;

    const trimmed = value.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchDestinations(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(results);
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, selected]);

  const handleSelectSuggestion = (item: DestinationSuggestion) => {
    Keyboard.dismiss();
    onChange(item.label);
    onSelectDestination?.(item);
    setSelected(true);
    setSuggestions([]);
    onClearError();
  };

  return (
    <StepLayoutProps
      eyebrow="Destination"
      title="Where are you heading?"
      subtitle="Select a country, region, city, or town."
    >
      <TextField
        label="Destination"
        placeholder="Start typing a city, region, or country..."
        value={value}
        onChangeText={(text) => {
          onChange(text);
          setSelected(false);
          if (text.trim().length < 2) {
            setSuggestions([]);
            setIsSearching(false);
          }
          if (text.trim()) onClearError();
        }}
        error={error}
      />

      {isSearching && (
        <ActivityIndicator size="small" color={theme.accent} style={styles.loader} />
      )}

      {suggestions.length > 0 && (
        <View
          style={[
            styles.suggestionsContainer,
            {
              backgroundColor: theme.surfaceLight ?? '#161B29',
              borderColor: theme.borderSubtle,
            },
          ]}
        >
          {suggestions.map((item, index) => (
            <Pressable
              key={`${item.label}-${index}`}
              style={styles.suggestionItem}
              onPress={() => handleSelectSuggestion(item)}
            >
              <Ionicons name="location-outline" size={16} color={theme.accent} />
              <Text style={[styles.suggestionText, { color: theme.text }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </StepLayoutProps>
  );
}

const styles = StyleSheet.create({
  loader: {
    marginTop: 8,
  },
  suggestionsContainer: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  suggestionText: {
    fontSize: 14,
    flex: 1,
  },
});
