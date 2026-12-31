"""Build an itinerary: fairness -> routing (with Haversine fallback) -> llm -> save."""
import logging
import math
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from app.core.config import settings
from app.services.fairness import Vote, VoteTable, lowest_satisfaction, select_places
from app.services.llm import MemberFacts, StopFacts, explain_plan, make_client
from app.services.routing import (
    DayRoute,
    Leg,
    RoutePlan,
    RoutingUnavailable,
    Stop,
    fetch_walking_legs,
    plan_days,
)

log = logging.getLogger("roamies.itinerary")
PLACES_PER_DAY = 4
URBAN_DETOUR_FACTOR = 1.28
WALKING_METERS_PER_MIN = 80.0
OSRM_PACING_SECONDS = 1.0


def fetch(db, table: str, **filters) -> list[dict]:
    query = db.table(table).select("*")
    for column, value in filters.items():
        query = query.eq(column, value)
    return query.execute().data


def fetch_in(db, table: str, column: str, values: list[str] | set[str]) -> list[dict]:
    items = list(values)
    if not items:
        return []
    return db.table(table).select("*").in_(column, items).execute().data


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def save(db, trip_id: str, status: str, result=None, error=None) -> None:
    db.table("trip_itineraries").upsert({
        "trip_id": trip_id,
        "status": status,
        "result": result,
        "error": error,
        "generated_at": now() if status == "ready" else None,
        "updated_at": now(),
    }).execute()


def load_inputs(db, trip_id: str) -> dict:
    trip_places = fetch(db, "trip_places", trip_id=trip_id)
    place_ids = {p["place_id"] for p in trip_places}
    return {
        "members": [m["user_id"] for m in fetch(db, "trip_members", trip_id=trip_id)],
        "trip_places": trip_places,
        "votes": [v for v in fetch(db, "votes", trip_id=trip_id) if v["place_id"] in place_ids],
    }


def blocking_reason(trip: dict, data: dict, today: date | None = None) -> str | None:
    """Why the trip cannot be planned yet (409), or None."""
    start_raw = trip.get("start_date")
    end_raw = trip.get("end_date")
    if not start_raw or not end_raw:
        return "Trip dates are missing"
    try:
        start = date.fromisoformat(start_raw)
        end = date.fromisoformat(end_raw)
    except ValueError:
        return "Trip dates are invalid"
    if end < start:
        return "Trip dates are invalid"
    if end < (today or date.today()):
        return "Past trips cannot generate a new itinerary"

    trip_places = data["trip_places"]
    if not trip_places:
        return "Trip has no places"

    members = data["members"]
    if not members:
        return "Trip has no members"

    member_set = set(members)
    must_ids = {p["place_id"] for p in trip_places if p.get("is_must")}
    votable_ids = {p["place_id"] for p in trip_places if not p.get("is_must")}

    voted_by_user: dict[str, set[str]] = defaultdict(set)
    has_positive_vote = False
    for vote in data["votes"]:
        pid = vote["place_id"]
        uid = vote["user_id"]
        if uid in member_set and pid in votable_ids:
            voted_by_user[uid].add(pid)
            if vote.get("liked"):
                has_positive_vote = True

    if votable_ids and any(len(voted_by_user[u]) < len(votable_ids) for u in members):
        return "Not all members have voted"
    if not must_ids and not has_positive_vote:
        return "There are no positive votes"
    return None


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_radius_m = 6371000.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    return earth_radius_m * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _walk_leg_estimate(a: Stop, b: Stop) -> Leg:
    raw_meters = haversine_meters(a.lat, a.lon, b.lat, b.lon)
    distance_m = round(raw_meters * URBAN_DETOUR_FACTOR)
    duration_s = max(60, round((distance_m / WALKING_METERS_PER_MIN) * 60))
    return Leg(a.place_id, b.place_id, distance_m, duration_s)


def _order_nearest_neighbor(stops: list[Stop]) -> list[Stop]:
    if len(stops) <= 2:
        return list(stops)
    remaining = sorted(stops, key=lambda s: (s.lon, -s.lat, s.place_id))
    ordered = [remaining.pop(0)]
    while remaining:
        current = ordered[-1]
        best_idx = min(
            range(len(remaining)),
            key=lambda i: (
                haversine_meters(current.lat, current.lon, remaining[i].lat, remaining[i].lon),
                remaining[i].place_id,
            ),
        )
        ordered.append(remaining.pop(best_idx))
    return ordered


def fallback_plan_days(stops: list[Stop], day_count: int) -> RoutePlan:
    """Deterministic Haversine nearest-neighbor split used when ORS is unavailable."""
    if not stops:
        return RoutePlan(days=(), unassigned=())

    active_days = max(1, min(day_count, len(stops)))
    if active_days == 1:
        ordered = _order_nearest_neighbor(stops)
        legs = tuple(_walk_leg_estimate(a, b) for a, b in zip(ordered, ordered[1:]))
        day_routes = [DayRoute(1, tuple(s.place_id for s in ordered), legs)]
    else:
        lat_span = max(s.lat for s in stops) - min(s.lat for s in stops)
        lon_span = max(s.lon for s in stops) - min(s.lon for s in stops)
        if lat_span > lon_span:
            swept = sorted(stops, key=lambda s: (s.lat, s.lon, s.place_id))
        else:
            swept = sorted(stops, key=lambda s: (s.lon, s.lat, s.place_id))

        base_size, remainder = divmod(len(swept), active_days)
        cursor = 0
        day_routes = []
        for idx in range(active_days):
            size = base_size + (1 if idx < remainder else 0)
            ordered = _order_nearest_neighbor(swept[cursor:cursor + size])
            cursor += size
            legs = tuple(_walk_leg_estimate(a, b) for a, b in zip(ordered, ordered[1:]))
            day_routes.append(DayRoute(idx + 1, tuple(s.place_id for s in ordered), legs))

    for day_number in range(active_days + 1, day_count + 1):
        day_routes.append(DayRoute(day_number, ()))

    return RoutePlan(days=tuple(day_routes), unassigned=())


def generate(db, trip: dict, data: dict) -> None:
    """Runs in the background after the 202 response."""
    try:
        save(db, trip["id"], "ready", result=build_result(db, trip, data))
    except Exception:
        log.exception("Itinerary generation failed for trip %s", trip["id"])
        save(db, trip["id"], "failed", error="Could not build the itinerary. Please try again.")


def build_result(db, trip: dict, data: dict) -> dict:
    members = data["members"]
    start = date.fromisoformat(trip["start_date"])
    day_count = (date.fromisoformat(trip["end_date"]) - start).days + 1

    profile_rows = fetch_in(db, "profiles", "id", members)
    names_by_id = {row["id"]: row["full_name"] for row in profile_rows if row.get("full_name")}
    names = {user: names_by_id.get(user, "Member") for user in members}

    must = {p["place_id"] for p in data["trip_places"] if p.get("is_must")}
    # Members never vote on must-visit places; ignore any stray vote rows on them.
    votable_votes = [
        Vote(v["user_id"], v["place_id"], v["liked"])
        for v in data["votes"]
        if v["place_id"] not in must
    ]
    table = VoteTable(members, votable_votes)

    # Must places are always in. Fairness fills the remaining slots.
    free_slots = max(0, day_count * PLACES_PER_DAY - len(must))
    fair = select_places(members, votable_votes, free_slots)
    picks = {p.place_id: p for p in fair.picks}
    chosen = sorted(must) + list(picks)

    place_rows = fetch_in(db, "places", "id", chosen)
    places = {row["id"]: row for row in place_rows}
    stops_input = [Stop(pid, places[pid]["lat"], places[pid]["lng"]) for pid in chosen]

    used_ors = True
    try:
        route = plan_days(stops_input, day_count, api_key=settings.ors_api_key)
    except RoutingUnavailable as error:
        used_ors = False
        log.warning(
            "ORS routing unavailable for trip %s (%s); using Haversine fallback",
            trip["id"],
            error,
        )
        route = fallback_plan_days(stops_input, day_count)

    majority = must | set(fair.majority_place_ids)

    def stop_json(pid: str, order: int) -> dict:
        place = places[pid]
        liked = len(table.likers(pid))
        helped = [names[u] for u in picks[pid].helped] if pid in picks else []
        if pid in must:
            reason = "Added as a must-visit."
        elif helped:
            reason = f"Added so {', '.join(helped)} also gets one of their picks."
        else:
            reason = f"Liked by {liked} of {len(members)} members."
        return {
            "placeId": pid,
            "order": order,
            "name": place["name"],
            "category": place["category"],
            "lat": place["lat"],
            "lng": place["lng"],
            "openingHours": place.get("opening_hours"),
            "imageUrl": place.get("image_url"),
            "isMust": pid in must,
            "likedByCount": liked,
            "totalMembers": len(members),
            "inMajorityPlan": pid in majority,
            "helpedMemberNames": helped,
            "reason": reason,
        }

    by_number = {d.day: d for d in route.days}
    days, facts = [], []
    osrm_calls = 0
    for number in range(1, day_count + 1):
        day = by_number.get(number)
        ids = day.place_ids if day else ()
        legs = day.legs if day else ()
        stops = [stop_json(pid, i) for i, pid in enumerate(ids, start=1)]

        routed_legs = None
        if len(ids) >= 2:
            day_stops = [Stop(pid, places[pid]["lat"], places[pid]["lng"]) for pid in ids]
            if not settings.ors_api_key and osrm_calls > 0 and OSRM_PACING_SECONDS > 0:
                time.sleep(OSRM_PACING_SECONDS)
            routed_legs = fetch_walking_legs(day_stops, api_key=settings.ors_api_key)
            if not settings.ors_api_key:
                osrm_calls += 1

        use_routed = routed_legs is not None and len(routed_legs) == len(legs)
        leg_payloads = []
        for idx, leg in enumerate(legs):
            distance_m = leg.distance_m
            duration_s = leg.duration_s
            geometry = None
            if use_routed:
                rleg = routed_legs[idx]
                geometry = [list(pt) for pt in rleg.geometry] if rleg.geometry else None
                if (not used_ors or distance_m is None) and rleg.distance_m is not None:
                    distance_m = rleg.distance_m
                if (not used_ors or duration_s is None) and rleg.duration_s is not None:
                    duration_s = rleg.duration_s
            leg_payloads.append({
                "fromPlaceId": leg.from_id,
                "toPlaceId": leg.to_id,
                "distanceMeters": distance_m,
                "durationSeconds": duration_s,
                "geometry": geometry,
            })

        total_distance_m = (
            0
            if not leg_payloads
            else None
            if any(lp["distanceMeters"] is None for lp in leg_payloads)
            else sum(lp["distanceMeters"] for lp in leg_payloads)
        )
        total_duration_s = (
            0
            if not leg_payloads
            else None
            if any(lp["durationSeconds"] is None for lp in leg_payloads)
            else sum(lp["durationSeconds"] for lp in leg_payloads)
        )

        days.append({
            "day": number,
            "date": (start + timedelta(days=number - 1)).isoformat(),
            "totalDistanceMeters": total_distance_m,
            "totalDurationSeconds": total_duration_s,
            "stops": stops,
            "legs": leg_payloads,
        })
        for i, stop in enumerate(stops):
            pid = stop["placeId"]
            facts.append(StopFacts(
                pid, number, stop["order"], stop["name"], stop["category"],
                places[pid].get("description"), stop["openingHours"], stop["reason"],
                tuple(sorted(names[u] for u in table.likers(pid))),
                leg_payloads[i - 1]["distanceMeters"] if i else None,
            ))

    final = {f.place_id for f in facts}
    scores = [
        {
            "userId": u,
            "name": names[u],
            "likedCount": len(table.likes_of(u)),
            "includedCount": len(table.likes_of(u) & final),
        }
        for u in members
    ]

    client = make_client(
        settings.llm_provider.strip().lower() or "gemini",
        settings.llm_api_key,
        settings.llm_model,
    )
    explanation = explain_plan(
        client,
        trip["city"],
        day_count,
        facts,
        [MemberFacts(s["name"], s["likedCount"], s["includedCount"]) for s in scores],
    )

    unassigned = [
        {
            "placeId": pid,
            "name": places[pid]["name"],
            "category": places[pid]["category"],
            "reason": "Could not fit into the trip schedule.",
        }
        for pid in route.unassigned
    ]

    return {
        "explanation": explanation.summary,
        "fairnessSummary": {
            "minSatisfaction": lowest_satisfaction(table, final),
            "majorityMinSatisfaction": lowest_satisfaction(table, majority),
            "memberScores": scores,
        },
        "days": days,
        "unassignedStops": unassigned,
    }
