"""Build an itinerary: fairness -> routing -> llm -> save."""
import logging
from collections import Counter
from datetime import date, datetime, timedelta, timezone

from app.core.config import settings
from app.services.fairness import Vote, VoteTable, lowest_satisfaction, select_places
from app.services.llm import MemberFacts, StopFacts, explain_plan, make_client
from app.services.routing import Stop, plan_days

log = logging.getLogger("roamies.itinerary")
PLACES_PER_DAY = 4


def fetch(db, table: str, **filters) -> list[dict]:
    query = db.table(table).select("*")
    for column, value in filters.items():
        query = query.eq(column, value)
    return query.execute().data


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


def blocking_reason(trip: dict, data: dict) -> str | None:
    """Why the trip cannot be planned yet (409), or None."""
    if not trip.get("start_date") or not trip.get("end_date"):
        return "Trip dates are missing"
    if not data["trip_places"]:
        return "Trip has no places"
    voted = Counter(v["user_id"] for v in data["votes"])
    if any(voted[user] < len(data["trip_places"]) for user in data["members"]):
        return "Not all members have voted"
    if not any(v["liked"] for v in data["votes"]):
        return "There are no positive votes"
    return None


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

    names = {}
    for user in members:
        rows = fetch(db, "profiles", id=user)
        names[user] = rows[0]["full_name"] if rows else "Member"

    votes = [Vote(v["user_id"], v["place_id"], v["liked"]) for v in data["votes"]]
    table = VoteTable(members, votes)
    must = {p["place_id"] for p in data["trip_places"] if p["is_must"]}

    # Must places are always in. Fairness fills the remaining slots.
    free_slots = max(0, day_count * PLACES_PER_DAY - len(must))
    fair = select_places(members, [v for v in votes if v.place_id not in must], free_slots)
    picks = {p.place_id: p for p in fair.picks}
    chosen = sorted(must) + list(picks)

    places = {pid: fetch(db, "places", id=pid)[0] for pid in chosen}
    route = plan_days(
        [Stop(pid, places[pid]["lat"], places[pid]["lng"]) for pid in chosen],
        day_count,
        api_key=settings.ors_api_key,
    )

    majority = must | set(fair.majority_place_ids)

    def stop_json(pid: str, order: int | None) -> dict:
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
    for number in range(1, day_count + 1):
        day = by_number.get(number)
        ids = day.place_ids if day else ()
        legs = day.legs if day else ()
        stops = [stop_json(pid, i) for i, pid in enumerate(ids, start=1)]
        days.append({
            "day": number,
            "date": (start + timedelta(days=number - 1)).isoformat(),
            "totalDistanceMeters": day.distance_m if day else 0,
            "totalDurationSeconds": None,
            "stops": stops,
            "legs": [{"fromPlaceId": leg.from_id, "toPlaceId": leg.to_id,
                      "distanceMeters": leg.distance_m, "durationSeconds": None,
                      "geometry": None} for leg in legs],
        })
        for i, stop in enumerate(stops):
            pid = stop["placeId"]
            facts.append(StopFacts(
                pid, number, stop["order"], stop["name"], stop["category"],
                places[pid].get("description"), stop["openingHours"], stop["reason"],
                tuple(sorted(names[u] for u in table.likers(pid))),
                legs[i - 1].distance_m if i else None,
            ))

    final = {f.place_id for f in facts}
    scores = [{"userId": u, "name": names[u], "likedCount": len(table.likes_of(u)),
               "includedCount": len(table.likes_of(u) & final)} for u in members]

    client = make_client(settings.llm_provider.lower() or "gemini",
                         settings.llm_api_key, settings.llm_model)
    explanation = explain_plan(client, trip["city"], day_count, facts,
                               [MemberFacts(s["name"], s["likedCount"], s["includedCount"]) for s in scores])

    return {
        "explanation": explanation.summary,
        "fairnessSummary": {
            "minSatisfaction": lowest_satisfaction(table, final),
            "majorityMinSatisfaction": lowest_satisfaction(table, majority),
            "memberScores": scores,
        },
        "days": days,
        "unassignedStops": [stop_json(pid, None) for pid in route.unassigned],
    }