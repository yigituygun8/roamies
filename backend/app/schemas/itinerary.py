from typing import Literal

from app.schemas.base import CamelModel

ItineraryStatus = Literal["idle", "building", "ready", "failed"]


class ItineraryAcceptedResponse(CamelModel):
    trip_id: str
    status: ItineraryStatus
    generated_at: str | None = None


class ItineraryStopResponse(CamelModel):
    place_id: str
    order: int
    name: str
    category: str | None = None
    lat: float
    lng: float
    opening_hours: str | None = None
    image_url: str | None = None
    is_must: bool
    liked_by_count: int
    total_members: int
    in_majority_plan: bool
    helped_member_names: list[str]
    reason: str


class ItineraryLegResponse(CamelModel):
    from_place_id: str
    to_place_id: str
    distance_meters: int | None = None
    duration_seconds: int | None = None
    geometry: list[tuple[float, float]] | None = None


class ItineraryDayResponse(CamelModel):
    day: int
    date: str | None = None
    total_distance_meters: int | None = None
    total_duration_seconds: int | None = None
    stops: list[ItineraryStopResponse]
    legs: list[ItineraryLegResponse]


class MemberFairnessScoreResponse(CamelModel):
    user_id: str
    name: str
    liked_count: int
    included_count: int


class FairnessSummaryResponse(CamelModel):
    min_satisfaction: float | None = None
    majority_min_satisfaction: float | None = None
    member_scores: list[MemberFairnessScoreResponse]


class UnassignedStopResponse(CamelModel):
    place_id: str
    name: str
    category: str | None = None
    reason: str | None = None


class TripItineraryResponse(CamelModel):
    trip_id: str
    status: ItineraryStatus
    generated_at: str | None = None
    explanation: str | None = None
    fairness_summary: FairnessSummaryResponse | None = None
    days: list[ItineraryDayResponse] = []
    unassigned_stops: list[UnassignedStopResponse] = []
    error: str | None = None
