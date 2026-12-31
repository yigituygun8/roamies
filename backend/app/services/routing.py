"""Order each trip day with openrouteservice (ORS). ORS is the only router.

Flow:
1. Matrix call: ORS gives the walking time and walking distance between every pair of places.
2. Optimisation call: we send those walking times to ORS's optimiser (VROOM), with
   - one "job" per place (and its opening hours as a time window, when we know them),
   - one "vehicle" per trip day, with the day's hours and a limit on places per day,
   - a virtual start that is 0 seconds from every place (unless a real start is given).
   Because the virtual start costs nothing, the optimiser only counts walking BETWEEN places.
   So it groups neighbours on the same day and orders each day to walk as little as possible.
3. ORS returns, for each day, the order of its places. We add the walking distance of every
   leg (place -> next place) from the matrix.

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

# api.openrouteservice.org was switched off on 28 Sep 2026 (ORS forum post "Deprecating
# api.openrouteservice.org"). Both URLs can be overridden with ORS_URL / ORS_MATRIX_URL.
DEFAULT_ORS_URL = "https://api.heigit.org/vroom/v0"
DEFAULT_MATRIX_URL = "https://api.heigit.org/openrouteservice/v2/matrix/foot-walking"
DEFAULT_DIRECTIONS_URL = "https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson"
DEFAULT_OSRM_FOOT_URL = "https://routing.openstreetmap.de/routed-foot/route/v1/foot"
OSRM_USER_AGENT = "Roamies/1.0 (https://roamies.app)"
PROFILE = "foot-walking"
UNREACHABLE = 24 * 3600   # walking seconds used when ORS finds no path: a full day, never chosen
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
class Leg:
    """The walk from one place to the next place of the same day."""
    from_id: str
    to_id: str
    distance_m: int | None      # walking distance along paths; None if ORS found no path
    duration_s: int | None = None  # walking seconds along paths; None if unavailable


@dataclass(frozen=True)
class DayRoute:
    day: int
    place_ids: tuple[str, ...]  # in visiting order
    legs: tuple[Leg, ...] = ()  # one fewer than places: place 1 -> 2, 2 -> 3, ...

    @property
    def distance_m(self) -> int | None:
        """Walking distance of the whole day. None if one of the legs has no path."""
        if any(leg.distance_m is None for leg in self.legs):
            return None
        return sum(leg.distance_m for leg in self.legs)

    @property
    def duration_s(self) -> int | None:
        """Walking duration of the whole day. None if any leg has no duration."""
        if any(leg.duration_s is None for leg in self.legs):
            return None
        return sum(leg.duration_s for leg in self.legs)


@dataclass(frozen=True)
class RoutePlan:
    days: tuple[DayRoute, ...]    # always one entry per trip day, in order, even if a day is empty
    unassigned: tuple[str, ...]   # places ORS could not fit into any day


@dataclass(frozen=True)
class RoutedLeg:
    """Street-following walking leg geometry returned by ORS Directions or OSRM."""
    distance_m: int | None
    duration_s: int | None
    geometry: tuple[tuple[float, float], ...] | None  # (lat, lng) pairs


# ---------------------------------------------------------------- small helpers

def clock(text: str) -> int:
    """'10:30' -> 37800 seconds since midnight."""
    hours, minutes = text.split(":")
    return int(hours) * 3600 + int(minutes) * 60


def places_per_day(stops: int, days: int) -> int:
    """At most this many places per day, so the trip is spread evenly (7 places, 3 days -> 3)."""
    return math.ceil(stops / days)


def api_key_from_env() -> str:
    return os.environ.get("ORS_API_KEY", "").strip()


def url_from_env() -> str:
    return os.environ.get("ORS_URL", "").strip() or DEFAULT_ORS_URL


def matrix_url_from_env() -> str:
    return os.environ.get("ORS_MATRIX_URL", "").strip() or DEFAULT_MATRIX_URL


def directions_url_from_env() -> str:
    return os.environ.get("ORS_DIRECTIONS_URL", "").strip() or DEFAULT_DIRECTIONS_URL


def osrm_foot_url_from_env() -> str:
    return os.environ.get("OSRM_FOOT_URL", "").strip().rstrip("/") or DEFAULT_OSRM_FOOT_URL


# ---------------------------------------------------------------- matrix call

def build_matrix_request(stops: list[Stop], start: tuple[float, float] | None = None) -> dict:
    """Places first (index 0..n-1); a real start, if given, is the last location (index n)."""
    locations = [[s.lon, s.lat] for s in stops]
    if start is not None:
        locations.append(list(start))
    return {"locations": locations, "metrics": ["duration", "distance"]}


def _table(data: dict, name: str, size: int) -> list[list]:
    rows = data[name]
    if len(rows) != size or any(len(row) != size for row in rows):
        raise ValueError(f"ORS matrix '{name}' has the wrong size")
    return rows


def parse_matrix(data: dict, size: int) -> tuple[list[list[int]], list[list[int | None]]]:
    """ORS answer -> (walking seconds, walking metres), each a size x size table.
    Seconds are whole numbers (the optimiser needs integers); no path -> UNREACHABLE.
    Metres keep None for no path."""
    seconds = [[UNREACHABLE if v is None else round(v) for v in row] for row in _table(data, "durations", size)]
    metres = [[None if v is None else round(v) for v in row] for row in _table(data, "distances", size)]
    return seconds, metres


def with_start(seconds: list[list[int]], n: int, has_real_start: bool) -> list[list[int]]:
    """The walking-time table the optimiser gets, with the start at index n.

    Real start (a hotel): the matrix already has it as the last row and column.
    No real start: we add a virtual start that is 0 seconds from and to every place, so only
    walking between places counts.
    """
    if has_real_start:
        return seconds
    table = [row[:n] + [0] for row in seconds[:n]]
    table.append([0] * (n + 1))
    return table


# ---------------------------------------------------------------- optimisation call

def build_request(stops: list[Stop], days: int, seconds: list[list[int]]) -> dict:
    """The JSON body for the optimiser. `seconds` is the (n+1) x (n+1) table from with_start:
    places 0..n-1, start n. Job ids are 1..n in the order of `stops`."""
    n = len(stops)
    jobs = []
    for index, stop in enumerate(stops):
        job = {"id": index + 1, "location_index": index}
        if stop.opens is not None and stop.closes is not None:
            job["time_windows"] = [[stop.opens, stop.closes]]
        jobs.append(job)

    limit = places_per_day(n, days)
    vehicles = [
        {
            "id": day,
            "profile": PROFILE,
            "start_index": n,
            "time_window": [DAY_START, DAY_END],
            "max_tasks": limit,
        }
        for day in range(1, days + 1)
    ]
    return {"jobs": jobs, "vehicles": vehicles, "matrices": {PROFILE: {"durations": seconds}}}


def parse_response(
    data: dict,
    stops: list[Stop],
    days: int,
    metres: list[list[int | None]],
    seconds: list[list[int]] | None = None,
) -> RoutePlan:
    """Turn the optimiser's answer into a plan, with the walking distance and duration of every leg.
    Raises KeyError/TypeError/ValueError if the answer is wrong."""
    place_by_job = {number: stop.place_id for number, stop in enumerate(stops, start=1)}

    by_day: dict[int, DayRoute] = {}
    for route in data["routes"]:
        day = route["vehicle"]
        if not 1 <= day <= days:
            raise ValueError(f"ORS returned an unknown day: {day}")
        jobs = [step["job"] for step in route["steps"] if step["type"] == "job"]
        legs = []
        for a, b in zip(jobs, jobs[1:]):
            dist = metres[a - 1][b - 1]
            dur = None
            if seconds is not None and dist is not None:
                raw_dur = seconds[a - 1][b - 1]
                dur = None if raw_dur == UNREACHABLE else raw_dur
            legs.append(Leg(place_by_job[a], place_by_job[b], dist, dur))
        by_day[day] = DayRoute(day, tuple(place_by_job[j] for j in jobs), tuple(legs))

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
    start: [lon, lat] where every day starts, e.g. the hotel. None = no fixed start: each day
           begins at whichever of its places makes the walk shortest.
    transport: lets tests replace the network with a fake ORS.
    Raises RoutingUnavailable when ORS can't give a plan.
    """
    if not stops:
        return RoutePlan(days=(), unassigned=())

    days = max(1, min(days, len(stops)))  # never more days than places
    key = api_key_from_env() if api_key is None else api_key
    if not key:
        raise RoutingUnavailable("ORS_API_KEY is not set")

    n = len(stops)
    size = n + (1 if start is not None else 0)
    headers = {"Authorization": key}
    try:
        with httpx.Client(transport=transport, timeout=TIMEOUT_SECONDS) as http:
            matrix = http.post(matrix_url_from_env(), json=build_matrix_request(stops, start), headers=headers)
            matrix.raise_for_status()
            seconds, metres = parse_matrix(matrix.json(), size)

            body = build_request(stops, days, with_start(seconds, n, start is not None))
            response = http.post(url_from_env(), json=body, headers=headers)
            response.raise_for_status()
        return parse_response(response.json(), stops, days, metres, seconds=seconds)
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
        log.warning("ORS routing failed: %s", error)
        raise RoutingUnavailable("ORS could not create a route") from error


# ---------------------------------------------------------------- street-following walking geometry

def _flip_and_round(coords: list[list[float]]) -> tuple[tuple[float, float], ...]:
    """Convert GeoJSON [lon, lat, ...] coordinates to deduplicated (lat, lng) pairs."""
    points: list[tuple[float, float]] = []
    for coord in coords:
        pt = (round(float(coord[1]), 5), round(float(coord[0]), 5))
        if not points or points[-1] != pt:
            points.append(pt)
    return tuple(points)


def parse_ors_directions(data: dict, expected_legs: int) -> list[RoutedLeg]:
    """Parse an ORS Directions v2 GeoJSON response into per-leg walking geometries."""
    feature = data["features"][0]
    coords = feature["geometry"]["coordinates"]
    props = feature["properties"]
    way_points = props["way_points"]
    segments = props["segments"]

    if len(way_points) != expected_legs + 1 or len(segments) != expected_legs:
        raise ValueError("ORS directions leg count does not match requested stops")

    legs: list[RoutedLeg] = []
    for idx, segment in enumerate(segments):
        start_idx = int(way_points[idx])
        end_idx = int(way_points[idx + 1])
        pts = _flip_and_round(coords[start_idx : end_idx + 1])
        raw_dist = segment.get("distance")
        raw_dur = segment.get("duration")
        legs.append(
            RoutedLeg(
                distance_m=round(raw_dist) if isinstance(raw_dist, (int, float)) else None,
                duration_s=round(raw_dur) if isinstance(raw_dur, (int, float)) else None,
                geometry=pts if len(pts) >= 2 else None,
            )
        )
    return legs


def parse_osrm_directions(data: dict, expected_legs: int) -> list[RoutedLeg]:
    """Parse an OSRM route v1 GeoJSON response (steps=true) into per-leg walking geometries."""
    if data.get("code") != "Ok":
        raise ValueError(f"OSRM returned status: {data.get('code')}")

    raw_legs = data["routes"][0]["legs"]
    if len(raw_legs) != expected_legs:
        raise ValueError("OSRM directions leg count does not match requested stops")

    legs: list[RoutedLeg] = []
    for raw_leg in raw_legs:
        raw_coords: list[list[float]] = []
        for step in raw_leg.get("steps", []):
            raw_coords.extend(step["geometry"]["coordinates"])
        pts = _flip_and_round(raw_coords)
        raw_dist = raw_leg.get("distance")
        raw_dur = raw_leg.get("duration")
        legs.append(
            RoutedLeg(
                distance_m=round(raw_dist) if isinstance(raw_dist, (int, float)) else None,
                duration_s=round(raw_dur) if isinstance(raw_dur, (int, float)) else None,
                geometry=pts if len(pts) >= 2 else None,
            )
        )
    return legs


def fetch_walking_legs(
    stops: list[Stop],
    api_key: str | None = None,
    transport: httpx.BaseTransport | None = None,
) -> list[RoutedLeg] | None:
    """Fetch street-following walking leg geometries for an ordered day's stops.

    Tries ORS Directions v2 GeoJSON first when an API key is available, then falls
    back to FOSSGIS OSRM (`routed-foot`). Returns None if routing is unavailable.
    """
    if len(stops) < 2:
        return []

    expected_legs = len(stops) - 1
    key = api_key_from_env() if api_key is None else api_key

    with httpx.Client(transport=transport, timeout=TIMEOUT_SECONDS) as http:
        if key:
            try:
                response = http.post(
                    directions_url_from_env(),
                    headers={"Authorization": key},
                    json={
                        "coordinates": [[s.lon, s.lat] for s in stops],
                        "instructions": False,
                    },
                )
                response.raise_for_status()
                return parse_ors_directions(response.json(), expected_legs)
            except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
                log.warning("ORS directions failed (%s); falling back to OSRM foot", error)

        try:
            coords_param = ";".join(f"{s.lon},{s.lat}" for s in stops)
            response = http.get(
                f"{osrm_foot_url_from_env()}/{coords_param}",
                params={
                    "overview": "full",
                    "geometries": "geojson",
                    "steps": "true",
                },
                headers={"User-Agent": OSRM_USER_AGENT},
            )
            response.raise_for_status()
            return parse_osrm_directions(response.json(), expected_legs)
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            log.warning("OSRM foot directions failed (%s); keeping geometry empty", error)
            return None