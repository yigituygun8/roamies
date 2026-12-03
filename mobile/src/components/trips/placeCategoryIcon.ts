import { Ionicons } from '@expo/vector-icons';

import type { PlaceCategory } from '@/types/place';

type IconName = keyof typeof Ionicons.glyphMap;

/** One icon per place category, shared by the lobby rows and the swipe card. */
export const PLACE_CATEGORY_ICONS: Record<PlaceCategory, IconName> = {
  landmark: 'location-outline',
  museum: 'business-outline',
  food: 'restaurant-outline',
  park: 'leaf-outline',
  viewpoint: 'eye-outline',
  activity: 'walk-outline',
};
