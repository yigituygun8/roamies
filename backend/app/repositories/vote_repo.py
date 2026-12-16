from supabase import Client


class VoteRepo:
    def __init__(self, db: Client):
        self.db = db

    # reading

    def list_by_user(self, trip_id: str, uid: str) -> list[dict]:
        """Votes of one member in a trip: rows with place_id and liked."""
        res = (
            self.db.table("votes")
            .select("place_id, liked")
            .eq("trip_id", trip_id)
            .eq("user_id", uid)
            .execute()
        )
        return res.data

    def list_for_trip(self, trip_id: str) -> list[dict]:
        """All votes in a trip: rows with user_id, place_id and liked.
        The service turns these into progress and results."""
        res = (
            self.db.table("votes")
            .select("user_id, place_id, liked")
            .eq("trip_id", trip_id)
            .execute()
        )
        return res.data

    def count_by_user(self, trip_id: str, uid: str) -> int:
        """How many places this member has already voted on."""
        res = (
            self.db.table("votes")
            .select("place_id", count="exact")
            .eq("trip_id", trip_id)
            .eq("user_id", uid)
            .execute()
        )
        return res.count or 0

    # write

    def upsert_vote(
        self, trip_id: str, uid: str, place_id: str, liked: bool
    ) -> dict | None:
        """Save a vote. Voting again on the same place replaces the old answer.
        The user must already be in trip_members, otherwise the database rejects it."""
        res = (
            self.db.table("votes")
            .upsert(
                {
                    "trip_id": trip_id,
                    "user_id": uid,
                    "place_id": place_id,
                    "liked": liked,
                },
                on_conflict="trip_id,user_id,place_id",
            )
            .execute()
        )
        return res.data[0] if res.data else None