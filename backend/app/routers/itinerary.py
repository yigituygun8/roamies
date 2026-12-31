from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException

from app.core.auth import get_current_user_id
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.itinerary import ItineraryAcceptedResponse, TripItineraryResponse
from app.services import itinerary_service as service

router = APIRouter(prefix="/trips", tags=["itinerary"])
STALE_AFTER = timedelta(minutes=10)


def find_one(db, table: str, **filters) -> dict | None:
    rows = service.fetch(db, table, **filters)
    return rows[0] if rows else None


def load_trip(db, trip_id: str, user_id: str) -> tuple[dict, dict]:
    """Return (trip, membership), or raise 404 / 403."""
    not_found = HTTPException(status_code=404, detail="Trip not found")
    try:
        UUID(trip_id)
    except ValueError:
        raise not_found
    trip = find_one(db, "trips", id=trip_id)
    if trip is None:
        raise not_found
    member = find_one(db, "trip_members", trip_id=trip_id, user_id=user_id)
    if member is None:
        raise HTTPException(status_code=403, detail="Not a trip member")
    return trip, member


def is_building(row: dict | None) -> bool:
    """True if a generation is running. Old ones are treated as dead (server restart)."""
    if row is None or row.get("status") != "building":
        return False
    updated_raw = row.get("updated_at")
    if not isinstance(updated_raw, str) or not updated_raw:
        return False
    try:
        started = datetime.fromisoformat(updated_raw)
    except ValueError:
        return False
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - started < STALE_AFTER


@router.post("/{trip_id}/itinerary", status_code=202, response_model=ItineraryAcceptedResponse)
def create_itinerary(trip_id: str, background: BackgroundTasks,
                     user_id: str = Depends(get_current_user_id)):
    db = get_supabase_admin_client()
    trip, member = load_trip(db, trip_id, user_id)
    if member.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Not a trip admin")

    data = service.load_inputs(db, trip_id)
    reason = service.blocking_reason(trip, data)
    if reason:
        raise HTTPException(status_code=409, detail=reason)

    if not is_building(find_one(db, "trip_itineraries", trip_id=trip_id)):
        service.save(db, trip_id, "building")
        background.add_task(service.generate, db, trip, data)
    return {"tripId": trip_id, "status": "building", "generatedAt": None}


@router.get("/{trip_id}/itinerary", response_model=TripItineraryResponse)
def get_itinerary(trip_id: str, user_id: str = Depends(get_current_user_id)):
    db = get_supabase_admin_client()
    load_trip(db, trip_id, user_id)

    row = find_one(db, "trip_itineraries", trip_id=trip_id)
    if row is None:
        raise HTTPException(status_code=404, detail="No itinerary yet")

    result = row.get("result") or {}
    return {
        "tripId": trip_id,
        "status": row["status"],
        "generatedAt": row.get("generated_at"),
        "explanation": result.get("explanation"),
        "fairnessSummary": result.get("fairnessSummary"),
        "days": result.get("days", []),
        "unassignedStops": result.get("unassignedStops", []),
        "error": row.get("error"),
    }
