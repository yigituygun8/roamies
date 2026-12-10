import json

import httpx
import pytest

from app.services.routing import (
    DEFAULT_ORS_URL, RoutingUnavailable, Stop, build_request, clock, places_per_day,
    plan_days, trip_centre,
)


def linz_stops() -> list[Stop]:
    # Real coordinates from data/places.json. Opening hours are test data, not checked facts.
    return [
        Stop("linz-hauptplatz", 48.3069, 14.2858),
        Stop("linz-lentos", 48.3059, 14.2920, opens=clock("10:00"), closes=clock("18:00")),
        Stop("linz-ars-electronica-center", 48.3243, 14.2865,
             opens=clock("09:00"), closes=clock("17:00")),
        Stop("linz-poestlingberg-wallfahrtskirche", 48.3207, 14.2673),
        Stop("linz-brucknerhaus", 48.3129, 14.2950, opens=clock("17:00"), closes=clock("22:00")),
    ]


def vienna_stops() -> list[Stop]:
    return [
        Stop("vie-albertina", 48.2047, 16.3685),
        Stop("vie-belvedere", 48.1915, 16.3809),
    ]


def job(n, arrival=None):
    step = {"type": "job", "job": n}
    if arrival is not None:
        step["arrival"] = arrival
    return step


# ORS answer for the 5 Linz places over 2 days: day 1 = 1, 2, 5; day 2 = 3, 4.
ORS_ANSWER = {
    "routes": [
        {"vehicle": 1, "duration": 5400, "distance": 6100, "steps": [
            {"type": "start"}, job(1, 32400), job(2, 36000), job(5, 61200), {"type": "end"}]},
        {"vehicle": 2, "duration": 4200, "distance": 7900, "steps": [
            {"type": "start"}, job(3, 33000), job(4, 40000), {"type": "end"}]},
    ],
    "unassigned": [],
}


def fake_ors(answer=None, status=200, seen=None):
    """A fake ORS server. Records each request (url and body) in `seen`."""
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append({"url": str(request.url), "body": json.loads(request.content)})
        if status != 200:
            return httpx.Response(status, json={"error": "fake error"})
        return httpx.Response(200, json=answer)
    return httpx.MockTransport(handler)


@pytest.fixture(autouse=True)
def no_url_override(monkeypatch):
    monkeypatch.delenv("ORS_URL", raising=False)


# ---------------------------------------------------------------- the request

def test_1_request_uses_lon_lat_and_one_vehicle_per_day():
    body = build_request(linz_stops(), days=2, start=(14.0, 48.0))
    assert body["jobs"][0]["location"] == [14.2858, 48.3069]    # [lon, lat]
    assert [v["id"] for v in body["vehicles"]] == [1, 2]


def test_2_only_places_with_hours_get_a_time_window():
    body = build_request(linz_stops(), days=2, start=(14.0, 48.0))
    assert "time_windows" not in body["jobs"][0]
    assert body["jobs"][1]["time_windows"] == [[clock("10:00"), clock("18:00")]]


def test_3_ors_is_not_told_how_long_visits_take():
    body = build_request(linz_stops(), days=2, start=(14.0, 48.0))
    assert all("service" not in job for job in body["jobs"])


def test_4_each_day_has_a_limit_so_places_are_spread():
    assert places_per_day(7, 3) == 3
    assert places_per_day(6, 3) == 2
    body = build_request(linz_stops(), days=2, start=(14.0, 48.0))
    assert all(v["max_tasks"] == 3 for v in body["vehicles"])   # 5 places, 2 days


def test_5_days_start_in_the_trips_own_city():
    seen = []
    plan_days(vienna_stops(), days=1, api_key="k", transport=fake_ors(
        {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}]}, seen=seen))
    lon, lat = seen[0]["body"]["vehicles"][0]["start"]
    assert 16.36 < lon < 16.39 and 48.19 < lat < 48.21        # Vienna, not Linz
    assert trip_centre(vienna_stops()) == pytest.approx((16.3747, 48.1981))


def test_6_a_given_start_point_is_used():
    seen = []
    plan_days(vienna_stops(), days=1, api_key="k", start=(16.37, 48.21), transport=fake_ors(
        {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}]}, seen=seen))
    assert seen[0]["body"]["vehicles"][0]["start"] == [16.37, 48.21]


def test_7_new_heigit_url_is_used_and_can_be_overridden(monkeypatch):
    seen = []
    answer = {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}]}
    plan_days(vienna_stops(), days=1, api_key="k", transport=fake_ors(answer, seen=seen))
    assert seen[0]["url"] == DEFAULT_ORS_URL
    assert "api.heigit.org" in DEFAULT_ORS_URL

    monkeypatch.setenv("ORS_URL", "https://example.test/optimization")
    plan_days(vienna_stops(), days=1, api_key="k", transport=fake_ors(answer, seen=seen))
    assert seen[1]["url"] == "https://example.test/optimization"


# ---------------------------------------------------------------- the answer

def test_8_two_day_plan_keeps_the_order_ors_returns():
    plan = plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(ORS_ANSWER))
    assert plan.days[0].place_ids == ("linz-hauptplatz", "linz-lentos", "linz-brucknerhaus")
    assert plan.days[1].place_ids == ("linz-ars-electronica-center", "linz-poestlingberg-wallfahrtskirche")
    assert plan.days[0].distance_m == 6100


def test_9_a_day_ors_leaves_out_is_still_in_the_plan():
    answer = {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}], "unassigned": []}
    plan = plan_days(vienna_stops(), days=2, api_key="k", transport=fake_ors(answer))
    assert [d.day for d in plan.days] == [1, 2]
    assert plan.days[1].place_ids == ()


def test_10_place_ors_cannot_fit_is_reported_as_unassigned():
    answer = {
        "routes": [{"vehicle": 1, "steps": [job(1), job(2)]}, {"vehicle": 2, "steps": [job(3), job(4)]}],
        "unassigned": [{"id": 5, "type": "job"}],
    }
    plan = plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(answer))
    assert plan.unassigned == ("linz-brucknerhaus",)
    placed = sorted([p for d in plan.days for p in d.place_ids] + list(plan.unassigned))
    assert placed == sorted(s.place_id for s in linz_stops())   # nothing lost, nothing doubled


# ---------------------------------------------------------------- failures

def test_11_no_key_raises_and_never_calls_the_api():
    def must_not_be_called(request):
        raise AssertionError("no key, so no API call")

    with pytest.raises(RoutingUnavailable, match="ORS_API_KEY"):
        plan_days(linz_stops(), days=2, api_key="", transport=httpx.MockTransport(must_not_be_called))


@pytest.mark.parametrize("transport", [
    fake_ors(status=500),
    fake_ors(status=403),
    fake_ors({"nope": 1}),
    fake_ors({"routes": [{"vehicle": 9, "steps": []}]}),          # a day we never asked for
])
def test_12_bad_answers_raise_routing_unavailable(transport):
    with pytest.raises(RoutingUnavailable):
        plan_days(linz_stops(), days=2, api_key="k", transport=transport)


def test_13_timeout_raises_routing_unavailable():
    def slow(request):
        raise httpx.ReadTimeout("took too long", request=request)

    with pytest.raises(RoutingUnavailable):
        plan_days(linz_stops(), days=2, api_key="k", transport=httpx.MockTransport(slow))


# ---------------------------------------------------------------- edges

def test_14_more_days_than_places_is_capped():
    seen = []
    answer = {"routes": [{"vehicle": 1, "steps": [job(1)]}, {"vehicle": 2, "steps": [job(2)]}]}
    plan = plan_days(vienna_stops(), days=5, api_key="k", transport=fake_ors(answer, seen=seen))
    assert len(seen[0]["body"]["vehicles"]) == 2
    assert len(plan.days) == 2


def test_15_no_places_gives_an_empty_plan_without_calling_the_api():
    def must_not_be_called(request):
        raise AssertionError("no places, so no API call")

    plan = plan_days([], days=2, api_key="k", transport=httpx.MockTransport(must_not_be_called))
    assert plan.days == () and plan.unassigned == ()