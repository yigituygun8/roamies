import json

import httpx
import pytest

from app.services.routing import (
    DEFAULT_DIRECTIONS_URL, DEFAULT_MATRIX_URL, DEFAULT_ORS_URL, DEFAULT_OSRM_FOOT_URL,
    OSRM_USER_AGENT, UNREACHABLE, Leg, RoutedLeg, RoutingUnavailable, Stop, build_request,
    clock, fetch_walking_legs, parse_matrix, places_per_day, plan_days, with_start,
)


def linz_stops() -> list[Stop]:
    # Real coordinates from data/places.json. Opening hours are test data, not checked facts.
    return [
        Stop("linz-hauptplatz", 48.3069, 14.2858),
        Stop("linz-lentos", 48.3059, 14.2920, opens=clock("10:00"), closes=clock("18:00")),
        Stop("linz-ars-electronica-center", 48.3243, 14.2865, opens=clock("09:00"), closes=clock("17:00")),
        Stop("linz-poestlingberg-wallfahrtskirche", 48.3207, 14.2673),
        Stop("linz-brucknerhaus", 48.3129, 14.2950, opens=clock("17:00"), closes=clock("22:00")),
    ]


def vienna_stops() -> list[Stop]:
    return [Stop("vie-albertina", 48.2047, 16.3685), Stop("vie-belvedere", 48.1915, 16.3809)]


def fake_matrix(locations):
    """A matrix answer for any locations: 10 minutes between places; place i to j is
    1000 * |i - j| + 100 * j metres, so every leg has its own distance."""
    n = len(locations)
    return {
        "durations": [[0 if i == j else 600 for j in range(n)] for i in range(n)],
        "distances": [[0 if i == j else 1000 * abs(i - j) + 100 * j for j in range(n)] for i in range(n)],
    }


def job(n):
    return {"type": "job", "job": n}


# ORS answer for the 5 Linz places over 2 days: day 1 = 1, 2, 5; day 2 = 3, 4.
ORS_ANSWER = {
    "routes": [
        {"vehicle": 1, "steps": [{"type": "start"}, job(1), job(2), job(5), {"type": "end"}]},
        {"vehicle": 2, "steps": [{"type": "start"}, job(3), job(4), {"type": "end"}]},
    ],
    "unassigned": [],
}


def fake_ors(answer=None, status=200, seen=None, matrix=None, matrix_status=200):
    """A fake ORS: answers the matrix call and the optimisation call. Records requests in `seen`."""
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if seen is not None:
            seen.append({"url": str(request.url), "body": body})
        if "matrix" in str(request.url):
            if matrix_status != 200:
                return httpx.Response(matrix_status, json={"error": "fake error"})
            return httpx.Response(200, json=matrix or fake_matrix(body["locations"]))
        if status != 200:
            return httpx.Response(status, json={"error": "fake error"})
        return httpx.Response(200, json=answer)
    return httpx.MockTransport(handler)


@pytest.fixture(autouse=True)
def no_url_override(monkeypatch):
    monkeypatch.delenv("ORS_URL", raising=False)
    monkeypatch.delenv("ORS_MATRIX_URL", raising=False)
    monkeypatch.delenv("ORS_DIRECTIONS_URL", raising=False)
    monkeypatch.delenv("OSRM_FOOT_URL", raising=False)


# ---------------------------------------------------------------- the walking-time table

def test_1_virtual_start_costs_nothing_so_only_walks_between_places_count():
    seconds = [[0, 300], [300, 0]]
    assert with_start(seconds, n=2, has_real_start=False) == [[0, 300, 0], [300, 0, 0], [0, 0, 0]]


def test_2_a_real_start_keeps_its_own_walking_times():
    seconds = [[0, 300, 120], [300, 0, 240], [120, 240, 0]]   # third row and column = hotel
    assert with_start(seconds, n=2, has_real_start=True) == seconds


def test_3_matrix_times_become_whole_seconds_and_missing_paths_become_unreachable():
    seconds, metres = parse_matrix({"durations": [[0, 12.6], [None, 0]],
                                    "distances": [[0, 900.4], [None, 0]]}, size=2)
    assert seconds == [[0, 13], [UNREACHABLE, 0]]
    assert metres == [[0, 900], [None, 0]]


# ---------------------------------------------------------------- the optimisation request

def test_4_request_sends_the_walking_times_and_one_vehicle_per_day():
    table = with_start(fake_matrix([0] * 5)["durations"], n=5, has_real_start=False)
    body = build_request(linz_stops(), days=2, seconds=table)
    assert body["matrices"] == {"foot-walking": {"durations": table}}
    assert [j["location_index"] for j in body["jobs"]] == [0, 1, 2, 3, 4]
    assert [v["id"] for v in body["vehicles"]] == [1, 2]
    assert all(v["start_index"] == 5 for v in body["vehicles"])    # everyone starts at the start


def test_5_only_places_with_hours_get_a_time_window():
    body = build_request(linz_stops(), days=2, seconds=[[0] * 6] * 6)
    assert "time_windows" not in body["jobs"][0]
    assert body["jobs"][1]["time_windows"] == [[clock("10:00"), clock("18:00")]]


def test_6_no_visit_times_are_sent():
    body = build_request(linz_stops(), days=2, seconds=[[0] * 6] * 6)
    assert all("service" not in j for j in body["jobs"])


def test_7_each_day_has_a_limit_so_places_are_spread():
    assert places_per_day(7, 3) == 3
    assert places_per_day(6, 3) == 2
    body = build_request(linz_stops(), days=2, seconds=[[0] * 6] * 6)
    assert all(v["max_tasks"] == 3 for v in body["vehicles"])     # 5 places, 2 days


# ---------------------------------------------------------------- the calls

def test_8_two_calls_matrix_first_then_optimisation():
    seen = []
    plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(ORS_ANSWER, seen=seen))
    assert [r["url"] for r in seen] == [DEFAULT_MATRIX_URL, DEFAULT_ORS_URL]
    assert seen[0]["body"]["locations"][0] == [14.2858, 48.3069]    # [lon, lat]
    assert len(seen[0]["body"]["locations"]) == 5                    # no start without a hotel
    assert seen[0]["body"]["metrics"] == ["duration", "distance"]


def test_9_without_a_start_the_optimiser_gets_the_virtual_start():
    seen = []
    plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(ORS_ANSWER, seen=seen))
    table = seen[1]["body"]["matrices"]["foot-walking"]["durations"]
    assert len(table) == 6
    assert table[5] == [0] * 6 and all(row[5] == 0 for row in table)


def test_10_a_hotel_start_is_added_to_the_matrix_and_used_every_day():
    seen = []
    answer = {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}]}
    plan_days(vienna_stops(), days=1, api_key="k", start=(16.37, 48.21), transport=fake_ors(answer, seen=seen))
    assert seen[0]["body"]["locations"][-1] == [16.37, 48.21]
    table = seen[1]["body"]["matrices"]["foot-walking"]["durations"]
    assert table[2][0] == 600                                        # real walk from the hotel, not 0
    assert seen[1]["body"]["vehicles"][0]["start_index"] == 2


def test_11_urls_can_be_overridden(monkeypatch):
    seen = []
    monkeypatch.setenv("ORS_URL", "https://example.test/vroom")
    monkeypatch.setenv("ORS_MATRIX_URL", "https://example.test/matrix")
    answer = {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}]}
    plan_days(vienna_stops(), days=1, api_key="k", transport=fake_ors(answer, seen=seen))
    assert [r["url"] for r in seen] == ["https://example.test/matrix", "https://example.test/vroom"]


# ---------------------------------------------------------------- the answer

def test_12_two_day_plan_keeps_the_order_ors_returns():
    plan = plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(ORS_ANSWER))
    assert plan.days[0].place_ids == ("linz-hauptplatz", "linz-lentos", "linz-brucknerhaus")
    assert plan.days[1].place_ids == ("linz-ars-electronica-center", "linz-poestlingberg-wallfahrtskirche")


def test_13_every_leg_has_its_walking_distance_from_the_matrix():
    plan = plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(ORS_ANSWER))
    # fake matrix: place i -> j = 1000 * |i - j| + 100 * j metres (0-based indexes), 600s duration
    assert plan.days[0].legs == (
        Leg("linz-hauptplatz", "linz-lentos", 1100, 600),             # 0 -> 1
        Leg("linz-lentos", "linz-brucknerhaus", 3400, 600),           # 1 -> 4
    )
    assert plan.days[0].distance_m == 4500
    assert plan.days[0].duration_s == 1200
    assert plan.days[1].legs == (Leg("linz-ars-electronica-center", "linz-poestlingberg-wallfahrtskirche", 1300, 600),)
    assert plan.days[1].duration_s == 600


def test_14_a_day_with_one_place_has_no_legs_and_zero_distance():
    answer = {"routes": [{"vehicle": 1, "steps": [job(1)]}, {"vehicle": 2, "steps": [job(2)]}]}
    plan = plan_days(vienna_stops(), days=2, api_key="k", transport=fake_ors(answer))
    assert plan.days[0].legs == () and plan.days[0].distance_m == 0


def test_15_missing_path_gives_an_unknown_distance_not_zero():
    matrix = {"durations": [[0, None], [None, 0]], "distances": [[0, None], [None, 0]]}
    answer = {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}]}
    plan = plan_days(vienna_stops(), days=1, api_key="k", transport=fake_ors(answer, matrix=matrix))
    assert plan.days[0].legs == (Leg("vie-albertina", "vie-belvedere", None),)
    assert plan.days[0].distance_m is None


def test_16_a_day_ors_leaves_out_is_still_in_the_plan():
    answer = {"routes": [{"vehicle": 1, "steps": [job(1), job(2)]}], "unassigned": []}
    plan = plan_days(vienna_stops(), days=2, api_key="k", transport=fake_ors(answer))
    assert [d.day for d in plan.days] == [1, 2]
    assert plan.days[1].place_ids == ()


def test_17_place_ors_cannot_fit_is_reported_as_unassigned():
    answer = {
        "routes": [{"vehicle": 1, "steps": [job(1), job(2)]}, {"vehicle": 2, "steps": [job(3), job(4)]}],
        "unassigned": [{"id": 5, "type": "job"}],
    }
    plan = plan_days(linz_stops(), days=2, api_key="k", transport=fake_ors(answer))
    assert plan.unassigned == ("linz-brucknerhaus",)
    placed = sorted([p for d in plan.days for p in d.place_ids] + list(plan.unassigned))
    assert placed == sorted(s.place_id for s in linz_stops())    # nothing lost, nothing doubled


# ---------------------------------------------------------------- failures

def test_18_no_key_raises_and_never_calls_the_api():
    def must_not_be_called(request):
        raise AssertionError("no key, so no API call")

    with pytest.raises(RoutingUnavailable, match="ORS_API_KEY"):
        plan_days(linz_stops(), days=2, api_key="", transport=httpx.MockTransport(must_not_be_called))


@pytest.mark.parametrize("transport", [
    fake_ors(status=500),
    fake_ors(status=403),
    fake_ors({"nope": 1}),
    fake_ors({"routes": [{"vehicle": 9, "steps": []}]}),                    # a day we never asked for
    fake_ors(ORS_ANSWER, matrix_status=500),                                # matrix call fails
    fake_ors(ORS_ANSWER, matrix={"durations": [[0]], "distances": [[0]]}),  # matrix has the wrong size
    fake_ors(ORS_ANSWER, matrix={"durations": fake_matrix([0] * 5)["durations"]}),  # no distances
])
def test_19_bad_answers_raise_routing_unavailable(transport):
    with pytest.raises(RoutingUnavailable):
        plan_days(linz_stops(), days=2, api_key="k", transport=transport)


def test_20_timeout_raises_routing_unavailable():
    def slow(request):
        raise httpx.ReadTimeout("took too long", request=request)

    with pytest.raises(RoutingUnavailable):
        plan_days(linz_stops(), days=2, api_key="k", transport=httpx.MockTransport(slow))


# ---------------------------------------------------------------- edges

def test_21_more_days_than_places_is_capped():
    seen = []
    answer = {"routes": [{"vehicle": 1, "steps": [job(1)]}, {"vehicle": 2, "steps": [job(2)]}]}
    plan = plan_days(vienna_stops(), days=5, api_key="k", transport=fake_ors(answer, seen=seen))
    assert len(seen[1]["body"]["vehicles"]) == 2
    assert len(plan.days) == 2


def test_22_no_places_gives_an_empty_plan_without_calling_the_api():
    def must_not_be_called(request):
        raise AssertionError("no places, so no API call")

    plan = plan_days([], days=2, api_key="k", transport=httpx.MockTransport(must_not_be_called))
    assert plan.days == () and plan.unassigned == ()


# ---------------------------------------------------------------- street-following walking geometry

def test_23_fetch_walking_legs_parses_ors_directions_geojson():
    seen = []
    stops = linz_stops()[:3]
    ors_geojson = {
        "features": [
            {
                "geometry": {
                    "coordinates": [
                        [14.2858, 48.3069],
                        [14.2858, 48.3069],  # duplicate point should be deduped
                        [14.2890, 48.3064],
                        [14.2920, 48.3059],
                        [14.2901, 48.3150],
                        [14.2865, 48.3243],
                    ]
                },
                "properties": {
                    "way_points": [0, 3, 5],
                    "segments": [
                        {"distance": 512.6, "duration": 390.2},
                        {"distance": 2140.4, "duration": 1620.8},
                    ],
                },
            }
        ]
    }

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), json.loads(request.content), request.headers.get("Authorization")))
        return httpx.Response(200, json=ors_geojson)

    legs = fetch_walking_legs(stops, api_key="secret-ors", transport=httpx.MockTransport(handler))
    assert len(seen) == 1
    assert seen[0][0] == DEFAULT_DIRECTIONS_URL
    assert seen[0][1]["instructions"] is False
    assert seen[0][2] == "secret-ors"
    assert legs == [
        RoutedLeg(
            distance_m=513,
            duration_s=390,
            geometry=((48.3069, 14.2858), (48.3064, 14.289), (48.3059, 14.292)),
        ),
        RoutedLeg(
            distance_m=2140,
            duration_s=1621,
            geometry=((48.3059, 14.292), (48.315, 14.2901), (48.3243, 14.2865)),
        ),
    ]


def test_24_fetch_walking_legs_uses_osrm_when_no_key_or_ors_fails():
    seen = []
    stops = linz_stops()[:3]
    osrm_answer = {
        "code": "Ok",
        "routes": [
            {
                "legs": [
                    {
                        "distance": 540.4,
                        "duration": 410.7,
                        "steps": [
                            {"geometry": {"coordinates": [[14.2858, 48.3069], [14.2890, 48.3064]]}},
                            {"geometry": {"coordinates": [[14.2890, 48.3064], [14.2920, 48.3059]]}},
                        ],
                    },
                    {
                        "distance": 2180.2,
                        "duration": 1650.1,
                        "steps": [
                            {"geometry": {"coordinates": [[14.2920, 48.3059], [14.2865, 48.3243]]}},
                        ],
                    },
                ]
            }
        ],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers.get("User-Agent")))
        if str(request.url) == DEFAULT_DIRECTIONS_URL:
            return httpx.Response(500, json={"error": "ors down"})
        return httpx.Response(200, json=osrm_answer)

    # No ORS key -> goes straight to OSRM
    legs_no_key = fetch_walking_legs(stops, api_key="", transport=httpx.MockTransport(handler))
    assert len(seen) == 1
    assert seen[0][0].startswith(DEFAULT_OSRM_FOOT_URL)
    assert "overview=full" in seen[0][0]
    assert "geometries=geojson" in seen[0][0]
    assert "steps=true" in seen[0][0]
    assert seen[0][1] == OSRM_USER_AGENT
    assert legs_no_key == [
        RoutedLeg(
            distance_m=540,
            duration_s=411,
            geometry=((48.3069, 14.2858), (48.3064, 14.289), (48.3059, 14.292)),
        ),
        RoutedLeg(
            distance_m=2180,
            duration_s=1650,
            geometry=((48.3059, 14.292), (48.3243, 14.2865)),
        ),
    ]

    # ORS returns 500 -> falls back to OSRM
    seen.clear()
    legs_fallback = fetch_walking_legs(stops, api_key="k", transport=httpx.MockTransport(handler))
    assert len(seen) == 2
    assert seen[0][0] == DEFAULT_DIRECTIONS_URL
    assert seen[1][0].startswith(DEFAULT_OSRM_FOOT_URL)
    assert legs_fallback == legs_no_key


def test_25_fetch_walking_legs_returns_none_when_all_providers_fail():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "unavailable"})

    assert fetch_walking_legs(vienna_stops(), api_key="k", transport=httpx.MockTransport(handler)) is None


def test_26_fetch_walking_legs_skips_network_for_fewer_than_two_stops():
    def must_not_be_called(request):
        raise AssertionError("should not call routing API for < 2 stops")

    transport = httpx.MockTransport(must_not_be_called)
    assert fetch_walking_legs([], api_key="k", transport=transport) == []
    assert fetch_walking_legs(vienna_stops()[:1], api_key="k", transport=transport) == []