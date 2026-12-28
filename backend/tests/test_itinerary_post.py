from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.auth import get_current_user_id
from app.main import app
from app.routers import itinerary
from app.services import itinerary_service
from app.services.routing import DayRoute, RoutePlan, RoutingUnavailable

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
        "trip_places": [{"trip_id": TRIP, "place_id": "p1", "is_must": True}],
        "votes": [{"trip_id": TRIP, "user_id": "u_1", "place_id": "p1", "liked": True}],
        "places": [{"id": "p1", "name": "Dom", "category": "landmark", "lat": 48.2, "lng": 16.3}],
        "profiles": [{"id": "u_1", "full_name": "Ana"}],
        "trip_itineraries": [],
    }
    db = SimpleNamespace(table=lambda name: Query(data[name]))
    monkeypatch.setattr(itinerary, "get_supabase_admin_client", lambda: db)
    monkeypatch.setattr(itinerary_service, "make_client", lambda *_: None)
    monkeypatch.setattr(
        itinerary_service, "plan_days",
        lambda *_, **__: RoutePlan(days=(DayRoute(1, ("p1",)),), unassigned=()),
    )
    app.dependency_overrides[get_current_user_id] = lambda: "u_1"
    yield data
    app.dependency_overrides.clear()


def test_not_admin(tables):
    tables["trip_members"][0]["role"] = "member"
    assert client.post(URL).status_code == 403


def test_missing_dates(tables):
    tables["trips"][0]["start_date"] = None
    assert client.post(URL).status_code == 409


def test_not_all_voted(tables):
    tables["votes"].clear()
    assert client.post(URL).status_code == 409


def test_builds_itinerary(tables):
    assert client.post(URL).status_code == 202
    row = tables["trip_itineraries"][0]
    assert row["status"] == "ready"
    assert len(row["result"]["days"]) == 2
    assert row["result"]["days"][0]["stops"][0]["isMust"] is True


def test_routing_failure(tables, monkeypatch):
    def broken(*_, **__):
        raise RoutingUnavailable("down")

    monkeypatch.setattr(itinerary_service, "plan_days", broken)
    assert client.post(URL).status_code == 202
    assert tables["trip_itineraries"][0]["status"] == "failed"