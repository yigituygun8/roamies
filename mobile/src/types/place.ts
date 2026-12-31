export type PlaceCategory =
  | 'museum'
  | 'landmark'
  | 'food'
  | 'park'
  | 'viewpoint'
  | 'activity';

export interface Place {
  id: string;
  city: string;
  name: string;
  category: PlaceCategory | null;
  lat: number;
  lng: number;
  openingHours: string | null;
  description: string | null;
  imageUrl: string | null;
  imageCredit: string | null;
}

export interface PlaceVoter {
  userId: string;
  username: string | null;
  fullName: string;
  avatarUrl: string | null;
  liked: boolean;
}

export interface PlaceWithVote extends Place {
  /** Current user's vote: true = liked, false = passed, null = not voted yet */
  userVote: boolean | null;
  /** Raw group likes count (only populated/shown in revealed mode) */
  groupLikes: number | null;
  /** Total members in the trip for ratio display */
  groupTotal: number;
  /** Individual votes per member (populated only after itinerary is ready or trip is past) */
  voters: PlaceVoter[] | null;
}

export interface LobbyCta {
  label: string;
  action: 'swipe' | 'modify' | 'itinerary' | 'none';
  disabled: boolean;
}
