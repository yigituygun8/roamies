export type TripActivityEventType =
  | 'trip_dates_updated'
  | 'place_added'
  | 'place_removed'
  | 'member_joined'
  | 'voting_finished'
  | 'itinerary_ready';

export interface TripActivityMetadata {
  start_date?: string | null;
  end_date?: string | null;
  previous_start_date?: string | null;
  previous_end_date?: string | null;
  place_id?: string;
  place_name?: string;
  is_must?: boolean;
  role?: string;
  votes_count?: number;
  [key: string]: unknown;
}

export interface TripActivityItem {
  id: string;
  tripId: string;
  tripName: string;
  tripCity: string;
  tripCoverUrl: string | null;
  actorId: string | null;
  actorName: string;
  actorAvatarUrl: string | null;
  eventType: TripActivityEventType;
  metadata: TripActivityMetadata;
  createdAt: string;
}