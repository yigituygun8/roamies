from supabase import Client


class TripRepo:
    def __init__(self, db: Client):
        self.db = db

    # reading

    def get_trip(self, trip_id: str) -> dict | None:
        # Same table as GroupRepo.get_group, see the open group-vs-trip question.
        res = (
            self.db.table("trips")
            .select("*")
            .eq("id", trip_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def list_for_user(self, uid: str) -> list[dict]:
        """Trips the user is a member of (joined through trip_members)."""
        res = (
            self.db.table("trip_members")
            .select("trips(*)")
            .eq("user_id", uid)
            .execute()
        )
        return [row["trips"] for row in res.data if row.get("trips")]

    def list_places(self, city: str) -> list[dict]:
        """All curated places of a city."""
        res = self.db.table("places").select("*").eq("city", city).execute()
        return res.data

    def count_places(self, city: str) -> int:
        """Number of places in a city (needed for places_left)."""
        res = (
            self.db.table("places")
            .select("id", count="exact")
            .eq("city", city)
            .execute()
        )
        return res.count or 0

    # write

    def update_trip(self, trip_id: str, fields: dict) -> dict | None:
        """Dates must be ISO strings (date.isoformat()), JSON cannot carry date objects.
        start_date / end_date columns do not exist in the schema yet."""
        res = self.db.table("trips").update(fields).eq("id", trip_id).execute()
        return res.data[0] if res.data else None

    def delete_trip(self, trip_id: str) -> bool:
        res = self.db.table("trips").delete().eq("id", trip_id).execute()
        return len(res.data) > 0

    # TODO (waiting for schema decisions): create_trip, get_itinerary, save_itinerary