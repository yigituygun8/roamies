from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.auth import get_current_user_id
from app.main import app
from app.routers import itinerary

TRIP = "11111111-1111-1111-1111-111111111111"
URL = f"/trips/{TRIP}/itinerary"
client = TestClient(app)


class Query:
    def __init__(self, rows):
        self.rows = rows

    def select(self, *_):
        return self

    def eq(self, column, value):
        return Query([r for r in self.rows if r.get(column) == value])

    def limit(self, _):
        return self

    def execute(self):
        return SimpleNamespace(data=self.rows)


@pytest.fixture
def tables(monkeypatch):
    data = {
        "trips": [{"id": TRIP}],
        "trip_members": [{"trip_id": TRIP, "user_id": "u_1"}],
        "trip_itineraries": [],
    }
    db = SimpleNamespace(table=lambda name: Query(data[name]))
    monkeypatch.setattr(itinerary, "get_supabase_admin_client", lambda: db)
    app.dependency_overrides[get_current_user_id] = lambda: "u_1"
    yield data
    app.dependency_overrides.clear()


def test_no_token(tables):
    app.dependency_overrides.clear()
    assert client.get(URL).status_code == 401


def test_bad_trip_id(tables):
    assert client.get("/trips/abc/itinerary").status_code == 404


def test_unknown_trip(tables):
    tables["trips"].clear()
    assert client.get(URL).status_code == 404


def test_not_member(tables):
    tables["trip_members"].clear()
    assert client.get(URL).status_code == 403


def test_not_generated(tables):
    assert client.get(URL).status_code == 404


def test_ready(tables):
    tables["trip_itineraries"].append({
        "trip_id": TRIP,
        "status": "ready",
        "generated_at": "2027-05-01T12:00:00+00:00",
        "error": None,
        "result": {
            "explanation": "ok",
            "fairnessSummary": {
                "minSatisfaction": 1.0,
                "majorityMinSatisfaction": 1.0,
                "memberScores": [
                    {"userId": "u_1", "name": "Ana", "likedCount": 1, "includedCount": 1}
                ],
            },
            "days": [
                {
                    "day": 1,
                    "date": "2027-05-14",
                    "totalDistanceMeters": 500,
                    "totalDurationSeconds": 360,
                    "stops": [
                        {
                            "placeId": "p1",
                            "order": 1,
                            "name": "Dom",
                            "category": "landmark",
                            "lat": 48.2,
                            "lng": 16.3,
                            "openingHours": None,
                            "imageUrl": None,
                            "isMust": True,
                            "likedByCount": 0,
                            "totalMembers": 1,
                            "inMajorityPlan": True,
                            "helpedMemberNames": [],
                            "reason": "Added as a must-visit.",
                        }
                    ],
                    "legs": [
                        {
                            "fromPlaceId": "p1",
                            "toPlaceId": "p2",
                            "distanceMeters": 500,
                            "durationSeconds": 360,
                            "geometry": None,
                        }
                    ],
                }
            ],
            "unassignedStops": [
                {"placeId": "p3", "name": "Cafe", "category": "food", "reason": "Full"}
            ],
        },
    })
    response = client.get(URL)
    assert response.status_code == 200
    body = response.json()
    assert body["tripId"] == TRIP
    assert body["status"] == "ready"
    assert body["generatedAt"] == "2027-05-01T12:00:00+00:00"
    assert body["explanation"] == "ok"
    assert body["fairnessSummary"]["minSatisfaction"] == 1.0
    assert body["days"][0]["totalDurationSeconds"] == 360
    assert body["days"][0]["legs"][0]["durationSeconds"] == 360
    assert body["unassignedStops"] == [
        {"placeId": "p3", "name": "Cafe", "category": "food", "reason": "Full"}
    ]
    assert body["error"] is None


def test_building_returns_empty_lists(tables):
    tables["trip_itineraries"].append({"trip_id": TRIP, "status": "building"})
    response = client.get(URL)
    assert response.status_code == 200
    assert response.json() == {
        "tripId": TRIP,
        "status": "building",
        "generatedAt": None,
        "explanation": None,
        "fairnessSummary": None,
        "days": [],
        "unassignedStops": [],
        "error": None,
    }