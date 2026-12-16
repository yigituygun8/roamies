import secrets

from supabase import Client


_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 5


def _random_code() -> str:
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))


class GroupRepo:
    def __init__(self, db: Client):
        self.db = db

    # reading

    def get_group(self, group_id: str) -> dict | None:
        res = (
            self.db.table("trips")
            .select("*")
            .eq("id", group_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def get_group_by_code(self, code: str) -> dict | None:
        """Find group by code"""
        res = (
            self.db.table("trips")
            .select("*")
            .eq("invite_code", code.strip().upper())
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def get_invite_code(self, group_id: str) -> str | None:
        res = (
            self.db.table("trips")
            .select("invite_code")
            .eq("id", group_id)
            .limit(1)
            .execute()
        )
        return res.data[0]["invite_code"] if res.data else None

    def get_member_ids(self, group_id: str) -> list[str]:
        res = (
            self.db.table("trip_members")
            .select("user_id")
            .eq("trip_id", group_id)
            .execute()
        )
        return [row["user_id"] for row in res.data]

    def is_member(self, group_id: str, uid: str) -> bool:
        res = (
            self.db.table("trip_members")
            .select("user_id")
            .eq("trip_id", group_id)
            .eq("user_id", uid)
            .limit(1)
            .execute()
        )
        return len(res.data) > 0

    # write

    def create_group(
        self,
        name: str,
        created_by: str,
        city: str | None = None,
        description: str | None = None,
    ) -> dict:
        """Create a group with random unique code."""
        row = {
            "name": name,
            "created_by": created_by,
            "invite_code": self._unique_code(),
        }
        if city is not None:
            row["city"] = city
        if description is not None:
            row["description"] = description

        res = self.db.table("trips").insert(row).execute()
        return res.data[0]

    def add_member(self, group_id: str, user_id: str) -> None:
        (
            self.db.table("trip_members")
            .insert({"trip_id": group_id, "user_id": user_id})
            .execute()
        )

    def remove_member(self, group_id: str, user_id: str) -> None:
        (
            self.db.table("trip_members")
            .delete()
            .eq("trip_id", group_id)
            .eq("user_id", user_id)
            .execute()
        )


    def _unique_code(self) -> str:
        """Generates a code until finds something that is not in database"""
        while True:
            code = _random_code()
            if self.get_group_by_code(code) is None:
                return code