from datetime import date as Date
from typing import Literal

from .base_dto import CamelModel

TripStatus = Literal["no-dates", "voting", "waiting", "building", "ready", "past"]


class TripMemberOut(CamelModel):
    id: str
    name: str
    initials: str
    finished_voting: bool


class TripOut(CamelModel):
    """Mirrors the `Trip` interface used by the home screen."""

    id: str
    city: str
    country: str
    date_label: str | None = None
    start_date: Date | None = None
    end_date: Date | None = None
    status: TripStatus
    cover_url: str | None = None  # frontend wraps this as { uri } for expo-image
    members: list[TripMemberOut]
    places_left: int
    group_id: str | None = None


class TripCreateIn(CamelModel):
    city: str
    country: str
    start_date: Date | None = None
    end_date: Date | None = None


class TripUpdateIn(CamelModel):
    start_date: Date | None = None
    end_date: Date | None = None


class ItineraryStopOut(CamelModel):
    place_id: str
    name: str
    start_time: str  # "09:30"
    end_time: str
    travel_minutes_from_previous: int | None = None
    explanation: str | None = None  # LLM "why this stop"


class ItineraryDayOut(CamelModel):
    day_number: int
    date: Date | None = None
    stops: list[ItineraryStopOut]


class ItineraryOut(CamelModel):
    trip_id: str
    summary: str | None = None
    days: list[ItineraryDayOut]
