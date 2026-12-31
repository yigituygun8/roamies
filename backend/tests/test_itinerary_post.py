from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.auth import get_current_user_id
from app.main import app
from app.routers import itinerary
from app.services import itinerary_service
from app.services.routing import DayRoute, Leg, RoutedLeg, RoutePlan, RoutingUnavailable

TRIP = "11111111-1111-1111-1111-111111111111"
URL = f"/trips/{TRIP}/itinerary"
client = TestClient(app)


class Query:
    def __init__(self, rows, found=None):
        self.rows = rows
        self.found = rows if found is None else found

    def select(self, *_):
        return self

    def eq(self, column, value):
        return Query(self.rows, [r for r in self.found if r.get(column) == value])

    def in_(self, column, values):
        allowed = set(values)
        return Query(self.rows, [r for r in self.found if r.get(column) in allowed])

    def upsert(self, row):
        self.rows[:] = [row]
        return self

    def execute(self):
        return SimpleNamespace(data=self.found)


@pytest.fixture
def tables(monkeypatch):
    data = {
        "trips": [{"id": TRIP, "city": "Vienna",
                   "start_date": "2027-05-14", "end_date": "2027-05-15"}],
        "trip_members": [{"trip_id": TRIP, "user_id": "u_1", "role": "admin"}],
        "trip_places": [
            {"trip_id": TRIP, "place_id": "p_must", "is_must": True},
            {"trip_id": TRIP, "place_id": "p_vote", "is_must": False},
        ],
        # Realistic votes: only votable (non-must) places are voted on.
        "votes": [{"trip_id": TRIP, "user_id": "u_1", "place_id": "p_vote", "liked": True}],
        "places": [
            {"id": "p_must", "name": "Dom", "category": "landmark", "lat": 48.2085, "lng": 16.3731},
            {"id": "p_vote", "name": "Albertina", "category": "museum", "lat": 48.2047, "lng": 16.3685},
            {"id": "p_extra", "name": "Naschmarkt", "category": "food", "lat": 48.1987, "lng": 16.3635},
        ],
        "profiles": [{"id": "u_1", "full_name": "Ana"}],
        "trip_itineraries": [],
    }
    db = SimpleNamespace(table=lambda name: Query(data[name]))
    monkeypatch.setattr(itinerary, "get_supabase_admin_client", lambda: db)
    monkeypatch.setattr(itinerary_service, "make_client", lambda *_: None)
    monkeypatch.setattr(itinerary_service, "fetch_walking_legs", lambda *_, **__: None)
    monkeypatch.setattr(itinerary_service, "OSRM_PACING_SECONDS", 0)
    monkeypatch.setattr(
        itinerary_service,
        "plan_days",
        lambda *_, **__: RoutePlan(
            days=(
                DayRoute(
                    1,
                    ("p_must", "p_vote"),
                    (Leg("p_must", "p_vote", 620, 480),),
                ),
            ),
            unassigned=(),
        ),
    )
    app.dependency_overrides[get_current_user_id] = lambda: "u_1"
    yield data
    app.dependency_overrides.clear()


def test_post_no_token(tables):
    app.dependency_overrides.clear()
    assert client.post(URL).status_code == 401


def test_post_bad_trip_id(tables):
    assert client.post("/trips/not-a-uuid/itinerary").status_code == 404


def test_post_unknown_trip(tables):
    tables["trips"].clear()
    assert client.post(URL).status_code == 404


def test_not_admin(tables):
    tables["trip_members"][0]["role"] = "member"
    assert client.post(URL).status_code == 403


def test_missing_dates(tables):
    tables["trips"][0]["start_date"] = None
    assert client.post(URL).status_code == 409


def test_invalid_date_range(tables):
    tables["trips"][0]["start_date"] = "2027-05-20"
    tables["trips"][0]["end_date"] = "2027-05-15"
    assert client.post(URL).status_code == 409


def test_past_trip_rejected(tables):
    tables["trips"][0]["start_date"] = "2020-05-14"
    tables["trips"][0]["end_date"] = "2020-05-15"
    assert client.post(URL).status_code == 409


def test_no_places_rejected(tables):
    tables["trip_places"].clear()
    tables["votes"].clear()
    assert client.post(URL).status_code == 409


def test_not_all_voted(tables):
    tables["votes"].clear()
    assert client.post(URL).status_code == 409


def test_no_positive_votes_without_must_places_rejected(tables):
    tables["trip_places"] = [{"trip_id": TRIP, "place_id": "p_vote", "is_must": False}]
    tables["votes"] = [{"trip_id": TRIP, "user_id": "u_1", "place_id": "p_vote", "liked": False}]
    assert client.post(URL).status_code == 409


def test_all_must_trip_builds_without_votes(tables, monkeypatch):
    tables["trip_places"] = [{"trip_id": TRIP, "place_id": "p_must", "is_must": True}]
    tables["votes"].clear()
    monkeypatch.setattr(
        itinerary_service,
        "plan_days",
        lambda *_, **__: RoutePlan(days=(DayRoute(1, ("p_must",), ()),), unassigned=()),
    )
    res = client.post(URL)
    assert res.status_code == 202
    assert res.json() == {"tripId": TRIP, "status": "building", "generatedAt": None}
    row = tables["trip_itineraries"][0]
    assert row["status"] == "ready"
    assert row["result"]["fairnessSummary"]["minSatisfaction"] is None


def test_builds_mixed_must_and_votable_without_votes_on_must(tables):
    assert client.post(URL).status_code == 202
    row = tables["trip_itineraries"][0]
    assert row["status"] == "ready"
    day1 = row["result"]["days"][0]
    assert len(row["result"]["days"]) == 2
    assert day1["stops"][0]["isMust"] is True
    assert day1["stops"][1]["placeId"] == "p_vote"
    assert day1["totalDistanceMeters"] == 620
    assert day1["totalDurationSeconds"] == 480
    assert day1["legs"][0]["durationSeconds"] == 480
    # Empty LLM key falls back to concise template explanation without day-by-day recaps
    assert "Day 1:" not in row["result"]["explanation"]
    assert "2 stops" in row["result"]["explanation"]
    assert "Ana" in row["result"]["explanation"]


def test_routing_unavailable_falls_back_to_haversine(tables, monkeypatch):
    def broken(*_, **__):
        raise RoutingUnavailable("ORS down")

    monkeypatch.setattr(itinerary_service, "plan_days", broken)
    tables["trip_places"].append({"trip_id": TRIP, "place_id": "p_extra", "is_must": False})
    tables["votes"].append({"trip_id": TRIP, "user_id": "u_1", "place_id": "p_extra", "liked": True})

    res = client.post(URL)
    assert res.status_code == 202
    row = tables["trip_itineraries"][0]
    assert row["status"] == "ready"
    days = row["result"]["days"]
    assert len(days) == 2
    placed = [s["placeId"] for d in days for s in d["stops"]]
    assert sorted(placed) == ["p_extra", "p_must", "p_vote"]
    day_with_two = next(d for d in days if len(d["stops"]) == 2)
    assert day_with_two["totalDistanceMeters"] > 0
    assert day_with_two["totalDurationSeconds"] >= 60
    assert day_with_two["legs"][0]["distanceMeters"] > 0
    assert day_with_two["legs"][0]["durationSeconds"] >= 60


def test_routed_geometry_replaces_haversine_estimates(tables, monkeypatch):
    def broken(*_, **__):
        raise RoutingUnavailable("ORS matrix down")

    sample_geometry = ((48.2085, 16.3731), (48.2066, 16.3708), (48.2047, 16.3685))
    monkeypatch.setattr(itinerary_service, "plan_days", broken)
    monkeypatch.setattr(
        itinerary_service,
        "fetch_walking_legs",
        lambda *_, **__: [RoutedLeg(distance_m=742, duration_s=555, geometry=sample_geometry)],
    )
    tables["trips"][0]["start_date"] = "2027-05-14"
    tables["trips"][0]["end_date"] = "2027-05-14"

    res = client.post(URL)
    assert res.status_code == 202
    day1 = tables["trip_itineraries"][0]["result"]["days"][0]
    assert day1["totalDistanceMeters"] == 742
    assert day1["totalDurationSeconds"] == 555
    assert day1["legs"][0]["distanceMeters"] == 742
    assert day1["legs"][0]["durationSeconds"] == 555
    assert day1["legs"][0]["geometry"] == [
        [48.2085, 16.3731],
        [48.2066, 16.3708],
        [48.2047, 16.3685],
    ]


def test_unassigned_stops_match_contract(tables, monkeypatch):
    monkeypatch.setattr(
        itinerary_service,
        "plan_days",
        lambda *_, **__: RoutePlan(
            days=(DayRoute(1, ("p_must",), ()),),
            unassigned=("p_vote",),
        ),
    )
    assert client.post(URL).status_code == 202
    unassigned = tables["trip_itineraries"][0]["result"]["unassignedStops"]
    assert unassigned == [
        {
            "placeId": "p_vote",
            "name": "Albertina",
            "category": "museum",
            "reason": "Could not fit into the trip schedule.",
        }
    ]


def test_stray_vote_on_must_place_ignored_in_fairness(tables):
    tables["votes"].append({"trip_id": TRIP, "user_id": "u_1", "place_id": "p_must", "liked": True})
    assert client.post(URL).status_code == 202
    score = tables["trip_itineraries"][0]["result"]["fairnessSummary"]["memberScores"][0]
    assert score["likedCount"] == 1
    assert score["includedCount"] == 1


def test_already_building_is_idempotent(tables, monkeypatch):
    calls = []
    monkeypatch.setattr(itinerary_service, "generate", lambda *args: calls.append(args))
    tables["trip_itineraries"].append({
        "trip_id": TRIP,
        "status": "building",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    })
    assert client.post(URL).status_code == 202
    assert calls == []


def test_stale_building_restarts_generation(tables, monkeypatch):
    calls = []
    monkeypatch.setattr(itinerary_service, "generate", lambda *args: calls.append(args))
    tables["trip_itineraries"].append({
        "trip_id": TRIP,
        "status": "building",
        "updated_at": (datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat(),
    })
    assert client.post(URL).status_code == 202
    assert len(calls) == 1
