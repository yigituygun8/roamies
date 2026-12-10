"""Order each trip day with the openrouteservice (ORS) optimisation API. ORS is the only router.

Flow:
1. One ORS "job" per place: its location, and its opening hours as a time window when we
   know them.
2. One ORS "vehicle" per trip day: the day's hours, the start point, and a limit on how
   many places fit in one day (so ORS can't put everything on day 1).
3. ORS returns, for each day, the order of its places.

ORS only orders the places and splits them over the days. We don't send visit lengths, so
ORS treats each visit as taking no time, and we don't use its arrival times.

If ORS can't give a plan (no key, network, server error, bad answer), we raise
RoutingUnavailable. The caller (the itinerary endpoint) marks the itinerary as failed.

Things to know about ORS:
- coordinates are [longitude, latitude]
- all times are seconds since midnight in this file
- the API key comes from the ORS_API_KEY environment variable, never from code
"""
from __future__ import annotations

import logging
import math
import os
from dataclasses import dataclass

import httpx

log = logging.getLogger("roamies.routing")

# api.openrouteservice.org was switched off on 28 Sep 2026. The URL can be overridden with ORS_URL.
DEFAULT_ORS_URL = "https://api.heigit.org/openrouteservice/optimization"
PROFILE = "foot-walking"
DAY_START = 9 * 3600      # 09:00
DAY_END = 20 * 3600       # 20:00
TIMEOUT_SECONDS = 20.0


class RoutingUnavailable(Exception):
    """ORS could not give a plan. The caller should mark the itinerary as failed."""


@dataclass(frozen=True)
class Stop:
    place_id: str
    lat: float
    lon: float                  # same name as the places table (B3)
    opens: int | None = None    # seconds since midnight; None = opening hours unknown
    closes: int | None = None


@dataclass(frozen=True)
class DayRoute:
    day: int
    place_ids: tuple[str, ...]  # in visiting order
    distance_m: int | None = None


@dataclass(frozen=True)
class RoutePlan:
    days: tuple[DayRoute, ...]    # always one entry per trip day, in order, even if a day is empty
    unassigned: tuple[str, ...]   # places ORS could not fit into any day


# ---------------------------------------------------------------- small helpers

def clock(text: str) -> int:
    """'10:30' -> 37800 seconds since midnight."""
    hours, minutes = text.split(":")
    return int(hours) * 3600 + int(minutes) * 60


def trip_centre(stops: list[Stop]) -> tuple[float, float]:
    """Start point of each day: the middle of the trip's places, as [lon, lat]."""
    lon = sum(s.lon for s in stops) / len(stops)
    lat = sum(s.lat for s in stops) / len(stops)
    return (lon, lat)


def places_per_day(stops: int, days: int) -> int:
    """At most this many places per day, so the trip is spread evenly (7 places, 3 days -> 3)."""
    return math.ceil(stops / days)


def api_key_from_env() -> str:
    return os.environ.get("ORS_API_KEY", "").strip()


def url_from_env() -> str:
    return os.environ.get("ORS_URL", "").strip() or DEFAULT_ORS_URL


# ---------------------------------------------------------------- request and answer

def build_request(stops: list[Stop], days: int, start: tuple[float, float]) -> dict:
    """The JSON body for ORS. Job ids are 1..n in the order of `stops`."""
    jobs = []
    for number, stop in enumerate(stops, start=1):
        job = {"id": number, "location": [stop.lon, stop.lat]}
        if stop.opens is not None and stop.closes is not None:
            job["time_windows"] = [[stop.opens, stop.closes]]
        jobs.append(job)

    limit = places_per_day(len(stops), days)
    vehicles = [
        {
            "id": day,
            "profile": PROFILE,
            "start": list(start),
            "time_window": [DAY_START, DAY_END],
            "max_tasks": limit,
        }
        for day in range(1, days + 1)
    ]
    return {"jobs": jobs, "vehicles": vehicles}


def parse_response(data: dict, stops: list[Stop], days: int) -> RoutePlan:
    """Turn ORS's answer into a plan. Raises KeyError/TypeError/ValueError if the answer is wrong."""
    place_by_job = {number: stop.place_id for number, stop in enumerate(stops, start=1)}

    by_day: dict[int, DayRoute] = {}
    for route in data["routes"]:
        day = route["vehicle"]
        if not 1 <= day <= days:
            raise ValueError(f"ORS returned an unknown day: {day}")
        ordered = tuple(place_by_job[step["job"]] for step in route["steps"] if step["type"] == "job")
        by_day[day] = DayRoute(day, ordered, route.get("distance"))

    # ORS leaves out days that got no places; we keep every day so the app can show "free day".
    all_days = tuple(by_day.get(day, DayRoute(day, ())) for day in range(1, days + 1))
    unassigned = tuple(place_by_job[item["id"]] for item in data.get("unassigned", []))
    return RoutePlan(days=all_days, unassigned=unassigned)


# ---------------------------------------------------------------- the one function the endpoint calls

def plan_days(
    stops: list[Stop],
    days: int,
    api_key: str | None = None,
    start: tuple[float, float] | None = None,
    transport: httpx.BaseTransport | None = None,
) -> RoutePlan:
    """Order the places of a trip over `days` days using ORS.

    api_key: None = read ORS_API_KEY from the environment. "" means no key.
    start: [lon, lat] where each day starts. None = the middle of the trip's places.
    transport: lets tests replace the network with a fake ORS.
    Raises RoutingUnavailable when ORS can't give a plan.
    """
    if not stops:
        return RoutePlan(days=(), unassigned=())

    days = max(1, min(days, len(stops)))  # never more days than places
    key = api_key_from_env() if api_key is None else api_key
    if not key:
        raise RoutingUnavailable("ORS_API_KEY is not set")

    body = build_request(stops, days, start or trip_centre(stops))
    try:
        with httpx.Client(transport=transport, timeout=TIMEOUT_SECONDS) as http:
            response = http.post(url_from_env(), json=body, headers={"Authorization": key})
        response.raise_for_status()
        return parse_response(response.json(), stops, days)
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
        log.warning("ORS routing failed: %s", error)
        raise RoutingUnavailable("ORS could not create a route") from error