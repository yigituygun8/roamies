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
    tables["trip_itineraries"].append(
        {"trip_id": TRIP, "status": "ready", "result": {"explanation": "ok"}}
    )
    response = client.get(URL)
    assert response.status_code == 200
    assert response.json()["explanation"] == "ok"