from datetime import date

from ..schemas.place_dto import PlaceOut
from ..schemas.trip_dto import ItineraryOut, TripCreateIn, TripOut, TripStatus, TripUpdateIn


def derive_status(
    *,
    start_date: date | None,
    end_date: date | None,
    me_finished: bool,
    all_finished: bool,
    has_itinerary: bool,
    generating: bool,
    today: date,
) -> TripStatus:
    """Single source of truth for the home-screen TripStatus."""
    if end_date and end_date < today:
        return "past"
    if has_itinerary:
        return "ready"
    if generating:
        return "building"
    if not start_date:
        return "no-dates"
    if not me_finished:
        return "voting"
    if not all_finished:
        return "waiting"
    return "building"  # everyone done, itinerary not yet generated


def format_date_label(start: date | None, end: date | None) -> str | None:
    """'14-18 May', '28 May-2 Jun', or '14 May' for a single day."""
    if not start or not end:
        return None
    if start == end:
        return f"{start.day} {start:%b}"
    if (start.month, start.year) == (end.month, end.year):
        return f"{start.day}-{end.day} {end:%b}"
    return f"{start.day} {start:%b}-{end.day} {end:%b}"


def initials(name: str) -> str:
    parts = [p for p in name.split() if p]
    return "".join(p[0] for p in parts[:2]).upper() or "?"


class TripService:
    def __init__(self, repo, group_repo, vote_repo):
        self.repo, self.group_repo, self.vote_repo = repo, group_repo, vote_repo

    def list_for_user(self, uid: str, scope: str) -> list[TripOut]: raise NotImplementedError
    def create(self, uid: str, body: TripCreateIn) -> TripOut: raise NotImplementedError
    def get(self, uid: str, trip_id: str) -> TripOut: raise NotImplementedError
    def update(self, uid: str, trip_id: str, body: TripUpdateIn) -> TripOut: raise NotImplementedError
    def delete(self, uid: str, trip_id: str) -> None: raise NotImplementedError
    def list_places(self, uid: str, trip_id: str, unvoted_only: bool) -> list[PlaceOut]: raise NotImplementedError
    def generate_itinerary(self, uid: str, trip_id: str) -> TripOut: raise NotImplementedError
    def get_itinerary(self, uid: str, trip_id: str) -> ItineraryOut: raise NotImplementedError
