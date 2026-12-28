from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import get_current_user_id
from app.core.supabase_client import get_supabase_admin_client

router = APIRouter(prefix="/trips", tags=["itinerary"])


def find_one(db, table: str, **filters) -> dict | None:
    query = db.table(table).select("*")
    for column, value in filters.items():
        query = query.eq(column, value)
    rows = query.limit(1).execute().data
    return rows[0] if rows else None


@router.get("/{trip_id}/itinerary")
def get_itinerary(trip_id: str, user_id: str = Depends(get_current_user_id)):
    not_found = HTTPException(status_code=404, detail="Trip not found")
    try:
        UUID(trip_id)
    except ValueError:
        raise not_found

    db = get_supabase_admin_client()
    if find_one(db, "trips", id=trip_id) is None:
        raise not_found
    if find_one(db, "trip_members", trip_id=trip_id, user_id=user_id) is None:
        raise HTTPException(status_code=403, detail="Not a trip member")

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